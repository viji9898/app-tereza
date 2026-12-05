import { questions, rowId } from "../src/d35Survey.js";

export const demoMarker = "[DEMO D35-25]";

const fields = Object.fromEntries(questions
  .filter(({ number }) => [1, 4, 5, 10, 13].includes(number))
  .flatMap((question) => question.rows
    ? question.rows.map((_, index) => [rowId(question, index), question.options])
    : [[question.id, question.options]]));
const [groups, individual, both, no] = questions[0].options;

export async function loadInsights(sql, demo) {
  const rows = await sql`
    WITH responses AS (
      SELECT id, answers, CASE
        WHEN answers->'q1'->>0 IN (${groups}, ${individual}, ${both}) THEN 'attended'
        WHEN answers->'q1'->>0 = ${no} THEN 'didNotAttend'
        ELSE 'unknown'
      END AS cohort
      FROM public.d35_submissions
      WHERE starts_with(COALESCE(answers->'q14'->>0, ''), ${demoMarker}) = ${demo}
    ), choices AS (
      SELECT DISTINCT r.id, f.field, picked.choice, groups.cohort
      FROM responses r
      CROSS JOIN jsonb_each(${JSON.stringify(fields)}::jsonb) AS f(field, options)
      CROSS JOIN LATERAL jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(r.answers->f.field) = 'array' THEN r.answers->f.field ELSE '[]'::jsonb END
      ) AS picked(choice)
      CROSS JOIN LATERAL (
        SELECT 'all' AS cohort
        UNION ALL SELECT r.cohort WHERE f.field = 'q10'
      ) AS groups
      WHERE f.options ? picked.choice
    )
    SELECT NULL::text AS field, NULL::text AS choice, 'all' AS cohort, count(*)::int AS count
    FROM responses
    UNION ALL
    SELECT field, choice, cohort, count(DISTINCT id)::int AS count
    FROM choices
    GROUP BY GROUPING SETS ((field, cohort), (field, choice, cohort))
  `;
  const result = { total: 0, fields: {}, barriers: {} };
  for (const { field, choice, cohort, count } of rows) {
    if (field === null) {
      result.total = count;
      continue;
    }
    const table = cohort === "all" ? result.fields : result.barriers;
    const key = cohort === "all" ? field : cohort;
    const entry = table[key] ??= { answered: 0, counts: {} };
    if (choice === null) entry.answered = count;
    else entry.counts[choice] = count;
  }
  return result;
}
