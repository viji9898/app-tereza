import { authorizedAdmin, handleAdminAuth, isAdminAuthPath } from "./d35AdminAuth.js";
import { surveyDatabase } from "./d35Database.js";
import { demoMarker, loadInsights } from "./d35Insights.js";

const pageSize = 25;
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
export async function serveAdmin(request, env, url) {
  if (isAdminAuthPath(url.pathname)) return handleAdminAuth(request, env, url, headers);
  const isInsights = url.pathname === "/admin/api/insights";
  const isApi = isInsights || url.pathname === "/admin/api/submissions";
  if (!isApi && url.pathname !== "/admin" && url.pathname !== "/admin/") {
    return new Response("Not found", { status: 404, headers });
  }
  if (request.method !== "GET") {
    return new Response("Method not allowed", { status: 405, headers: { ...headers, Allow: "GET" } });
  }
  if (!isApi) {
    const asset = await env.ASSETS.fetch(new Request(new URL("/", url), request));
    const response = new Response(asset.body, asset);
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
    return response;
  }
  try {
    if (!(await authorizedAdmin(request, env))) {
      return Response.json({ error: "Sign in to view submissions." }, { status: 401, headers });
    }
    const dataset = url.searchParams.get("dataset") ?? "pilot";
    if (dataset !== "pilot" && dataset !== "demo") {
      return Response.json({ error: "Invalid response dataset." }, { status: 400, headers });
    }
    const demo = dataset === "demo";
    if (isInsights) {
      return Response.json(await loadInsights(surveyDatabase(env), demo), { headers });
    }
    const before = url.searchParams.get("before");
    if (before !== null && (!/^[1-9]\d{0,18}$/.test(before) || BigInt(before) > 9223372036854775807n)) {
      return Response.json({ error: "Invalid page cursor." }, { status: 400, headers });
    }
    const sql = surveyDatabase(env);
    const rows = await sql`
      SELECT id::text AS id, submitted_at, answers, email_status
      FROM public.d35_submissions
      WHERE (${before}::bigint IS NULL OR d35_submissions.id < ${before}::bigint)
        AND starts_with(COALESCE(answers->'q14'->>0, ''), ${demoMarker}) = ${demo}
      ORDER BY d35_submissions.id DESC
      LIMIT ${pageSize + 1}
    `;
    const submissions = rows.slice(0, pageSize);
    const nextCursor = rows.length > pageSize ? submissions.at(-1).id : null;
    return Response.json({ submissions, nextCursor }, { headers });
  } catch {
    console.error("D35 admin failed to load submissions from Neon.");
    return Response.json({ error: "Could not load submissions." }, { status: 503, headers });
  }
}
