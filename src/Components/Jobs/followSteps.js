/**
 * followSteps.js: what changed in a job's steps while its screen was open,
 * so the screen can follow the work (lead-workspace PRD AC10c). Pure.
 */

/**
 * The statuses that open a step on their own: why it failed. A bot at work,
 * or waiting for you (the bar says what it asks), stays folded (John,
 * 2026-12-29: "it auto expands the work which I do find a little annoying").
 */
export const OPEN_ON_ITS_OWN = ["failed"];

/** The step the job is at: working, or waiting for something. */
const current = (status) =>
  ["needs-you", "failed", "running", "checking"].includes(status);

/** Each step's status, by its id. */
export const stepStatuses = (job) =>
  new Map(((job && job.steps) || []).map((s) => [s.id, s.status]));

/**
 * @param {Map} before  each step's status as last seen
 * @param {Map} after   each step's status now
 * @returns {{finished: string[], answered: boolean, started: string|null}}
 *   finished: worked or waited, now over; answered: one no longer waits on
 *   you; started: the last one that has just begun
 */
export function stepChanges(before, after) {
  const out = { finished: [], answered: false, started: null };
  for (const [id, status] of after) {
    const was = before.get(id);
    if (current(was) && !current(status)) out.finished.push(id);
    if (was === "needs-you" && status !== "needs-you") out.answered = true;
    if (!current(was) && current(status)) out.started = id;
  }
  return out;
}
