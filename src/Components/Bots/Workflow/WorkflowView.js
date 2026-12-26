import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { WorkflowComplete, endSays } from "./WorkflowComplete";
import {
  AlertBanner,
  Button2,
  Button3,
  Caption,
  Panel2,
  Toast,
  useDashTokens,
} from "@trops/dash-react";
import { BotPageModal, openTeamOf } from "../BotPageModal";
import { BotChecksModal } from "../BotChecksModal";
import { useTeamSetup } from "../useTeamSetup";
import { SetupPanel } from "./SetupPanel";
import { useDryRun } from "./DryRunModal";
import { useNewBotStep } from "./NewBotStep";
import { useSetupCheck } from "./useSetupCheck";
import { MAX_CHECKS } from "../checksView";
import { BotStepPanel } from "./BotStepPanel";
import { useBotEdits } from "./useBotEdits";
import { botsApi, checkSel, parseCheckSel, useCheckStep } from "./useCheckStep";
import { useGuardedPick } from "./useGuardedPick";
import {
  bannerText,
  checkedOf,
  problemList,
  setupFails,
  setupGroups,
} from "./setupPanelView";
import {
  botNumber,
  checksOf,
  firstToKeep,
  insertBot,
  insertStop,
  lineBots,
  lineMoved,
  lineSteps,
  lineWith,
  moveBot,
  movedCheck,
  plural,
  removeBot,
  restoreOf,
  storedFirst,
  triggerLine,
} from "./workflowModel";
import { StartsWhen, hasActivity, useOtherFlows } from "./WorkflowStartsWhen";
import { byHandOn } from "../../../utils/dashboardWorkflow";
import { WorkflowLine } from "./WorkflowLine";
import { useOpenStep } from "./useOpenStep";
import { WorkflowHeader } from "./WorkflowHeader";
import { teamsWithout } from "../teamUtils";
import { BriefPanel, briefSays } from "./BriefPanel";
import { useTeamActions } from "./useTeamActions";
import { useTeamRunControls } from "./useTeamRunControls";
import { DetailHead, EdgeRow, Field, Gap, HowItRuns } from "./WorkflowParts";

/**
 * WorkflowView — a dashboard's Team view, drawn as the approved Workflow
 * board (DASH-307; composed as dash-react's Screens/Workflow story,
 * DASH-281). It replaces the team diagram (TeamChart, its side panel, the
 * Lines / Diagram / List toggles and the legend).
 *
 * The workflow is the team (workflowModel.js): its bots in hand-on order,
 * each with its own checks and "you approve" stops; what starts a
 * job is the first bot's schedule and triggers. Every change is saved on
 * the bots right away.
 *
 * - Header (DASH-336): ← the dashboard, the workflow's name and state,
 *   then Run now, Pause / Resume (the lead too; Resume waits for a passing
 *   setup), Stop, Setup and Jobs (WorkflowHeader, useTeamRunControls). One
 *   workflow per dashboard: no switcher.
 * - Setup (DASH-337; the owner's call, 2026-12-15, replacing Test): what
 *   each step's bot needs is checked on its own when the Workflow opens and
 *   whenever the team, its bots or their connections change
 *   (useSetupCheck). The header's "Setup · Ready" / "Setup · N to fix"
 *   opens the Setup panel (SetupPanel.js) over the right; while something
 *   fails, "This team can't take work yet" with Setup shows under the
 *   header, naming the first problem.
 * - The line (WorkflowLine.js; TEAM-018 AC18): the trigger row, the bots
 *   with a + before each and after the last, then the end row. Clicking the
 *   picked block again picks nothing (How it runs).
 * - A bot row shows its step panel (BotStepPanel.js): its summary with Edit
 *   bot, its limits, and its checks and stops in the order they run. One of
 *   those opens its settings in the same panel (useCheckStep.js).
 * - Right: How it runs when nothing is picked (call 1 B: the standard
 *   handoff, Budget… and Stop and ask me before), "What starts a job", "When
 *   it ends", the Step panel, or "Which bot" for a bot step being added.
 *
 * @param {object} workspace   the dashboard
 * @param {object[]} workspaces every dashboard (the bot window, other workflows)
 * @param {object} team        useTeamBots(workspace.id)
 * @param {() => void} onBack  back to the dashboard
 * @param {{ botId, tab?, seq }} [focus]  open a bot (tab "checks": its checks)
 * @param {(dirty: boolean) => void} [onDirtyChange]  unsaved bot settings
 * @param {(section: string) => void} [onOpenSettings]
 * @param {(brief) => Promise<{error?}>} [onSaveBrief]  saves the brief
 * @param {({ first }) => void} [onSaveWorkflow]  keeps its first bot (DASH-321)
 * @param {() => void} [onOpenJobs]  this dashboard's Jobs
 * @param {(page: string) => void} [onOpenDashboardSettings]  on a page
 * @param {{ running, needYou }} [jobCounts]  the Jobs button's counts
 * @param {number} [jobsRunning]  its jobs being worked on (Stop)
 */
const EMPTY = [];

export const WorkflowView = ({
  workspace,
  workspaces = EMPTY,
  team,
  onBack = null,
  focus = null,
  onDirtyChange = null,
  onOpenSettings = null,
  onSaveBrief = null,
  onSaveWorkflow = null,
  onOpenJobs = null,
  onOpenDashboardSettings = null,
  jobCounts = null,
  jobsRunning = 0,
}) => {
  const t = useDashTokens();
  const workspaceId = workspace ? workspace.id : null;
  const savedBots = (team && team.bots) || EMPTY;
  const teamRefresh = team && team.refresh;
  const refresh = useCallback(
    () => (teamRefresh ? teamRefresh() : undefined),
    [teamRefresh],
  );
  const [note, setNote] = useState(null); // { text, details? }
  const { bots, edit } = useBotEdits(
    savedBots,
    refresh,
    useCallback((text) => setNote({ text: `Not saved: ${text}` }), []),
  );
  const members = (team && team.members) || EMPTY;

  const kept = storedFirst(workspace);
  const line = useMemo(() => lineBots(bots, kept), [bots, kept]);
  const steps = useMemo(() => lineSteps(line), [line]);
  const entry = line[0] || null;
  const teamIds = useMemo(() => new Set(bots.map((b) => b.id)), [bots]);
  const dashboardName = (workspace && workspace.name) || "Dashboard";

  // ---- what's kept beside the bots --------------------------------------
  const [teamSettings, setTeamSettings] = useState({});
  const loadSettings = useCallback(() => {
    const b = botsApi();
    if (!b || !b.getTeamSettings || workspaceId == null) return;
    Promise.resolve(b.getTeamSettings(workspaceId))
      .then((s) => setTeamSettings(s || {}))
      .catch(() => {});
  }, [workspaceId]);
  useEffect(loadSettings, [loadSettings, bots]);
  // Every bot (other dashboards' workflows: "After another workflow").
  const [allBots, setAllBots] = useState(EMPTY);
  useEffect(() => {
    const b = botsApi();
    if (!b || !b.list) return undefined;
    const load = () =>
      Promise.resolve(b.list())
        .then((l) => setAllBots(Array.isArray(l) ? l : EMPTY))
        .catch(() => {});
    load();
    const id = b.onListChanged ? b.onListChanged(load) : null;
    return () => {
      if (id !== null && b.removeListener) b.removeListener(id);
    };
  }, []);

  const wfName = teamSettings.workflowName || dashboardName;

  // ---- selection, windows, notes ----------------------------------------
  // null (How it runs) | "brief" | "start" | "end" | "new" | "bot:<id>" (a bot step) |
  // "check:<id>:<index>" (one of its checks or stops) | "newcheck"
  // The boards open the Workflow with its start picked (What starts a job).
  const picked = useGuardedPick("start", onDirtyChange);
  const { sel, setSel } = picked;
  const [pending, setPending] = useState(null); // { at, before } a bot step being added
  // Where it is now among the line's bots: before the bot it was put before,
  // whatever was added above it since (else where it was put).
  const pendingAt = !pending
    ? null
    : pending.before && line.some((b) => b.id === pending.before)
      ? line.findIndex((b) => b.id === pending.before)
      : Math.min(pending.at, line.length);
  const [removed, setRemoved] = useState(null); // { text, undo: saves }
  const [botWin, setBotWin] = useState(null); // { botId, tab, seq }
  const [checksWin, setChecksWin] = useState(null); // { botId }
  const [setupOpen, setSetupOpen] = useState(false);
  const seq = useRef(0);
  // Clicking the picked block again picks nothing: How it runs (mark 57).
  const toggle = (v) => setSel((cur) => (cur === v ? null : v));

  // ---- the team's setup (DASH-337: the header, banner, Resume, Setup) ---
  const { check, checking, error: checkError } = useSetupCheck(workspaceId);
  const setupStatus = useTeamSetup(workspaceId, members);
  const groups = useMemo(
    () => setupGroups({ check, line, status: setupStatus }),
    [check, line, setupStatus],
  );
  const problems = problemList(groups);
  const dryRun = useDryRun(workspace, wfName, steps, groups, loadSettings);
  const checked = checkedOf(check);
  const cantWork =
    members.length > 0 && setupFails({ groups, check, status: setupStatus });

  const saveAll = async (saves) => {
    const b = botsApi();
    if (!b || !saves.length) return;
    for (const s of saves) await b.save(s);
    refresh();
  };
  // A change that makes `next` the line: the bots' saves, then its first
  // bot kept on the dashboard when that changed.
  const saveLine = async (saves, next) => {
    await saveAll(saves);
    const f = firstToKeep(kept, next);
    if (f && onSaveWorkflow) await onSaveWorkflow(f);
  };
  const latest = async (id) => {
    const b = botsApi();
    const fresh =
      b && b.get ? await Promise.resolve(b.get(id)).catch(() => null) : null;
    return fresh || bots.find((x) => x.id === id) || null;
  };

  const openBot = (botId, tab = "settings") => {
    seq.current += 1;
    setBotWin({ botId, tab, seq: seq.current });
  };
  const botRequest = useMemo(
    () =>
      botWin ? { botId: botWin.botId, tab: botWin.tab, seq: botWin.seq } : null,
    [botWin],
  );

  // Open in Bots view (a bot's page) and a job's "See its checks".
  const appliedSeq = useRef(null);
  useEffect(() => {
    if (!focus || focus.seq === appliedSeq.current) return;
    if (!bots.some((b) => b.id === focus.botId)) return;
    appliedSeq.current = focus.seq;
    if (focus.tab === "checks") setChecksWin({ botId: focus.botId });
    else openBot(focus.botId, focus.tab || "activity");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus && focus.seq, focus && focus.botId, bots]);

  // ---- the line's changes -----------------------------------------------
  // Only bots are numbered (AC18). Where the bot at `at` on the line is in
  // `steps`, its checks counted (after the last bot: the end).
  const stepsAt = (at) =>
    at < line.length
      ? steps.findIndex((x) => x.k === "bot" && x.botId === line[at].id)
      : steps.length;

  // A check or a stop goes to the end of its bot's checks. A check opens to
  // be picked; a stop needs nothing, so the bot's list stays (AC20).
  const addCheck = (bot, kind) => {
    setRemoved(null);
    const n = checksOf(steps, bot.id).length;
    if (n >= MAX_CHECKS) {
      setNote({
        text: `${bot.name || "It"} has ${n} checks and stops, the most a bot can have.`,
      });
      return;
    }
    // A check step starts on Pick a check (DASH-350, mark 95).
    if (kind === "check") {
      checkStep.add(bot);
      return;
    }
    edit(bot.id, { checks: insertStop(bot, n).checks });
    checkStep.showAdded(bot.id, n);
  };
  // The + over the bot at `at` (or at the end).
  const addAt = (at, kind) => {
    if (kind === "bot") {
      setRemoved(null);
      // Kept before the bot it was put before (pendingAt).
      setPending({ at, before: line[at] ? line[at].id : null });
      setSel("new");
      return;
    }
    if (at > 0) addCheck(line[at - 1], kind);
  };
  const placeBot = async (bot, at) => {
    const i = stepsAt(at);
    const saves = insertBot(bots, line, steps, i, bot);
    setPending(null);
    setSel(`bot:${bot.id}`);
    await saveLine(saves, lineWith(line, steps, i, bot));
  };
  const removeStep = async (botId) => {
    const n = botNumber(line, botId);
    const bot = bots.find((b) => b.id === botId);
    const r = removeBot(bots, line, botId);
    const undo = restoreOf(bots, r.saves);
    const was = line;
    setBotWin(null);
    setSel(null);
    await saveLine(r.saves, r.line);
    setRemoved({
      line: was,
      text: `Removed step ${n}: ${bot ? bot.name : "a bot"}.${
        r.moved
          ? ` ${plural(r.moved, "check", "checks")} that sent work back to ${bot ? bot.name : "it"} now ${r.moved > 1 ? "send" : "sends"} it to ${r.to}.`
          : ""
      }`,
      undo,
    });
  };
  const move = async (botId, d) => {
    setBotWin(null);
    await saveLine(moveBot(bots, line, botId, d), lineMoved(line, botId, d));
  };
  const undo = async () => {
    const saves = removed ? removed.undo : [];
    const was = removed ? removed.line : null;
    setRemoved(null);
    if (was) await saveLine(saves, was);
    else await saveAll(saves);
  };

  // A bot's checks saved from its editor; a removed step can be undone.
  const checksBot = checksWin
    ? bots.find((b) => b.id === checksWin.botId)
    : null;
  const saveChecks = async ({ checks }) => {
    const b = botsApi();
    if (!b || !checksBot) throw new Error("bot not found");
    const before = (checksBot.checks && checksBot.checks.steps) || [];
    const after = new Set(((checks && checks.steps) || []).map((s) => s.id));
    const gone = before.map((s) => ({ s })).filter(({ s }) => !after.has(s.id));
    await b.save({ id: checksBot.id, checks });
    refresh();
    setChecksWin(null);
    if (gone.length) {
      const first = gone[0];
      setRemoved({
        text:
          gone.length === 1
            ? `Removed ${checksBot.name}'s ${first.s.kind === "you" ? "stop" : "check"}: ${first.s.name || "a check"}.`
            : `Removed ${gone.length} of ${checksBot.name}'s checks.`,
        undo: [{ id: checksBot.id, checks: checksBot.checks || null }],
      });
    }
  };

  // ---- the team's kept actions (useTeamActions.js) ----------------------
  const actions = useTeamActions({ workspace, refresh, setNote });
  const { showOnDashboard, openPublish } = actions;

  // ---- a check step (useCheckStep.js, DASH-350: marks 95, 96) -----------
  const checkStep = useCheckStep({
    ...{ bots, steps, sel, setSel, refresh, edit },
    ...{ setRemoved, dashboardName, wfName, picked },
    addBot: actions.addBot,
  });

  // ---- the run controls (useTeamRunControls.js) -------------------------
  const controls = useTeamRunControls({
    workspace,
    team,
    jobsRunning,
    onSetup: () => setSetupOpen(true),
  });

  // ---- what starts a job (WorkflowStartsWhen.js) ------------------------
  const otherFlows = useOtherFlows(allBots, workspaces, workspaceId);
  const flowName = (botId) => {
    const f = otherFlows.find((o) => o.value === botId);
    return f ? f.label : null;
  };
  // "By hand, or by asking the lead" (DASH-321): off, only its schedule
  // and triggers start it — Run a first job shows disabled, saying so.
  const byHand = byHandOn(workspace);
  const trigText = entry
    ? triggerLine({ entry, teamIds, names: flowName, byHand })
    : byHand
      ? "Only when you ask. Click to add a schedule."
      : "Nothing starts it. Click to add a schedule or trigger.";
  const lastBot = line[line.length - 1] || null;
  const cleansUp = !!(
    lastBot &&
    Array.isArray(lastBot.always) &&
    lastBot.always.length
  );
  const endText = `${cleansUp ? "Cleans up the workspace · " : ""}${endSays(workspace, lastBot, teamSettings.endActions)}`;

  // ---- bits of the screen ------------------------------------------------
  const header = (
    <WorkflowHeader
      dashboardName={dashboardName}
      wfName={wfName}
      empty={!steps.length}
      controls={controls}
      jobCounts={jobCounts}
      onBack={onBack}
      onSetup={() => setSetupOpen(true)}
      setup={{ checking, checked, count: problems.length }}
      setupFails={cantWork}
      onOpenJobs={onOpenJobs}
      onDryRun={dryRun.open}
    />
  );

  const startsWhen = (
    <StartsWhen
      workspace={workspace}
      entry={entry}
      teamIds={teamIds}
      queue={teamSettings.oneJobAtATime !== false}
      byHand={byHand}
      onByHand={
        onSaveWorkflow ? (on) => onSaveWorkflow({ byHand: !!on }) : null
      }
      otherFlows={otherFlows}
      onQueue={async (on) => {
        const b = botsApi();
        if (!b || !b.setOneJobAtATime) return;
        await b.setOneJobAtATime(workspaceId, on);
        loadSettings();
      }}
      saveAll={saveAll}
      latest={latest}
    />
  );
  const briefPanel = (
    <BriefPanel
      workspace={workspace}
      onSave={onSaveBrief}
      setDirty={picked.setDirty}
    />
  );
  const whenItEnds = (
    <WorkflowComplete
      workspace={workspace}
      lastBot={lastBot}
      actions={teamSettings.endActions}
      onChange={async (endActions) => {
        const b = botsApi();
        if (!b || !b.setEndActions) return;
        setTeamSettings((s) => ({ ...s, endActions }));
        await b.setEndActions(workspaceId, endActions);
        loadSettings();
      }}
      onOpenNotifications={
        onOpenSettings ? () => onOpenSettings("notifications") : null
      }
      onAddActivity={() => showOnDashboard("activity")}
      onAddResults={() => showOnDashboard("results", lastBot.id)}
    />
  );

  // + › A bot does work (marks 31, 66): NewBotStep.js.
  const newStep = useNewBotStep({
    workspace,
    workspaces,
    bots,
    line,
    pending: pending && { ...pending, at: pendingAt },
    setPending,
    onRemove: () => {
      setPending(null);
      setSel(null);
    },
    placeBot,
    addBot: actions.addBot,
  });

  // ---- How it runs (call 1 B) and a bot step's panel (WorkflowParts) ----
  const howItRuns = (
    <HowItRuns
      teamSettings={teamSettings}
      workspace={workspace}
      onChanged={loadSettings}
    />
  );
  const selBotId =
    typeof sel === "string" && sel.startsWith("bot:")
      ? sel.slice(4)
      : checkStep.ownerId;
  const selBot = selBotId ? line.find((b) => b.id === selBotId) : null;
  const selIdx = selBot ? line.findIndex((b) => b.id === selBot.id) : -1;
  const open = useOpenStep({ workspace, line, steps, sel, setSel, selBotId });
  const botStep = selBot ? (
    <BotStepPanel
      bot={selBot}
      team={teamSettings}
      n={selIdx + 1}
      {...open.panel}
      onAddWidget={(id) => showOnDashboard("results", id)}
      onAddActivity={
        hasActivity(workspace) ? null : () => showOnDashboard("activity")
      }
      steps={steps}
      canUp={selIdx > 0}
      canDown={selIdx >= 0 && selIdx < line.length - 1}
      onEdit={() => openBot(selBot.id, "settings")}
      onChange={(patch) => edit(selBot.id, patch)}
      onPickCheck={(i) => setSel(checkSel(selBot.id, i))}
      onMoveCheck={(from, to) => {
        checkStep.clearAdded();
        edit(selBot.id, { checks: movedCheck(selBot.checks, from, to) });
      }}
      onRemoveCheck={(i) => checkStep.removeAt(selBot, i)}
      added={checkStep.added}
      onAddCheck={(kind) => addCheck(selBot, kind)}
      onUp={() => move(selBot.id, -1)}
      onDown={() => move(selBot.id, 1)}
      onRemove={() => removeStep(selBot.id)}
    />
  ) : null;

  // The bot window's ⋯ for a step's bot: its place in the line, then the
  // team's bot actions (kept from the team view).
  const winBot = botWin ? bots.find((b) => b.id === botWin.botId) : null;
  const winIdx = winBot ? line.findIndex((b) => b.id === winBot.id) : -1;
  const winItems = winBot
    ? [
        ...(winIdx > 0
          ? [
              {
                label: "Move up",
                icon: "arrow-up",
                onClick: () => move(winBot.id, -1),
              },
            ]
          : []),
        ...(winIdx >= 0 && winIdx < line.length - 1
          ? [
              {
                label: "Move down",
                icon: "arrow-down",
                onClick: () => move(winBot.id, 1),
              },
            ]
          : []),
        ...(winIdx >= 0
          ? [
              {
                label: "Remove step",
                icon: "circle-minus",
                onClick: () => removeStep(winBot.id),
              },
            ]
          : []),
        ...(winBot.role === "lead"
          ? [
              {
                label: "Turn off lead",
                icon: "power-off",
                onClick: async () => {
                  const b = botsApi();
                  if (b && workspace)
                    await b.setLeadEnabled(workspace.id, false, workspace.name);
                  setBotWin(null);
                  refresh();
                },
              },
            ]
          : [
              {
                label: "Remove from team",
                icon: "circle-minus",
                onClick: async () => {
                  const b = botsApi();
                  if (!b) return;
                  if (winIdx >= 0) {
                    const r = removeBot(bots, line, winBot.id);
                    await saveLine(r.saves, r.line);
                  }
                  // Off this team only (DASH-347): still on its others.
                  await b.save({
                    id: winBot.id,
                    teams: teamsWithout(winBot, workspaceId),
                  });
                  setBotWin(null);
                  refresh();
                },
              },
              {
                label: "Show on dashboard",
                icon: "table-cells",
                onClick: async () => {
                  const r = await showOnDashboard("results", winBot.id);
                  if (r)
                    setNote({
                      text:
                        r.error ||
                        `Added ${winBot.name}'s results to the dashboard.`,
                    });
                },
              },
              {
                label: "Publish bot…",
                icon: "upload",
                onClick: () => openPublish("bot", winBot.id),
              },
            ]),
      ]
    : [];

  return (
    <div
      className={`relative flex flex-col flex-1 min-h-0 ${t.text}`}
      data-testid="workflow-view"
    >
      {header}
      {cantWork ? (
        // The board's banner (mark 61): the first problem, and Setup.
        <div className="shrink-0 px-6 pt-3" data-testid="team-setup-banner">
          <AlertBanner
            variant="warning"
            quiet
            animate={false}
            title="This team can't take work yet"
          >
            <span className="flex items-center gap-2">
              <span className="flex-1 text-xs">
                {problems.length
                  ? bannerText(problems)
                  : "A bot needs a setting filled in."}
              </span>
              <Button3 size="sm" onClick={() => setSetupOpen(true)}>
                Setup
              </Button3>
            </span>
          </AlertBanner>
        </div>
      ) : null}
      {/* As the board: the line and the details each scroll on their own,
          and the line's blocks keep their height however many there are. */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <section
          ref={open.list}
          className="flex-1 min-w-0 min-h-0 flex flex-col px-6 py-4 overflow-y-auto"
          aria-label="Steps"
        >
          {note ? (
            <Toast className="mb-2.5 shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="flex-1 text-sm">
                  {note.text}
                  {note.details && note.details.length
                    ? ` Not included: ${note.details.join(", ")}.`
                    : ""}
                </span>
                <Button3
                  title="Close"
                  size="sm"
                  onClick={() => setNote(null)}
                />
              </div>
            </Toast>
          ) : null}
          {onSaveBrief ? (
            <>
              <EdgeRow
                icon="book"
                title="Read the brief"
                meta={briefSays(workspace.brief)}
                testId="workflow-brief-row"
                selected={sel === "brief"}
                onPick={() => toggle("brief")}
              />
              <Gap plus={false} />
            </>
          ) : null}
          <EdgeRow
            icon="play"
            title={trigText}
            testId="workflow-start"
            selected={sel === "start"}
            onPick={() => toggle("start")}
          />
          {removed ? (
            <Toast className="mt-2.5 shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="flex-1 text-sm">{removed.text}</span>
                <Button2 title="Undo" size="sm" onClick={undo} />
              </div>
            </Toast>
          ) : null}
          <WorkflowLine
            line={line}
            steps={steps}
            picked={selBotId}
            newAt={pendingAt}
            newPicked={sel === "new"}
            onPick={open.pick}
            onPickNew={() => setSel("new")}
            onAdd={addAt}
            flowOf={open.flowOf}
          />
          <EdgeRow
            icon="stop"
            title="Workflow complete"
            meta={endText}
            testId="workflow-end"
            selected={sel === "end"}
            onPick={() => toggle("end")}
          />
          <div ref={open.spacer} className="shrink-0" aria-hidden="true" />
        </section>
        <aside
          className="flex-1 min-w-0 min-h-0 overflow-hidden"
          style={{
            borderLeft: "1px solid var(--hairline)",
            padding: "16px 24px",
          }}
          aria-label="Details"
        >
          {/* Always the full height, whatever is in it (AC19): it scrolls
              when what's in it is taller. */}
          <Panel2 height="h-full" scrollable defaultPadding="p-4">
            <div className="flex flex-col gap-3" style={{ flex: "1 0 auto" }}>
              {checkStep.panel
                ? checkStep.panel
                : sel === "end"
                  ? whenItEnds
                  : sel === "new" && pending
                    ? newStep.panel
                    : sel === "brief"
                      ? briefPanel
                      : sel === "start"
                        ? startsWhen
                        : botStep || howItRuns}
            </div>
          </Panel2>
        </aside>
      </div>
      {/* Over the whole screen's right, header and banner too (the board). */}
      {setupOpen ? (
        <SetupPanel
          workspace={workspace}
          bots={members}
          groups={groups}
          checking={checking}
          checked={checked}
          error={checkError}
          onClose={() => setSetupOpen(false)}
          onOpenBot={(id, page) => openBot(id, page)}
          onOpenSettings={onOpenSettings}
          onOpenDashboardSettings={onOpenDashboardSettings}
        />
      ) : null}

      <BotPageModal
        request={botRequest}
        onClose={() => {
          setBotWin(null);
          if (onDirtyChange) onDirtyChange(false);
        }}
        workspaces={workspaces}
        onOpenSettings={onOpenSettings}
        // Used in › Open: this workflow is behind the window, so closing
        // it shows it (DASH-313); another team's opens that dashboard's
        // team (DASH-338).
        onOpenInBotsView={(ws) => {
          if (ws && workspace && String(ws.id) !== String(workspace.id))
            openTeamOf(ws);
        }}
        pageProps={{
          onChanged: refresh,
          onDirtyChange: onDirtyChange || undefined,
          onDeleted: refresh,
          onOpenBot: (id, tab) => openBot(id, tab),
          menuItems: winItems,
        }}
      />
      {checksBot ? (
        <BotChecksModal
          key={checksBot.id}
          bot={checksBot}
          members={bots}
          onSave={saveChecks}
          onClose={() => setChecksWin(null)}
        />
      ) : null}
      {dryRun.modal}
      {newStep.finder}
      {actions.dialogs}
      {picked.dialog}
    </div>
  );
};

export default WorkflowView;
