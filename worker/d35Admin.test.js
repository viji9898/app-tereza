import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeJwt, SignJWT } from "jose";
import worker from "./d35.js";
import { neonRows, testDatabaseEndpoint, testDatabaseUrl } from "./testNeon.js";

const origin = "https://example.test";
const email = "admin@example.test";
const bindings = {
  ADMIN_EMAIL: ` ${email}, other@example.test `,
  ADMIN_AUTH_SECRET: "test-secret-not-a-production-credential",
  NEON_DATABASE_URL: testDatabaseUrl,
  SENDGRID_API_KEY: "test-key",
  SENDGRID_FROM_EMAIL: "sender@example.test",
  D35_RATE_LIMITER: { limit: async () => ({ success: true }) },
  ASSETS: { fetch: async () => new Response("Dashboard shell") },
};

function request(path, { body, cookie, from = origin, env = bindings } = {}) {
  return worker.fetch(new Request(`${origin}/admin${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(body === undefined ? {} : { Origin: from, "Content-Type": "application/json" }),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
}

function mockAdminServices(t) {
  const mail = [];
  const revoked = new Set();
  let issued;
  const calls = t.mock.method(globalThis, "fetch", async (url, options) => {
    const data = JSON.parse(options.body);
    if (String(url) === "https://api.sendgrid.com/v3/mail/send") {
      mail.push(data);
      return new Response(null, { status: 202 });
    }

    assert.equal(String(url), testDatabaseEndpoint);
    const { query, params } = data;
    if (query.includes("INSERT INTO public.d35_admin_pins")) {
      assert.match(query, /interval '10 minutes'/);
      assert.match(query, /requested_at <= now\(\) - interval '1 minute'/);
      if (issued) return neonRows();
      issued = { email: params[0], digest: params[1], attempts: 0, consumed: false };
      return neonRows([{ email: params[0] }]);
    }
    if (query.includes("UPDATE public.d35_admin_pins")) {
      assert.match(query, /expires_at > now\(\) AND NOT consumed AND attempts < 5/);
      if (!issued || issued.email !== params[1] || issued.consumed || issued.attempts >= 5) return neonRows();
      issued.attempts++;
      issued.consumed = params[0] === issued.digest;
      return neonRows([{ consumed: issued.consumed ? "t" : "f" }], { consumed: 16 });
    }
    if (query.includes("INSERT INTO public.d35_admin_revoked_sessions")) {
      const [pruneId, id] = params;
      assert.equal(pruneId, id);
      revoked.add(id);
      return neonRows();
    }
    if (query.includes("SELECT 1 FROM public.d35_admin_revoked_sessions")) {
      return revoked.has(params[0]) ? neonRows([{ revoked: "1" }]) : neonRows();
    }
    if (query.includes("GROUP BY GROUPING SETS")) {
      assert.equal(params[4], "[DEMO D35-25]");
      const demo = params[5] === "true";
      const count = demo ? "25" : "2";
      return neonRows([
        { field: null, choice: null, cohort: "all", count },
        { field: "q4-1", choice: "Very useful", cohort: "all", count: "1" },
        { field: "q4-1", choice: null, cohort: "all", count: "2" },
        { field: "q10", choice: "Session times", cohort: "didNotAttend", count: "1" },
        { field: "q10", choice: null, cohort: "didNotAttend", count: "1" },
      ], { count: 23 });
    }
    assert.match(query, /starts_with/);
    assert.equal(params[2], "[DEMO D35-25]");
    const before = params[0] === null ? 27 : Number(params[0]);
    const rows = Array.from({ length: Math.max(0, before - 1) }, (_, index) => ({
      id: String(before - index - 1),
      submitted_at: "2026-12-05 13:00:00+00",
      answers: JSON.stringify({ q1: ["No"] }),
      email_status: "accepted",
    }));
    return neonRows(rows, { submitted_at: 1184, answers: 3802 });
  });
  return { calls, mail, getIssued: () => issued };
}

test("serves the login shell but protects survey data, and rejects cross-origin requests", async (t) => {
  const { calls } = mockAdminServices(t);
  const shell = await request("");
  assert.equal(await shell.text(), "Dashboard shell");
  assert.equal(shell.headers.get("Cache-Control"), "private, no-store");
  assert.equal((await request("/api/submissions")).status, 401);
  assert.equal((await request("/api/insights?dataset=demo")).status, 401);
  assert.equal((await request("/api/submissions", { cookie: "__Host-d35-admin=not-a-session" })).status, 401);
  assert.equal((await request("/api/pin/request", { body: { email }, from: "https://other.example" })).status, 403);
  assert.equal((await request("/api/pin/request", { body: { email }, env: {
    ...bindings,
    D35_RATE_LIMITER: { limit: async () => ({ success: false }) },
  } })).status, 429);
  assert.equal(calls.mock.callCount(), 0);
});

test("emails only allowlisted addresses, consumes the code once, and authorizes private results", async (t) => {
  const { mail, calls, getIssued } = mockAdminServices(t);
  assert.equal((await request("/api/pin/request", { body: { email: "stranger@example.test" } })).status, 204);
  assert.equal(calls.mock.callCount(), 0);
  assert.equal((await request("/api/pin/request", { body: { email: ` ${email.toUpperCase()} ` } })).status, 204);
  assert.deepEqual(mail[0].personalizations, [{ to: [{ email }] }]);
  const pin = mail[0].content[0].value.match(/\b\d{6}\b/)[0];
  assert.match(getIssued().digest, /^[0-9a-f]{64}$/);
  assert.equal((await request("/api/pin/request", { body: { email } })).status, 204);
  assert.equal(mail.length, 1);
  const wrongPin = pin === "000000" ? "000001" : "000000";
  assert.equal((await request("/api/pin/verify", { body: { email, pin: wrongPin } })).status, 401);
  const verify = await request("/api/pin/verify", { body: { email, pin } });
  assert.equal(verify.status, 204);
  const setCookie = verify.headers.get("Set-Cookie");
  assert.match(setCookie, /HttpOnly; Secure; SameSite=Strict; Max-Age=604800$/);
  const cookie = setCookie.split(";")[0];
  const { exp, iat } = decodeJwt(cookie.slice("__Host-d35-admin=".length));
  assert.equal(exp - iat, 604800);
  assert.equal((await request("/api/pin/verify", { body: { email, pin } })).status, 401);
  assert.equal((await request("/api/submissions", { cookie, env: { ...bindings, ADMIN_EMAIL: "other@example.test" } })).status, 401);

  const first = await request("/api/submissions", { cookie });
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("Cache-Control"), "private, no-store");
  const data = await first.json();
  assert.equal(data.submissions.length, 25);
  assert.equal(data.nextCursor, "2");
  assert.deepEqual(data.submissions[0].answers, { q1: ["No"] });
  const finalPage = await (await request(`/api/submissions?before=${data.nextCursor}`, { cookie })).json();
  assert.deepEqual(finalPage.submissions.map(({ id }) => id), ["1"]);
  assert.equal(finalPage.nextCursor, null);
  const insights = await request("/api/insights", { cookie });
  assert.equal(insights.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(await insights.json(), {
    total: 2,
    fields: { "q4-1": { answered: 2, counts: { "Very useful": 1 } } },
    barriers: { didNotAttend: { answered: 1, counts: { "Session times": 1 } } },
  });
  assert.equal((await (await request("/api/insights?dataset=demo", { cookie })).json()).total, 25);
  assert.equal((await request("/api/insights?dataset=both", { cookie })).status, 400);
  const signOut = await request("/api/sign-out", { body: {}, cookie });
  assert.equal(signOut.status, 204);
  assert.match(signOut.headers.get("Set-Cookie"), /^__Host-d35-admin=; .*Max-Age=0$/);
  assert.equal((await request("/api/submissions", { cookie })).status, 401);
});

test("rejects a seven-day session at its expiration boundary", async (t) => {
  const { calls } = mockAdminServices(t);
  const expiration = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("d35-admin")
    .setAudience(origin)
    .setSubject(email)
    .setJti(crypto.randomUUID())
    .setIssuedAt(expiration - 604800)
    .setExpirationTime(expiration)
    .sign(new TextEncoder().encode(bindings.ADMIN_AUTH_SECRET));
  assert.equal((await request("/api/submissions", { cookie: `__Host-d35-admin=${token}` })).status, 401);
  assert.equal(calls.mock.callCount(), 0);
});

test("locks a code after five wrong guesses", async (t) => {
  const { mail, getIssued } = mockAdminServices(t);
  await request("/api/pin/request", { body: { email } });
  const pin = mail[0].content[0].value.match(/\b\d{6}\b/)[0];
  const wrongPin = pin === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i++) {
    assert.equal((await request("/api/pin/verify", { body: { email, pin: wrongPin } })).status, 401);
  }
  assert.equal(getIssued().attempts, 5);
  assert.equal((await request("/api/pin/verify", { body: { email, pin } })).status, 401);
});
