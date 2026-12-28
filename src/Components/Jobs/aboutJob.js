/**
 * aboutJob.js: asking the lead about one job (lead-workspace PRD AC10d):
 * the event the Jobs screen's "Ask the lead" sends, the line and questions
 * the lead's panel shows, and what the lead is told with each message. Pure,
 * apart from the event.
 */
import { jobNumberText, jobTitleText } from "./jobText";

export const ASK_LEAD_EVENT = "dash:ask-lead-about-job";

/** Open the lead's panel beside the screen, about this job. */
export function askLeadAbout(job) {
  if (!job || !job.leadId || typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(ASK_LEAD_EVENT, {
      detail: { jobId: job.id, workspaceId: job.workspaceId, job },
    }),
  );
}

/** "Job #26 · DASH-295" (its title where it has no ticket). */
export function aboutJobText(job) {
  const number = jobNumberText(job);
  const ticket = job && job.item && job.item.id;
  return [number ? `Job ${number}` : "This job", ticket || jobTitleText(job)]
    .filter(Boolean)
    .join(" · ");
}

const QUESTIONS = {
  waiting: ["What are you asking me?", "What happens if I approve?"],
  working: ["What is it doing now?", "What's left?"],
  done: [
    "What changed?",
    "Is anything left to do?",
    "What did the checks find?",
  ],
  failed: ["Why did it fail?", "What should I do now?"],
};

/** The questions over the box, for how the job is now. */
export function jobQuestions(job) {
  const status = job && job.status;
  if (status === "needs-you") return QUESTIONS.waiting;
  if (status === "failed" || status === "stopped") return QUESTIONS.failed;
  return status === "done" ? QUESTIONS.done : QUESTIONS.working;
}

const cut = (text, max) => {
  const t = String(text || "").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
};

const stepNote = (s) =>
  [
    `- ${s.botName || "A bot"}: ${s.status}`,
    s.summary ? `  Said: ${cut(s.summary, 1200)}` : "",
    s.checksSaid ? `  Its checks: ${cut(s.checksSaid, 400)}` : "",
    s.error ? `  Error: ${cut(s.error, 400)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

/** What you asked, with the job it's about: told, not shown in the chat. */
export function withJobNote(text, job) {
  if (!job) return text;
  const steps = (job.steps || []).map(stepNote).join("\n");
  return [
    text,
    `(The user asks this from the Jobs screen, about ${aboutJobText(job)}: "${jobTitleText(job)}". It is ${job.status}. Answer about this job. Don't start or change any work unless the user asks for it.${
      steps ? `\nIts steps so far:\n${steps}` : ""
    })`,
  ].join("\n\n");
}
