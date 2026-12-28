/**
 * teamCopy.js — a copied dashboard's team gets the original team's settings
 * (its work folder and other shared values, workflow name, skills, checks,
 * messages, one job at a time…) and spending limits. The bots themselves are
 * copied by the renderer (src/utils/dashboardTeamCopy.js), which then calls
 * this with each original bot and its copy.
 *
 * What stays with the original: what happened there (its last test, its
 * reminders) and its doors to the outside. Work sent by other apps goes to
 * the team the user opened it for, so a copy starts with those off.
 */
"use strict";

const STAYS = [
  "lastTest",
  "untested",
  "introDismissed",
  "takesMcpTasks",
  "takesMcpBots",
  "asksTaskPassphrase",
];

/**
 * The settings to give the copy, with every original bot's id swapped for
 * its copy's. Pure.
 * @param {object} settings  the original team's
 * @param {Array<{ from: string, to: string }>} bots
 */
function copiedSettings(settings, bots = []) {
  const kept = Object.fromEntries(
    Object.entries(settings || {}).filter(([k]) => !STAYS.includes(k)),
  );
  let text = JSON.stringify(kept);
  // Longest first, so one id inside another is never half-swapped.
  const pairs = [...bots].sort((a, b) => b.from.length - a.from.length);
  for (const { from, to } of pairs) text = text.split(from).join(to);
  return JSON.parse(text);
}

/** @returns {{ ok: true } | { error: string }} */
function copyTeamSettings(ctl, { fromId, toId, bots } = {}) {
  if (fromId == null || toId == null || String(fromId) === String(toId))
    return { error: "Copying a team needs the dashboard and its copy." };
  const pairs = (Array.isArray(bots) ? bots : []).filter(
    (p) => p && typeof p.from === "string" && typeof p.to === "string",
  );
  ctl._store.setTeamSettings(
    toId,
    copiedSettings(ctl._store.getTeamSettings(fromId), pairs),
  );
  const limits = ctl._budgets ? ctl._budgets.getCaps() : {};
  const main = limits[`workflow:${fromId}/main`];
  if (main) ctl._budgets.setBudget("workflow", String(toId), main);
  for (const { from, to } of pairs)
    if (limits[`bot:${from}`])
      ctl._budgets.setBudget("bot", to, limits[`bot:${from}`]);
  return { ok: true };
}

module.exports = { copiedSettings, copyTeamSettings };
