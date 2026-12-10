import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  ConfirmationModal,
  InputText,
  Panel,
  SelectInput,
  Switch,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useSetupSteps } from "./useTeamSetup";
import { BotSetupCard } from "./TeamSetupChecklist";
import { TeamSettingsPanel } from "./TeamSettingsForm";
import { oneJobAtATimeOf, setupView } from "./TeamJobSettings";
import {
  RepoChecksRows,
  repoChecksSummary,
  useRepoChecks,
} from "./TeamChecksPanel";
import { rememberSetupCheck, noteSetupChanged } from "./teamSetupStore";
import {
  botSetupCards,
  draftChanged,
  selfTestBlock,
  teamTools,
  testItemField,
  toolProblems,
} from "../../utils/teamChecklist";
import { turnOnAll, turnOnSteps } from "../../utils/offCommands";
import { useScheduleOnly } from "../../hooks/useScheduleOnly";
import { useJobs } from "../../hooks/useJobs";
import { JobSheet } from "../PlannerRail/JobSheet";
import { lineBots } from "./Workflow/workflowModel";
import {
  FirstJobBox,
  RunChip,
  STOP_ROWS,
  Step,
  StopRow,
  agoText,
  plural,
  triggerChips,
} from "./TeamSetupParts";

/**
 * TeamSetupSheet — "Set up this team" (the approved TeamSetup board,
 * DASH-311): a sheet at the window's right over the dashboard, the same
 * from the team strip's Setup and the Workflow screen's Setup & test. Its
 * five steps, each a card with its number (a tick when done):
 *
 *   1. Connect the tools — the providers the bots use, from the last check.
 *   2. Check the bots — Check setup (run when the sheet opens, if this
 *      window hasn't yet), "Check again"; what it found, the bots that need
 *      a setting (their cards, one Save), the package commands that are
 *      off, and the team's repo checks.
 *   3. How the team runs — One job at a time; "Stop and ask me before"
 *      for what the team's package lets you choose (approvePlans: Starting
 *      the work; mergeWhenGreen: Merging); the team's other settings; what
 *      starts a job (the Workflow screen changes it: + Add trigger).
 *   4. Run a first job — the test ticket and Start the job (the team's
 *      self-test); its job's steps while it runs, and Open job sheet.
 *   5. Go live — turns the team's paused bots on, once 1–4 are done.
 *
 * The steps and their checks are useSetupSteps: the strip's "Setup N/5"
 * counts the same. Closing with unsaved settings asks first.
 *
 * @param {boolean} open
 * @param {{ id, name }} workspace
 * @param {object[]} bots   the team's bots (useTeamBots' members)
 * @param {number} [botCount]  every bot of the team, its lead too
 * @param {Set<string>} [pausedIds]
 * @param {() => void} onClose
 * @param {() => void} [onOpenWorkflow]  the Workflow screen (+ Add trigger)
 */

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

export const TeamSetupSheet = ({
  open,
  workspace,
  bots = [],
  botCount = null,
  pausedIds = null,
  onClose,
  onOpenWorkflow = null,
}) => {
  if (!open || !workspace) return null;
  return (
    <SheetBody
      key={String(workspace.id)}
      workspace={workspace}
      bots={bots}
      botCount={botCount}
      pausedIds={pausedIds}
      onClose={onClose}
      onOpenWorkflow={onOpenWorkflow}
    />
  );
};

const SheetBody = ({
  workspace,
  bots,
  botCount,
  pausedIds,
  onClose,
  onOpenWorkflow,
}) => {
  const { muted, hairline } = useConfigTokens();
  const status = useStatusTokens();
  const workspaceId = workspace.id;
  const setup = useSetupSteps(workspaceId, bots, pausedIds);
  const { steps, team, check } = setup;
  const current = useRef(true);
  useEffect(
    () => () => {
      current.current = false;
    },
    [],
  );
  const byId = useMemo(
    () => new Map((bots || []).map((b) => [String(b.id), b])),
    [bots],
  );

  // ---- 2. Check the bots ------------------------------------------------
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState(null);
  const checkSetup = async () => {
    const api = botsApi();
    setCheckError(null);
    if (!api || !api.checkSetup) {
      setCheckError("This version of Dash can't check a setup yet.");
      return null;
    }
    setChecking(true);
    try {
      const r = await api.checkSetup(workspaceId);
      rememberSetupCheck(workspaceId, r);
      if (current.current && r && r.error) setCheckError(r.error);
      return r || null;
    } catch (err) {
      if (current.current)
        setCheckError((err && err.message) || "Couldn't check it.");
      return null;
    } finally {
      if (current.current) setChecking(false);
    }
  };
  // Not checked in this window yet: check when the sheet opens.
  useEffect(() => {
    if (!check) checkSetup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shown = setupView(check);

  // The bots with a required setting: their cards, one Save (DASH-136).
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveErrors, setSaveErrors] = useState([]);
  const changed = Object.keys(drafts).filter((id) => {
    const b = byId.get(id);
    return !!b && draftChanged(b.settingValues, drafts[id]);
  });
  const cards = botSetupCards(bots, drafts);
  const saveCards = async () => {
    const api = botsApi();
    if (!api || !api.save) {
      setSaveErrors(["Saving a bot's settings needs a newer Dash."]);
      return;
    }
    setSaving(true);
    setSaveErrors([]);
    const errors = [];
    const done = [];
    for (const id of changed) {
      const b = byId.get(id);
      try {
        await api.save({ id: b.id, settingValues: drafts[id] });
        done.push(id);
      } catch (e) {
        errors.push((e && e.message) || `${b.name || "A bot"} wasn't saved.`);
      }
    }
    if (!current.current) return;
    setSaving(false);
    setDrafts((d) => {
      const next = { ...d };
      for (const id of done) delete next[id];
      return next;
    });
    setSaveErrors(errors);
    if (done.length) noteSetupChanged(workspaceId);
  };

  // Commands that came with a package and are off (DASH-125).
  const [reviewOff, setReviewOff] = useState(false);
  const [turningOn, setTurningOn] = useState(false);
  const [offError, setOffError] = useState(null);
  const turnOnOff = async () => {
    setReviewOff(false);
    const api = botsApi();
    if (!api || !api.save) {
      setOffError("Turning these on needs a newer Dash.");
      return;
    }
    const ids = Array.from(
      new Set(((shown && shown.off) || []).map((o) => String(o.botId))),
    );
    setTurningOn(true);
    setOffError(null);
    const errors = [];
    for (const id of ids) {
      const b = byId.get(id);
      if (!b) continue;
      try {
        await api.save({
          id: b.id,
          ...(b.checks ? { checks: turnOnAll(b.checks) } : {}),
          ...turnOnSteps(b),
        });
      } catch (e) {
        errors.push(
          (e && e.message) || `${b.name || "A bot"}'s checks weren't saved.`,
        );
      }
    }
    if (!current.current) return;
    setTurningOn(false);
    if (errors.length) setOffError(errors.join(" "));
    noteSetupChanged(workspaceId);
    await checkSetup();
  };
  const openBot = (botId) => {
    onClose();
    window.dispatchEvent(
      new CustomEvent("dash:open-bot", {
        detail: { botId, tab: "settings" },
      }),
    );
  };

  const repoData = useRepoChecks(workspaceId);
  const repos = repoChecksSummary(repoData);

  // ---- 3. How the team runs ---------------------------------------------
  const [oneJob, setOneJob] = useState(true);
  useEffect(() => {
    if (team) setOneJob(oneJobAtATimeOf(team));
  }, [team]);
  const [runsError, setRunsError] = useState(null);
  const flipOneJob = async (next) => {
    const api = botsApi();
    if (!api || !api.setOneJobAtATime) return;
    setRunsError(null);
    setOneJob(next);
    try {
      await api.setOneJobAtATime(workspaceId, next);
    } catch (err) {
      setOneJob(!next);
      setRunsError((err && err.message) || "Couldn't change it. Try again.");
    }
  };
  const declared =
    (team && Array.isArray(team.declared) && team.declared) || [];
  const values = (team && team.values) || {};
  const stops = STOP_ROWS.filter((r) =>
    declared.some((s) => s.name === r.name && s.type === "boolean"),
  ).map((r) => {
    const s = declared.find((d) => d.name === r.name);
    const v = Object.prototype.hasOwnProperty.call(values, r.name)
      ? !!values[r.name]
      : !!s.default;
    return { ...r, on: v === r.stopWhen };
  });
  const [flipping, setFlipping] = useState(null);
  const flipStop = async (row, on) => {
    const api = botsApi();
    if (!api || !api.setTeamValues) return;
    setRunsError(null);
    setFlipping(row.name);
    try {
      const r = await api.setTeamValues(workspaceId, {
        values: { [row.name]: on ? row.stopWhen : !row.stopWhen },
      });
      if (r && r.errors && r.errors.length) setRunsError(r.errors.join(" "));
      noteSetupChanged(workspaceId);
    } catch (err) {
      setRunsError((err && err.message) || "Couldn't change it. Try again.");
    } finally {
      if (current.current) setFlipping(null);
    }
  };
  const [teamDirty, setTeamDirty] = useState(false);
  const line = lineBots(bots);
  const entry = line[0] || null;
  const teamIds = new Set((bots || []).map((b) => b.id));
  const chips = triggerChips(entry, teamIds);
  const toWorkflow = () => {
    onClose();
    if (onOpenWorkflow) onOpenWorkflow();
  };

  // ---- 4. Run a first job -----------------------------------------------
  const saved = team && team.testItem;
  const savedId = (saved && saved.id) || "";
  const [item, setItem] = useState("");
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    setItem(savedId);
  }, [savedId]);
  const field = testItemField({
    bots,
    team: { declared },
  });
  const [starting, setStarting] = useState(false);
  const [testNote, setTestNote] = useState(null);
  const [startedId, setStartedId] = useState(null);
  const { jobs: openJobs } = useJobs(workspaceId, { open: true });
  const runningTest = (openJobs || []).find(
    (j) => j && j.test && (j.status === "running" || j.status === "needs-you"),
  );
  const firstJobId = startedId || (runningTest ? runningTest.id : null);
  const dirty = changed.length > 0 || teamDirty;
  const scheduleOnly = useScheduleOnly(workspaceId); // DASH-321
  const blocked = selfTestBlock({
    scheduleOnly,
    waiting: setup.waiting,
    teamEmpty: setup.teamEmpty,
    dirty,
    check,
    item,
  });
  const startJob = async () => {
    const api = botsApi();
    if (!api || !api.testTeam) {
      setTestNote("This version of Dash can't run a first job yet.");
      return;
    }
    setTestNote(null);
    setStarting(true);
    try {
      const r0 = await checkSetup();
      if (!r0 || r0.error || r0.ok === false) {
        setTestNote("Not started: Check the bots found something to fix.");
        return;
      }
      const want = item.trim();
      if (want && (!saved || saved.id !== want)) {
        const s = await api.setTestItem(workspaceId, { id: want });
        if (s && s.error) throw new Error(s.error);
        noteSetupChanged(workspaceId);
      }
      const r = await api.testTeam(workspaceId);
      if (r && r.error) throw new Error(r.error);
      if (current.current && r && r.jobId) setStartedId(r.jobId);
    } catch (e) {
      if (current.current)
        setTestNote((e && e.message) || "Couldn't start it.");
    } finally {
      if (current.current) setStarting(false);
    }
  };
  const [jobSheet, setJobSheet] = useState(null);

  // ---- 5. Go live ---------------------------------------------------------
  const pausedBots = (bots || []).filter((b) =>
    pausedIds ? pausedIds.has(b.id) : b.paused,
  );
  const ready = steps.slice(0, 4).every((s) => s.done);
  const [goingLive, setGoingLive] = useState(false);
  const goLive = async () => {
    const api = botsApi();
    if (!api || !api.resumeBot) return;
    setGoingLive(true);
    try {
      for (const b of pausedBots) await api.resumeBot(b.id);
      window.dispatchEvent(new CustomEvent("dash:bots-pause-changed"));
    } finally {
      if (current.current) setGoingLive(false);
    }
  };

  // ---- closing ----------------------------------------------------------
  const [asksClose, setAsksClose] = useState(false);
  const tryClose = () => (dirty ? setAsksClose(true) : onClose());
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]')) return;
      tryClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (jobSheet) {
    return <JobSheet sheet={jobSheet} onClose={onClose} />;
  }

  const nowAt = steps.findIndex((s) => !s.done);
  const stepOf = (key) => steps.find((s) => s.key === key);
  const numberOf = (key) => steps.findIndex((s) => s.key === key) + 1;
  const isNow = (key) => nowAt >= 0 && steps[nowAt].key === key;
  const tools = teamTools(bots);
  const toolTrouble = toolProblems(check);
  const otherProblems = ((check && check.problems) || []).filter(
    (p) => p && p.kind !== "setting" && !toolTrouble.includes(p),
  );
  // Every bot of the team, its lead too, as the strip counts them.
  const all = Number.isInteger(botCount) ? botCount : bots.length;

  return (
    <>
      {/* The board's scrim: the dashboard stays in sight under it. */}
      <div
        className="fixed inset-0 z-40"
        style={{ background: "rgba(5, 6, 10, 0.35)" }}
        aria-hidden="true"
        onClick={tryClose}
        data-testid="team-setup-scrim"
      />
      <aside
        aria-label="Team setup"
        data-testid="team-setup-sheet"
        className="fixed top-0 right-0 bottom-0 z-50 flex flex-col"
        style={{ width: "min(600px, 100vw)" }}
      >
        <Panel
          padding={false}
          spacing="p-0"
          rounded="rounded-none"
          className="dr-modal-surface flex flex-col h-full min-h-0"
        >
          <div
            className={`flex-shrink-0 flex flex-row items-center justify-between gap-2 px-5 py-4 border-b ${hairline}`}
          >
            <h2
              className="font-semibold"
              style={{ fontSize: 17, fontFamily: "var(--font-heading)" }}
            >
              Set up this team
            </h2>
            <Button3
              ariaLabel="Close setup"
              tooltip="Close"
              className="font-medium"
              onClick={tryClose}
            >
              ✕
            </Button3>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 flex flex-col gap-3">
            {/* 1. Connect the tools */}
            <Step
              n={numberOf("tools")}
              step={stepOf("tools")}
              now={isNow("tools")}
              testId="setup-step-tools"
              sub={tools.length ? tools.join(" · ") : "No tools to connect"}
              action={
                toolTrouble.length ? (
                  <Button2
                    size="sm"
                    title="Connect"
                    onClick={() => {
                      onClose();
                      window.dispatchEvent(
                        new CustomEvent("dash:open-page", {
                          detail: { page: "providers" },
                        }),
                      );
                    }}
                  />
                ) : null
              }
            >
              {toolTrouble.map((p, i) => (
                <span key={i} className={`text-xs ${status.error.text}`}>
                  {p.message}
                </span>
              ))}
            </Step>

            {/* 2. Check the bots */}
            <Step
              n={numberOf("bots")}
              step={stepOf("bots")}
              now={isNow("bots")}
              testId="setup-step-bots"
              sub={[
                plural(all, "bot", "bots"),
                checking
                  ? "checking…"
                  : check
                    ? `checked ${agoText(check.at) || "just now"}`
                    : "not checked yet",
              ].join(" · ")}
              action={
                <Button2
                  size="sm"
                  title={check ? "Check again" : "Check now"}
                  disabled={checking}
                  onClick={checking ? undefined : checkSetup}
                />
              }
            >
              {checkError ? (
                <span className={`text-xs ${status.error.text}`}>
                  {checkError}
                </span>
              ) : null}
              {otherProblems.map((p, i) => (
                <span
                  key={i}
                  className="flex flex-row flex-wrap items-center gap-2 text-xs"
                >
                  <span className="flex-1 min-w-0">{p.message}</span>
                  {p.botId != null ? (
                    <Button3
                      title="Go to it"
                      size="sm"
                      onClick={() => openBot(p.botId)}
                    />
                  ) : null}
                </span>
              ))}
              {shown && shown.offLine ? (
                <span
                  className="flex flex-row flex-wrap items-center gap-2 text-xs"
                  data-testid="setup-off-commands"
                >
                  <span className="flex-1 min-w-0">{shown.offLine}</span>
                  <Button2
                    title={turningOn ? "Turning on…" : "Review and turn on"}
                    size="sm"
                    disabled={turningOn}
                    onClick={turningOn ? undefined : () => setReviewOff(true)}
                  />
                </span>
              ) : null}
              {offError ? (
                <span className={`text-xs ${status.error.text}`}>
                  {offError}
                </span>
              ) : null}
              {cards.length ? (
                <div className="flex flex-col gap-2 mt-1">
                  {cards.map((c) => (
                    <BotSetupCard
                      key={c.botId}
                      card={c}
                      bot={byId.get(String(c.botId))}
                      workspaceId={workspaceId}
                      onChange={(v) =>
                        setDrafts((d) => ({ ...d, [String(c.botId)]: v }))
                      }
                      onOpen={() => openBot(c.botId)}
                    />
                  ))}
                  {changed.length || saveErrors.length ? (
                    <div className="flex flex-row flex-wrap items-center gap-2">
                      <span className={`flex-1 min-w-0 text-xs ${muted}`}>
                        {changed.length
                          ? "Unsaved changes."
                          : "Some settings weren't saved."}
                      </span>
                      <Button3
                        title="Discard"
                        size="sm"
                        disabled={saving}
                        onClick={() => {
                          setDrafts({});
                          setSaveErrors([]);
                        }}
                      />
                      <Button
                        title={saving ? "Saving…" : "Save"}
                        size="sm"
                        disabled={saving || !changed.length}
                        onClick={saveCards}
                      />
                    </div>
                  ) : null}
                  {saveErrors.map((e, i) => (
                    <span key={i} className={`text-xs ${status.error.text}`}>
                      {e}
                    </span>
                  ))}
                </div>
              ) : null}
              {repos.shown ? (
                <div className="mt-1" data-testid="setup-repo-checks">
                  <RepoChecksRows data={repoData} />
                </div>
              ) : null}
            </Step>

            {/* 3. How the team runs */}
            <Step
              n={numberOf("runs")}
              step={stepOf("runs")}
              now={isNow("runs")}
              testId="setup-step-runs"
            >
              <Switch
                size="sm"
                label="One job at a time"
                labelPosition="start"
                checked={oneJob}
                onChange={flipOneJob}
                className="w-full py-1.5"
              />
              {stops.length ? (
                <>
                  <span className="text-sm mt-1">Stop and ask me before</span>
                  {stops.map((r) => (
                    <StopRow
                      key={r.name}
                      label={r.label}
                      on={r.on}
                      disabled={flipping === r.name}
                      onFlip={(on) => flipStop(r, on)}
                    />
                  ))}
                </>
              ) : null}
              {runsError ? (
                <span className={`text-xs ${status.error.text}`}>
                  {runsError}
                </span>
              ) : null}
              <div
                className="flex flex-row flex-wrap items-center gap-2 mt-1"
                style={{ fontSize: 12.5 }}
                data-testid="setup-runs"
              >
                <span className={muted}>Runs</span>
                {chips.map((c) => (
                  <RunChip key={c} onClick={toWorkflow}>
                    {c}
                  </RunChip>
                ))}
                {onOpenWorkflow ? (
                  <RunChip on={false} onClick={toWorkflow}>
                    + Add trigger
                  </RunChip>
                ) : null}
              </div>
            </Step>

            {/* 4. Run a first job */}
            <Step
              n={numberOf("test")}
              step={stepOf("test")}
              now={isNow("test")}
              testId="setup-step-test"
            >
              <div className="flex flex-col gap-2 mt-1">
                <label className="flex flex-col gap-1 text-sm">
                  <span>
                    {field.label === "Test ticket" ? "Ticket" : field.label}
                  </span>
                  {saved && saved.id && !typing ? (
                    <SelectInput
                      ariaLabel="Ticket"
                      placeholder={`${saved.id}${saved.title ? ` · ${saved.title}` : ""}`}
                      value={item === saved.id ? "saved" : ""}
                      onChange={(v) => {
                        if (v === "other") {
                          setTyping(true);
                          setItem("");
                        }
                      }}
                      options={[
                        {
                          value: "saved",
                          label: `${saved.id}${saved.title ? ` · ${saved.title}` : ""}`,
                        },
                        { value: "other", label: "Another ticket…" },
                      ]}
                    />
                  ) : (
                    <InputText
                      ariaLabel="Ticket"
                      value={item}
                      placeholder={field.placeholder}
                      onChange={setItem}
                    />
                  )}
                </label>
                {firstJobId ? (
                  <FirstJobBox
                    jobId={firstJobId}
                    onOpenSheet={() =>
                      setJobSheet({
                        jobId: String(firstJobId),
                        nonce: Date.now(),
                      })
                    }
                  />
                ) : (
                  <div>
                    <Button
                      title={starting ? "Checking the bots…" : "Start the job"}
                      disabled={!!blocked || starting}
                      onClick={blocked || starting ? undefined : startJob}
                    />
                  </div>
                )}
                {blocked && !firstJobId && !testNote ? (
                  <span className={`text-xs ${muted}`}>{blocked}</span>
                ) : null}
                {testNote ? (
                  <span className={`text-xs ${status.error.text}`}>
                    {testNote}
                  </span>
                ) : null}
              </div>
            </Step>

            {/* 5. Go live */}
            <Step
              n={numberOf("live")}
              step={stepOf("live")}
              now={isNow("live")}
              testId="setup-step-live"
              action={
                pausedBots.length ? (
                  <Button2
                    size="sm"
                    title={goingLive ? "Going live…" : "Go live"}
                    disabled={!ready || goingLive}
                    onClick={!ready || goingLive ? undefined : goLive}
                  />
                ) : null
              }
            />
            {/* The team's own settings (DASH-57; the work folder…): kept,
                the board has no place for them. */}
            <TeamSettingsPanel
              omit={STOP_ROWS.map((r) => r.name)}
              workspaceId={workspaceId}
              onDirtyChange={setTeamDirty}
            />
          </div>
        </Panel>
      </aside>
      <ConfirmationModal
        isOpen={reviewOff}
        setIsOpen={(o) => !o && setReviewOff(false)}
        title="Turn on the package's commands?"
        message={`Dash will run these on this computer whenever their checks run: ${(
          (shown && shown.off) ||
          []
        )
          .map((o) => `${o.command} (${o.bot})`)
          .join(
            ", ",
          )}. Turn them on only if you trust the package they came with.`}
        confirmLabel="Turn them on"
        cancelLabel="Cancel"
        onConfirm={turnOnOff}
        onCancel={() => setReviewOff(false)}
      />
      <ConfirmationModal
        isOpen={asksClose}
        setIsOpen={setAsksClose}
        title="Discard unsaved changes?"
        message="The settings you filled in here haven't been saved."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        variant="danger"
        onConfirm={() => {
          setAsksClose(false);
          onClose();
        }}
        onCancel={() => setAsksClose(false)}
      />
    </>
  );
};

export default TeamSetupSheet;
