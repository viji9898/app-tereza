import { randomBytes } from "node:crypto";
import { appendFile, readFile } from "node:fs/promises";

const file = new URL("../.env", import.meta.url);
const env = await readFile(file, "utf8");
if (/^\s*(?:export\s+)?ADMIN_AUTH_SECRET\s*=/m.test(env)) {
  console.log("ADMIN_AUTH_SECRET is already declared; no changes made.");
} else {
  const secret = randomBytes(32).toString("hex");
  await appendFile(file, `\nADMIN_AUTH_SECRET=${secret}\n`);
  console.log("Created a local admin signing secret without printing its value.");
}
