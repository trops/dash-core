/**
 * stillWorking.js — what Dash would cut off by closing now, or by opening
 * another profile (US-018 AC6; dash-profiles PRD, US-6 step 2).
 *
 * A running bot isn't all of it: between two bots of a job, while a step's
 * checks run, and between a build's steps no bot runs, yet the work goes on.
 * Work that waits only for the user doesn't count: it's kept, and still
 * waits when Dash is back. Nor does a job in line: it starts after this one,
 * and counts from then.
 *
 * Pure: the lists are handed in.
 */
"use strict";

const GOING = new Set(["queued", "running", "checking"]);

/** The step a job is at, or null when it isn't going. */
function stepGoing(job) {
  if (!job || job.queued) return null;
  const steps = job.steps || [];
  const going = steps.find((s) => s && GOING.has(s.status));
  if (going) return going;
  // "running" with every step ended: its next bot is about to start.
  return job.status === "running"
    ? steps[steps.length - 1] || { botId: job.leadId, botName: job.leadName }
    : null;
}

/**
 * @param {{ running?: Array<{ id: string, name: string }>,
 *   jobs?: object[], builds?: Iterable<object> }} now
 *   builds: the controller's entries; one without `build` isn't run by
 *   anything (read back from Recent)
 * @returns {Array<{ id: string, name: string }>} who's at work, each once
 */
function stillWorking({ running = [], jobs = [], builds = [] } = {}) {
  const out = new Map();
  const put = (id, name) => {
    if (!out.has(id)) out.set(id, { id, name });
  };
  for (const r of running) put(r.id, r.name);
  for (const job of jobs) {
    const step = stepGoing(job);
    if (step) put(step.botId || job.id, step.botName || "A job");
  }
  // A build's own bots are in `running`; between them, it's the team.
  if (!out.size) {
    for (const b of builds) {
      if (b && b.build && b.state && b.state.status === "running") {
        put("build", "The Dash team");
      }
    }
  }
  return [...out.values()];
}

/**
 * Resolves true once `list()` has been empty twice in a row (one piece of
 * work can end a moment before the next starts), or false after
 * `timeoutMs`, when given.
 */
async function whenDone({ list, timeoutMs = null, pollMs = 100 }) {
  const until = timeoutMs === null ? Infinity : Date.now() + timeoutMs;
  let quiet = false;
  for (;;) {
    const empty = !list().length;
    if (empty && quiet) return true;
    quiet = empty;
    if (Date.now() >= until) return false;
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

module.exports = { stillWorking, whenDone };
