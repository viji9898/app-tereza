import { useEffect, useRef, useState } from "react";
import { questions, rowId, surveyEndpoint, surveyTitle, textLimit } from "./d35Survey.js";
import "./D35SurveyPage.css";

function ChoiceSelect({ id, options, describedBy }) {
  return (
    <select id={id} name={id} defaultValue="" aria-describedby={describedBy}>
      <option value="">Select an answer</option>
      {options.map((option) => <option key={option}>{option}</option>)}
    </select>
  );
}

function MultipleChoice({ question }) {
  const { id, options, max, other, exclusive } = question;
  const [selected, setSelected] = useState([]);
  const full = max !== undefined && selected.length >= max;

  function toggle(option, checked) {
    setSelected((previous) => {
      if (!checked) return previous.filter((value) => value !== option);
      if (option === exclusive) return [option];
      if (max !== undefined && previous.length >= max) return previous;
      return [...previous.filter((value) => value !== exclusive), option];
    });
  }

  return (
    <>
      <div className="d35-options">
        {options.map((option) => (
          <label key={option} className="d35-option">
            <input
              type="checkbox"
              name={id}
              value={option}
              checked={selected.includes(option)}
              disabled={full && !selected.includes(option)}
              onChange={(event) => toggle(option, event.target.checked)}
            />
            <span>{option}</span>
          </label>
        ))}
      </div>
      {max !== undefined && (
        <p className="d35-hint d35-count" role="status">{selected.length} of {max} selected</p>
      )}
      {other && selected.includes(other) && (
        <div className="d35-field d35-other">
          <label htmlFor={`${id}-other`}>Please specify (optional)</label>
          <input type="text" id={`${id}-other`} name={`${id}-other`} maxLength={textLimit} />
        </div>
      )}
    </>
  );
}

function Question({ question }) {
  const { id, number, title, hint, rows, options, multiple } = question;
  const heading = <><span className="d35-number">{number}.</span> {title}</>;
  const hintId = `${id}-hint`;

  if (!rows && !multiple) {
    return (
      <div className="d35-question">
        <label className="d35-question-title" htmlFor={id}>{heading}</label>
        <p className="d35-hint" id={hintId}>{hint}</p>
        {options ? (
          <ChoiceSelect id={id} options={options} describedBy={hintId} />
        ) : (
          <textarea id={id} name={id} rows={4} maxLength={textLimit} aria-describedby={hintId} />
        )}
      </div>
    );
  }

  return (
    <fieldset className="d35-question" aria-describedby={hintId}>
      <legend className="d35-question-title">{heading}</legend>
      <p className="d35-hint" id={hintId}>{hint}</p>
      {rows ? (
        <div className="d35-rows">
          {rows.map((row, index) => {
            const fieldId = rowId(question, index);
            return (
              <div className="d35-field" key={fieldId}>
                <label htmlFor={fieldId}>{row}</label>
                <ChoiceSelect id={fieldId} options={options} />
              </div>
            );
          })}
        </div>
      ) : <MultipleChoice question={question} />}
    </fieldset>
  );
}

export default function D35SurveyPage() {
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const thanksHeading = useRef(null);
  const submitting = useRef(false);

  useEffect(() => {
    if (status === "sent") thanksHeading.current?.focus();
  }, [status]);

  async function submitSurvey(event) {
    event.preventDefault();
    if (submitting.current) return;

    const answers = Object.create(null);
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (value.trim()) (answers[name] ??= []).push(value);
    }

    submitting.current = true;
    setStatus("sending");
    setError("");

    try {
      const response = await fetch(surveyEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(answers),
      });
      if (response.status === 204) {
        setStatus("sent");
      } else {
        setError(response.status === 429
          ? "Too many submissions. Please wait a minute and try again."
          : "We couldn’t submit your feedback. Your answers are still here; please try again.");
        setStatus("idle");
      }
    } catch {
      setError("We couldn’t connect. Check your connection and try again. Your answers are still here.");
      setStatus("idle");
    } finally {
      submitting.current = false;
    }
  }

  return (
    <main className="d35">
      <div className="d35-inner">
        <header className="d35-header">
          <p className="d35-eyebrow">Birmingham &amp; Newcastle pilot</p>
          <h1>{surveyTitle}</h1>
          {status !== "sent" && (
            <div className="d35-intro">
              <p>Thank you for taking a few minutes to share your experience of the Birmingham and Newcastle pilot.</p>
              <p>We’d love to know what was useful, what could be improved, and what support you’d like going forward. Feedback is welcome whether you attended one session, several, or none.</p>
              <p><strong>All questions are optional.</strong></p>
            </div>
          )}
        </header>

        {status === "sent" ? (
          <section className="d35-thanks" aria-labelledby="d35-thanks-title">
            <h2 id="d35-thanks-title" ref={thanksHeading} tabIndex={-1}>Thanks so much for sharing your feedback.</h2>
            <p>Your responses will help shape what support we offer next and how it fits into your life on tour.</p>
          </section>
        ) : (
          <form onSubmit={submitSurvey} aria-busy={status === "sending"}>
            <fieldset className="d35-questions" disabled={status === "sending"} aria-label="Survey questions">
              {questions.map((question) => <Question key={question.id} question={question} />)}
            </fieldset>
            <div className="d35-actions">
              {error && <p className="d35-error" role="alert">{error}</p>}
              <button type="submit" disabled={status === "sending"}>
                {status === "sending" ? "Submitting…" : "Submit feedback"}
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
