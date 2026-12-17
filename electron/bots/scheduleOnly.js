/**
 * scheduleOnly.js — a workflow that only runs on its schedule (DASH-321,
 * "By hand, or by asking the lead" off on the Workflow screen; kept on the
 * dashboard as `workflow.byHand: false`, src/utils/dashboardWorkflow.js).
 *
 * The job start path asks this before a team bot runs. Its schedule and
 * its triggers (widget events, another workflow finishing, hand-ons along
 * the line, flows) start jobs as usual, and everything inside a job they
 * started goes on (a check's retry, a bot its lead asks). Anything else —
 * Run now, a reply, Test, the team's self-test, a job run again, a bot the
 * lead asks for the user, a task via MCP — is refused with the reason.
 * Talking to the lead still works: only what it would start is refused.
 *
 * Pure: no Electron, no I/O.
 */
"use strict";

const {
  SCHEDULE_ONLY,
  byHandOn,
} = require("../../src/utils/dashboardWorkflow");

// Triggers that are the workflow's own: its schedule and its triggers.
const OWN_STARTS = new Set(["schedule", "catch-up", "event", "flow"]);
// Jobs those started (chainStartedBy's kinds).
const OWN_JOBS = new Set(["schedule", "trigger", "fresh"]);

/**
 * Why this run may not start, or null.
 * @param {object} p
 * @param {object} p.bot          the bot about to run
 * @param {object} [p.opts]       its run options (trigger, leadTrigger)
 * @param {object} [p.job]        the job it joins, if any
 * @param {object} [p.workspace]  its dashboard (`workflow.byHand`)
 * @param {boolean} [p.lead]      it's its team's lead
 * @param {boolean} [p.dashTeam]  it's one of Dash's own (never refused)
 * @returns {string|null}
 */
function scheduleOnlyRefusal({
  bot,
  opts = {},
  job = null,
  workspace = null,
  lead = false,
  dashTeam = false,
} = {}) {
  if (!bot || dashTeam || byHandOn(workspace)) return null;
  const trigger = (opts && opts.trigger) || "manual";
  if (OWN_STARTS.has(trigger)) return null;
  // Asked by a lead whose own run its schedule or a trigger started.
  if (opts && opts.leadTrigger && OWN_STARTS.has(opts.leadTrigger)) return null;
  if (job && job.startedBy && OWN_JOBS.has(job.startedBy.kind)) return null;
  // A dry run (DASH-349): a test job whose outward actions are blocked.
  if (job && job.dryRun) return null;
  // Talking to the lead (asking it, a reply) isn't starting the workflow;
  // running it by hand (Start a job with the lead) or a test job is.
  if (lead && (trigger === "ask" || trigger === "reply") && !(job && job.test))
    return null;
  return SCHEDULE_ONLY;
}

/** Does a run with this trigger need the dashboard read to decide? */
function mayRefuse(opts = {}) {
  const trigger = (opts && opts.trigger) || "manual";
  return !OWN_STARTS.has(trigger);
}

module.exports = { scheduleOnlyRefusal, mayRefuse, SCHEDULE_ONLY };
