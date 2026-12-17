/**
 * runTeam.js — the bot as one run sees it (BotRunner._withTeamValues).
 *
 * A bot on several teams (DASH-347: a member, not a copy) runs for one of
 * them — its job's team, given as `opts.workspaceId`. The run sees the bot
 * as it is on that team (teams.js asTeamMember): `workspaceId` is that team,
 * so its settings, brief, memory, budget and events are that team's, and
 * its session is the one it keeps there. Then the team's settings, and the
 * bot's own on top (DASH-136), are filled in (DASH-57): { bot, missing }. A
 * table's row (DASH-84) is the one this run's input names ("repo":
 * "dash-core" in its last ```json block), else the one its job picked
 * (opts.teamPicks).
 *
 * Pure but for the store it's given (NFR-006).
 */
"use strict";

const os = require("os");
const { withTeamValues, pickFrom } = require("./teamValues");
const { settingsForRun } = require("./dryRun");
const { asTeamMember, normalizeWorkspaceId } = require("./teams");

function withRunTeam(store, stored, opts = {}) {
  if (!stored) return { bot: stored, missing: [] };
  const bot = asTeamMember(stored, opts && opts.workspaceId);
  const onTeam =
    bot.workspaceId !== null &&
    bot.workspaceId !== undefined &&
    !!store &&
    typeof store.getTeamSettings === "function";
  // A bot's own settings (DASH-136) work on a team or off one.
  const ownSettings = Array.isArray(bot.settings) && bot.settings.length;
  if (!onTeam && !ownSettings) return { bot, missing: [] };
  let team = null;
  if (onTeam) {
    try {
      team = store.getTeamSettings(bot.workspaceId);
    } catch (_e) {
      team = null;
    }
  }
  // Its own settings on top of its team's, then a dry run's (DASH-349).
  team = settingsForRun(team, bot, opts && opts.runValues);
  const picks = {
    ...((opts && opts.teamPicks) || {}),
    ...pickFrom(
      opts && typeof opts.prompt === "string" ? opts.prompt : "",
      team,
    ),
  };
  return withTeamValues(bot, team, {
    home: os.homedir(),
    picks,
    // Its job's work item and workspace (DASH-100).
    context: (opts && opts.teamContext) || null,
  });
}

/** The team a run is for (the bot as it runs), or null. */
function teamOfRun(bot) {
  return normalizeWorkspaceId(bot && bot.workspaceId);
}

/** The run record's team (DASH-347: one history, each run marked). */
function runTeamField(team) {
  return team === null || team === undefined ? {} : { workspaceId: team };
}

module.exports = { withRunTeam, teamOfRun, runTeamField };
