import { readFile } from "node:fs/promises";
import { surveyDatabase } from "../worker/d35Database.js";

try {
  for (const name of [
    "001-d35-submissions.sql",
    "002-d35-admin-pins.sql",
    "003-d35-admin-revoked-sessions.sql",
  ]) {
    const migration = await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8");
    await surveyDatabase(process.env).query(migration);
  }
  console.log("D35 submission, admin PIN, and session revocation tables are ready.");
} catch (error) {
  const code = error?.code;
  console.error("Could not initialize the D35 tables.", /^[A-Z0-9]{5}$/.test(code) ? `Postgres code: ${code}.` : "Check the Neon connection settings.");
  process.exitCode = 1;
}
