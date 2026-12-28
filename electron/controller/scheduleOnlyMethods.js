/**
 * scheduleOnlyMethods.js — a workflow that only runs on its schedule
 * (DASH-321), for the bot controller. The rule is electron/bots/
 * scheduleOnly.js; this is the wiring. Each takes the controller as
 * `this` (called with .call, so a test's partial controller works too).
 *
 *   scheduleOnlyReason  why a team's workflow may not be started from here
 *                       (testTeam, give_task, every run), or null
 *   startGate           the job start path's gate (_run): a refused run is
 *                       skipped, saying why; else the team's one job at a
 *                       time hold (DASH-81)
 *   testRefused         testTeam's refusal
 *   withLeadRun         a bot its lead asks, marked with the lead's trigger
 */
"use strict";

const { scheduleOnlyRefusal, mayRefuse } = require("../bots/scheduleOnly");
const { isLead } = require("../bots/teamLeads");
const { isDashTeam } = require("../bots/dashTeam");
const { BOT_STREAM } = require("../events/botEvents");

/** `bot`, or a dashboard id. */
function scheduleOnlyReason(
  botOrWorkspaceId,
  { opts = {}, jobId = null } = {},
) {
  const bot =
    botOrWorkspaceId && typeof botOrWorkspaceId === "object"
      ? botOrWorkspaceId
      : { id: null, workspaceId: botOrWorkspaceId };
  if (!bot || bot.workspaceId === null || bot.workspaceId === undefined)
    return null;
  if (!mayRefuse(opts)) return null;
  let workspace = null;
  try {
    workspace = this._loadWorkspace(bot.workspaceId);
  } catch (_e) {
    workspace = null;
  }
  let job = null;
  try {
    job = jobId && this._jobs && this._jobs.get ? this._jobs.get(jobId) : null;
  } catch (_e) {
    job = null;
  }
  return scheduleOnlyRefusal({
    bot,
    opts,
    job,
    workspace,
    lead: isLead(bot),
    dashTeam: isDashTeam(bot),
  });
}

/** A run refused by scheduleOnlyReason: skipped, saying why; or null. */
function scheduleOnlyGate(botId, bot, { jobId, opts }) {
  if (!bot || !bot.id) return null;
  const reason = scheduleOnlyReason.call(this, bot, { opts, jobId });
  if (!reason) return null;
  if (typeof this._broadcast === "function") {
    this._broadcast(BOT_STREAM, {
      botId,
      event: { type: "skipped", reason },
    });
  }
  return Promise.resolve({ botId, skipped: true, reason, scheduleOnly: true });
}

/** A promise to return instead of running, or null (_run). */
function startGate(botId, bot, jobId, willStart, opts) {
  return (
    scheduleOnlyGate.call(this, botId, bot, { jobId, opts }) ||
    this._gateTeamJob(botId, bot, { jobId, willStart, opts })
  );
}

/** testTeam's answer when only its schedule starts it, or null. */
function testRefused(workspaceId) {
  const reason = scheduleOnlyReason.call(this, workspaceId, {
    opts: { trigger: "test" },
  });
  return reason ? { error: reason, scheduleOnly: true } : null;
}

/**
 * A bot its lead asks: in the lead's job, and marked with what started the
 * lead's run (its schedule or a trigger: then it goes ahead).
 */
function withLeadRun(opts, jobId, leadEntry) {
  const leadTrigger = (leadEntry && leadEntry.trigger) || null;
  return {
    ...opts,
    ...(jobId ? { jobId } : {}),
    ...(leadTrigger ? { leadTrigger } : {}),
    // The pictures the user gave the lead go along (LW-PIC).
    ...(leadEntry && leadEntry.images ? { images: leadEntry.images } : {}),
  };
}

module.exports = {
  scheduleOnlyReason,
  scheduleOnlyGate,
  startGate,
  testRefused,
  withLeadRun,
};
