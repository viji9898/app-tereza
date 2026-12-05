import { useEffect, useState } from "react";
import { questions, rowId } from "./d35Survey.js";
import "./D35SurveyPage.css";

const emailStatuses = {
  accepted: "Accepted by SendGrid",
  failed: "Email could not be sent",
  pending: "Email status not confirmed",
};
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

function Submission({ submission }) {
  const { id, submitted_at: timestamp, answers, email_status: emailStatus } = submission;
  return (
    <details className="d35-question">
      <summary>
        <strong>Submission #{id}</strong> · <time dateTime={timestamp}>{dateFormat.format(new Date(timestamp))}</time>
        {" · "}{emailStatuses[emailStatus]}
      </summary>
      {Object.keys(answers).length === 0 ? <p>No questions were answered.</p> : (
        <dl className="d35-admin-answers">
          {questions.map((question) => {
            const { id: field, number, title, other, rows } = question;
            const values = rows
              ? rows.flatMap((row, index) => answers[rowId(question, index)]?.map((value) => `${row}: ${value}`) ?? [])
              : answers[field]?.map((value) => value === other
                ? (answers[`${field}-other`]?.[0] ? `Other: ${answers[`${field}-other`][0]}` : "Other (not specified)")
                : value);
            return values?.length ? (
              <div key={field}>
                <dt>{number}. {title}</dt>
                {values.map((value, index) => <dd key={index}>{value}</dd>)}
              </div>
            ) : null;
          })}
        </dl>
      )}
    </details>
  );
}

export default function D35AdminPage() {
  const [page, setPage] = useState({ submissions: [], nextCursor: null });
  const [cursors, setCursors] = useState([null]);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState("loading");
  const cursor = cursors.at(-1);

  useEffect(() => {
    const controller = new AbortController();
    const endpoint = cursor ? `/admin/api/submissions?before=${encodeURIComponent(cursor)}` : "/admin/api/submissions";
    async function load() {
      try {
        const response = await fetch(endpoint, {
          signal: controller.signal,
          cache: "no-store",
          redirect: "manual",
        });
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403 || response.type === "opaqueredirect") {
          setState("denied");
          return;
        }
        if (!response.ok) throw new Error("Could not load submissions.");
        const data = await response.json();
        if (controller.signal.aborted) return;
        setPage(data);
        setState("ready");
      } catch {
        if (!controller.signal.aborted) setState("error");
      }
    }
    void load();
    return () => controller.abort();
  }, [cursor, attempt]);

  function navigate(nextCursors) {
    setState("loading");
    setCursors(nextCursors);
  }

  return (
    <main className="d35">
      <div className="d35-inner">
        <header className="d35-header">
          <p className="d35-eyebrow">Admin · Birmingham &amp; Newcastle pilot</p>
          <h1>D35 survey submissions</h1>
          <p>Expand a submission to read the answers. Most recent submissions appear first.</p>
        </header>
        {state === "loading" && <p role="status">Loading submissions…</p>}
        {state === "denied" && <p role="alert">Access denied. <a href="/admin">Sign in again</a> with an account approved for Cloudflare Access.</p>}
        {state === "error" && (
          <div className="d35-actions">
            <p role="alert">Couldn’t load submissions.</p>
            <button type="button" onClick={() => { setState("loading"); setAttempt(attempt + 1); }}>Retry</button>
          </div>
        )}
        {state === "ready" && (
          <>
            <div className="d35-questions">
              {page.submissions.length
                ? page.submissions.map((submission) => <Submission key={submission.id} submission={submission} />)
                : <p>No submissions found.</p>}
            </div>
            {(cursor || page.nextCursor) && (
              <nav className="d35-actions d35-admin-pagination" aria-label="Submission pages">
                {cursor && <button type="button" onClick={() => navigate(cursors.slice(0, -1))}>Newer</button>}
                {page.nextCursor && <button type="button" onClick={() => navigate([...cursors, page.nextCursor])}>Older</button>}
              </nav>
            )}
          </>
        )}
      </div>
    </main>
  );
}
