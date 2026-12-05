import assert from "node:assert/strict";
import { test } from "node:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import worker from "./d35.js";
import { neonRows, testDatabaseEndpoint, testDatabaseUrl } from "./testNeon.js";

const issuer = "https://example-team.cloudflareaccess.com";
const audience = "test-audience";
const origin = "https://example.test";
const bindings = {
  CF_ACCESS_TEAM_URL: issuer,
  CF_ACCESS_AUD: audience,
  NEON_DATABASE_URL: testDatabaseUrl,
  ASSETS: { fetch: async (request) => {
    assert.equal(new URL(request.url).pathname, "/");
    return new Response("Dashboard shell");
  } },
};

function request(path, token, env = bindings) {
  return worker.fetch(new Request(`${origin}${path}`, {
    headers: token ? { "Cf-Access-Jwt-Assertion": token } : undefined,
  }), env);
}

test("requires a configured, valid Access token on both the admin page and API", async (t) => {
  const calls = t.mock.method(globalThis, "fetch");
  for (const path of ["/admin", "/admin/", "/admin/api/submissions"]) {
    assert.equal((await request(path)).status, 403);
    assert.equal((await request(path, "not-a-token")).status, 403);
    assert.equal((await request(path, "not-a-token", {})).status, 403);
  }
  assert.equal(calls.mock.callCount(), 0);
});

test("checks Access issuer, audience and expiry, then returns private paginated answers", async (t) => {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const key = { ...await exportJWK(publicKey), kid: "local-test", alg: "RS256" };
  const token = (aud = audience, iss = issuer, expiry = "1h") => new SignJWT({})
    .setProtectedHeader({ kid: key.kid, alg: "RS256" })
    .setIssuer(iss)
    .setAudience(aud)
    .setSubject("test-user")
    .setExpirationTime(expiry)
    .sign(privateKey);

  const queries = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url) === `${issuer}/cdn-cgi/access/certs`) return Response.json({ keys: [key] });
    assert.equal(String(url), testDatabaseEndpoint);
    const query = JSON.parse(options.body);
    queries.push(query);
    const before = query.params[0] === null ? 27 : Number(query.params[0]);
    const rows = Array.from({ length: Math.max(0, before - 1) }, (_, index) => ({
      id: String(before - index - 1),
      submitted_at: "2026-12-05 13:00:00+00",
      answers: JSON.stringify({ q1: ["No"] }),
      email_status: "accepted",
    }));
    return neonRows(rows, { submitted_at: 1184, answers: 3802 });
  });

  const api = "/admin/api/submissions";
  assert.equal((await request(api, await token("wrong-audience"))).status, 403);
  assert.equal((await request(api, await token(audience, "https://wrong.example"))).status, 403);
  assert.equal((await request(api, await token(audience, issuer, 100))).status, 403);
  assert.equal(queries.length, 0);

  const signed = await token();
  const shell = await request("/admin", signed);
  assert.equal(await shell.text(), "Dashboard shell");
  assert.equal(shell.headers.get("Cache-Control"), "private, no-store");
  assert.equal((await request(`${api}?before=9223372036854775808`, signed)).status, 400);
  assert.equal((await request(`${api}?before=invalid`, signed)).status, 400);
  const first = await request(api, signed);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("Cache-Control"), "private, no-store");
  const data = await first.json();
  assert.equal(data.submissions.length, 25);
  assert.equal(data.nextCursor, "2");
  assert.deepEqual(data.submissions[0].answers, { q1: ["No"] });
  assert.equal(data.submissions[0].email_status, "accepted");
  const finalPage = await (await request(`${api}?before=${data.nextCursor}`, signed)).json();
  assert.deepEqual(finalPage.submissions.map(({ id }) => id), ["1"]);
  assert.equal(finalPage.nextCursor, null);
});
