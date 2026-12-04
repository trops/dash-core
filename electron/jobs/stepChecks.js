/**
 * A job step's check results (DASH-143): the newest result of each check,
 * kept on the step (the last 30) so the bots after it and the job's always
 * steps can say what passed from Dash's record instead of guessing.
 */
"use strict";

/**
 * noteCheck(jobId, stepId, result) for a job tracker: records a check that
 * ended on that step, commits the job, and returns the kept entry (null when
 * the step or the check id is missing).
 */
function noteCheckOn(jobOf, commit) {
  return function noteCheck(
    jobId,
    stepId,
    { checkId, name, pass, reason, skipped } = {},
  ) {
    const job = jobOf(jobId);
    const step = job && job.steps.find((s) => s.id === stepId);
    if (!step || !checkId) return null;
    const entry = {
      checkId: String(checkId),
      name: String(name || checkId).slice(0, 200),
      pass: pass === true,
      ...(skipped ? { skipped: true } : {}),
      reason: String(reason || "").slice(0, 300),
    };
    step.checks = [
      ...(step.checks || []).filter((c) => c.checkId !== entry.checkId),
      entry,
    ].slice(-30);
    commit(job);
    return entry;
  };
}

module.exports = { noteCheckOn };
