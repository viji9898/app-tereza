import { createRemoteJWKSet, jwtVerify } from "jose";
import { surveyDatabase } from "./d35Database.js";

const pageSize = 25;
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
let remoteKeys;

async function authorized(request, env) {
  const issuer = env.CF_ACCESS_TEAM_URL?.replace(/\/$/, "");
  const audience = env.CF_ACCESS_AUD;
  if (!issuer || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) || !audience) {
    return false;
  }
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return false;
  if (remoteKeys?.issuer !== issuer) {
    remoteKeys = { issuer, keys: createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer)) };
  }
  try {
    await jwtVerify(token, remoteKeys.keys, {
      algorithms: ["RS256"],
      issuer,
      audience,
      requiredClaims: ["exp", "sub"],
    });
    return true;
  } catch {
    return false;
  }
}

export async function serveAdmin(request, env, url) {
  const isApi = url.pathname === "/admin/api/submissions";
  if (!(await authorized(request, env))) {
    const message = "Access denied. Open /admin on the site protected by Cloudflare Access.";
    return isApi
      ? Response.json({ error: message }, { status: 403, headers })
      : new Response(message, { status: 403, headers });
  }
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

  const before = url.searchParams.get("before");
  if (before !== null && (!/^[1-9]\d{0,18}$/.test(before) || BigInt(before) > 9223372036854775807n)) {
    return Response.json({ error: "Invalid page cursor." }, { status: 400, headers });
  }

  try {
    const sql = surveyDatabase(env);
    const rows = await sql`
      SELECT id::text AS id, submitted_at, answers, email_status
      FROM public.d35_submissions
      WHERE ${before}::bigint IS NULL OR d35_submissions.id < ${before}::bigint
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
