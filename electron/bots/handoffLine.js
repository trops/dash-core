"use strict";

const { HANDOFF_BLOCK } = require("./botHandoff");

/**
 * The hand-off rules for a bot's prompt: a team bot (not its lead) on a
 * team with the standard handoff is told the format its checks hold it
 * to, up front. Null for anyone else.
 */
function handoffLine(store, bot) {
  if (!bot || bot.role === "lead" || bot.workspaceId == null) return null;
  try {
    const team =
      store && typeof store.getTeamSettings === "function"
        ? store.getTeamSettings(bot.workspaceId)
        : null;
    return team && team.usesHandoffs === true ? HANDOFF_BLOCK : null;
  } catch (_e) {
    return null;
  }
}

module.exports = { handoffLine };
