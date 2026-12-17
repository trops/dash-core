/**
 * botTeamMethods.js — a bot on several teams (DASH-347: a bot on a team is
 * a member, not a copy), for the bot controller. Its methods are spread
 * into botController like botBudgetMethods; its helpers are what the
 * controller's run and save paths call.
 *
 *   addBotToTeam / removeBotFromTeam   membership, through the normal save
 *   runTeamOfRun     which team a run is for, and the bot as it is there
 *   runningTeam      the team a running bot is working for
 *   saveMembership   a save's teams, and why a lead can't join another
 *   markTeamsChanged every team a changed bot is on is untested (DASH-109)
 */
"use strict";

const {
  isOnTeam,
  asTeamMember,
  runTeamOf,
  teamIdsOf,
  canJoinOtherTeams,
  teamsAfterPatch,
  normalizeWorkspaceId,
} = require("../bots/teams");

/** A job's team, or null. */
function jobTeam(ctl, jobId) {
  const job = jobId && ctl._jobs && ctl._jobs.get ? ctl._jobs.get(jobId) : null;
  return job ? job.workspaceId : null;
}

/**
 * The team a run is for: the team asked for, its job's, or the team whose
 * event started it — else the bot's first team. `bot` is the bot as it is
 * on that team (teams.js asTeamMember).
 * @returns {{ saved: object, team: string|null, bot: object }}
 */
function runTeamOfRun(ctl, botId, opts = {}, cause = {}) {
  const saved = ctl._store.get(botId) || {};
  const team = runTeamOf(saved, [
    opts.workspaceId,
    jobTeam(ctl, opts.jobId),
    jobTeam(ctl, cause.jobId),
    cause.workspaceId,
  ]);
  return { saved, team, bot: asTeamMember(saved, team) };
}

/**
 * Once its job is known, the run is for the job's team (when the bot is
 * on it); its events carry that team on (the cause), and a running bot's
 * team is kept for runningTeam.
 */
function settleRunTeam(ctl, run, { botId, jobId, cause, willStart }) {
  if (jobId) {
    const onJob = runTeamOf(run.saved, [jobTeam(ctl, jobId), run.team]);
    if (onJob !== run.team) {
      run.team = onJob;
      run.bot = asTeamMember(run.saved, onJob);
    }
  }
  if (run.team !== null) cause.workspaceId = run.team;
  if (willStart) {
    if (!ctl._runTeams) ctl._runTeams = new Map();
    ctl._runTeams.set(botId, run.team);
  }
  return run;
}

/** The team a running (or starting) bot is working for, else its first. */
function runningTeam(ctl, botId, bot) {
  return ctl._runTeams && ctl._runTeams.has(botId)
    ? ctl._runTeams.get(botId)
    : bot
      ? bot.workspaceId
      : null;
}

/**
 * A save's teams (`whole` with them) and what's wrong with them: a lead
 * leads one team; the Dash team is the app's own.
 * @returns {{ whole: object, errors: string[] }}
 */
function saveMembership(current, definition, whole, isNew) {
  const membership = isNew
    ? { teams: teamIdsOf(whole), workspaceId: teamIdsOf(whole)[0] || null }
    : teamsAfterPatch(current, definition);
  const out = membership ? { ...whole, ...membership } : whole;
  const errors =
    teamIdsOf(out).length > 1 && !canJoinOtherTeams(out)
      ? [
          `${out.name || "A team lead"} leads one team, so it can't join another.`,
        ]
      : [];
  return { whole: out, errors };
}

/** A changed bot is untested on every team it's on (DASH-109). */
function markTeamsChanged(ctl, whole, isNew) {
  if (typeof ctl._markUntested !== "function") return;
  const before = isNew ? [] : teamIdsOf(ctl._store.get(whole.id));
  for (const ws of teamIdsOf(whole)) {
    const added = isNew || !before.includes(ws);
    ctl._markUntested(
      ws,
      `${whole.name || "A bot"} ${added ? "was added" : "changed"}`,
    );
  }
}

/** The bot as it runs for its job's team (resolvedBot). */
function botForJob(ctl, saved, ctx) {
  const c = ctx || {};
  return asTeamMember(
    saved,
    runTeamOf(saved, [c.workspaceId, jobTeam(ctl, c.jobId)]),
  );
}

/** Does a bot (any of its teams) work on this job's team? */
function onJobsTeam(bot, job) {
  return !!job && !!bot && isOnTeam(bot, job.workspaceId);
}

module.exports = {
  /**
   * Put a bot on another team as a member, not a copy. Its own setup is
   * shared; the team adds its context. The renderer does the same with
   * save({ id, teams }) (teamUtils.teamsWith).
   * @returns {object} the bot
   */
  addBotToTeam(botId, workspaceId) {
    const bot = this._store.get(botId);
    if (!bot) throw new Error("That bot wasn't found.");
    const ws = normalizeWorkspaceId(workspaceId);
    if (ws === null || isOnTeam(bot, ws)) return bot;
    return this.save({ id: botId, teams: [...teamIdsOf(bot), ws] });
  },

  /**
   * Take a bot off one team. It stays on its other teams; on none it's
   * unassigned, never deleted (TEAM-001 AC4).
   * @returns {object} the bot
   */
  removeBotFromTeam(botId, workspaceId) {
    const bot = this._store.get(botId);
    if (!bot) throw new Error("That bot wasn't found.");
    const ws = normalizeWorkspaceId(workspaceId);
    if (ws === null || !isOnTeam(bot, ws)) return bot;
    return this.save(
      { id: botId, teams: teamIdsOf(bot).filter((t) => t !== ws) },
      { notAChange: true },
    );
  },
};

// Not spread into the controller (not enumerable): its run and save paths
// call these.
Object.defineProperty(module.exports, "helpers", {
  enumerable: false,
  value: {
    runTeamOfRun,
    settleRunTeam,
    runningTeam,
    saveMembership,
    markTeamsChanged,
    botForJob,
    onJobsTeam,
  },
});
