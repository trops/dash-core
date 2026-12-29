/**
 * answersInJob.js — the questions a bot asked you in a job and what you
 * answered, across its rounds and earlier tries, read from its work's
 * record (plannedFiles.answeredIn).
 */
"use strict";

const { answeredIn } = require("./plannedFiles");

/** [{ question, answer }], oldest first; [] when none can be read. */
function answersInJob(job, botId, store) {
  try {
    // Required here: the goals' controller loads the flows, which load this.
    const goals =
      store || require("../controller/goalController").store() || null;
    if (!goals || !job) return [];
    const steps = [...(job.tries || []), job].flatMap((t) => t.steps || []);
    const ids = steps
      .filter((s) => s && s.botId === botId)
      .map((s) => s.goalId || (s.reused && s.reused.goalId))
      .filter(Boolean);
    return answeredIn([...new Set(ids)].map((id) => goals.getGoal(id)));
  } catch (_e) {
    return [];
  }
}

module.exports = { answersInJob };
