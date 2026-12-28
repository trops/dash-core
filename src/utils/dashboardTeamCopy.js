/**
 * dashboardTeamCopy.js — a copy of one of the user's dashboards that brings
 * its team (Settings › Dashboards' Duplicate and the Create window's Copy
 * one of your dashboards, screen map mark 72): every bot on it, its lead
 * included, is copied whole onto the new dashboard, then every trigger,
 * check and widget listener that named an original bot (or the original
 * dashboard) is pointed at the copy, so the workflow's steps are the copied
 * bots. The original is untouched.
 *
 * The bots are saved first (they need ids), then the dashboard; if either
 * fails, the bots already made are deleted (duplicateWithTeam).
 */
import { dashboardCopy } from "./dashboardCopy";
import { botRefOf } from "../Components/Bots/teamDiagram";
import { isOnTeam } from "../Components/Bots/teamUtils";

// What stays with the original: which bot it is, its teams, its
// conversations and the registry package it came from or was published as (a
// copy is never that package). Everything else a bot has comes along, so a
// setting added later does too. Permissions given with Always allow are kept
// apart from the bot and never copied.
const STAYS = [
  "id",
  "ref",
  "createdAt",
  "updatedAt",
  "teams",
  "workspaceId",
  "session",
  "chatSession",
  "teamSessions",
  "installedFrom",
  "registryRef",
  "registry",
  "published",
];

/** The bots of a dashboard's team (not the Dash team). */
export function teamOf(ws, bots = []) {
  return (bots || []).filter(
    (b) => b && b.id && ws && b.system !== "dash-team" && isOnTeam(b, ws.id),
  );
}

/**
 * Point everything that named an original bot at its copy: its event ref
 * and id (`bot:<ref>[<id>]`), then the id anywhere else (checks, the
 * workflow's first bot, a results widget).
 * @param {Array<{ from, to }>} pairs  original bot → its saved copy
 */
export function swapBots(value, pairs) {
  let text = JSON.stringify(value === undefined ? null : value);
  for (const { from, to } of pairs) {
    text = text
      .split(`${botRefOf(from)}[${from.id}]`)
      .join(`${botRefOf(to)}[${to.id}]`);
  }
  // Longest ids first, so one id inside another is never half-swapped.
  const byLength = [...pairs].sort(
    (a, b) => b.from.id.length - a.from.id.length,
  );
  for (const { from, to } of byLength) text = text.split(from.id).join(to.id);
  return JSON.parse(text);
}

// A trigger from one of the dashboard's widgets names the dashboard too: in
// the copy it's the copy's widget that starts the bot.
const fromCopy = (subscriptions, fromId, toId) =>
  (subscriptions || []).map((s) => {
    const on = s && s.source && s.source.workspaceId;
    if (on === undefined || String(on) !== String(fromId)) return s;
    const workspaceId = typeof on === "string" ? String(toId) : toId;
    return { ...s, source: { ...s.source, workspaceId } };
  });

/**
 * @param {object} ws  the dashboard
 * @param {{ bots: object[], save: (definition) => Promise<object>,
 *   remove?: (id) => Promise, copyTeamSettings?: Function,
 *   now?: number }} deps  every bot, and window.mainApi.bots' save, delete
 *   and copyTeamSettings
 * @returns {Promise<{ workspace, bots: object[], pairs }>}
 *   the copy to save (its team's ids swapped in) and the bots made
 */
export async function copyDashboardWithTeam(
  ws,
  { bots = [], save, remove = null, copyTeamSettings = null, now },
) {
  const copy = dashboardCopy(ws, now);
  const team = teamOf(ws, bots);
  const pairs = [];
  // A setting that names a bot of the team (a trigger, a check that sends
  // work back…) comes once every copy has an id.
  const waits = (k, v) =>
    k !== "instructions" &&
    k !== "name" &&
    team.some((b) => JSON.stringify(v ?? null).includes(b.id));
  try {
    for (const from of team) {
      const own = Object.fromEntries(
        Object.entries(from).filter(
          ([k, v]) => !STAYS.includes(k) && !waits(k, v),
        ),
      );
      // Its own name on its new team; its role (the lead stays the lead).
      const to = await save({
        ...own,
        workspaceId: String(copy.id),
        subscriptions: [],
      });
      if (!to || !to.id) throw new Error(`${from.name} couldn't be copied.`);
      pairs.push({ from, to });
    }
    for (const { from, to } of pairs) {
      const rest = Object.fromEntries(
        Object.entries(from)
          .filter(([k, v]) => !STAYS.includes(k) && waits(k, v))
          .map(([k, v]) => [k, swapBots(v, pairs)]),
      );
      if ((from.subscriptions || []).length)
        rest.subscriptions = fromCopy(
          rest.subscriptions || from.subscriptions,
          ws.id,
          copy.id,
        );
      if (Object.keys(rest).length) await save({ id: to.id, ...rest });
    }
    // Its team's own settings: work folder, workflow name, skills, spending
    // limits… (botController.copyTeamSettings says what stays).
    if (copyTeamSettings)
      await copyTeamSettings(
        ws.id,
        copy.id,
        pairs.map((p) => ({ from: p.from.id, to: p.to.id })),
      );
  } catch (err) {
    await removeBots(pairs, remove);
    throw err;
  }
  return {
    workspace: swapBots(copy, pairs),
    bots: pairs.map((p) => p.to),
    pairs,
  };
}

async function removeBots(pairs, remove) {
  if (!remove) return;
  for (const { to } of pairs)
    await Promise.resolve(remove(to.id)).catch(() => {});
}

/**
 * Copy a dashboard with its team and save it. If the dashboard can't be
 * saved, its copied bots go too.
 * @param {object} ws  the dashboard
 * @param {{ bots?: object[], saveDashboard: (ws) => Promise }} deps  `bots`:
 *   every bot, asked for when left out
 * @returns {Promise<*>} what saveDashboard gave back
 */
export async function duplicateWithTeam(ws, { bots = null, saveDashboard }) {
  const api = (typeof window !== "undefined" && window.mainApi?.bots) || {};
  if (!api.save) return saveDashboard(dashboardCopy(ws));
  const all = bots || (api.list ? await api.list() : []);
  const team = await copyDashboardWithTeam(ws, {
    bots: Array.isArray(all) ? all : [],
    save: api.save,
    remove: api.delete,
    copyTeamSettings: api.copyTeamSettings,
  });
  try {
    return await saveDashboard(team.workspace);
  } catch (err) {
    await removeBots(team.pairs, api.delete);
    throw err;
  }
}
