export const surveyTitle = 'D35 "Performance & Recovery" Post-Pilot Survey';
export const surveyEndpoint = "/api/d35";
export const textLimit = 2000;

const sessionTypes = [
  "Breath Lab",
  "Performance Breath",
  "Recovery Sound Bath",
  "Yin / Restorative Yoga + Sound",
  "Cycle Awareness and Support for women",
  "Individual 1:1 support",
];
const onlineFormats = ["Online group sessions", "Online individual 1:1 check-ins"];
const other = "Other — please specify:";
const chooseOne = "Select one answer.";
const chooseMany = "Select all that apply.";
const written = "Optional written response.";

export const questions = [
  {
    title: "Did you take part in the programme?",
    hint: chooseOne,
    options: ["Yes, group sessions", "Yes, individual 1:1 sessions", "Yes, both", "No"],
  },
  {
    title: "Which sessions did you attend?",
    hint: chooseMany,
    options: [...sessionTypes, "Unsure of the session name"],
    multiple: true,
  },
  {
    title: "Approximately how many sessions did you attend in total?",
    hint: `${chooseOne} Include group and individual sessions.`,
    options: ["1", "2–3", "4–5", "6–8", "9 or more", "Unsure"],
  },
  {
    title: "How useful was each type of session you attended?",
    hint: "Select one answer per session type.",
    options: [
      "Not at all useful", "Slightly useful", "Moderately useful", "Very useful",
      "Extremely useful", "Did not attend or unable to judge",
    ],
    rows: [...sessionTypes.slice(0, 4), "Yoga", ...sessionTypes.slice(4)],
  },
  {
    title: "What difference, if any, do you feel the programme made in the following areas?",
    hint: "Select one answer per area.",
    options: [
      "A little worse", "No difference", "A little better", "Much better",
      "Unable to judge or not applicable",
    ],
    rows: [
      "Managing stress or performance pressure",
      "Settling down when feeling overwhelmed",
      "Winding down or preparing for sleep",
      "Managing energy around shows",
      "Feeling recovered between shows",
      "Feeling supported on tour",
    ],
  },
  {
    title: "Since attending, how often have you used a technique or practice from the sessions on your own?",
    hint: chooseOne,
    options: [
      "Not yet or would need someone to do it with me.",
      "Once or twice",
      "A few times a week",
      "Daily or almost daily",
    ],
  },
  {
    title: "What, if anything, has stayed with you or been useful outside the sessions?",
    hint: written,
  },
  {
    title: "How much do you agree with the following statements?",
    hint: "Select one answer per statement.",
    options: [
      "Strongly disagree", "Disagree", "Neither agree nor disagree",
      "Agree", "Strongly agree", "Not applicable",
    ],
    rows: [
      "I felt comfortable choosing how much to participate.",
      "The instructions were clear and accessible.",
      "The sessions felt relevant to my experience on tour.",
      "Having a facilitator with firsthand experience of tour life helped me feel understood.",
      "I felt comfortable speaking openly with the facilitator.",
    ],
  },
  {
    title: "Was there anything you found uncomfortable, unhelpful, or would like handled differently?",
    hint: written,
  },
  {
    title: "What made it difficult to attend, or attend more often?",
    hint: chooseMany,
    options: [
      "Show, work, or rehearsal schedule",
      "Session times",
      "Location or available space",
      "Needed the time to rest",
      "Unsure what the sessions involved",
      "Didn’t feel comfortable attending a group",
      "Preferred individual support",
      "The sessions didn’t match my interests or needs",
      "Didn’t know they were available",
      "Nothing made it difficult",
      other,
    ],
    multiple: true,
    exclusive: "Nothing made it difficult",
    other,
  },
  {
    title: "Which formats would you realistically take part in if offered again?",
    hint: chooseMany,
    options: [
      "Group sessions during a dedicated on-site visit",
      ...onlineFormats,
      "On-site individual 1:1 sessions",
      "Short guided recordings or practical resources",
      "Unsure",
      "I wouldn’t take part at this time",
    ],
    multiple: true,
  },
  {
    title: "How often would you realistically attend online sessions?",
    hint: "Select one answer per format.",
    options: ["Every two weeks", "Monthly", "Occasionally, as needed", "Unsure", "Not interested"],
    rows: onlineFormats,
  },
  {
    title: "What would you most like future sessions to focus on?",
    hint: "Choose up to three answers.",
    options: [
      "Stress and performance pressure",
      "Sleep and winding down",
      "Recovery between shows",
      "Energy and focus",
      "Managing overwhelm",
      "Mobility and gentle movement",
      "Support around injury and returning to performance",
      "Connection and life on tour",
      "Cycle awareness",
      other,
    ],
    multiple: true,
    max: 3,
    other,
  },
  {
    title: "What should we keep, change, or add if the programme continues?",
    hint: written,
  },
].map((question, index) => ({ ...question, number: index + 1, id: `q${index + 1}` }));

export function rowId(question, index) {
  return `${question.id}-${index + 1}`;
}
