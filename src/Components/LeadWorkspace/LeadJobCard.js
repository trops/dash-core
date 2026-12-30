import React, { useEffect, useMemo, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Caption,
  Card,
  ListRow,
  StatusBadge,
  useDashTokens,
} from "@trops/dash-react";
import { useJob, useJobs } from "../../hooks/useJobs";
import { ApprovalStop } from "../Jobs/ApprovalCard";
import { jobNumberText, needsYouStep, startedJob } from "../Jobs/jobText";
import { lineBots, lineSteps } from "../Bots/Workflow/workflowModel";
import { teamCantStart } from "../Bots/teamRun";
import { botNamed, flowFrom, startBots } from "../../utils/leadJob";

import { isOnTeam } from "../Bots/teamUtils";
/**
 * LeadJobCard — the job a dashboard lead offers in its conversation
 * (DASH-316, the approved LeadJob board), from its answer's <job> marker
 * (src/utils/leadJob.js) and the dashboard's workflow as the engine keeps
 * it (workflowModel: the team's bots in hand-on order, each with its
 * checks and "you approve" stops).
 *
 *   start   "<workflow> · <title>", the summary, the steps, then Start job,
 *           Skip <first bot> and Use another workflow
 *   choose  the ways in, one row each (from its start, or from a bot on)
 *   once    the bot and its checks, Run it once and Save as workflow
 *
 * Start runs the workflow's bot with the task, as the team strip's Run now
 * (its setup must let it); the job then shows as "Started · job #N", and
 * when it stops for your OK, the stop comes back here (the shared
 * ApprovalCard, DASH-330):
 * Approve, Send back (with a note for the bot), Stop job.
 */

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}
function goalsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.goals
    : null;
}

const EMPTY = [];
const OPEN = ["queued", "running", "checking", "needs-you"];

/** "Fix DASH bugs · DASH-271" — the card's title. */
export function offerTitle(workflowName, job) {
  const name = workflowName || "Workflow";
  return job && job.title ? `${name} · ${job.title}` : name;
}

// Dash sends at most this many with one request (LW-PIC-2).
const MAX_PICTURES = 5;

/**
 * The pictures you gave for the job message `at` offers (LW-PIC-6): yours
 * since the lead last offered another job (another title, or none). The
 * newest, by file name.
 */
export function picturesForJob(messages = [], at = 0) {
  const offer = messages[at] && messages[at].job;
  if (!offer) return [];
  const files = [];
  for (let i = at - 1; i >= 0; i--) {
    const m = messages[i] || {};
    if (m.job && !(offer.title && m.job.title === offer.title)) break;
    if (m.who !== "you") continue;
    files.unshift(...(m.pictures || []).map((p) => p.file).filter(Boolean));
  }
  return files.slice(-MAX_PICTURES);
}

/** The step number of the stop after `botId` in the line (the board's "step 4"). */
export function stopNumber(steps = [], botId) {
  const i = (steps || []).findIndex(
    (s) => s.k === "stop" && String(s.botId) === String(botId),
  );
  return i >= 0 ? i + 1 : null;
}

/** The workflow's steps in one line: Triage → ✓ size → Planner → ⏸ … */
export function Flow({ steps = [] }) {
  const t = useDashTokens();
  return (
    <div
      className={`flex flex-wrap items-center gap-1 text-xs ${t.muted}`}
      data-testid="lead-job-flow"
    >
      {steps.map((s, i) => (
        <React.Fragment key={i}>
          {i ? <span aria-hidden="true">→</span> : null}
          {s.k === "bot" ? (
            <b className={`font-medium ${s.skipped ? "line-through" : t.text}`}>
              {s.name}
            </b>
          ) : (
            <span className={s.skipped ? "line-through" : ""}>
              {`${s.k === "stop" ? "⏸" : "✓"} ${s.name}`}
            </span>
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

/**
 * The offer itself (no data of its own): what the lead offered on the
 * workflow `steps` (lineSteps) of `line` (lineBots).
 */
export function LeadJobOffer({
  job,
  workflowName,
  line = EMPTY,
  steps = EMPTY,
  bots = EMPTY,
  started = null, // { text } once started
  busy = false,
  note = null,
  onStart,
  onAnother,
  onSaveWorkflow,
}) {
  if (!job) return null;
  const startedBadge = started ? (
    <span className="self-start">
      <StatusBadge dot={false} state="info" label={started.text} />
    </span>
  ) : null;
  const noteLine = note ? <Caption role="alert">{note}</Caption> : null;

  if (job.kind === "choose") {
    return (
      <Card variant="outline" padding="p-2" testId="lead-job-choices">
        <div className="flex flex-col gap-1">
          {job.choices.map((c, i) => {
            const from = c.from ? botNamed(line, c.from) : null;
            return (
              <ListRow
                key={i}
                title={c.label}
                onClick={
                  started || busy
                    ? null
                    : () => onStart((from || line[0] || {}).id, c.label)
                }
              />
            );
          })}
          {startedBadge}
          {noteLine}
        </div>
      </Card>
    );
  }

  if (job.kind === "once") {
    const bot = botNamed(bots, job.bot);
    const checks = ((bot && bot.checks && bot.checks.steps) || []).map((s) => ({
      k: s.kind === "you" ? "stop" : "check",
      name: s.name || (s.kind === "you" ? "You approve" : "Check"),
    }));
    return (
      <Card
        className="dr-chat-answer"
        padding="px-3 py-2.5"
        testId="lead-job-once"
      >
        <div className="flex flex-col gap-2">
          <Flow steps={[{ k: "bot", name: job.bot }, ...checks]} />
          {started ? (
            startedBadge
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                title="Run it once"
                size="sm"
                disabled={busy || !bot}
                onClick={() => onStart(bot.id)}
              />
              <Button2
                title="Save as workflow"
                size="sm"
                onClick={onSaveWorkflow}
              />
            </div>
          )}
          {!bot ? <Caption>{`No bot named ${job.bot} here.`}</Caption> : null}
          {noteLine}
        </div>
      </Card>
    );
  }

  const { start, skip, first } = startBots(line, job);
  return (
    <Card
      className="dr-chat-answer"
      padding="px-3 py-2.5"
      testId="lead-job-offer"
    >
      <div className="flex flex-col gap-2">
        <strong className="text-sm">{offerTitle(workflowName, job)}</strong>
        {job.summary ? <Caption>{job.summary}</Caption> : null}
        <Flow steps={flowFrom(steps, start ? start.id : null)} />
        {started ? (
          startedBadge
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              title="Start job"
              size="sm"
              disabled={busy || !start}
              onClick={() => onStart(start.id)}
            />
            {skip && first && start && start.id === first.id ? (
              <Button2
                title={`Skip ${first.name}`}
                size="sm"
                disabled={busy}
                onClick={() => onStart(skip.id, null, first.name)}
              />
            ) : null}
            <Button3
              title="Use another workflow"
              size="sm"
              disabled={busy}
              onClick={onAnother}
            />
          </div>
        )}
        {noteLine}
      </div>
    </Card>
  );
}

/**
 * The started job's stop for your OK, in the chat: the shared approval
 * card (DASH-330, John 2026-12-18), read live, with Open job.
 */
function StartedJobNeeds({ jobRecord, onChanged }) {
  const step = needsYouStep(jobRecord);
  const { job } = useJob(jobRecord && step ? jobRecord.id : null);
  if (!step) return null;
  const full =
    job && (job.steps || []).find((s) => s && s.id === step.id) ? job : null;
  return (
    <ApprovalStop
      job={full || jobRecord}
      step={(full && full.steps.find((s) => s.id === step.id)) || step}
      withOpenJob
      onChanged={onChanged}
    />
  );
}

/** The dashboard's team, as the workflow: { bots, line, steps, name }. */
export function useWorkflow(workspaceId, fallbackName) {
  const [state, setState] = useState({ bots: EMPTY, name: null });
  useEffect(() => {
    const b = botsApi();
    if (!b || !b.list || workspaceId == null) return undefined;
    let alive = true;
    Promise.all([
      Promise.resolve(b.list()),
      b.getTeamSettings
        ? Promise.resolve(b.getTeamSettings(workspaceId))
        : Promise.resolve({}),
    ])
      .then(([all, s]) => {
        if (!alive) return;
        const bots = (Array.isArray(all) ? all : []).filter(
          (x) => x && isOnTeam(x, workspaceId),
        );
        setState({ bots, name: (s && s.workflowName) || null });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [workspaceId]);
  const line = useMemo(() => lineBots(state.bots), [state.bots]);
  const steps = useMemo(() => lineSteps(line), [line]);
  return {
    bots: state.bots,
    line,
    steps,
    name: state.name || fallbackName || "Workflow",
  };
}

/**
 * The card in the conversation: the offer, its start, and the started
 * job's stops for your OK.
 *
 * @param {object} job  extractJob's offer
 * @param {string|number} workspaceId  the lead's dashboard
 * @param {string} [dashboardName]  the workflow's name when it has none
 * @param {string[]} [pictures]  the ones you gave for it (picturesForJob)
 * @param {(text) => void} [onSend]  a reply to the lead ("Use another
 *   workflow")
 */
export function LeadJobCard({
  job,
  workspaceId,
  dashboardName,
  pictures = EMPTY,
  onSend,
}) {
  const flow = useWorkflow(workspaceId, dashboardName);
  const [since, setSince] = useState(null);
  const [skipped, setSkipped] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const { jobs, refresh } = useJobs(workspaceId ?? null, {
    limit: 10,
    skip: workspaceId == null || !since,
  });
  const record = startedJob(jobs, since);
  // Read again while it runs, so its stop for your OK shows here.
  const going = !!record && OPEN.includes(record.status);
  useEffect(() => {
    if (!going) return undefined;
    const id = setInterval(refresh, 4000);
    return () => clearInterval(id);
  }, [going, refresh]);

  const start = async (botId, _label = null, skipName = null) => {
    const api = botsApi();
    if (!api || !api.run || !botId) return;
    setBusy(true);
    setNote(null);
    const cant = await teamCantStart(workspaceId, flow.bots);
    if (cant.text) {
      setBusy(false);
      setNote(cant.text);
      return;
    }
    setSkipped(skipName);
    setSince(Date.now());
    setBusy(false);
    try {
      const res =
        pictures.length && api.runWithPictures
          ? await api.runWithPictures(botId, job.task, pictures)
          : await api.run(botId, job.task);
      if (res && (res.skipped || res.status === "failed"))
        setNote(res.reason || res.error || "It didn't start.");
    } catch (e) {
      setNote((e && e.message) || "It didn't start.");
    }
  };

  const started = since
    ? {
        text:
          job.kind === "once"
            ? "Running once"
            : record
              ? `Started · job ${jobNumberText(record)}${skipped ? ` · skipping ${skipped}` : ""}`
              : "Starting…",
      }
    : null;
  return (
    <div className="flex flex-col gap-2" data-testid="lead-job-card">
      <LeadJobOffer
        job={job}
        workflowName={flow.name}
        line={flow.line}
        steps={flow.steps}
        bots={flow.bots}
        started={started}
        busy={busy}
        note={note}
        onStart={start}
        onAnother={() => onSend && onSend("Use another workflow")}
        onSaveWorkflow={() =>
          window.dispatchEvent(
            new CustomEvent("dash:open-bots-view", {
              detail: { workspaceId, botId: null, tab: "settings" },
            }),
          )
        }
      />
      {record ? (
        <StartedJobNeeds
          jobRecord={record}
          steps={flow.steps}
          offerTitleText={job.title || offerTitle(flow.name, null)}
          onChanged={refresh}
        />
      ) : null}
    </div>
  );
}

export default LeadJobCard;
