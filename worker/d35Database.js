import { neon } from "@neondatabase/serverless";

export function surveyDatabase(env) {
  if (!env.NEON_DATABASE_URL) throw new Error("Missing NEON_DATABASE_URL");
  return neon(env.NEON_DATABASE_URL, {
    fetchOptions: { signal: AbortSignal.timeout(8_000) },
  });
}
