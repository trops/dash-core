/**
 * teamRun — a team's Run now and its self-test, from anywhere (DASH-311):
 * the team strip's Run now and Test and the command bar's "Run <team> team
 * now" / "Test the <team> team" all call these, for any dashboard's team,
 * whether its strip is on screen or not.
 *
 *   runTeam(workspaceId)   the team's first bot in work order runs, after
 *                          the team's setup status says it can take work
 *                          (DASH-119); { ok, text, fix, entry }
 *   testTeam(workspaceId)  the team's self-test (bots.testTeam):
 *                          { ok, text, jobId, fix }
 *
 * `text` is what to say; `fix` means "can't start: the team's setup is
 * where to fix it" (for Run now, the bot that needs it when there is one).
 */
import { diagramEdges } from "./teamDiagram";
import { helperIds, workOrder } from "./teamFlow";
import { lastSetupCheck } from "./teamSetupStore";
import { cantStartText, teamSetupStatus } from "../../utils/teamSetupStatus";
import { scheduleOnlyText } from "../../utils/dashboardWorkflow";
import { isOnTeam } from "./teamUtils";

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

const same = (a, b) => a != null && b != null && String(a) === String(b);
const isMember = (b) => !!b && b.role !== "lead" && b.system !== "dash-team";

/**
 * The bot a team's Run now starts: the first in work order (the diagram's
 * first column — a chain's start), else the first member.
 */
export function entryBot(members = []) {
  const list = (members || []).filter(Boolean);
  if (!list.length) return null;
  const edges = diagramEdges(list, null);
  const columns = workOrder(list, edges, helperIds(list, edges));
  const id = columns.length ? columns[0].main : null;
  return list.find((b) => b.id === id) || list[0];
}

/** What a bot's run came back as, in words (Run now, everywhere). */
export function runResultText(res, { name = "It", wasPaused = false } = {}) {
  if (res && res.skipped)
    return `It didn't run: ${res.reason || "it was skipped"}.`;
  // Stopped by you (or Dash quitting) before it finished.
  if (res && (res.status === "stopped" || res.status === "interrupted"))
    return "It was stopped before it finished.";
  if (res && res.status === "failed")
    return `The run failed: ${res.error || "no details"}.`;
  return wasPaused
    ? `It worked. ${name} is still paused — turn it on?`
    : "It worked.";
}

async function teamBotsOf(workspaceId, bots) {
  if (Array.isArray(bots)) {
    // Every bot on the team, one on several teams too (DASH-347).
    return bots.filter((b) => isOnTeam(b, workspaceId));
  }
  const api = botsApi();
  if (!api || !api.list) return [];
  try {
    const all = (await api.list()) || [];
    return all.filter((b) => isOnTeam(b, workspaceId));
  } catch (_e) {
    return [];
  }
}

async function teamValuesOf(workspaceId) {
  const api = botsApi();
  if (!api) return null;
  try {
    if (api.getTeamValues)
      return (await api.getTeamValues(workspaceId)) || null;
    if (api.getTeamSettings)
      return (await api.getTeamSettings(workspaceId)) || null;
  } catch (_e) {
    return null;
  }
  return null;
}

/**
 * Can the team take work now? The same status its Setup badge and Run now
 * use: its bots as saved, its team settings and the last Check setup.
 * @returns {Promise<{ text: string|null, first: object|null }>} why not
 *   (null: it can), and the first bot to fix
 */
export async function teamCantStart(workspaceId, teamBots) {
  // Only its schedule starts it (DASH-321): not a setup thing to fix.
  const only = scheduleOnlyText(workspaceId);
  if (only) return { text: only, first: null, scheduleOnly: true };
  const status = teamSetupStatus({
    bots: teamBots,
    team: await teamValuesOf(workspaceId),
    check: lastSetupCheck(workspaceId),
  });
  return { text: cantStartText(status), first: status.first || null };
}

/**
 * Run now for a team: its entry bot runs, if its setup lets it.
 * @param {string|number} workspaceId
 * @param {object} [o]
 * @param {object[]} [o.bots]  the team's bots (its strip has them); read
 *   from the main process when not given
 * @param {Set<string>} [o.pausedIds]  who's paused; read when not given
 * @param {(text) => void} [o.onStart]  once the bot has been asked to run
 */
export async function runTeam(workspaceId, { bots, pausedIds, onStart } = {}) {
  const api = botsApi();
  if (!api || !api.run) {
    return { ok: false, text: "This version of Dash can't run a team yet." };
  }
  const teamBots = await teamBotsOf(workspaceId, bots);
  const entry = entryBot(teamBots.filter(isMember));
  if (!entry) {
    return {
      ok: false,
      text: "This team has no bots to run yet: add a bot to it.",
      fix: null,
    };
  }
  const cant = await teamCantStart(workspaceId, teamBots);
  if (cant.text) {
    const fix = cant.scheduleOnly ? null : cant.first || true;
    return { ok: false, text: cant.text, fix, entry };
  }
  let wasPaused = false;
  if (pausedIds) wasPaused = pausedIds.has(entry.id);
  else if (api.getPauseState) {
    try {
      const p = await api.getPauseState();
      wasPaused = ((p && p.bots) || []).some((id) => same(id, entry.id));
    } catch (_e) {
      wasPaused = false;
    }
  }
  if (onStart) onStart("Running…");
  try {
    // It runs for this team (DASH-347: a bot on several teams).
    const res = await api.run(entry.id, undefined, false, { workspaceId });
    const failed =
      !!(res && res.skipped) ||
      (!!res && ["stopped", "interrupted", "failed"].includes(res.status));
    return {
      ok: !failed,
      text: runResultText(res, { name: entry.name, wasPaused }),
      fix: null,
      entry,
    };
  } catch (err) {
    return {
      ok: false,
      text: (err && err.message) || "Couldn't start the bot.",
      fix: null,
      entry,
    };
  }
}

/**
 * The team's self-test (the Test button): a test job on its test item.
 * Setup problems fail the job's first step, saying why; what stops it
 * from starting (no test item, no chain) comes back as `fix`.
 */
export async function testTeam(workspaceId) {
  const only = scheduleOnlyText(workspaceId); // DASH-321
  if (only) return { ok: false, text: only };
  const api = botsApi();
  if (!api || !api.testTeam) {
    return {
      ok: false,
      text: "This version of Dash can't run a self-test yet.",
    };
  }
  try {
    const r = await api.testTeam(workspaceId);
    if (r && r.error)
      return { ok: false, text: r.error, fix: r.scheduleOnly ? null : true };
    return {
      ok: true,
      text:
        r && r.item && r.item.id
          ? `The self-test started on ${r.item.id}.`
          : "The self-test started.",
      jobId: (r && r.jobId) || null,
    };
  } catch (e) {
    return {
      ok: false,
      text: (e && e.message) || "Couldn't start it.",
      fix: true,
    };
  }
}
