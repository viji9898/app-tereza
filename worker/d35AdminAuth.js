import { SignJWT, jwtVerify } from "jose";
import { surveyDatabase } from "./d35Database.js";
import { readJson } from "./readJson.js";
import { sendEmail } from "./sendGrid.js";

const requestPath = "/admin/api/pin/request";
const verifyPath = "/admin/api/pin/verify";
const signOutPath = "/admin/api/sign-out";
const sessionSeconds = 7 * 24 * 60 * 60;
const encoder = new TextEncoder();
const cookieName = "__Host-d35-admin";
const invalidPin = "That code is invalid, expired, or used. Try again or request a new code.";
const unavailable = "Sign-in is temporarily unavailable.";

function isAllowed(email, env) {
  return typeof email === "string" && (env.ADMIN_EMAIL ?? "")
    .split(",").some((entry) => entry.trim().toLowerCase() === email && email !== "");
}

function keyFor(env) {
  return env.ADMIN_AUTH_SECRET?.length >= 32 ? encoder.encode(env.ADMIN_AUTH_SECRET) : null;
}

function sessionCookie(value, maxAge) {
  return `${cookieName}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

function generatePin() {
  const sample = new Uint32Array(1);
  do {
    crypto.getRandomValues(sample);
  } while (sample[0] >= 4_294_000_000);
  return String(sample[0] % 1_000_000).padStart(6, "0");
}

async function digestPin(secret, email, pin) {
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, encoder.encode(`d35-pin\n${email}\n${pin}`));
  return Array.from(new Uint8Array(signed), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function readAdminSession(request, env) {
  const key = keyFor(env);
  const cookie = (request.headers.get("Cookie") ?? "").match(/(?:^|;\s*)__Host-d35-admin=([^;]+)/)?.[1];
  if (!cookie || !key) return null;
  try {
    const { payload } = await jwtVerify(cookie, key, {
      algorithms: ["HS256"], issuer: "d35-admin", audience: new URL(request.url).origin,
      requiredClaims: ["exp", "sub", "jti"],
    });
    return typeof payload.jti === "string" && isAllowed(payload.sub, env) ? payload : null;
  } catch {
    return null;
  }
}

export async function authorizedAdmin(request, env) {
  const session = await readAdminSession(request, env);
  if (!session) return false;
  const sql = surveyDatabase(env);
  const revoked = await sql`
    SELECT 1 FROM public.d35_admin_revoked_sessions WHERE session_id = ${session.jti}::uuid
  `;
  return revoked.length === 0;
}

export function isAdminAuthPath(path) {
  return path === requestPath || path === verifyPath || path === signOutPath;
}

export async function handleAdminAuth(request, env, url, headers) {
  const error = (status, message, extra = {}) => Response.json({ error: message }, { status, headers: { ...headers, ...extra } });
  const noContent = (extra = {}) => new Response(null, { status: 204, headers: { ...headers, ...extra } });
  if (request.method !== "POST") return error(405, "Use POST.", { Allow: "POST" });
  if (request.headers.get("Origin") !== url.origin) return error(403, "Use the admin page to sign in.");
  if (url.pathname === signOutPath) {
    try {
      const session = await readAdminSession(request, env);
      if (session) {
        const sql = surveyDatabase(env);
        await sql`
          WITH prune AS (
            DELETE FROM public.d35_admin_revoked_sessions
            WHERE expires_at <= now() AND session_id <> ${session.jti}::uuid
          )
          INSERT INTO public.d35_admin_revoked_sessions (session_id, expires_at)
          VALUES (${session.jti}::uuid, to_timestamp(${session.exp}::double precision))
          ON CONFLICT (session_id) DO NOTHING
        `;
      }
      return noContent({ "Set-Cookie": sessionCookie("", 0) });
    } catch {
      console.error("D35 admin session revocation failed.");
      return error(503, "Could not sign out. Please try again.");
    }
  }
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return error(415, "Send the request as JSON.");
  }
  const key = keyFor(env);
  if (!key || !env.ADMIN_EMAIL?.trim()) {
    console.error("D35 admin PIN configuration is missing.");
    return error(503, unavailable);
  }

  const data = await readJson(request, 1024);
  const email = typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return error(400, "Enter a valid email address.");
  const requesting = url.pathname === requestPath;
  if (!requesting && (typeof data.pin !== "string" || !/^\d{6}$/.test(data.pin))) {
    return error(400, "Enter the six-digit code.");
  }
  try {
    const { success } = await env.D35_RATE_LIMITER.limit({
      key: `d35-admin:${request.headers.get("CF-Connecting-IP") ?? "local"}`,
    });
    if (!success) return error(429, "Too many attempts. Try again in a minute.", { "Retry-After": "60" });

    if (!isAllowed(email, env)) return requesting ? noContent() : error(401, invalidPin);
    if (requesting) {
      const pin = generatePin();
      const digest = await digestPin(key, email, pin);
      const sql = surveyDatabase(env);
      const rows = await sql`
        INSERT INTO public.d35_admin_pins (email, pin_digest, expires_at)
        VALUES (${email}, ${digest}, now() + interval '10 minutes')
        ON CONFLICT (email) DO UPDATE
        SET pin_digest = EXCLUDED.pin_digest, expires_at = EXCLUDED.expires_at,
            requested_at = now(), attempts = 0, consumed = false
        WHERE d35_admin_pins.requested_at <= now() - interval '1 minute'
        RETURNING email
      `;
      if (rows.length) {
        const sent = await sendEmail(env, email, "D35 admin sign-in code",
          `Your D35 admin sign-in code is ${pin}.\n\nIt expires in 10 minutes and can only be used once. If you did not request this code, you can ignore this email.`);
        if (!sent) return error(503, "Could not send the sign-in code. Wait a minute and try again.");
      }
      return noContent();
    }

    const digest = await digestPin(key, email, data.pin);
    const sql = surveyDatabase(env);
    const [result] = await sql`
      UPDATE public.d35_admin_pins
      SET attempts = attempts + 1, consumed = (pin_digest = ${digest})
      WHERE email = ${email} AND expires_at > now() AND NOT consumed AND attempts < 5
      RETURNING consumed
    `;
    if (!result?.consumed) return error(401, invalidPin);
    const issuedAt = Math.floor(Date.now() / 1000);
    const session = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer("d35-admin")
      .setAudience(url.origin)
      .setSubject(email)
      .setJti(crypto.randomUUID())
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + sessionSeconds)
      .sign(key);
    return noContent({ "Set-Cookie": sessionCookie(session, sessionSeconds) });
  } catch {
    console.error("D35 admin PIN request failed.");
    return error(503, unavailable);
  }
}
