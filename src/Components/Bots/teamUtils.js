/**
 * teamUtils.js
 *
 * Renderer helpers for bot teams (bot-teams PRD TEAM-001): a dashboard's team
 * is the bots that are members of it (`bot.teams`, DASH-347 — one bot can be
 * on several teams); bots on none are Unassigned. Mirrors
 * electron/bots/teams.js (ids compared as strings).
 *
 * Pure: no React, no IPC.
 */

/** Status dot colours shared by the Bots view and Dashboard Config › Bots. */
export const STATUS_DOT = {
  Idle: "bg-gray-500",
  Running: "bg-indigo-400",
  Paused: "bg-gray-400",
  "Needs approval": "bg-amber-400",
  Failed: "bg-red-400",
};

const norm = (id) =>
  id === undefined || id === null || id === "" ? null : String(id);

export function sameWorkspace(a, b) {
  return norm(a) === norm(b);
}

/**
 * Every team a bot is on (DASH-347: a bot on a team is a member, not a
 * copy), as strings, its first team first. `bot.teams` is the list;
 * `bot.workspaceId` is its first team (older saves have only that).
 * Mirrors electron/bots/teams.js teamIdsOf.
 * @returns {string[]}
 */
export function botTeamIds(bot) {
  if (!bot) return [];
  const out = [];
  for (const id of Array.isArray(bot.teams) ? bot.teams : []) {
    const n = norm(id);
    if (n !== null && !out.includes(n)) out.push(n);
  }
  const ws = norm(bot.workspaceId);
  if (ws !== null && !out.includes(ws)) out.unshift(ws);
  return out;
}

/** Is the bot on this dashboard's team? `null` asks: on no team? */
export function isOnTeam(bot, workspaceId) {
  if (!bot) return false;
  const want = norm(workspaceId);
  const teams = botTeamIds(bot);
  return want === null ? teams.length === 0 : teams.includes(want);
}

/**
 * The bot as it is on one of its teams: `workspaceId` is that team (its
 * own setup unchanged). A team it isn't on gives the bot as it is. Saving
 * it back doesn't move it (the store keeps its teams).
 */
export function asTeamMember(bot, workspaceId) {
  const ws = norm(workspaceId);
  if (!bot || ws === null || !isOnTeam(bot, ws)) return bot;
  if (norm(bot.workspaceId) === ws) return bot;
  return { ...bot, teams: botTeamIds(bot), workspaceId: ws };
}

/** A dashboard's bots, each as it is on that team; `null`: unassigned. */
export function botsOnTeam(bots, workspaceId) {
  return (Array.isArray(bots) ? bots : [])
    .filter((b) => isOnTeam(b, workspaceId))
    .map((b) => asTeamMember(b, workspaceId));
}

/**
 * The save that puts a bot on another team, or takes it off one
 * (bots.save({ id, teams })). Off its last team, it's unassigned — never
 * deleted.
 */
export function teamsWith(bot, workspaceId) {
  const ws = norm(workspaceId);
  const teams = botTeamIds(bot);
  return ws === null || teams.includes(ws) ? teams : [...teams, ws];
}
export function teamsWithout(bot, workspaceId) {
  const ws = norm(workspaceId);
  return botTeamIds(bot).filter((t) => t !== ws);
}

/** Dashboard choices; same-named dashboards are numbered so they're distinct. */
export function dashboardOptions(workspaces) {
  if (!Array.isArray(workspaces)) return [];
  const list = workspaces.filter((w) => w && norm(w.id) !== null);
  const totals = {};
  for (const w of list) {
    const n = w.name || `Dashboard ${w.id}`;
    totals[n] = (totals[n] || 0) + 1;
  }
  const seen = {};
  return list.map((w) => {
    const n = w.name || `Dashboard ${w.id}`;
    let label = n;
    if (totals[n] > 1) {
      seen[n] = (seen[n] || 0) + 1;
      label = `${n} (${seen[n]})`;
    }
    return { value: norm(w.id), label };
  });
}

/**
 * Bots grouped by team, in dashboard order, with Unassigned last. Bots whose
 * dashboard no longer exists are shown as Unassigned. Empty teams are omitted.
 * @returns {Array<{ workspaceId: string|null, label: string, bots: object[] }>}
 */
export function groupBotsByTeam(bots, workspaces) {
  const list = Array.isArray(bots) ? bots : [];
  const groups = dashboardOptions(workspaces).map((o) => ({
    workspaceId: o.value,
    label: o.label,
    bots: [],
  }));
  const unassigned = { workspaceId: null, label: "Unassigned", bots: [] };
  for (const bot of list) {
    // A bot on several teams (DASH-347) is listed on each.
    const on = groups.filter((x) => isOnTeam(bot, x.workspaceId));
    if (!on.length) unassigned.bots.push(bot);
    for (const g of on) g.bots.push(asTeamMember(bot, g.workspaceId));
  }
  return [...groups, unassigned].filter((g) => g.bots.length);
}

/** "On a schedule · on 2 events" — how a bot gets started, in plain words. */
export function triggerSummary(bot) {
  const scheduled = ((bot && bot.schedules) || []).some((s) => s && s.cron);
  const events = ((bot && bot.subscriptions) || []).length;
  const parts = [];
  if (scheduled) parts.push("On a schedule");
  if (events) parts.push(`on ${events} event${events === 1 ? "" : "s"}`);
  if (!parts.length) return "Runs manually";
  const text = parts.join(" · ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Widget-event subscriptions from a dashboard other than the bot's team.
 * A bot on a team only hears its own dashboard's events (eventMatcher), so
 * these won't fire. Unassigned bots hear every dashboard.
 */
export function offTeamSubscriptions(subscriptions, teamWorkspaceId) {
  if (norm(teamWorkspaceId) === null) return [];
  return (subscriptions || []).filter(
    (s) =>
      s &&
      s.source &&
      s.source.kind === "widget" &&
      norm(s.source.workspaceId) !== null &&
      !sameWorkspace(s.source.workspaceId, teamWorkspaceId),
  );
}

/**
 * A helper bot (TEAM-018 AC35): it has named jobs a workflow can give it.
 * Mirrors electron/bots/botJobs.js.
 */
export const isHelper = (bot) => !!(bot && Array.isArray(bot.jobs));

/** One use of a helper on a line (AC36): a step, not a bot to show or pick. */
export const isJobStep = (bot) =>
  !!(bot && bot.doesJob && typeof bot.doesJob === "object");

/** The window Edit bot opens: a helper's step opens the helper's jobs. */
export const editOf = (bot) =>
  isJobStep(bot) ? [bot.doesJob.bot, "does"] : [bot.id, "settings"];

/** The bots a list shows: a helper once, not each step that uses it. */
export const shownBots = (bots) =>
  (Array.isArray(bots) ? bots : []).filter((b) => !isJobStep(b));
