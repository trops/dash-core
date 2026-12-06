/**
 * skillUsage.js — who uses a skill and how often it's loaded (bot-skills
 * PRD, DASH-269: Settings › Skills).
 *
 *   skillOfCall   a run's tool call → { skill } when it was use_skill (kept on
 *                 the run's toolCalls, so loads can be counted later)
 *   skillUsage    per skill: the bots that have it (their own or their
 *                 team's), the teams that have it, and its loads in the last
 *                 `days` days
 *
 * Pure: bots, teams and runs in, plain data out.
 */
"use strict";

const { isSkillName } = require("./skillFormat");

const DAY_MS = 24 * 60 * 60 * 1000;

/** { skill: name } for a use_skill call, else {}. */
function skillOfCall(tool, input) {
  if (tool !== "use_skill" || !input) return {};
  const name = typeof input.name === "string" ? input.name.trim() : "";
  return isSkillName(name) ? { skill: name } : {};
}

const names = (v) => (Array.isArray(v) ? v.filter(isSkillName) : []);

/**
 * @param {{ bots: object[], teams: { [workspaceId]: object },
 *   runsOf?: (botId) => object[], now?: number, days?: number,
 *   dashboardName?: (workspaceId) => string|null }} args
 * @returns {{ [skill]: { bots: Array<{ id, name, workspaceId, via }>,
 *   teams: Array<{ workspaceId, name }>, loads: number } }}
 *   via: "bot" (its own) or "team"
 */
function skillUsage({
  bots = [],
  teams = {},
  runsOf = () => [],
  now = Date.now(),
  days = 30,
  dashboardName = () => null,
}) {
  const out = {};
  const entry = (n) => {
    if (!out[n]) out[n] = { bots: [], teams: [], loads: 0 };
    return out[n];
  };
  for (const [ws, team] of Object.entries(teams || {})) {
    for (const n of names(team && team.skills)) {
      entry(n).teams.push({ workspaceId: ws, name: dashboardName(ws) || null });
    }
  }
  const since = now - days * DAY_MS;
  for (const bot of bots || []) {
    if (!bot || !bot.id) continue;
    const own = names(bot.skills);
    const ws = bot.workspaceId;
    // A lead gets none of its team's skills (skillTools.attachedSkillNames).
    const team =
      ws != null && ws !== "" && teams && bot.role !== "lead"
        ? names((teams[ws] || {}).skills)
        : [];
    const seen = new Set();
    for (const n of own) {
      seen.add(n);
      entry(n).bots.push({
        id: bot.id,
        name: bot.name || "",
        workspaceId: ws ?? null,
        via: "bot",
      });
    }
    for (const n of team) {
      if (seen.has(n)) continue;
      entry(n).bots.push({
        id: bot.id,
        name: bot.name || "",
        workspaceId: ws ?? null,
        via: "team",
      });
    }
    let runs = [];
    try {
      runs = runsOf(bot.id) || [];
    } catch (_e) {
      runs = [];
    }
    for (const run of runs) {
      const at = Date.parse((run && (run.startedAt || run.at)) || "");
      if (!Number.isFinite(at) || at < since) continue;
      for (const c of (run && run.toolCalls) || []) {
        if (c && c.tool === "use_skill" && isSkillName(c.skill)) {
          entry(c.skill).loads += 1;
        }
      }
    }
  }
  return out;
}

module.exports = { skillOfCall, skillUsage };
