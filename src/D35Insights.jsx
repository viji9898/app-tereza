import { useState } from "react";
import { questions, rowId } from "./d35Survey.js";
import "./D35Insights.css";

const empty = { answered: 0, counts: {} };
const cohorts = [
  ["all", "Everyone"],
  ["attended", "Attended"],
  ["didNotAttend", "Did not attend"],
  ["unknown", "Participation unknown"],
];
const usefulnessLabels = ["Not at all useful", "Slightly useful", "Moderately useful", "Very useful", "Extremely useful"];
const changeLabels = ["A little worse", "No difference", "A little better", "Much better"];
const percentage = (count, denominator) => denominator ? Math.round(count / denominator * 100) : 0;

function getMatrix(fields, number, total) {
  const question = questions[number - 1];
  const ratings = number === 4 ? usefulnessLabels : changeLabels;
  const excludedLabel = question.options.at(-1);
  return question.rows.map((label, index) => {
    const { answered, counts } = fields[rowId(question, index)] ?? empty;
    const excluded = counts[excludedLabel] ?? 0;
    const values = ratings.map((rating, color) => ({ rating, color, count: counts[rating] ?? 0 }));
    return { label, values, denominator: answered - excluded, excluded, skipped: total - answered };
  });
}

function ranked(data, options) {
  return options.map((label) => ({ label, count: data.counts[label] ?? 0 }))
    .sort((a, b) => b.count - a.count);
}

function MatrixChart({ title, intro, rows, positiveLabel, excludedLabel, labels }) {
  return (
    <section className="d35-question d35-chart">
      <h2>{title}</h2>
      <p className="d35-hint">{intro}</p>
      <ul className="d35-chart-legend">
        {labels.map((label, index) => (
          <li key={label}><span className={`d35-segment-${index}`} aria-hidden="true" />{label}</li>
        ))}
      </ul>
      {rows.map(({ label, values, denominator, excluded, skipped }) => {
        const positive = values.slice(-2).reduce((sum, { count }) => sum + count, 0);
        return (
          <div className="d35-chart-row" key={label}>
            <h3>{label}</h3>
            <p>{denominator ? <><strong>{positive} of {denominator}</strong> {positiveLabel}</> : "No rated responses"}</p>
            {denominator > 0 && (
              <>
                <div className="d35-chart-track" aria-hidden="true">
                  {values.filter(({ count }) => count).map(({ rating, count, color }) => (
                    <span key={rating} className={`d35-segment-${color}`} style={{ flexGrow: count }} />
                  ))}
                </div>
                <p className="d35-chart-note">
                  {values.filter(({ count }) => count).map(({ rating, count }) => `${rating}: ${count}`).join(" · ")}
                </p>
              </>
            )}
            {(excluded > 0 || skipped > 0) && (
              <p className="d35-chart-note">{excluded} {excludedLabel} · {skipped} skipped</p>
            )}
          </div>
        );
      })}
    </section>
  );
}

function RankedChart({ title, options, data, children }) {
  return (
    <section className="d35-question d35-chart">
      <h2>{title}</h2>
      {children}
      <p className="d35-hint">Multiple selections allowed. Percentages can add up to more than 100%.</p>
      {data.answered === 0 ? <p>No one answered this question in this group.</p> : (
        ranked(data, options).map(({ label, count }) => (
          <div className="d35-chart-row" key={label}>
            <h3>{label}</h3>
            <p><strong>{count} of {data.answered}</strong> respondents ({percentage(count, data.answered)}%)</p>
            <div className="d35-chart-track" aria-hidden="true">
              <span className="d35-segment-4" style={{ width: `${count / data.answered * 100}%` }} />
            </div>
          </div>
        ))
      )}
    </section>
  );
}

function topSignal(data, options) {
  const choices = ranked(data, options);
  const count = choices[0]?.count ?? 0;
  if (!count) return null;
  return { count, labels: choices.filter((choice) => choice.count === count).map(({ label }) => label) };
}

function NextSteps({ usefulness, barriers, nonAttendeeBarriers, topics }) {
  const keep = usefulness.filter(({ denominator }) => denominator >= 3)
    .map(({ label, denominator, values }) => ({
      label, denominator, count: values[3].count + values[4].count,
    }))
    .filter(({ count, denominator }) => count * 2 > denominator)
    .sort((a, b) => b.count / b.denominator - a.count / a.denominator || b.count - a.count)[0];
  const barrierOptions = questions[9].options.filter((option) => option !== questions[9].exclusive);
  const nonAttendeeSignal = topSignal(nonAttendeeBarriers, barrierOptions);
  const changeData = nonAttendeeSignal ? nonAttendeeBarriers : barriers;
  const change = nonAttendeeSignal ?? topSignal(changeData, barrierOptions);
  const add = topSignal(topics, questions[12].options);
  return (
    <section className="d35-question d35-chart d35-next-steps">
      <h2>Keep / Change / Add</h2>
      <p className="d35-hint">Starting points based on the survey selections. Review written feedback before acting.</p>
      <dl>
        <div><dt>Keep</dt><dd>{keep
          ? `Consider keeping ${keep.label}: ${keep.count} of ${keep.denominator} rated it very or extremely useful.`
          : "No session has both three ratings and a majority of very or extremely useful ratings yet."}</dd></div>
        <div><dt>Change</dt><dd>{change
          ? `Start by reviewing ${change.labels.join(" / ")} (${change.count} of ${changeData.answered}${nonAttendeeSignal ? " non-attendees who answered" : " respondents who answered"} per listed option).`
          : "No barriers have been selected yet."}</dd></div>
        <div><dt>Add</dt><dd>{add
          ? `Explore ${add.labels.join(" / ")} (${add.count} of ${topics.answered} who answered per listed option).`
          : "No future topics have been selected yet."}</dd></div>
      </dl>
    </section>
  );
}

export default function D35Insights({ data }) {
  const [cohort, setCohort] = useState("all");
  const { fields, barriers, total } = data;
  if (!total) return <p className="d35-question">No submissions in this dataset yet.</p>;
  const participation = fields.q1 ?? empty;
  const attended = questions[0].options.slice(0, 3).reduce((sum, label) => sum + (participation.counts[label] ?? 0), 0);
  const didNotAttend = participation.counts[questions[0].options.at(-1)] ?? 0;
  const cohortCount = { all: total, attended, didNotAttend, unknown: total - participation.answered };
  const allBarriers = fields.q10 ?? empty;
  const barrierData = cohort === "all" ? allBarriers : (barriers[cohort] ?? empty);
  const usefulness = getMatrix(fields, 4, total);
  const topics = fields.q13 ?? empty;
  return (
    <div className="d35-insights">
      <div className="d35-question d35-insights-overview">
        <p><strong>{total}</strong> submissions · {attended} attended · {didNotAttend} did not attend · {cohortCount.unknown} skipped participation</p>
        <p className="d35-hint">These are self-reported responses, not a measure of causal impact. Small counts can be misleading.</p>
      </div>
      <NextSteps usefulness={usefulness} barriers={allBarriers} nonAttendeeBarriers={barriers.didNotAttend ?? empty} topics={topics} />
      <div className="d35-insight-grid">
        <MatrixChart title="Session usefulness" intro="Of those who rated each session. Non-ratings and skips are shown separately."
          rows={usefulness} positiveLabel="rated very or extremely useful"
          excludedLabel="did not attend or couldn’t judge" labels={usefulnessLabels} />
        <MatrixChart title="Reported change" intro="Of those who could judge the change. These are perceptions, not measured outcomes."
          rows={getMatrix(fields, 5, total)} positiveLabel="reported feeling better"
          excludedLabel="couldn’t judge or not applicable" labels={changeLabels} />
        <RankedChart title="Attendance barriers" options={questions[9].options} data={barrierData}>
          <label htmlFor="d35-barrier-cohort">Compare by participation</label>
          <select id="d35-barrier-cohort" value={cohort} onChange={(event) => setCohort(event.target.value)}>
            {cohorts.map(([value, name]) => <option value={value} key={value}>{name} ({cohortCount[value]})</option>)}
          </select>
          <p className="d35-chart-note">{barrierData.answered} answered · {cohortCount[cohort] - barrierData.answered} skipped</p>
        </RankedChart>
        <RankedChart title="Future topics" options={questions[12].options} data={topics}>
          <p className="d35-chart-note">{topics.answered} answered · {total - topics.answered} skipped</p>
        </RankedChart>
      </div>
    </div>
  );
}
