import { readFile } from "node:fs/promises";
import { surveyDatabase } from "../worker/d35Database.js";

try {
  const migration = await readFile(new URL("../migrations/001-d35-submissions.sql", import.meta.url), "utf8");
  await surveyDatabase(process.env).query(migration);
  console.log("D35 submissions table is ready.");
} catch (error) {
  const code = error?.code;
  console.error("Could not initialize the D35 submissions table.", /^[A-Z0-9]{5}$/.test(code) ? `Postgres code: ${code}.` : "Check the Neon connection settings.");
  process.exitCode = 1;
}
