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
  Caption,
  Panel2,
  SelectInput,
  Toast,
  useDashTokens,
} from "@trops/dash-react";
import { BotPageModal } from "../BotPageModal";
import { BotChecksModal } from "../BotChecksModal";
import { TeamBudgetDialog } from "../TeamBudgetDialog";
import { TeamSetupSheet } from "../TeamSetupSheet";
import { openJob } from "../TeamSetupChecklist";
import {
  firstToKeep,
  insertBot,
  insertStop,
  lineBots,
  lineMoved,
  lineSteps,
  lineWith,
  moveBot,
  ownerAt,
  removeBot,
  restoreOf,
  storedFirst,
  triggerLine,
} from "./workflowModel";
import { StartsWhen, WhenItEnds, useOtherFlows } from "./WorkflowStartsWhen";
import { SCHEDULE_ONLY, byHandOn } from "../../../utils/dashboardWorkflow";
import { WorkflowHeader } from "./WorkflowHeader";
import { DashboardBrief } from "./DashboardBrief";
import { useTeamActions } from "./useTeamActions";
import { DetailHead, EdgeRow, Field, Gap, StepRow } from "./WorkflowParts";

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
 * - Header: ← the dashboard, "Workflows /", the workflow's name (its menu),
 *   On / Paused (pauses the team), then the team's kept actions: Setup &
 *   test, + Add bot and ⋯ (budget, export, publish).
 * - The line: the trigger row, each step with a + before it (A bot does
 *   work / Check the work / Stop for my OK), the end row, then "Try it for
 *   real" (the team's self-test on its test item).
 * - A bot row opens that bot's settings window (⋯ there: Move up / down,
 *   Remove step and the team's bot actions); a check or stop row opens the
 *   bot's checks editor on that step.
 * - Right: "What starts a job" (the trigger row), "When it ends" (the end
 *   row), or "Which bot" for a bot step being added.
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
}) => {
  const t = useDashTokens();
  const workspaceId = workspace ? workspace.id : null;
  const bots = (team && team.bots) || EMPTY;
  const members = (team && team.members) || EMPTY;
  const pausedIds = (team && team.pausedIds) || new Set();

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
  const paused =
    members.length > 0 && members.every((b) => pausedIds.has(b.id));

  // ---- selection, windows, notes ----------------------------------------
  const [sel, setSel] = useState("start"); // "start" | "end" | "new"
  const [pending, setPending] = useState(null); // { at } a bot step being added
  const [removed, setRemoved] = useState(null); // { text, undo: saves }
  const [note, setNote] = useState(null); // { text, details? }
  const [botWin, setBotWin] = useState(null); // { botId, tab, seq }
  const [checksWin, setChecksWin] = useState(null); // { botId, openAt?, addAt? }
  const [setupOpen, setSetupOpen] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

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
    setSel("start");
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
    actions.addBot({ onMade: (bot) => placeRef.current(bot, at) });
  };
  const removeStep = async (botId) => {
    const n = stepNumber(botId);
    const bot = bots.find((b) => b.id === botId);
    const r = removeBot(bots, line, botId);
    const undo = restoreOf(bots, r.saves);
    const was = line;
    setBotWin(null);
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

  // ---- pause / resume -----------------------------------------------------
  const togglePause = async () => {
    const b = botsApi();
    if (!b) return;
    const pause = !paused;
    for (const bot of members) {
      if (pausedIds.has(bot.id) === pause) continue;
      if (pause && b.pauseBot) await b.pauseBot(bot.id);
      if (!pause && b.resumeBot) await b.resumeBot(bot.id);
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("dash:bots-pause-changed"));
    }
    refresh();
  };

  // ---- the team's kept actions (useTeamActions.js) ----------------------
  const actions = useTeamActions({ workspace, refresh, setNote });
  const { addBot, showOnDashboard, openPublish } = actions;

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

  // ---- try it for real ------------------------------------------------------
  const testItem = teamSettings.testItem || null;
  const [runNote, setRunNote] = useState(null);
  const runFirst = async () => {
    const b = botsApi();
    if (!b || !b.testTeam) return;
    setBusy(true);
    setRunNote(null);
    try {
      const r = await b.testTeam(workspaceId);
      if (r && r.error) setRunNote(r.error);
      else if (r && r.jobId) openJob(r.jobId);
    } catch (e) {
      setRunNote((e && e.message) || "Couldn't start it.");
    } finally {
      setBusy(false);
    }
  };

  // ---- bits of the screen ------------------------------------------------
  const kindsAt = (at) =>
    ownerAt(steps, at) ? ["bot", "check", "stop"] : ["bot"];
  const outside = bots.filter((b) => !line.some((l) => l.id === b.id));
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
      trigText={trigText}
      paused={paused}
      hasBots={members.length > 0}
      onTogglePause={togglePause}
      onBack={onBack}
      onPick={() => setSel("start")}
      onSetup={() => setSetupOpen(true)}
      onAddBot={addBot}
      menuItems={[
        { label: "Team budget…", onClick: () => setBudgetOpen(true) },
        { label: "Export team", onClick: actions.exportTeam },
        { label: "Publish team…", onClick: () => openPublish("team") },
      ]}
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
            setSel("start");
          }}
        />
      </div>
    </>
  );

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
      className={`flex flex-col flex-1 min-h-0 ${t.text}`}
      data-testid="workflow-view"
    >
      {header}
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
            onPick={() => setSel("start")}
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
                onPick={() =>
                  s.k === "bot"
                    ? openBot(s.botId, "settings")
                    : setChecksWin({ botId: s.botId, openAt: s.index })
                }
              />
            </React.Fragment>
          ))}
          {pending && pending.at >= steps.length
            ? pendingRow(steps.length + 1)
            : null}
          <Gap
            label="Add a step at the end"
            kinds={kindsAt(steps.length)}
            onAdd={(k) => addAt(steps.length, k)}
          />
          <EdgeRow
            icon="stop"
            title={endText}
            testId="workflow-end"
            selected={sel === "end"}
            onPick={() => setSel("end")}
          />
          {steps.length ? (
            // A success-tinted box (the board's `.runbox`): this runs for real.
            <div
              className="mt-4 shrink-0 flex flex-col gap-2"
              style={{
                border:
                  "1px solid color-mix(in srgb, var(--green) 45%, transparent)",
                background: "var(--green-soft)",
                borderRadius: 12,
                padding: "12px 14px",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <strong className="font-bold" style={{ fontSize: 12.5 }}>
                  Try it for real
                </strong>
                <Caption className="whitespace-nowrap">then turn it on</Caption>
              </div>
              <div className="flex items-center gap-2">
                <SelectInput
                  size="sm"
                  ariaLabel="Item to run"
                  className="flex-1"
                  value={testItem ? "item" : ""}
                  placeholder={
                    testItem
                      ? `${testItem.id}${testItem.title ? ` · ${testItem.title}` : ""}`
                      : "Pick a test item in Setup & test"
                  }
                  options={
                    testItem
                      ? [
                          {
                            value: "item",
                            label: `${testItem.id}${testItem.title ? ` · ${testItem.title}` : ""}`,
                          },
                        ]
                      : []
                  }
                />
                <Button
                  title="Run a first job"
                  onClick={runFirst}
                  disabled={!byHand || busy || !testItem}
                />
              </div>
              <Caption>
                {runNote ||
                  (byHand ? null : `${SCHEDULE_ONLY}.`) ||
                  'A real job. It stops at every "Stop for my OK" step, so nothing leaves Dash until you say so.'}
              </Caption>
            </div>
          ) : null}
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
                    : startsWhen}
              </div>
            </Panel2>
          </div>
        </aside>
      </div>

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
      <TeamSetupSheet
        open={setupOpen}
        workspace={workspace}
        bots={members}
        botCount={bots.length}
        pausedIds={pausedIds}
        onClose={() => setSetupOpen(false)}
        onOpenWorkflow={() => {}}
      />
      <TeamBudgetDialog
        open={budgetOpen}
        workspace={workspace}
        onClose={() => setBudgetOpen(false)}
      />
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
