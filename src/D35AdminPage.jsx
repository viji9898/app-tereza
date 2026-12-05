import { useEffect, useState } from "react";
import { questions, rowId } from "./d35Survey.js";
import D35Insights from "./D35Insights.jsx";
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
  const [data, setData] = useState(null);
  const [view, setView] = useState("insights");
  const [dataset, setDataset] = useState("pilot");
  const [sessionConfirmed, setSessionConfirmed] = useState(false);
  const [cursors, setCursors] = useState([null]);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState("loading");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const cursor = cursors.at(-1);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ dataset });
    if (view === "responses" && cursor) params.set("before", cursor);
    const endpoint = `/admin/api/${view === "insights" ? "insights" : "submissions"}?${params}`;
    async function load() {
      try {
        const response = await fetch(endpoint, {
          signal: controller.signal,
          cache: "no-store",
          redirect: "manual",
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          setData(null);
          setSessionConfirmed(false);
          setState("signedOut");
          return;
        }
        if (!response.ok) throw new Error("Could not load submissions.");
        const result = await response.json();
        if (controller.signal.aborted) return;
        setData(result);
        setSessionConfirmed(true);
        setState("ready");
      } catch {
        if (!controller.signal.aborted) setState("error");
      }
    }
    void load();
    return () => controller.abort();
  }, [cursor, attempt, dataset, view]);

  function navigate(nextCursors) {
    setState("loading");
    setCursors(nextCursors);
  }

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      await postAdmin("sign-out");
      setData(null);
      setSessionConfirmed(false);
      setState("signedOut");
    } catch {
      setSignOutError("Couldn’t sign out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <main className="d35">
      <div className={`d35-inner${sessionConfirmed ? " d35-dashboard" : ""}`}>
        <header className="d35-header">
          <p className="d35-eyebrow">Admin · Birmingham &amp; Newcastle pilot</p>
          <h1>D35 survey submissions</h1>
        </header>
        {sessionConfirmed && (
          <>
            <div className="d35-dashboard-toolbar">
              <div className="d35-actions" role="group" aria-label="Dashboard view">
                {["insights", "responses"].map((item) => (
                  <button type="button" key={item} aria-pressed={view === item} disabled={signingOut} onClick={() => {
                    if (view === item) return;
                    setView(item);
                    navigate([null]);
                  }}>{item === "insights" ? "Insights" : "Responses"}</button>
                ))}
              </div>
              <div className="d35-actions">
                <label>
                  Dataset
                  <select value={dataset} disabled={signingOut} onChange={(event) => {
                    setDataset(event.target.value);
                    navigate([null]);
                  }}>
                    <option value="pilot">Real pilot feedback</option>
                    <option value="demo">Demo responses only</option>
                  </select>
                </label>
                <button type="button" onClick={signOut} disabled={signingOut || state === "loading"}>Sign out</button>
              </div>
            </div>
            {dataset === "demo" && <p className="d35-demo-notice"><strong>Demo preview.</strong> These sample responses are not pilot findings.</p>}
            {signOutError && <p className="d35-error" role="alert">{signOutError}</p>}
          </>
        )}
        {state === "loading" && <p role="status">Loading {view}…</p>}
        {state === "signedOut" && <AdminSignIn onSignedIn={() => {
          setState("loading");
          setCursors([null]);
          setDataset("pilot");
          setView("insights");
          setAttempt((value) => value + 1);
        }} />}
        {state === "error" && (
          <div className="d35-actions">
            <p role="alert">Couldn’t load {view}.</p>
            <button type="button" onClick={() => { setState("loading"); setAttempt(attempt + 1); }}>Retry</button>
          </div>
        )}
        {state === "ready" && view === "insights" && <D35Insights key={dataset} data={data} />}
        {state === "ready" && view === "responses" && (
          <>
            <p>Expand a submission to read the answers. Most recent submissions appear first.</p>
            <div className="d35-questions">
              {data.submissions.length
                ? data.submissions.map((submission) => <Submission key={submission.id} submission={submission} />)
                : <p>No submissions in this dataset yet.</p>}
            </div>
            {(cursor || data.nextCursor) && (
              <nav className="d35-actions d35-admin-pagination" aria-label="Submission pages">
                {cursor && <button type="button" onClick={() => navigate(cursors.slice(0, -1))}>Newer</button>}
                {data.nextCursor && <button type="button" onClick={() => navigate([...cursors, data.nextCursor])}>Older</button>}
              </nav>
            )}
          </>
        )}
      </div>
    </main>
  );
}
