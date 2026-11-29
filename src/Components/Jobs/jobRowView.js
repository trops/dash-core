/**
 * jobRowView.js — a job's row in the Jobs list, in words (DASH-169): no bot
 * chain (the job's own page has every step), just where it is.
 *
 *   Running · Coder · checks
 *   Needs you · Triage asks you a question
 *   Done · 18 min            Done on try 2 · 31 min
 *   Nothing to do · DASH-145 is already Done
 *   Failed at Coder · command refused
 *   Stopped at Triage
 *   Queued · Next in line · after “Spool holder”
 *
 * Pure.
 */
import { failureStep } from "./failureView";
import {
  JOB_STATUS,
  needsYouStep,
  needsYouText,
  nothingToDo,
  queueText,
  tookText,
} from "./jobText";

const GOING = ["running", "checking", "queued"];
const REASON_MAX = 60;

const clip = (t, n) => {
  const line =
    String(t || "")
      .split("\n")
      .map((l) => l.trim())
      .find(Boolean) || "";
  return line.length > n ? `${line.slice(0, n - 1)}…` : line;
};

/** A failed step's reason, in a few words, or "". */
export function failedReason(step) {
  if (!step) return "";
  if (step.refusal) {
    return step.refusal.kind === "command" ? "command refused" : "tool refused";
  }
  if (Array.isArray(step.problems) && step.problems.length) {
    return clip(step.problems[0].message, REASON_MAX);
  }
  return clip(step.failed || step.summary || "", REASON_MAX);
}

/** The bot a stopped job stopped at: the first stopped step's, or null. */
export function stoppedStep(job) {
  const steps = (job && job.steps) || [];
  return steps.find((s) => s && s.status === "stopped") || null;
}

/** What a job's row says under its title (DASH-169). */
export function rowStatusText(job, { approvals = [], now = Date.now() } = {}) {
  if (!job) return "";
  const steps = job.steps || [];
  const status = job.status;
  const word = JOB_STATUS[status] || status || "";
  if (status === "queued") {
    return [word, queueText(job)].filter(Boolean).join(" · ");
  }
  if (status === "needs-you") {
    const step = needsYouStep(job, approvals);
    return [word, step ? needsYouText(step, approvals) : ""]
      .filter(Boolean)
      .join(" · ");
  }
  if (status === "running") {
    const at = [...steps].reverse().find((s) => GOING.includes(s.status));
    return [
      word,
      at ? at.botName : "",
      at && at.status === "checking" ? "checks" : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (status === "failed") {
    const step = failureStep(job);
    if (!step) return word;
    return [`Failed at ${step.botName || "a bot"}`, failedReason(step)]
      .filter(Boolean)
      .join(" · ");
  }
  if (status === "stopped") {
    const step = stoppedStep(job);
    return step ? `Stopped at ${step.botName || "a bot"}` : word;
  }
  // Nothing to do (DASH-179): neutral, with why.
  const nothing = nothingToDo(job);
  if (nothing) {
    return [JOB_STATUS.nothing, clip(nothing.reason, REASON_MAX)]
      .filter(Boolean)
      .join(" · ");
  }
  if (status === "done") {
    const n = Number(job.try) || 1;
    return [n > 1 ? `Done on try ${n}` : word, tookText(job, now)]
      .filter(Boolean)
      .join(" · ");
  }
  return word;
}

export default rowStatusText;
