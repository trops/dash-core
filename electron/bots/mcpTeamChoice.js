/**
 * mcpTeamChoice.js — whether apps connected over MCP may give a team tasks,
 * and may see and change its bots (DASH-373).
 *
 * Each team has its own choice, off until turned on (`takesMcpTasks`,
 * `takesMcpBots` in its settings). With "All teams, including new ones" on
 * (Settings › MCP Server, `mcpBotsAllTeams`) every team is on, except one the
 * user turned off in its own settings (`mcpTasksOff`, `mcpBotsOff`).
 *
 * Turning a team off is the user's word on that team: it stays off until it's
 * turned on there, whatever happens to All teams (John, 2027-01-01). A team
 * never turned off by hand has no such mark, so All teams covers it.
 */
"use strict";

const KINDS = {
  tasks: { own: "takesMcpTasks", off: "mcpTasksOff" },
  bots: { own: "takesMcpBots", off: "mcpBotsOff" },
};

const allTeams = (store) => store.getSettings().mcpBotsAllTeams === true;

/** @param {"tasks"|"bots"} kind */
function teamTakes(store, kind, workspaceId) {
  const { own, off } = KINDS[kind];
  const team = store.getTeamSettings(workspaceId);
  return allTeams(store) ? team[off] !== true : team[own] === true;
}

function setTeamTakes(store, kind, workspaceId, on) {
  const { own, off } = KINDS[kind];
  return store.setTeamSettings(workspaceId, { [own]: !!on, [off]: !on });
}

function setAllTeams(store, on) {
  store.setSettings({ mcpBotsAllTeams: !!on });
}

/** The teams whose own choice is on, and those turned off by hand. */
function botTeams(store) {
  const all = Object.entries(store.listTeamSettings());
  const having = (key) =>
    all.filter(([, t]) => t[key] === true).map(([k]) => k);
  return { teams: having("takesMcpBots"), teamsOff: having("mcpBotsOff") };
}

module.exports = { allTeams, teamTakes, setTeamTakes, setAllTeams, botTeams };
