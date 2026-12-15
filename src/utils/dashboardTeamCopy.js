/**
 * dashboardTeamCopy.js — a copy of one of the user's dashboards that brings
 * its team (the Create window's Copy one of your dashboards, screen map
 * mark 72): every bot on it, its lead included and each with its role, is
 * copied onto the new dashboard (botCopy), then every hand-on, check and
 * widget listener that named an original bot is pointed at its copy, so
 * the workflow's steps are the copied bots. The original is untouched.
 *
 * The bots are saved first (they need ids), then the caller saves the
 * dashboard (and deletes `bots` if that fails).
 */
import { dashboardCopy } from "./dashboardCopy";
import { botCopy } from "../Components/Bots/botCopy";
import { botRefOf } from "../Components/Bots/teamDiagram";

/** The bots of a dashboard's team (not the Dash team). */
export function teamOf(ws, bots = []) {
  return (bots || []).filter(
    (b) =>
      b &&
      b.id &&
      ws &&
      b.system !== "dash-team" &&
      b.workspaceId != null &&
      String(b.workspaceId) === String(ws.id),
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

/**
 * @param {object} ws  the dashboard
 * @param {{ bots: object[], save: (definition) => Promise<object>,
 *   now?: number }} deps  every bot, and bots.save
 * @returns {Promise<{ workspace, bots: object[], pairs }>}
 *   the copy to save (its team's ids swapped in) and the bots made
 */
export async function copyDashboardWithTeam(
  ws,
  {
    bots = [],
    save,
    now,
    getTeamValues = null,
    setTeamValues = null,
    getTeamSettings = null,
    setWorkflowName = null,
  },
) {
  const copy = dashboardCopy(ws, now);
  const pairs = [];
  for (const from of teamOf(ws, bots)) {
    const { initial } = botCopy(from, {
      workspaceId: copy.id,
      dashboardName: copy.name,
      fromDashboardName: ws.name || "",
    });
    // Its own name on its new team; its role (the lead stays the lead);
    // hand-ons come once every copy has an id.
    const to = await save({
      ...initial,
      name: from.name,
      subscriptions: [],
      ...(from.role ? { role: from.role } : {}),
    });
    if (!to || !to.id) throw new Error(`${from.name} couldn't be copied.`);
    pairs.push({ from, to });
  }
  for (const { from, to } of pairs) {
    const subscriptions = swapBots(from.subscriptions || [], pairs);
    const checks = from.checks ? swapBots(from.checks, pairs) : undefined;
    if (!subscriptions.length && checks === undefined) continue;
    await save({
      id: to.id,
      subscriptions,
      ...(checks !== undefined ? { checks } : {}),
    });
  }
  // Its team's shared values (work folder, repos…: DASH-57) come too.
  if (getTeamValues && setTeamValues) {
    try {
      const v = (await getTeamValues(ws.id)) || {};
      if ((v.declared && v.declared.length) || v.values)
        await setTeamValues(copy.id, {
          declare: v.declared || [],
          values: v.values || {},
        });
    } catch (_e) {
      // Values are filled in again in Dashboard settings › Team.
    }
  }
  // Its workflow's name ("Fix DASH bugs") too.
  if (getTeamSettings && setWorkflowName) {
    try {
      const t = (await getTeamSettings(ws.id)) || {};
      if (t.workflowName) await setWorkflowName(copy.id, t.workflowName);
    } catch (_e) {
      // Named again on the Workflow screen.
    }
  }
  return {
    workspace: swapBots(copy, pairs),
    bots: pairs.map((p) => p.to),
    pairs,
  };
}
