/**
 * teams.js
 *
 * A dashboard's team is the set of bots that are members of it (bot-teams PRD
 * TEAM-001). A bot on a team is a member, not a copy (DASH-347, John
 * 2026-12-11): one bot can be on several teams. Its own setup (SOUL.md,
 * skills, tools, model, cap) is the same on every team; a team only adds
 * context (brief, shared values, connections) and placement.
 *
 * Data model:
 *   bot.teams        [workspaceId, …]  every team it's on, as strings, in the
 *                    order it joined them; [] when unassigned.
 *   bot.workspaceId  teams[0] or null: its first ("home") team. Kept for
 *                    back-compat: older readers and saves still work.
 *   bot.teamSessions { [workspaceId]: { session, chatSession } } for every
 *                    team but the first, whose sessions stay in
 *                    bot.session / bot.chatSession. What a bot keeps between
 *                    jobs stays per team.
 *
 * A bot saved before DASH-347 has only `workspaceId`; it reads as
 * `teams: [workspaceId]` and the store writes the list on load.
 *
 * Pure (NFR-006): no Electron, no I/O — the store and pause controller are
 * passed in.
 */
"use strict";

/** Dashboard ids are compared as strings; empty → null (unassigned). */
function normalizeWorkspaceId(id) {
  if (id === undefined || id === null || id === "") return null;
  return String(id);
}

function uniqueIds(list) {
  const out = [];
  for (const id of Array.isArray(list) ? list : []) {
    const n = normalizeWorkspaceId(id);
    if (n !== null && !out.includes(n)) out.push(n);
  }
  return out;
}

/**
 * Every team a bot is on, as strings, its first team first. A bot with no
 * `teams` list (saved before DASH-347) is on its `workspaceId`'s team. A
 * `workspaceId` missing from the list (an older save that moved it) is
 * counted first.
 * @returns {string[]}
 */
function teamIdsOf(bot) {
  if (!bot) return [];
  const teams = uniqueIds(bot.teams);
  const ws = normalizeWorkspaceId(bot.workspaceId);
  if (ws !== null && !teams.includes(ws)) teams.unshift(ws);
  return teams;
}

/** The bot's first team (its `workspaceId`), or null when unassigned. */
function primaryTeamOf(bot) {
  return teamIdsOf(bot)[0] || null;
}

/**
 * Is the bot a member of this dashboard's team? `null` asks whether it's
 * unassigned (on no team).
 */
function isOnTeam(bot, workspaceId) {
  if (!bot) return false;
  const want = normalizeWorkspaceId(workspaceId);
  const teams = teamIdsOf(bot);
  return want === null ? teams.length === 0 : teams.includes(want);
}

/** Leads are one per team; the Dash team is the app's own. */
function canJoinOtherTeams(bot) {
  return !!bot && bot.role !== "lead" && bot.system !== "dash-team";
}

/** The stored sessions of one team the bot is on. */
function sessionsFor(bot, workspaceId) {
  const ws = normalizeWorkspaceId(workspaceId);
  if (!bot) return { session: null, chatSession: undefined };
  if (ws === null || ws === primaryTeamOf(bot)) {
    return { session: bot.session ?? null, chatSession: bot.chatSession };
  }
  const kept = (bot.teamSessions && bot.teamSessions[ws]) || {};
  return { session: kept.session ?? null, chatSession: kept.chatSession };
}

/**
 * The bot as it runs for one of its teams: `workspaceId` is that team, so
 * its settings, shared values, brief, memory, budget and events are that
 * team's, and its sessions are the ones kept for that team. Its own setup
 * is unchanged. A team it isn't on (or null) gives the bot as stored.
 */
function asTeamMember(bot, workspaceId) {
  const ws = normalizeWorkspaceId(workspaceId);
  if (!bot || ws === null || !isOnTeam(bot, ws)) return bot;
  const teams = teamIdsOf(bot);
  if (ws === teams[0] && normalizeWorkspaceId(bot.workspaceId) === ws) {
    return bot;
  }
  const { session, chatSession } = sessionsFor(bot, ws);
  const view = { ...bot, teams, workspaceId: ws, session };
  if (chatSession === undefined) delete view.chatSession;
  else view.chatSession = chatSession;
  return view;
}

/**
 * The team a run is for: the first of `candidates` (the job's team, the
 * event's, an explicit one) the bot is on, else its first team.
 */
function runTeamOf(bot, candidates = []) {
  for (const c of candidates) {
    const ws = normalizeWorkspaceId(c);
    if (ws !== null && isOnTeam(bot, ws)) return ws;
  }
  return primaryTeamOf(bot);
}

/**
 * Sessions re-keyed for a new team list: each team keeps its own; a new
 * first team that has none takes over the old first team's when that team
 * left (a move keeps its conversation, as before DASH-347).
 * @returns {{ session, chatSession, teamSessions }}
 */
function rekeySessions(bot, nextTeams) {
  const before = teamIdsOf(bot);
  const byTeam = new Map(before.map((ws) => [ws, sessionsFor(bot, ws)]));
  const oldFirst = before[0] || null;
  const newFirst = nextTeams[0] || null;
  let first;
  if (newFirst !== null && byTeam.has(newFirst)) {
    first = byTeam.get(newFirst);
  } else if (oldFirst === null || !nextTeams.includes(oldFirst)) {
    first = { session: bot.session ?? null, chatSession: bot.chatSession };
  } else {
    first = { session: null, chatSession: undefined };
  }
  const teamSessions = {};
  for (const ws of nextTeams.slice(1)) {
    const kept = byTeam.get(ws);
    if (kept && (kept.session != null || kept.chatSession != null)) {
      teamSessions[ws] = {
        session: kept.session ?? null,
        chatSession: kept.chatSession ?? null,
      };
    }
  }
  // chatSession undefined: its chat falls back to its job session, as a bot
  // saved before there was a chat session does.
  return {
    session: first.session ?? null,
    chatSession: first.chatSession,
    teamSessions,
  };
}

/**
 * The membership a bot update leaves (BotStore.update). An explicit,
 * changed `teams` list wins. Otherwise a `workspaceId`:
 *   - null           → unassigned (on no team), as the Team field did;
 *   - a team it's on → no change (a team view saved back, or a no-op);
 *   - another team   → moved: that team replaces its first team.
 * @returns {null|{ teams: string[], workspaceId: string|null }} null when the
 *   patch doesn't touch membership
 */
function teamsAfterPatch(existing, patch) {
  if (!patch || typeof patch !== "object") return null;
  const before = teamIdsOf(existing);
  const hasTeams = Array.isArray(patch.teams);
  const hasWs = Object.prototype.hasOwnProperty.call(patch, "workspaceId");
  if (!hasTeams && !hasWs) return null;
  let teams = before;
  const listed = hasTeams ? uniqueIds(patch.teams) : null;
  const changedList =
    !!listed &&
    (listed.length !== before.length || listed.some((t, i) => t !== before[i]));
  if (changedList) {
    teams = listed;
    const ws = hasWs ? normalizeWorkspaceId(patch.workspaceId) : null;
    // A team field changed in the same save as the list: it's on it too.
    if (ws !== null && !teams.includes(ws)) teams = [ws, ...teams];
  } else if (hasWs) {
    const ws = normalizeWorkspaceId(patch.workspaceId);
    if (ws === null) teams = [];
    else if (!before.includes(ws)) teams = [ws, ...before.slice(1)];
  }
  return { teams, workspaceId: teams[0] || null };
}

/**
 * A dashboard's bots, each as it runs for that team (asTeamMember); `null`
 * lists the unassigned bots.
 */
function teamOf(bots, workspaceId) {
  if (!Array.isArray(bots)) return [];
  return bots
    .filter((b) => isOnTeam(b, workspaceId))
    .map((b) => asTeamMember(b, workspaceId));
}

/**
 * The bot as it is on the first of `workspaces` it's on, or null when it's
 * on none of them (a bot on several teams is listed once).
 */
function onFirstOf(bot, workspaces) {
  const w = (workspaces || []).find((x) => x && isOnTeam(bot, x.id));
  return w ? asTeamMember(bot, w.id) : null;
}

/** Every team a bot is on, with its dashboard's name: [{ id, name }]. */
function namedTeamsOf(bot, workspaces) {
  return teamIdsOf(bot).map((id) => {
    const w = (workspaces || []).find(
      (x) => x && normalizeWorkspaceId(x.id) === id,
    );
    return { id, name: (w && (w.name || w.label)) || null };
  });
}

/**
 * A dashboard was deleted: its bots leave its team. One on no other team
 * becomes unassigned AND paused — never deleted, and never left running
 * somewhere unexpected. One still on another team keeps working there. Its
 * lead is the exception: it only leads that dashboard, so it's removed
 * (`deleteLead`) instead of waiting under Unassigned with nothing to lead.
 * @returns {string[]} ids of the bots that left the team
 */
function unassignTeam({ store, pause, deleteLead = null }, workspaceId) {
  const ws = normalizeWorkspaceId(workspaceId);
  if (ws === null) return [];
  const moved = [];
  for (const bot of store.list().filter((b) => isOnTeam(b, ws))) {
    try {
      if (deleteLead && bot.role === "lead") {
        deleteLead(bot.id);
        continue;
      }
      const rest = teamIdsOf(bot).filter((t) => t !== ws);
      // A helper's step on its line goes with the line (botJobs.js).
      if (bot.doesJob && !rest.length && store.delete) {
        store.delete(bot.id);
        continue;
      }
      if (typeof store.removeFromTeam === "function") {
        store.removeFromTeam(bot.id, ws);
      } else {
        store.update(bot.id, { teams: rest, workspaceId: rest[0] || null });
      }
      if (!rest.length) pause.pauseBot(bot.id);
      moved.push(bot.id);
    } catch (_e) {
      // One bad record mustn't strand the rest of the team.
    }
  }
  return moved;
}

module.exports = {
  normalizeWorkspaceId,
  teamIdsOf,
  primaryTeamOf,
  isOnTeam,
  canJoinOtherTeams,
  sessionsFor,
  asTeamMember,
  runTeamOf,
  rekeySessions,
  teamsAfterPatch,
  teamOf,
  onFirstOf,
  namedTeamsOf,
  unassignTeam,
};
