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
const { teamIdsOf } = require("../bots/teams");

const DAY_MS = 24 * 60 * 60 * 1000;
const isFixRun = (r) =>
  /Fix that, then answer again in full\.\s*$/.test(
    String((r && r.prompt) || ""),
  );
/** Runs the Always load hint looks back over. */
const RECENT = 10;

/**
 * Should a bot's row suggest Always load for a skill? It loaded it in at
 * least 7 of its last 10 runs (and has had at least 5).
 */
function suggestsAlways(recent) {
  return !!recent && recent.runs >= 5 && recent.loads / recent.runs >= 0.7;
}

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
    // Always loaded for every bot on this team (DASH-334): `always`.
    const always = names(team && team.skillsAlways);
    for (const n of names(team && team.skills)) {
      entry(n).teams.push({
        workspaceId: ws,
        name: dashboardName(ws) || null,
        ...(always.includes(n) ? { always: true } : {}),
      });
    }
  }
  const since = now - days * DAY_MS;
  for (const bot of bots || []) {
    if (!bot || !bot.id) continue;
    const own = names(bot.skills);
    const ws = bot.workspaceId;
    // A lead gets none of its team's skills (skillTools.attachedSkillNames).
    // A bot on several teams (DASH-347) gets each team's skills there.
    const teamSkills = [];
    if (teams && bot.role !== "lead") {
      for (const t of teamIdsOf(bot)) {
        for (const n of names((teams[t] || {}).skills)) {
          teamSkills.push({ n, ws: t });
        }
      }
    }
    const team = [...new Set(teamSkills.map((x) => x.n))];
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
    for (const { n, ws: from } of teamSkills) {
      if (seen.has(n)) continue;
      seen.add(n);
      entry(n).bots.push({
        id: bot.id,
        name: bot.name || "",
        workspaceId: from,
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
    // For the Always load hint (DASH-274): of this bot's last RECENT runs
    // (tests left out), how many loaded each of its skills.
    // A retry after a failed check (its prompt ends "Fix that, …") is part
    // of the same job, not a run of its own.
    const recent = runs
      .filter((r) => r && r.trigger !== "test" && !isFixRun(r))
      .slice(-RECENT);
    for (const b of [...own, ...team]) {
      const row = (out[b] && out[b].bots.find((x) => x.id === bot.id)) || null;
      if (!row) continue;
      row.recent = {
        runs: recent.length,
        loads: recent.filter((r) =>
          ((r && r.toolCalls) || []).some(
            (c) => c && c.tool === "use_skill" && c.skill === b,
          ),
        ).length,
      };
      row.suggestAlways = suggestsAlways(row.recent);
    }
  }
  return out;
}

module.exports = { skillOfCall, skillUsage, suggestsAlways, RECENT };
