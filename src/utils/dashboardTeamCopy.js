/**
 * dashboardTeamCopy.js — a copy of one of the user's dashboards that brings
 * its team (Settings › Dashboards' Duplicate and the Create window's Copy
 * one of your dashboards, screen map mark 72): every bot on it, its lead
 * included, is copied whole onto the new dashboard, then every trigger,
 * check and widget listener that named an original bot (or the original
 * dashboard) is pointed at the copy, so the workflow's steps are the copied
 * bots. The original is untouched.
 *
 * The bots are saved first (they need ids), then the dashboard, then what
 * names a bot or a widget of the copy: Dash refuses a trigger from a widget
 * that isn't on a saved dashboard. If any of it fails, everything already
 * made is deleted (duplicateWithTeam).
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
 *   saveDashboard?: (workspace) => Promise, remove?: (id) => Promise,
 *   deleteDashboard?: (id) => Promise, copyTeamSettings?: Function,
 *   now?: number }} deps  every bot, and window.mainApi.bots' save, delete
 *   and copyTeamSettings
 * @returns {Promise<{ workspace, bots: object[], pairs, saved }>}
 *   the copy (its team's ids swapped in), the bots made and what
 *   saveDashboard gave back
 */
export async function copyDashboardWithTeam(
  ws,
  {
    bots = [],
    save,
    saveDashboard = null,
    remove = null,
    deleteDashboard = null,
    copyTeamSettings = null,
    now,
  },
) {
  const copy = dashboardCopy(ws, now);
  // The lead last: once made it can't be deleted without its dashboard.
  const members = teamOf(ws, bots);
  const team = [
    ...members.filter((b) => b.role !== "lead"),
    ...members.filter((b) => b.role === "lead"),
  ];
  const pairs = [];
  let workspace = null;
  let saved = null;
  let onDisk = false;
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
    workspace = swapBots(copy, pairs);
    if (saveDashboard) {
      saved = await saveDashboard(workspace);
      onDisk = true;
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
    // The dashboard first: a lead can't be deleted while its dashboard is
    // there (and goes with it).
    if (onDisk && deleteDashboard)
      await Promise.resolve(deleteDashboard(copy.id)).catch(() => {});
    await removeBots(pairs, remove);
    throw err;
  }
  return { workspace, bots: pairs.map((p) => p.to), pairs, saved };
}

async function removeBots(pairs, remove) {
  if (!remove) return;
  for (const { to } of pairs)
    await Promise.resolve(remove(to.id)).catch(() => {});
}

/**
 * Copy a dashboard with its team and save it. If any of it can't be saved,
 * the copy and its bots go.
 * @param {object} ws  the dashboard
 * @param {{ bots?: object[], saveDashboard: (ws) => Promise,
 *   deleteDashboard?: (id) => Promise }} deps  `bots`: every bot, asked for
 *   when left out
 * @returns {Promise<*>} what saveDashboard gave back
 */
export async function duplicateWithTeam(
  ws,
  { bots = null, saveDashboard, deleteDashboard = null },
) {
  const api = (typeof window !== "undefined" && window.mainApi?.bots) || {};
  if (!api.save) return saveDashboard(dashboardCopy(ws));
  const all = bots || (api.list ? await api.list() : []);
  const { saved } = await copyDashboardWithTeam(ws, {
    bots: Array.isArray(all) ? all : [],
    save: api.save,
    saveDashboard,
    remove: api.delete,
    deleteDashboard,
    copyTeamSettings: api.copyTeamSettings,
  });
  return saved;
}
