import React, { useEffect, useMemo, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Caption,
  Card,
  ListRow,
  StatusBadge,
  TextArea,
  useDashTokens,
} from "@trops/dash-react";
import { useJobs } from "../../hooks/useJobs";
import { useGoal } from "../../hooks/useGoals";
import { goalNeedsYou } from "../Jobs/NeedsYouCards";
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
 * when it stops for your OK, the stop comes back here (LeadJobNeeds):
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
 * The started job's stop for your OK, in the chat (the board's "Plan for
 * DASH-271 · needs your OK"): the bot's work, then Approve, Send back (a
 * note for the bot) and Stop job. Nothing while the job doesn't need you.
 */
export function LeadJobNeeds({
  title,
  stepN = null,
  work = "",
  approved = false,
  busy = false,
  botName = "the bot",
  onApprove,
  onSendBack,
  onStop,
}) {
  const [backing, setBacking] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <Card
      className="dr-chat-answer"
      padding="px-3 py-2.5"
      testId="lead-job-needs"
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <strong className="text-sm">{title}</strong>
          {stepN ? (
            <StatusBadge
              dot={false}
              state="warning"
              size="sm"
              label={`step ${stepN}`}
            />
          ) : null}
        </div>
        {work ? (
          <span className="text-sm whitespace-pre-wrap">{work}</span>
        ) : null}
        {approved ? (
          <span className="self-start">
            <StatusBadge dot={false} state="success" label="Approved" />
          </span>
        ) : backing ? (
          <div className="flex flex-col gap-2">
            <TextArea
              label={`Note for ${botName}`}
              rows={2}
              value={reason}
              onChange={(v) => setReason(v)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button2
                title="Send back"
                size="sm"
                disabled={busy || !reason.trim()}
                onClick={() => onSendBack(reason.trim())}
              />
              <Button3
                title="Cancel"
                size="sm"
                onClick={() => setBacking(false)}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              title="Approve"
              size="sm"
              disabled={busy}
              onClick={onApprove}
            />
            <Button2
              title="Send back"
              size="sm"
              disabled={busy}
              onClick={() => setBacking(true)}
            />
            <Button3
              title="Stop job"
              size="sm"
              disabled={busy}
              onClick={onStop}
            />
          </div>
        )}
      </div>
    </Card>
  );
}

/** The started job's stop, read live (useJobs / useGoal). */
function StartedJobNeeds({ jobRecord, steps, offerTitleText, onChanged }) {
  const step = needsYouStep(jobRecord);
  const { goal, refresh } = useGoal((step && step.goalId) || null);
  useEffect(() => {
    if (step && step.goalId) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step && step.status, step && step.summary]);
  const need = goal ? goalNeedsYou(goal) : null;
  const [busy, setBusy] = useState(false);
  const [approved, setApproved] = useState(false);
  if (!step || !need || !need.task) return null;
  const act = async (fn, after) => {
    setBusy(true);
    try {
      const r = await fn();
      if (!(r && r.error) && after) after();
    } finally {
      setBusy(false);
      onChanged();
      refresh();
    }
  };
  const task = (action) => () => {
    const g = goalsApi();
    return g && g.taskAction ? g.taskAction(need.task.id, action) : null;
  };
  return (
    <LeadJobNeeds
      title={`${step.botName || "A bot"} for ${offerTitleText} · needs your OK`}
      stepN={stopNumber(steps, step.botId)}
      work={step.summary || ""}
      botName={step.botName || "the bot"}
      busy={busy}
      approved={approved}
      onApprove={() => act(task("done"), () => setApproved(true))}
      onSendBack={(reason) => act(task({ type: "send-back", reason }))}
      onStop={() =>
        act(() => {
          const b = botsApi();
          return b && b.stopJob ? b.stopJob(jobRecord.id) : null;
        })
      }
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
 * @param {(text) => void} [onSend]  a reply to the lead ("Use another
 *   workflow")
 */
export function LeadJobCard({ job, workspaceId, dashboardName, onSend }) {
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
      const res = await api.run(botId, job.task);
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
