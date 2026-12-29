/**
 * jobProgram.js — what a helper's step on the line runs (botJobs.js): its
 * fixed steps have run as its setup, so all that's left is to say what it
 * did and pass the job on. No AI, no command.
 */
"use strict";

// bot.step.use for a helper's step.
const DOES_JOB = "dash.job";

/** The answer it ends with: one sentence, then the handoff it passes on. */
function jobAnswer(says, handoff) {
  // What the bot before said of its own work isn't said again.
  const { summary: _s, status: _t, question: _q, ...rest } = handoff || {};
  const out = { ...rest, summary: says, status: "ok" };
  return `${says}.\n\n\`\`\`json\n${JSON.stringify(out, null, 2)}\n\`\`\``;
}

module.exports = { DOES_JOB, jobAnswer };
