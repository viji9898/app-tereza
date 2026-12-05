import { questions, rowId, surveyEndpoint, surveyTitle, textLimit } from "../src/d35Survey.js";
import { serveAdmin } from "./d35Admin.js";
import { surveyDatabase } from "./d35Database.js";

const recipient = "hello@terezadossantos.com";
const subject = "d35 Submission";
const maxBodyBytes = 96 * 1024;
const unavailable = "Survey submission is temporarily unavailable.";

function errorResponse(status, message, headers = {}) {
  return Response.json({ error: message }, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

async function readJson(request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBodyBytes) return null;
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  } finally {
    // A disconnected request can also reject cancellation.
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function formatAnswers(answers) {
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) return null;
  const pending = new Map(Object.entries(answers));
  const sections = [];
  const normalized = {};

  function readAnswer(id, options, max = 1) {
    if (!pending.has(id)) return [];
    const values = pending.get(id);
    pending.delete(id);
    if (!Array.isArray(values) || values.length > max || new Set(values).size !== values.length) return null;
    if (options && !values.every((value) => options.includes(value))) return null;
    if (!options && !values.every((value) =>
      typeof value === "string" && value.length <= textLimit && value.isWellFormed() && !value.includes("\0")
    )) return null;
    const cleaned = options ? values : values.map((value) => value.trim()).filter(Boolean);
    if (cleaned.length) normalized[id] = cleaned;
    return cleaned;
  }

  for (const question of questions) {
    const { number, title, id, options, rows, multiple, exclusive, max, other } = question;
    const lines = [];
    if (rows) {
      for (const [index, row] of rows.entries()) {
        const values = readAnswer(rowId(question, index), options);
        if (!values) return null;
        if (values.length) lines.push(`${row}: ${values[0]}`);
      }
    } else {
      const values = readAnswer(id, options, multiple ? (max ?? options.length) : 1);
      if (!values || (exclusive && values.includes(exclusive) && values.length > 1)) return null;
      for (const value of values) {
        if (other && value === other) {
          const specified = readAnswer(`${id}-other`);
          if (!specified) return null;
          lines.push(specified.length ? `Other: ${specified[0]}` : "Other (not specified)");
        } else {
          lines.push(value);
        }
      }
    }
    if (lines.length) sections.push(`${number}. ${title}\n${lines.join("\n")}`);
  }
  if (pending.size) return null;
  return {
    answers: normalized,
    text: `${surveyTitle}\n\n${sections.join("\n\n") || "No questions were answered."}`,
  };
}

async function sendEmail(env, text) {
  if (!env.SENDGRID_API_KEY || !env.SENDGRID_FROM_EMAIL) {
    console.error("D35 SendGrid configuration is missing.");
    return false;
  }

  try {
    const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.SENDGRID_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: recipient }] }],
        from: {
          email: env.SENDGRID_FROM_EMAIL,
          name: env.SENDGRID_FROM_NAME || "D35 Survey",
        },
        subject,
        content: [{ type: "text/plain", value: text }],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    await response.body?.cancel();
    if (response.status === 202) return true;
    console.error("D35 SendGrid request rejected.", { status: response.status });
  } catch {
    console.error("D35 SendGrid request failed.");
  }
  return false;
}

async function submitSurvey(request, env, origin) {
  if (request.method !== "POST") {
    return errorResponse(405, "Use POST to submit the survey.", { Allow: "POST" });
  }
  const requestOrigin = request.headers.get("Origin");
  if (requestOrigin && requestOrigin !== origin) {
    return errorResponse(403, "Submit the survey from the survey page.");
  }
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return errorResponse(415, "Send the survey answers as JSON.");
  }
  if (Number(request.headers.get("Content-Length")) > maxBodyBytes) {
    return errorResponse(413, "The submission is too large.");
  }
  const submission = formatAnswers(await readJson(request));
  if (!submission) return errorResponse(400, "The survey answers are invalid.");

  try {
    const { success } = await env.D35_RATE_LIMITER.limit({
      key: request.headers.get("CF-Connecting-IP") ?? "local",
    });
    if (!success) {
      return errorResponse(429, "Too many submissions. Try again in a minute.", { "Retry-After": "60" });
    }
  } catch {
    console.error("D35 rate limiter is unavailable.");
    return errorResponse(503, unavailable);
  }

  let id;
  try {
    const sql = surveyDatabase(env);
    [{ id }] = await sql`
      INSERT INTO public.d35_submissions (answers)
      VALUES (${JSON.stringify(submission.answers)}::jsonb)
      RETURNING id::text AS id
    `;
  } catch {
    console.error("D35 could not store the submission in Neon.");
    return errorResponse(503, unavailable);
  }

  const status = await sendEmail(env, submission.text) ? "accepted" : "failed";
  try {
    const sql = surveyDatabase(env);
    await sql`UPDATE public.d35_submissions SET email_status = ${status} WHERE id = ${id}::bigint`;
  } catch {
    console.error("D35 could not update email status for a saved submission.", { id, status });
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const { pathname, origin } = url;
    if (pathname === surveyEndpoint) return submitSurvey(request, env, origin);
    if (pathname === "/admin" || pathname.startsWith("/admin/")) return serveAdmin(request, env, url);
    return env.ASSETS.fetch(request);
  },
};
