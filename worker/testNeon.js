import assert from "node:assert/strict";

export const testDatabaseUrl = "postgres://test:test@db.example.test/db";
export const testDatabaseEndpoint = "https://api.example.test/sql";

export function neonRows(rows = [], types = {}) {
  const fields = Object.keys(rows[0] ?? {}).map((name) => ({ name, dataTypeID: types[name] ?? 25 }));
  return Response.json({
    fields,
    rows: rows.map((row) => Object.values(row)),
    rowCount: rows.length,
    command: "SELECT",
  });
}

export function mockServices(t, { mailStatus = 202, databaseFails = false } = {}) {
  const actions = [];
  const mail = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url) === testDatabaseEndpoint) {
      const { query, params } = JSON.parse(options.body);
      if (query.includes("INSERT INTO")) {
        actions.push(["insert", JSON.parse(params[0])]);
        if (databaseFails) throw new Error("Database unavailable");
        return neonRows([{ id: "17" }]);
      }
      assert.match(query, /UPDATE public\.d35_submissions/);
      actions.push(["update", ...params]);
      return neonRows();
    }

    actions.push(["email"]);
    mail.push([url, options]);
    return new Response(null, { status: mailStatus });
  });
  return { actions, mail };
}
