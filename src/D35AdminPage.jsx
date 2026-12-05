import { useEffect, useState } from "react";
import { questions, rowId } from "./d35Survey.js";
import "./D35SurveyPage.css";

const emailStatuses = {
  accepted: "Accepted by SendGrid",
  failed: "Email could not be sent",
  pending: "Email status not confirmed",
};
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

async function postAdmin(path, body = {}) {
  const response = await fetch(`/admin/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
  });
  if (response.status !== 204) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error ?? "The request failed. Please try again.");
  }
}

function AdminSignIn({ onSignedIn }) {
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const [requested, setRequested] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      if (requested) {
        await postAdmin("pin/verify", { email, pin });
        onSignedIn();
      } else {
        await postAdmin("pin/request", { email });
        setRequested(true);
      }
    } catch (failure) {
      setError(failure instanceof TypeError ? "Couldn’t connect. Please try again." : failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="d35-question" onSubmit={submit}>
      <label className="d35-question-title" htmlFor={requested ? "admin-pin" : "admin-email"}>
        {requested ? "Six-digit sign-in code" : "Admin email address"}
      </label>
      {requested ? (
        <>
          <p className="d35-hint" id="admin-pin-help">
            If the email address is approved, we’ll send a code. It expires in 10 minutes.
          </p>
          <input id="admin-pin" type="text" inputMode="numeric" autoComplete="one-time-code"
            pattern="[0-9]{6}" maxLength={6} required value={pin} onChange={(event) => setPin(event.target.value)}
            aria-describedby="admin-pin-help" autoFocus />
        </>
      ) : (
        <input id="admin-email" type="email" autoComplete="email" maxLength={254} required
          value={email} onChange={(event) => setEmail(event.target.value)} />
      )}
      {error && <p className="d35-error" role="alert">{error}</p>}
      <div className="d35-actions d35-admin-pagination">
        <button type="submit" disabled={pending}>{pending ? "Please wait…" : requested ? "Sign in" : "Email me a code"}</button>
        {requested && <button type="button" disabled={pending} onClick={() => {
          setPin("");
          setError("");
          setRequested(false);
        }}>Change email or request a new code</button>}
      </div>
    </form>
  );
}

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
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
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
        if (response.status === 401) {
          setPage({ submissions: [], nextCursor: null });
          setState("signedOut");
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

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      await postAdmin("sign-out");
      setPage({ submissions: [], nextCursor: null });
      setState("signedOut");
    } catch {
      setSignOutError("Couldn’t sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <main className="d35">
      <div className="d35-inner">
        <header className="d35-header">
          <p className="d35-eyebrow">Admin · Birmingham &amp; Newcastle pilot</p>
          <h1>D35 survey submissions</h1>
          {state === "ready" && <p>Expand a submission to read the answers. Most recent submissions appear first.</p>}
        </header>
        {state === "loading" && <p role="status">Loading submissions…</p>}
        {state === "signedOut" && <AdminSignIn onSignedIn={() => {
          setState("loading");
          setCursors([null]);
          setAttempt((value) => value + 1);
        }} />}
        {state === "error" && (
          <div className="d35-actions">
            <p role="alert">Couldn’t load submissions.</p>
            <button type="button" onClick={() => { setState("loading"); setAttempt(attempt + 1); }}>Retry</button>
          </div>
        )}
        {state === "ready" && (
          <>
            <div className="d35-actions d35-admin-session">
              <button type="button" onClick={signOut} disabled={signingOut}>Sign out</button>
              {signOutError && <p className="d35-error" role="alert">{signOutError}</p>}
            </div>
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
