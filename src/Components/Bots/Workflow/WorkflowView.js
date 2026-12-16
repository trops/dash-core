import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertBanner,
  Button2,
  Button3,
  Caption,
  FontAwesomeIcon,
  Panel2,
  SelectInput,
  Toast,
  useDashTokens,
} from "@trops/dash-react";
import { BotPageModal } from "../BotPageModal";
import { BotChecksModal } from "../BotChecksModal";
import { useTeamSetup } from "../useTeamSetup";
import { SetupPanel } from "./SetupPanel";
import { useDryRun } from "./DryRunModal";
import { useSetupCheck } from "./useSetupCheck";
import {
  bannerText,
  checkedOf,
  problemList,
  setupFails,
  setupGroups,
} from "./setupPanelView";
import {
  firstToKeep,
  insertBot,
  insertStop,
  lineBots,
  lineMoved,
  lineSteps,
  lineWith,
  moveBot,
  outsideBots,
  ownerAt,
  removeBot,
  restoreOf,
  storedFirst,
  triggerLine,
} from "./workflowModel";
import {
  StartsWhen,
  WhenItEnds,
  resultWidgetOf,
  useOtherFlows,
} from "./WorkflowStartsWhen";
import { byHandOn } from "../../../utils/dashboardWorkflow";
import { WorkflowHeader } from "./WorkflowHeader";
import { DashboardBrief } from "./DashboardBrief";
import { useTeamActions } from "./useTeamActions";
import { useTeamRunControls } from "./useTeamRunControls";
import {
  BotStepPanel,
  DetailHead,
  EdgeRow,
  Field,
  Gap,
  HowItRuns,
  StepRow,
} from "./WorkflowParts";

/**
 * WorkflowView — a dashboard's Team view, drawn as the approved Workflow
 * board (DASH-307; composed as dash-react's Screens/Workflow story,
 * DASH-281). It replaces the team diagram (TeamChart, its side panel, the
 * Lines / Diagram / List toggles and the legend).
 *
 * The workflow is the team (workflowModel.js): its bots in hand-on order,
 * each followed by its own checks and "you approve" stops; what starts a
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
 * - The line: the trigger row, each step with a + before it (A bot does
 *   work / Check the work / Stop for my OK), a + after the last ("Add the
 *   first step" when there's none), then the end row. Clicking the picked
 *   block again picks nothing (How it runs).
 * - A bot row shows its Step panel (summary, Move up / down, Remove step)
 *   with Edit bot, its settings window over the workflow; a check or stop
 *   row opens the bot's checks editor on that step.
 * - Right: How it runs when nothing is picked (call 1 B: the standard
 *   handoff, Budget… and Stop and ask me before), "What starts a job" (the trigger row), "When it
 *   ends" (the end row), the Step panel, or "Which bot" for a bot step
 *   being added.
 *
 * @param {object} workspace   the dashboard
 * @param {object[]} workspaces every dashboard (the bot window, other workflows)
 * @param {object} team        useTeamBots(workspace.id)
 * @param {() => void} onBack  back to the dashboard
 * @param {{ botId, tab?, seq }} [focus]  open a bot (Open in Bots view); tab
 *   "checks" opens its checks
 * @param {(dirty: boolean) => void} [onDirtyChange]  unsaved bot settings
 * @param {(section: string) => void} [onOpenSettings]
 * @param {(brief) => Promise<{error?}>} [onSaveBrief]  saves the dashboard
 *   brief on the dashboard (DASH-316); without it there's no brief link
 * @param {({ first }) => void} [onSaveWorkflow]  keeps the workflow's first
 *   bot on the dashboard (DASH-321): a line of one bot has no hand-ons
 * @param {() => void} [onOpenJobs]  this dashboard's Jobs
 * @param {(page: string) => void} [onOpenDashboardSettings]  Dashboard
 *   settings on a page (the Setup panel's fix for a shared value: Team)
 * @param {{ running, needYou }} [jobCounts]  the Jobs button's counts
 * @param {number} [jobsRunning]  its jobs being worked on (Stop)
 */
function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

const EMPTY = [];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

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
  const bots = (team && team.bots) || EMPTY;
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
  // null (How it runs) | "start" | "end" | "new" | "bot:<id>" (a bot step)
  const [sel, setSel] = useState(null);
  const [pending, setPending] = useState(null); // { at } a bot step being added
  const [removed, setRemoved] = useState(null); // { text, undo: saves }
  const [note, setNote] = useState(null); // { text, details? }
  const [botWin, setBotWin] = useState(null); // { botId, tab, seq }
  const [checksWin, setChecksWin] = useState(null); // { botId, openAt?, addAt? }
  const [setupOpen, setSetupOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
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

  const refresh = () => team && team.refresh && team.refresh();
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
  const stepNumber = (botId, index = null) =>
    steps.findIndex(
      (s) =>
        s.botId === botId &&
        (index === null ? s.k === "bot" : s.index === index),
    ) + 1;

  const addAt = async (at, kind) => {
    setRemoved(null);
    if (kind === "bot") {
      setPending({ at });
      setSel("new");
      return;
    }
    const owner = ownerAt(steps, at);
    if (!owner) return;
    if (kind === "check") {
      setChecksWin({ botId: owner.botId, addAt: owner.index });
      return;
    }
    await saveAll([insertStop(owner.bot, owner.index)]);
  };
  const placeBot = async (bot, at) => {
    const saves = insertBot(bots, line, steps, at, bot);
    setPending(null);
    setSel(`bot:${bot.id}`);
    await saveLine(saves, lineWith(line, steps, at, bot));
  };
  const pickBot = async (botId) => {
    const bot = bots.find((b) => b.id === botId);
    if (!bot || !pending) return;
    await placeBot(bot, pending.at);
  };
  // "make a new one": Add bot, and the bot it makes is this step. The
  // latest screen places it (the team may have changed meanwhile).
  const placeRef = useRef(null);
  placeRef.current = placeBot;
  const makeBot = () => {
    if (!pending) return;
    const at = pending.at;
    const step = Math.min(at, steps.length) + 1;
    actions.addBot({ onMade: (bot) => placeRef.current(bot, at), step });
  };
  const removeStep = async (botId) => {
    const n = stepNumber(botId);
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
    const gone = before
      .map((s, index) => ({ s, index }))
      .filter(({ s }) => !after.has(s.id));
    await b.save({ id: checksBot.id, checks });
    refresh();
    setChecksWin(null);
    if (gone.length) {
      const first = gone[0];
      setRemoved({
        text:
          gone.length === 1
            ? `Removed step ${stepNumber(checksBot.id, first.index)}: ${first.s.name || "a check"}.`
            : `Removed ${gone.length} steps from ${checksBot.name}.`,
        undo: [{ id: checksBot.id, checks: checksBot.checks || null }],
      });
    }
  };

  // ---- the run controls (useTeamRunControls.js) -------------------------
  const controls = useTeamRunControls({
    workspace,
    team,
    jobsRunning,
    onSetup: () => setSetupOpen(true),
  });

  // ---- the team's kept actions (useTeamActions.js) ----------------------
  const actions = useTeamActions({ workspace, refresh, setNote });
  const { showOnDashboard, openPublish } = actions;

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
      ? "Only when you ask. Click to add a schedule or trigger."
      : "Nothing starts it. Click to add a schedule or trigger.";
  const lastBot = line[line.length - 1] || null;
  const cleansUp = !!(
    lastBot &&
    Array.isArray(lastBot.always) &&
    lastBot.always.length
  );
  const endText = cleansUp
    ? "Clean up the workspace · tell me how it went"
    : "Tell me how it went";
  // Where the last bot's result shows (When it ends › Show the result in).
  const shownIn = useMemo(
    () => resultWidgetOf(workspace, lastBot),
    [workspace, lastBot],
  );
  const resultText = shownIn ? ` · show the result in the ${shownIn}` : "";

  // ---- bits of the screen ------------------------------------------------
  const kindsAt = (at) =>
    ownerAt(steps, at) ? ["bot", "check", "stop"] : ["bot"];
  // Team bots off the line: offered for a new bot step (TEAM-018 AC9).
  const outside = outsideBots(bots, line);
  const pendingRow = (n) => (
    <>
      <Gap plus={false} />
      <StepRow
        step={{ k: "bot", name: "New step" }}
        n={n}
        selected={sel === "new"}
        onPick={() => setSel("new")}
      />
    </>
  );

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
  const whenItEnds = (
    <WhenItEnds
      workspace={workspace}
      lastBot={lastBot}
      onAddActivity={() => showOnDashboard("activity")}
      onOpenBrief={onSaveBrief ? () => setBriefOpen(true) : null}
    />
  );

  const pendingN = pending ? Math.min(pending.at, steps.length) + 1 : 0;
  const whichBot = (
    <>
      <DetailHead kicker={`Step ${pendingN}`} title="New step" />
      <Field label="Which bot">
        <SelectInput
          size="sm"
          ariaLabel="Which bot"
          value=""
          placeholder="Pick a bot"
          onChange={pickBot}
          options={outside.map((b) => ({ value: b.id, label: b.name }))}
        />
        <div className="flex flex-wrap items-center gap-1">
          <Caption>Any of your bots, or</Caption>
          <Button3 title="make a new one" size="sm" onClick={makeBot} />
          <Caption>for this step.</Caption>
        </div>
      </Field>
      <div
        className="flex items-center gap-1.5 pt-2.5"
        style={{ borderTop: "1px solid var(--hairline)" }}
      >
        <div className="flex-1" />
        <Button3
          title="Remove step"
          size="sm"
          danger="text"
          onClick={() => {
            setPending(null);
            setSel(null);
          }}
        />
      </div>
    </>
  );

  // ---- How it runs (call 1 B) and a bot step's panel (WorkflowParts) ----
  const howItRuns = (
    <HowItRuns
      teamSettings={teamSettings}
      workspace={workspace}
      onChanged={loadSettings}
    />
  );
  const selBotId =
    typeof sel === "string" && sel.startsWith("bot:") ? sel.slice(4) : null;
  const selBot = selBotId ? line.find((b) => b.id === selBotId) : null;
  const selIdx = selBot ? line.findIndex((b) => b.id === selBot.id) : -1;
  const botStep = selBot ? (
    <BotStepPanel
      bot={selBot}
      n={stepNumber(selBot.id)}
      canUp={selIdx > 0}
      canDown={selIdx >= 0 && selIdx < line.length - 1}
      onEdit={() => openBot(selBot.id, "settings")}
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
                  await b.save({ id: winBot.id, workspaceId: null });
                  setBotWin(null);
                  refresh();
                },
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
                <span className="inline-flex items-center gap-1.5">
                  <FontAwesomeIcon
                    icon="triangle-exclamation"
                    className="h-3 w-3"
                  />
                  Setup
                </span>
              </Button3>
            </span>
          </AlertBanner>
        </div>
      ) : null}
      <div className="flex flex-1 min-h-0 overflow-y-auto">
        <section
          className="flex-1 min-w-0 flex flex-col px-6 py-4"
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
          {steps.map((s, i) => (
            <React.Fragment key={`${s.botId}-${s.k}-${s.index ?? "b"}`}>
              {pending && pending.at === i ? pendingRow(i + 1) : null}
              <Gap
                label={`Add a step before step ${i + 1}`}
                kinds={kindsAt(i)}
                onAdd={(k) => addAt(i, k)}
              />
              <StepRow
                step={s}
                n={i + 1 + (pending && pending.at <= i ? 1 : 0)}
                selected={s.k === "bot" && sel === `bot:${s.botId}`}
                onPick={() =>
                  s.k === "bot"
                    ? toggle(`bot:${s.botId}`)
                    : setChecksWin({ botId: s.botId, openAt: s.index })
                }
              />
            </React.Fragment>
          ))}
          {pending && pending.at >= steps.length
            ? pendingRow(steps.length + 1)
            : null}
          <Gap
            label={
              steps.length ? "Add a step at the end" : "Add the first step"
            }
            kinds={kindsAt(steps.length)}
            onAdd={(k) => addAt(steps.length, k)}
          />
          <EdgeRow
            icon="stop"
            title={endText + resultText}
            testId="workflow-end"
            selected={sel === "end"}
            onPick={() => toggle("end")}
          />
        </section>
        <aside
          className="flex-1 min-w-0"
          style={{ borderLeft: "1px solid var(--hairline)" }}
          aria-label="Details"
        >
          <div style={{ position: "sticky", top: 0, padding: "18px 22px" }}>
            <Panel2 height="" scrollable={false} defaultPadding="px-4 py-3.5">
              <div className="flex flex-col gap-3">
                {sel === "end"
                  ? whenItEnds
                  : sel === "new" && pending
                    ? whichBot
                    : sel === "start"
                      ? startsWhen
                      : botStep || howItRuns}
              </div>
            </Panel2>
          </div>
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
        // it shows it (DASH-313).
        onOpenInBotsView={() => {}}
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
          key={`${checksBot.id}-${checksWin.openAt ?? ""}-${checksWin.addAt ?? ""}`}
          bot={checksBot}
          members={bots}
          openAt={Number.isInteger(checksWin.openAt) ? checksWin.openAt : null}
          addAt={Number.isInteger(checksWin.addAt) ? checksWin.addAt : null}
          onSave={saveChecks}
          onClose={() => setChecksWin(null)}
        />
      ) : null}
      {dryRun.modal}
      {briefOpen ? (
        <DashboardBrief
          workspace={workspace}
          steps={steps}
          workflowName={wfName}
          onSave={onSaveBrief}
          onClose={() => setBriefOpen(false)}
        />
      ) : null}
      {actions.dialogs}
    </div>
  );
};

export default WorkflowView;
