/**
 * botsDirectoryModel — Settings › Bots & teams as a directory of bots
 * (DASH-340; screen map marks 17, 24, 26; app-navigation NAV-016 AC19).
 * Every bot once, A to Z, with the teams it's on; the Team menu narrows the
 * list to one team's bots. The Dash team's bots are application bots, in
 * their own "Built into Dash" section. Pure.
 *
 * A bot's teams: `bot.teams` when the engine keeps several (DASH-347, a bot
 * on many teams is one bot), else its one `workspaceId`.
 */
import { sourceLabel, TRACKER_INFO } from "../../utils/trackerSetting";

import { botTeamIds } from "../Bots/teamUtils";

export const ALL_TEAMS = "all";
export const NO_TEAM = "none";
export const BUILT_IN = "dash";
export const BUILT_IN_LABEL = "Built into Dash";
export const BUILT_IN_REASON = "Built into Dash; it can't be edited";

const has = (v) => v !== null && v !== undefined && v !== "";
const byName = (a, b) =>
  String(a.name || "").localeCompare(String(b.name || ""), undefined, {
    sensitivity: "base",
  });

/** Whether a bot is one of the Dash team's (an application bot). */
export const isBuiltIn = (bot) => !!bot && bot.system === "dash-team";

/**
 * The dashboards (team ids, as strings) a bot is on, its first team first,
 * once each: the engine's list (DASH-347, `botTeamIds`). None for a bot
 * built into Dash.
 */
export function teamIdsOf(bot) {
  if (!bot || isBuiltIn(bot)) return [];
  return botTeamIds(bot);
}

/** Whether a bot is on the dashboard `wsId`. */
export const isOnTeam = (bot, wsId) =>
  has(wsId) && teamIdsOf(bot).includes(String(wsId));

/** The dashboards a bot is on, as { id, name } (A to Z by name). */
export function teamsOf(bot, workspaces = []) {
  return teamIdsOf(bot)
    .map((id) => {
      const ws = (workspaces || []).find((w) => w && String(w.id) === id);
      return { id, name: (ws && ws.name) || "Its dashboard", ws: ws || null };
    })
    .sort(byName);
}

// The Dash team in the order the board lists it: its lead first.
const ROLE_ORDER = ["dashlead", "planner", "scout", "builder", "checker"];
const roleAt = (b) => {
  const i = ROLE_ORDER.indexOf(b && b.role);
  return i < 0 ? ROLE_ORDER.length : i;
};

/**
 * The directory's two lists: the user's bots, A to Z, and the Dash team's
 * (built in), its lead first.
 * @returns {{ yours: object[], builtIn: object[] }}
 */
export function directoryBots({ bots = [], dashTeam = [] } = {}) {
  const yours = (bots || []).filter((b) => b && !isBuiltIn(b)).sort(byName);
  const builtIn = [
    ...(dashTeam || []).filter(Boolean),
    // A Dash team bot in list() (older engines) shows once, built in.
    ...(bots || []).filter(
      (b) => isBuiltIn(b) && !(dashTeam || []).some((d) => d && d.id === b.id),
    ),
  ].sort((a, b) => roleAt(a) - roleAt(b));
  return { yours, builtIn };
}

/** The Team menu: All teams, every dashboard A to Z, then no team, built in. */
export function teamFilterOptions(workspaces = []) {
  const seen = new Set();
  const teams = (workspaces || [])
    .filter((w) => w && has(w.id) && !seen.has(String(w.id)))
    .map((w) => {
      seen.add(String(w.id));
      return { value: String(w.id), label: w.name || "Untitled dashboard" };
    })
    .sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
    );
  return [
    { value: ALL_TEAMS, label: "All teams" },
    ...teams,
    { value: NO_TEAM, label: "Not on a dashboard" },
    { value: BUILT_IN, label: BUILT_IN_LABEL },
  ];
}

/** Whether a bot shows with the Team menu at `team` and the search `query`. */
export function botShown(bot, { team = ALL_TEAMS, query = "" } = {}) {
  if (!bot) return false;
  const q = String(query || "")
    .trim()
    .toLowerCase();
  if (
    q &&
    !String(bot.name || "")
      .toLowerCase()
      .includes(q)
  )
    return false;
  if (!team || team === ALL_TEAMS) return true;
  if (team === BUILT_IN) return isBuiltIn(bot);
  if (isBuiltIn(bot)) return false;
  if (team === NO_TEAM) return teamIdsOf(bot).length === 0;
  return isOnTeam(bot, team);
}

/** A row's words at the right: "Lead", its teams, or where it's from. */
export function rowCaption(bot, workspaces = []) {
  if (isBuiltIn(bot)) return BUILT_IN_LABEL;
  if (bot && bot.role === "lead") return "Lead";
  const teams = teamsOf(bot, workspaces);
  return teams.length
    ? teams.map((t) => t.name).join(", ")
    : "Not on a dashboard";
}

/** The Dash team's place for each role (the board's words). */
const DASH_PLACE = {
  dashlead: "its lead",
  planner: "plans",
  scout: "looks around",
  builder: "builds",
  checker: "checks",
};

/** A Dash team bot's one team row. */
export function dashTeamRow(bot) {
  return {
    id: "dash",
    name: "Dash team",
    place: DASH_PLACE[bot && bot.role] || "a role",
    adds: BUILT_IN_LABEL,
  };
}

/**
 * Where a bot works on a team, in the board's words: "its lead", "step N
 * of <workflow>" (or "step N"), or "not in the workflow". `role` is
 * TeamPage's botRoles word: "Lead", "Step N" or "Not in the workflow".
 */
export function placeText(role, workflowName = "") {
  if (role === "Lead") return "its lead";
  const m = /^Step (\d+)$/.exec(String(role || ""));
  if (m)
    return workflowName ? `step ${m[1]} of ${workflowName}` : `step ${m[1]}`;
  return "not in the workflow";
}

const folderOf = (team) => {
  const declared =
    (team && Array.isArray(team.declared) && team.declared) || [];
  const values = (team && team.values) || {};
  const f =
    declared.find((s) => s && s.type === "folder" && has(values[s.name])) ||
    null;
  return f ? String(values[f.name]) : null;
};

const repoNames = (team) => {
  const declared =
    (team && Array.isArray(team.declared) && team.declared) || [];
  const values = (team && team.values) || {};
  const out = [];
  for (const s of declared) {
    if (!s || !/repo/i.test(String(s.name || ""))) continue;
    const v = values[s.name];
    const rows = Array.isArray(v) ? v : [];
    for (const r of rows) {
      const n =
        typeof r === "string"
          ? r
          : r && (r.name || r.repo || r.slug || r.url || null);
      if (n)
        out.push(
          String(n)
            .replace(/^.*\//, "")
            .replace(/\.git$/, ""),
        );
    }
  }
  return out;
};

const trackerText = (team) => {
  const declared =
    (team && Array.isArray(team.declared) && team.declared) || [];
  const values = (team && team.values) || {};
  const s = declared.find((x) => x && x.type === "tracker");
  const v = s ? values[s.name] : null;
  if (!v || typeof v !== "object" || !v.project || !TRACKER_INFO[v.source])
    return null;
  return `${sourceLabel(v.source)} ${TRACKER_INFO[v.source].project.toLowerCase()}: ${v.project}`;
};

/**
 * What a team adds to a bot (24): its repos, work folder and tracker, from
 * the team's shared values (`bots.getTeamValues`). A lead "Talks to you for
 * this team"; a bot not in the workflow is "Run by the lead".
 * @param {string} role  botRoles' word ("Lead", "Step N", "Not in the workflow")
 * @param {{ declared?, values? }|null} team
 */
export function teamAdds(role, team = null) {
  if (role === "Lead") return "Talks to you for this team";
  const repos = repoNames(team);
  const tracker = trackerText(team);
  const parts = [
    role === "Not in the workflow" ? "Run by the lead" : null,
    repos.length ? `Works in ${repos.join(", ")}` : null,
    folderOf(team),
    tracker,
  ].filter(Boolean);
  return parts.join(" · ");
}

/**
 * Two of a bot's teams in one work folder (W2): a warning, never a block.
 * @param {Array<{ name: string, folder: string|null }>} teams
 */
export function sharedFolderNote(teams = []) {
  const byFolder = {};
  for (const t of teams || []) {
    if (t && t.folder)
      (byFolder[t.folder] = byFolder[t.folder] || []).push(t.name);
  }
  const hit = Object.entries(byFolder).find(([, names]) => names.length > 1);
  if (!hit) return null;
  const [folder, names] = hit;
  return `${names.join(" and ")} both use ${folder}. If both teams run a job at the same time, they can overwrite each other's changes.`;
}

export { folderOf as teamFolder };
