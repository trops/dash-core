import React, { useCallback, useMemo, useState } from "react";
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
  SubHeading3,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { avatarFamily } from "../AppPages/botSummary";
import { OverflowMenu } from "../AppPages/ManageLayout";
import { scheduleLabel } from "../Create/planChecklist";
import { useBotRun } from "./BotRunControls";
import { useTeamSetup } from "./useTeamSetup";
import { TeamSetupModal } from "./TeamSetupModal";
import { openJob } from "./TeamSetupChecklist";
import { diagramEdges } from "./teamDiagram";
import { helperIds, workOrder } from "./teamFlow";

/**
 * TeamStrip — a dashboard's team on the dashboard itself (DASH-290, the
 * dash-react Screens/Main story): its bots' faces, "<team> · N bots", when
 * it next runs and what it's doing, then Run now, Pause / Resume, Stop,
 * Test, Setup and + Add bot. ⋯ opens the team diagram and its jobs
 * (the stage's Bots and Jobs views, which no longer have a switch in the
 * header).
 *
 * Built on what the Bots view uses: useTeamBots (`team`: its bots, who's
 * running and who's paused — reloaded whenever any of that changes,
 * wherever it was changed), useBotRun for Run now (the team's first bot in
 * work order, as the diagram lays it out), useTeamSetup for Setup, and the
 * team's self-test (bots.testTeam). Setup opens in place
 * (TeamSetupModal). A team that is only its lead gets a small strip: its
 * face, what needs attention, + Add bot and ⋯.
 *
 * The count is every bot of the team, the lead included, as the Bots view
 * counts it.
 *
 * @param {object} workspace  the dashboard
 * @param {object} team       useTeamBots(workspace.id)
 * @param {number} [jobsRunning]  its jobs being worked on
 * @param {number} [needsYou]     its jobs and goals waiting for the user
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

/**
 * The Setup button's words: the team's setup status, the same one its
 * badge shows everywhere (DASH-119) — "Setup" when it's ready, "Setup · 2"
 * when two bots need something, "Setup · untested" after a change. Not the
 * mockup's "5/5": the setup checklist's count needs the team's repos read
 * from GitHub, too slow for every dashboard view, and a second count here
 * would disagree with it.
 */
export function setupLabel(setup) {
  if (!setup || (setup.ready && !setup.untested)) return "Setup";
  if (setup.ready) return "Setup · untested";
  return setup.short || "Setup";
}

export const TeamStrip = ({
  workspace,
  team,
  jobsRunning = 0,
  needsYou = 0,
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
  const setup = useTeamSetup(workspaceId, all);
  const [note, setNote] = useState(null);
  // The note's next step: the team's setup (a self-test needs its test
  // item there).
  const [noteFix, setNoteFix] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);

  if (!workspace || !all.length) return null;
  const hasMembers = members.length > 0;

  const paused = hasMembers && members.every((b) => pausedIds.has(b.id));
  const runningIds = new Set(running.map((r) => (r && r.id) || r));
  const runningBots = members.filter((b) => runningIds.has(b.id));
  const busy = jobsRunning > 0 || runningBots.length > 0;
  const setupOk = setup.ready && !setup.untested;

  // One line says what the last action did: a new one replaces Run now's.
  const say = (text, fix = false) => {
    run.setRunStatus(null);
    run.setRunFix(null);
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

  // Test: the team's self-test (the setup checklist's step 4): its chain's
  // first bot on the test item, as a test job, which opens on the Jobs
  // page. Setup problems fail that job's first step, saying why.
  const test = async () => {
    const b = botsApi();
    say(null);
    if (!b || !b.testTeam) {
      say("This version of Dash can't run a self-test yet.");
      return;
    }
    setTesting(true);
    try {
      const r = await b.testTeam(workspaceId);
      if (r && r.error) {
        say(r.error, true);
        return;
      }
      say(
        r && r.item && r.item.id
          ? `The self-test started on ${r.item.id}.`
          : "The self-test started.",
      );
      if (r && r.jobId) openJob(r.jobId);
    } catch (e) {
      say((e && e.message) || "Couldn't start it.", true);
    } finally {
      setTesting(false);
    }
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
  const said = run.runStatus || note;
  const runningWord =
    jobsRunning > 0
      ? `${plural(jobsRunning, "job", "jobs")} running`
      : `${plural(runningBots.length, "bot", "bots")} running`;

  return (
    <section aria-label="Team" data-testid="team-strip">
      <Card variant="outline" padding="px-4 py-3" rounded="rounded-xl">
        <div className="flex flex-row flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex flex-row flex-wrap items-center gap-3 min-w-0">
            <div className="flex flex-row items-center">
              {shown.map((b, i) => (
                <button
                  key={b.id}
                  type="button"
                  className={`rounded-full ${i ? "-ml-1.5" : ""}`}
                  aria-label={`${b.name} settings`}
                  title={b.name}
                  onClick={() => openBot(b)}
                >
                  <ChatAvatar
                    color={avatarFamily(b)}
                    className="h-7 w-7 rounded-full text-xs"
                  >
                    {initialsOf(b)}
                  </ChatAvatar>
                </button>
              ))}
              {more > 0 ? (
                <button
                  type="button"
                  className="rounded-full -ml-1.5"
                  aria-label={`${plural(more, "more bot", "more bots")}: the team`}
                  title={faces
                    .slice(SHOWN)
                    .map((b) => b.name)
                    .join(", ")}
                  onClick={onOpenTeam || undefined}
                >
                  <ChatAvatar
                    variant="soft"
                    className="h-7 w-7 rounded-full text-xs"
                  >{`+${more}`}</ChatAvatar>
                </button>
              ) : null}
            </div>
            <div className="flex flex-col min-w-0">
              <SubHeading3
                padding={false}
                title={`${workspace.name || "This dashboard"} team · ${plural(
                  all.length,
                  "bot",
                  "bots",
                )}`}
              />
              <span className={`text-sm ${muted}`} data-testid="team-next-run">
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
            {needsYou > 0 ? (
              <button
                type="button"
                className="rounded-full"
                onClick={onOpenJobs || undefined}
                data-testid="team-needs-you"
              >
                <StatusBadge dot={false} state="warning">
                  {`${needsYou} need${needsYou === 1 ? "s" : ""} you`}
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
                  onClick={() => {
                    setNote(null);
                    setNoteFix(false);
                    run.runNow();
                  }}
                  disabled={!run.canRun || run.isRunning || run.isOver}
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
                  className="h-9 w-9"
                  onClick={togglePause}
                />
                <Button2 onClick={() => setConfirmStop(true)} disabled={!busy}>
                  <span className="inline-flex items-center gap-1.5">
                    <FontAwesomeIcon icon="stop" className="h-3 w-3" />
                    Stop
                  </span>
                </Button2>
                <Button2 onClick={test} disabled={testing}>
                  <span className="inline-flex items-center gap-1.5">
                    <FontAwesomeIcon icon="flask" className="h-3 w-3" />
                    Test
                  </span>
                </Button2>
                <Button2 onClick={openSetup}>
                  <span
                    className="inline-flex items-center gap-1.5"
                    title={setup.badge || undefined}
                  >
                    <StatusBadge
                      compact
                      state={setupOk ? "success" : "warning"}
                    />
                    {setupLabel(setup)}
                  </span>
                </Button2>
              </>
            ) : null}
            <Button3 onClick={addBot}>
              <span className="inline-flex items-center gap-1.5">
                <FontAwesomeIcon icon="plus" className="h-3 w-3" />
                Add bot
              </span>
            </Button3>
            <OverflowMenu
              quiet
              ariaLabel="More team views"
              items={[
                onOpenTeam
                  ? {
                      label: "Team",
                      icon: "diagram-project",
                      onClick: onOpenTeam,
                    }
                  : null,
                onOpenJobs
                  ? { label: "Jobs", icon: "list-check", onClick: onOpenJobs }
                  : null,
              ]}
            />
          </div>
        </div>
        {said ? (
          <div
            role="status"
            className={`mt-2 text-sm ${muted}`}
            data-testid="team-strip-status"
          >
            {said}
            {run.runFix || (!run.runStatus && noteFix) ? (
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
                  {run.runFix ? "Finish setup ›" : "Open setup ›"}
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
      <TeamSetupModal
        open={setupOpen}
        workspace={workspace}
        bots={members}
        onClose={() => setSetupOpen(false)}
      />
    </section>
  );
};

export default TeamStrip;
