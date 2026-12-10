import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Button,
  Button2,
  Button3,
  ButtonIcon3,
  Card,
  ChatAvatar,
  ConfirmationModal,
  FontAwesomeIcon,
  StatusBadge,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { scheduleLabel } from "../Create/planChecklist";
import { useBotRun } from "./BotRunControls";
import { useSetupSteps } from "./useTeamSetup";
import { TeamSetupSheet } from "./TeamSetupSheet";
import { openJob } from "./TeamSetupChecklist";
import { entryBot, runTeam, testTeam } from "./teamRun";
import { SCHEDULE_ONLY, byHandOn } from "../../utils/dashboardWorkflow";
import { setupCountText } from "../../utils/teamChecklist";

/**
 * TeamStrip — a dashboard's team on the dashboard itself (DASH-290; drawn
 * as the approved Main board, DASH-308): its bots' faces (small grey
 * circles), "<team> · N bots", when it next runs and what it's doing, then
 * Run now, Pause / Resume, Stop, Test, ● Setup N/5 and + Add bot. The team's
 * name opens the team view (the stage's Bots view; DASH-307 makes it the
 * Workflow screen); "N jobs running" opens its jobs. What needs you is in
 * the Planner rail's Inbox, not here.
 *
 * Built on what the Bots view uses: useTeamBots (`team`: its bots, who's
 * running and who's paused — reloaded whenever any of that changes,
 * wherever it was changed), useBotRun for Run now (the team's first bot in
 * work order, as the diagram lays it out), useSetupSteps for Setup's count
 * (the Team setup board's five steps, DASH-311), and the team's self-test
 * (bots.testTeam). Setup opens in place (TeamSetupSheet). A team that is only its lead gets a small strip: its
 * face, what needs attention, + Add bot and ⋯.
 *
 * The count is every bot of the team, the lead included, as the Bots view
 * counts it.
 *
 * @param {object} workspace  the dashboard
 * @param {object} team       useTeamBots(workspace.id)
 * @param {number} [jobsRunning]  its jobs being worked on
 * @param {() => void} [onOpenTeam]  the team view (Bots view)
 * @param {() => void} [onOpenJobs]  its jobs (Jobs view)
 * @param {(target) => void} [onOpenAttention]  the bot the team's badge
 *   is about (team.badge.target)
 */

const SHOWN = 4;
const EMPTY = [];
const EMPTY_SET = new Set();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

/** "Tr" — a bot's face: the first two letters of its name. */
export function initialsOf(bot) {
  const name = String((bot && (bot.name || bot.id)) || "?").trim();
  const letters = name.replace(/[^A-Za-z0-9]/g, "");
  const two = (letters || name).slice(0, 2);
  return two.charAt(0).toUpperCase() + two.slice(1).toLowerCase();
}

// The bot a team's Run now starts (DASH-311: shared with the command bar).
export { entryBot };

/** "Next run every weekday at 9:00 AM", or what starts it. */
export function nextRunText(members = [], entry = null) {
  const cronOf = (b) => {
    const s = ((b && b.schedules) || []).find((x) => x && x.cron);
    return s ? s.cron : null;
  };
  const cron =
    cronOf(entry) || (members || []).map(cronOf).find(Boolean) || null;
  if (cron) {
    const when = scheduleLabel(cron);
    if (when) return `Next run ${when}`;
  }
  return "No schedule · runs when you start it";
}

export const TeamStrip = ({
  workspace,
  team,
  jobsRunning = 0,
  onOpenTeam = null,
  onOpenJobs = null,
  onOpenAttention = null,
}) => {
  const { muted, strong } = useConfigTokens();
  const members = (team && team.members) || EMPTY;
  const all = (team && team.bots) || EMPTY;
  const lead = (team && team.lead) || null;
  const workspaceId = workspace ? workspace.id : null;
  const running = (team && team.running) || EMPTY;
  const pausedIds = (team && team.pausedIds) || EMPTY_SET;
  // useBotRun's view of the bots, from the team (no second load of them).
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
  const setup = useSetupSteps(workspaceId, members, pausedIds);
  const [note, setNote] = useState(null);
  // The note's next step: the team's setup (a self-test needs its test
  // item there).
  const [noteFix, setNoteFix] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);

  // The command bar's "Run <team> team now" and "Test the <team> team"
  // (DASH-311): the same as this strip's Run now and Test.
  const commands = useRef(null);
  const stripRef = useRef(null);
  useEffect(() => {
    const on = (e) => {
      const d = (e && e.detail) || {};
      if (workspaceId == null || String(d.workspaceId) !== String(workspaceId))
        return;
      // Only a strip on screen answers; else the bar runs it and toasts.
      const el = stripRef.current;
      if (!el || !el.getClientRects().length) return;
      if (commands.current && commands.current(d.action)) d.handled = true;
    };
    window.addEventListener("dash:team-command", on);
    return () => window.removeEventListener("dash:team-command", on);
  }, [workspaceId]);

  if (!workspace || !all.length) return null;
  const hasMembers = members.length > 0;

  const paused = hasMembers && members.every((b) => pausedIds.has(b.id));
  const runningIds = new Set(running.map((r) => (r && r.id) || r));
  const runningBots = members.filter((b) => runningIds.has(b.id));
  const busy = jobsRunning > 0 || runningBots.length > 0;
  const setupOk = setup.done >= setup.total;

  // One line says what the last action did: a new one replaces Run now's.
  // fix: "finish" (Run now refused: the setup) or "open" (a self-test).
  const say = (text, fix = false) => {
    setNote(text);
    setNoteFix(fix);
  };
  const openSetup = () => setSetupOpen(true);

  const togglePause = async () => {
    const pause = !paused;
    say(null);
    for (const b of members) {
      if (pausedIds.has(b.id) !== pause) await setBotPaused(b.id, pause);
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("dash:bots-pause-changed"));
    }
    say(pause ? "The team is paused." : "The team is back on.");
  };

  // Stop: every job of this dashboard still being worked on, and any of
  // its bots running outside one.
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

  // Run now: the team's first bot in work order, once its setup lets it
  // take work (teamRun, shared with the command bar).
  const runNow = async () => {
    say(null);
    const r = await runTeam(workspaceId, {
      bots: all,
      pausedIds,
      onStart: (text) => say(text),
    });
    say(r.text, r.fix ? "finish" : false);
  };

  // Test: the team's self-test (the setup sheet's first job): its chain's
  // first bot on the test item, as a test job, which opens on the Jobs
  // page. Setup problems fail that job's first step, saying why.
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

  // Only its schedule starts it (DASH-321): Run now and Test show disabled.
  const onlyText = byHandOn(workspace) ? null : SCHEDULE_ONLY;

  // The command bar's commands: true when this strip took it.
  commands.current = (action) => {
    if (!hasMembers) return false;
    if (onlyText && (action === "run" || action === "test")) {
      say(onlyText);
      return true;
    }
    if (action === "run" && run.canRun && !run.isRunning && !run.isOver) {
      runNow();
      return true;
    }
    if (action === "test" && !testing) {
      test();
      return true;
    }
    return false;
  };

  // + Add bot: the Add bot window (DASH-288), joining this team.
  const addBot = () =>
    window.dispatchEvent(
      new CustomEvent("dash:new-bot", { detail: { workspaceId } }),
    );
  // A face: that bot's settings window (DASH-287).
  const openBot = (bot) =>
    window.dispatchEvent(
      new CustomEvent("dash:open-bot", { detail: { botId: bot.id } }),
    );

  // The lead first, then its bots, as the Bots view lists them.
  const faces = [lead, ...members].filter(Boolean);
  const shown = faces.slice(0, SHOWN);
  const more = faces.length - shown.length;
  const badge = team && team.badge && team.badge.count ? team.badge : null;
  const said = note || onlyText;
  const runningWord =
    jobsRunning > 0
      ? `${plural(jobsRunning, "job", "jobs")} running`
      : `${plural(runningBots.length, "bot", "bots")} running`;

  return (
    <section aria-label="Team" data-testid="team-strip" ref={stripRef}>
      <Card variant="outline" padding="px-3.5 py-3" rounded="rounded-xl">
        <div className="flex flex-row flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex flex-row flex-wrap items-center gap-3 min-w-0">
            {/* The faces, as the board draws them: small grey circles,
                each ringed in the strip's colour so they overlap neatly. */}
            <span
              className="flex flex-row items-center"
              aria-hidden="true"
              data-testid="team-faces"
            >
              {[...shown, ...(more > 0 ? [null] : [])].map((b, i) => (
                <span
                  key={b ? b.id : "more"}
                  className="flex rounded-full"
                  title={
                    b
                      ? b.name
                      : faces
                          .slice(SHOWN)
                          .map((x) => x.name)
                          .join(", ")
                  }
                  style={{
                    width: 30,
                    height: 30,
                    boxSizing: "border-box",
                    border: "2px solid var(--raised)",
                    marginLeft: i ? -6 : 0,
                  }}
                >
                  <ChatAvatar
                    variant="soft"
                    className="h-full w-full rounded-full text-xs"
                  >
                    {b ? initialsOf(b) : `+${more}`}
                  </ChatAvatar>
                </span>
              ))}
            </span>
            <div className="flex flex-col min-w-0">
              {/* The team's name opens the team (its bots and how work
                  moves between them). */}
              <button
                type="button"
                className={`text-left text-sm font-semibold ${strong}`}
                title="Open the team"
                onClick={onOpenTeam || undefined}
                disabled={!onOpenTeam}
                data-testid="team-name"
              >
                {`${workspace.name || "This dashboard"} team · ${plural(
                  all.length,
                  "bot",
                  "bots",
                )}`}
              </button>
              <span
                className="text-xs dr-role-faint"
                style={{ fontSize: 12.5 }}
                data-testid="team-next-run"
              >
                {hasMembers
                  ? nextRunText(members, entry)
                  : "Only its lead · add a bot to give it work"}
              </span>
            </div>
            {paused ? (
              <StatusBadge dot={false} state="neutral">
                Paused
              </StatusBadge>
            ) : busy ? (
              <button
                type="button"
                className="rounded-full"
                // A bot running outside a job isn't in Jobs: the team then.
                onClick={
                  (jobsRunning > 0 ? onOpenJobs : onOpenTeam) || undefined
                }
                data-testid="team-running"
              >
                <StatusBadge dot={false} state="info">
                  {runningWord}
                </StatusBadge>
              </button>
            ) : null}
            {badge ? (
              <button
                type="button"
                className="rounded-full"
                title={badge.label || undefined}
                onClick={
                  onOpenAttention && badge.target
                    ? () => onOpenAttention(badge.target)
                    : onOpenTeam || undefined
                }
                data-testid="team-attention"
              >
                <StatusBadge dot={false} state="warning">
                  {badge.label || `${badge.count} need attention`}
                </StatusBadge>
              </button>
            ) : null}
          </div>
          <div className="flex flex-row flex-wrap items-center gap-2">
            {hasMembers ? (
              <>
                <Button
                  onClick={runNow}
                  disabled={
                    !!onlyText || !run.canRun || run.isRunning || run.isOver
                  }
                >
                  <span className="inline-flex items-center gap-1.5">
                    <FontAwesomeIcon icon="play" className="h-3 w-3" />
                    Run now
                  </span>
                </Button>
                <ButtonIcon3
                  variant="outline"
                  icon={paused ? "play" : "pause"}
                  ariaLabel={paused ? "Resume" : "Pause"}
                  tooltip={paused ? "Resume the team" : "Pause the team"}
                  className="h-9 w-9 font-medium"
                  onClick={togglePause}
                />
                <Button2 onClick={() => setConfirmStop(true)} disabled={!busy}>
                  <span className="inline-flex items-center gap-1.5">
                    <FontAwesomeIcon icon="stop" className="h-3 w-3" />
                    Stop
                  </span>
                </Button2>
                <Button2 onClick={test} disabled={!!onlyText || testing}>
                  <span className="inline-flex items-center gap-1.5">
                    <FontAwesomeIcon icon="flask" className="h-3 w-3" />
                    Test
                  </span>
                </Button2>
                <Button2 onClick={openSetup}>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      data-testid="team-setup-dot"
                      style={{
                        color: setupOk ? "var(--st-done)" : "var(--st-wait)",
                      }}
                    >
                      ●
                    </span>
                    {setupCountText(setup)}
                  </span>
                </Button2>
              </>
            ) : null}
            <Button3 onClick={addBot}>+ Add bot</Button3>
          </div>
        </div>
        {said ? (
          <div
            role="status"
            className={`mt-2 text-sm ${muted}`}
            data-testid="team-strip-status"
          >
            {said}
            {noteFix ? (
              <>
                {" "}
                <button
                  type="button"
                  className={`underline ${strong}`}
                  onClick={() => {
                    say(null);
                    openSetup();
                  }}
                >
                  {noteFix === "finish" ? "Finish setup ›" : "Open setup ›"}
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </Card>
      <ConfirmationModal
        isOpen={confirmStop}
        setIsOpen={setConfirmStop}
        title="Stop the team's work?"
        message={
          jobsRunning > 0
            ? `This stops ${plural(jobsRunning, "job", "jobs")} on ${workspace.name || "this dashboard"} where they are.`
            : "This stops the bots that are running now."
        }
        confirmLabel="Stop"
        cancelLabel="Keep going"
        variant="danger"
        onConfirm={stopAll}
        onCancel={() => setConfirmStop(false)}
      />
      <TeamSetupSheet
        open={setupOpen}
        workspace={workspace}
        bots={members}
        botCount={all.length}
        pausedIds={pausedIds}
        onClose={() => setSetupOpen(false)}
        onOpenWorkflow={onOpenTeam}
      />
    </section>
  );
};

export default TeamStrip;
