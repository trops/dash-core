import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBotRun } from "../BotRunControls";
import { openJob } from "../../Jobs/jobText";
import { entryBot, runTeam, testTeam } from "../teamRun";
import { isOff } from "./setupPanelView";
import { SCHEDULE_ONLY, byHandOn } from "../../../utils/dashboardWorkflow";

/**
 * useTeamRunControls — a team's run controls (DASH-329/336): Run now,
 * Pause / Resume, Stop and Test. They were the team
 * strip's; the Workflow screen's header has them now. The command bar's
 * "Run <team> team now" / "Test the <team> team" (`dash:team-command`) are
 * the same actions: a screen with these controls on it takes them, else
 * the bar runs them itself (teamRun).
 *
 *   Run now  the team's first bot in work order, once its setup lets it
 *            take work (teamRun.runTeam)
 *   Pause    every bot of the team, its lead included (TEAM-008 AC1)
 *   Stop     asks first (`confirmStop`), then stops the dashboard's
 *            running jobs and its bots running outside one
 *   Test     the team's self-test (teamRun.testTeam); its job opens. On
 *            the Workflow (`onSetup`, DASH-337) the command bar's Test
 *            opens its Setup panel instead: the Workflow runs no test
 *            job (the owner's call, 2026-12-15)
 *
 * What the last action did is `note` (with `noteFix`: "finish" / "open",
 * the way to the team's setup). `rootRef` goes on the element that holds
 * the controls: only one on screen takes the command bar's commands.
 *
 * @param {object} workspace  the dashboard
 * @param {object} team       useTeamBots(workspace.id)
 * @param {number} [jobsRunning]  its jobs being worked on
 * @param {() => void} [onSetup]  the screen's Setup panel (the Workflow)
 */

const EMPTY = [];
const EMPTY_SET = new Set();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

export function useTeamRunControls({
  workspace,
  team,
  jobsRunning = 0,
  onSetup = null,
}) {
  const members = (team && team.members) || EMPTY;
  const all = (team && team.bots) || EMPTY;
  const lead = (team && team.lead) || null;
  const workspaceId = workspace ? workspace.id : null;
  const running = (team && team.running) || EMPTY;
  const pausedIds = (team && team.pausedIds) || EMPTY_SET;

  const setBotPaused = useCallback(async (botId, pause) => {
    const b = botsApi();
    if (!b) return;
    if (pause && b.pauseBot) await b.pauseBot(botId);
    if (!pause && b.resumeBot) await b.resumeBot(botId);
  }, []);
  const stopBot = useCallback(async (botId) => {
    const b = botsApi();
    if (b && b.stop) await b.stop(botId);
  }, []);
  // useBotRun's view of the bots, from the team (no second load of them).
  const c = useMemo(
    () => ({
      bots: all,
      running,
      paused: pausedIds,
      budgets: {},
      setBotPaused,
      stop: stopBot,
    }),
    [all, running, pausedIds, setBotPaused, stopBot],
  );
  const entry = useMemo(() => entryBot(members), [members]);
  const run = useBotRun(entry, c);
  const [note, setNote] = useState(null);
  const [noteFix, setNoteFix] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);

  const hasMembers = members.length > 0;
  // Paused: its lead and every bot. A package's bots come off with the lead
  // on, which is "8 bots off" (Setup turns them on), not a paused team.
  const paused =
    !!(lead || hasMembers) &&
    (!lead || pausedIds.has(lead.id)) &&
    members.every((b) => isOff(b, pausedIds));
  const runningIds = new Set(running.map((r) => (r && r.id) || r));
  const runningBots = members.filter((b) => runningIds.has(b.id));
  const busy = jobsRunning > 0 || runningBots.length > 0;
  // Only its schedule starts it (DASH-321): Run now and Test show disabled.
  const onlyText = byHandOn(workspace) ? null : SCHEDULE_ONLY;

  const say = (text, fix = false) => {
    setNote(text);
    setNoteFix(fix);
  };

  const togglePause = async () => {
    const pause = !paused;
    say(null);
    for (const b of [lead, ...members].filter(Boolean)) {
      if (isOff(b, pausedIds) !== pause) await setBotPaused(b.id, pause);
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("dash:bots-pause-changed"));
    }
    if (team && team.refresh) team.refresh();
    say(pause ? "The team is paused." : "The team is back on.");
  };

  const stopAll = async () => {
    setConfirmStop(false);
    const b = botsApi();
    let jobs = [];
    try {
      jobs =
        b && b.listJobs
          ? (await b.listJobs(workspaceId, { open: true })) || []
          : [];
    } catch (_e) {
      jobs = [];
    }
    const going = jobs.filter((j) => j && j.status === "running");
    for (const j of going) {
      if (b && b.stopJob) await b.stopJob(j.id);
    }
    for (const bot of runningBots) await stopBot(bot.id);
    say(
      going.length
        ? `Stopped ${plural(going.length, "job", "jobs")}.`
        : "Stopped.",
    );
  };

  const runNow = async () => {
    say(null);
    const r = await runTeam(workspaceId, {
      bots: all,
      pausedIds,
      onStart: (text) => say(text),
    });
    say(r.text, r.fix ? "finish" : false);
  };

  const test = async () => {
    say(null);
    setTesting(true);
    try {
      const r = await testTeam(workspaceId);
      say(r.text, r.fix ? "open" : false);
      if (r.jobId) openJob(r.jobId);
    } finally {
      setTesting(false);
    }
  };

  const canRunNow =
    hasMembers && !onlyText && run.canRun && !run.isRunning && !run.isOver;

  // The command bar's commands: true when these controls took it.
  const commands = useRef(null);
  commands.current = (action) => {
    if (!hasMembers) return false;
    if (onlyText && (action === "run" || (action === "test" && !onSetup))) {
      say(onlyText);
      return true;
    }
    if (action === "run" && canRunNow) {
      runNow();
      return true;
    }
    if (action === "test" && onSetup) {
      onSetup();
      return true;
    }
    if (action === "test" && !testing) {
      test();
      return true;
    }
    return false;
  };
  const rootRef = useRef(null);
  useEffect(() => {
    const on = (e) => {
      const d = (e && e.detail) || {};
      if (workspaceId == null || String(d.workspaceId) !== String(workspaceId))
        return;
      // Only controls on screen answer; else the bar runs it and toasts.
      const el = rootRef.current;
      if (!el || !el.getClientRects().length) return;
      if (commands.current && commands.current(d.action)) d.handled = true;
    };
    window.addEventListener("dash:team-command", on);
    return () => window.removeEventListener("dash:team-command", on);
  }, [workspaceId]);

  return {
    rootRef,
    jobsRunning,
    hasMembers,
    paused,
    busy,
    runningBots,
    onlyText,
    canRunNow,
    testing,
    note: note || onlyText,
    noteFix: note ? noteFix : false,
    clearNote: () => say(null),
    confirmStop,
    setConfirmStop,
    runNow,
    togglePause,
    stopAll,
    test,
  };
}

export default useTeamRunControls;
