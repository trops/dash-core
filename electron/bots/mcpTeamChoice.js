/**
 * mcpTeamChoice.js — whether apps connected over MCP may give a team tasks,
 * and may see and change its bots (DASH-373).
 *
 * Each team has its own choice, off until turned on (`takesMcpTasks`,
 * `takesMcpBots` in its settings). With "All teams, including new ones" on
 * (Settings › MCP Server, `mcpBotsAllTeams`) every team is on, except one
 * turned off since in its own settings (`mcpTasksOff`, `mcpBotsOff`).
 *
 * A team's switch always sets both: one turned off while All teams is on
 * stays off when All teams is turned off too, so that never opens a team the
 * user closed.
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
  return store.setTeamSettings(workspaceId, {
    [own]: !!on,
    [off]: !on && allTeams(store),
  });
}

/** Turning it on turns every team on, the ones turned off before too. */
function setAllTeams(store, on) {
  if (on && !allTeams(store)) {
    for (const [id, team] of Object.entries(store.listTeamSettings())) {
      if (team.mcpTasksOff || team.mcpBotsOff)
        store.setTeamSettings(id, { mcpTasksOff: false, mcpBotsOff: false });
    }
  }
  store.setSettings({ mcpBotsAllTeams: !!on });
}

/** The teams whose own choice is on, and those off while All teams is on. */
function botTeams(store) {
  const all = Object.entries(store.listTeamSettings());
  const having = (key) =>
    all.filter(([, t]) => t[key] === true).map(([k]) => k);
  return { teams: having("takesMcpBots"), teamsOff: having("mcpBotsOff") };
}

module.exports = { allTeams, teamTakes, setTeamTakes, setAllTeams, botTeams };
