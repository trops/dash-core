"use strict";

const { stepAnswer, finalAnswerOf } = require("./stepAnswer");
const { ledgerHandoffOf } = require("./jobLedger");

const MAX_SUMMARY = 600;

const clip = (s, n) => {
  const t = String(s == null ? "" : s)
    .replace(/\s+/g, " ")
    .trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** What a run's record says, short. */
function summaryOf(record) {
  if (!record) return "";
  if (record.status === "failed" || record.status === "error") {
    return clip(record.error || "It failed.", MAX_SUMMARY);
  }
  if (record.status === "skipped") {
    return clip(
      record.reason || record.skipped || "It didn't run.",
      MAX_SUMMARY,
    );
  }
  // Its final answer (DASH-249), with its Markdown, without the handoff (DASH-123).
  return stepAnswer(finalAnswerOf(record)).summary;
}

/** The handoff a finished run's answer ends with (DASH-123), or null. */
function handoffOf(record) {
  if (!record || record.status !== "completed") return null;
  return stepAnswer(record.output || "").handoff;
}

/**
 * A step's answer is its latest try's: what it said, its handoff card
 * (DASH-123) and its whole handoff for the job's ledger (DASH-229). A
 * check's retry runs outside endStep, so without this the step kept its
 * first try's answer and handoff after a later try passed.
 */
function setAnswer(step, record) {
  step.summary = summaryOf(record);
  const handoff = handoffOf(record);
  if (handoff) step.handoff = handoff;
  else delete step.handoff;
  const ledger = ledgerHandoffOf(record);
  if (ledger) step.ledger = ledger;
  else delete step.ledger;
}

module.exports = { summaryOf, handoffOf, setAnswer };
