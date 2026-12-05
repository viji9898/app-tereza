import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "./d35.js";
import { questions, rowId } from "../src/d35Survey.js";
import { mockServices, testDatabaseUrl } from "./testNeon.js";

const origin = "https://example.test";
const env = {
  NEON_DATABASE_URL: testDatabaseUrl,
  SENDGRID_API_KEY: "test-key",
  SENDGRID_FROM_EMAIL: "sender@example.test",
  D35_RATE_LIMITER: { limit: async () => ({ success: true }) },
};

function submit(answers, options = {}, bindings = env) {
  return worker.fetch(new Request(`${origin}/api/d35`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(answers),
    ...options,
  }), bindings);
}

test("sends answers for all 14 questions to the fixed recipient and subject", async (t) => {
  const { actions, mail } = mockServices(t);
  const answers = {};
  for (const question of questions) {
    if (question.rows) {
      for (const [index] of question.rows.entries()) {
        answers[rowId(question, index)] = [question.options[0]];
      }
    } else {
      answers[question.id] = [question.options?.[0] ?? "Written feedback"];
    }
  }
  answers.q2.push("Performance Breath");
  answers.q10.push("Other — please specify:");
  answers["q10-other"] = [" Transport "];

  const response = await submit(answers);
  assert.equal(response.status, 204);
  assert.deepEqual(actions, [
    ["insert", { ...answers, "q10-other": ["Transport"] }],
    ["email"],
    ["update", "accepted", "17"],
  ]);
  assert.equal(mail.length, 1);
  const [url, options] = mail[0];
  assert.equal(url, "https://api.sendgrid.com/v3/mail/send");
  assert.equal(options.headers.Authorization, "Bearer test-key");
  const message = JSON.parse(options.body);
  assert.deepEqual(message.personalizations, [{ to: [{ email: "hello@terezadossantos.com" }] }]);
  assert.equal(message.subject, "d35 Submission");
  assert.deepEqual(message.from, { email: "sender@example.test", name: "D35 Survey" });
  const [{ type, value }] = message.content;
  assert.equal(type, "text/plain");
  for (const { number, title } of questions) assert.ok(value.includes(`${number}. ${title}\n`));
  assert.match(value, /Breath Lab\nPerformance Breath/);
  assert.match(value, /Yoga: Not at all useful/);
  assert.match(value, /Other: Transport/);
});

test("accepts a submission with every question skipped", async (t) => {
  const { actions, mail } = mockServices(t);
  assert.equal((await submit({})).status, 204);
  assert.deepEqual(actions[0], ["insert", {}]);
  assert.match(JSON.parse(mail[0][1].body).content[0].value, /No questions were answered/);
});

test("rejects invalid answers, conflicts, and oversized requests without sending mail", async (t) => {
  const mailSend = t.mock.method(globalThis, "fetch");
  const invalidAnswers = [
    { q1: ["No", "Yes, both"] },
    { "q4-1": ["Agree"] },
    { q10: ["Nothing made it difficult", "Session times"] },
    { "q10-other": ["Not selected"] },
    { q13: questions[12].options.slice(0, 4) },
    { q14: ["x".repeat(2001)] },
    { unexpected: ["Value"] },
  ];
  for (const answers of invalidAnswers) assert.equal((await submit(answers)).status, 400);
  assert.equal((await submit({}, { body: "{" })).status, 400);
  assert.equal((await submit({ q14: ["x".repeat(100_000)] })).status, 400);
  assert.equal((await submit({}, { headers: { "Content-Type": "application/json", "Content-Length": "100000" } })).status, 413);
  assert.equal((await submit({}, { headers: { Origin: "https://other.example" } })).status, 403);
  assert.equal(mailSend.mock.callCount(), 0);
});

test("rate limits before saving and keeps the response when SendGrid rejects it", async (t) => {
  const { actions } = mockServices(t, { mailStatus: 401 });
  t.mock.method(console, "error", () => {});
  const limited = await submit({}, {}, {
    ...env,
    D35_RATE_LIMITER: { limit: async () => ({ success: false }) },
  });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Retry-After"), "60");
  assert.deepEqual(actions, []);
  assert.equal((await submit({})).status, 204);
  assert.deepEqual(actions, [["insert", {}], ["email"], ["update", "failed", "17"]]);
});

test("does not claim success or send email when Neon cannot save the response", async (t) => {
  const { actions } = mockServices(t, { databaseFails: true });
  t.mock.method(console, "error", () => {});
  assert.equal((await submit({})).status, 503);
  assert.deepEqual(actions, [["insert", {}]]);
});

test("rejects GET on the endpoint and delegates existing site routes to assets", async () => {
  const asset = new Response("existing page");
  const bindings = { ASSETS: { fetch: () => asset } };
  assert.equal(await worker.fetch(new Request(`${origin}/corporate`), bindings), asset);
  const response = await worker.fetch(new Request(`${origin}/api/d35`), bindings);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "POST");
});
