/**
 * ApprovalCard — one card for any bot's "You approve" stop (DASH-330, the
 * approved screen-map board's ApprovalCard; John 2026-12-18: "make all
 * cards look like the card in the actual job", "Approve, build it").
 *
 * The same card in the lead chat (under the lead's note), the lead panel's
 * Inbox and the Jobs screen at that step: what it approves as the badge
 * ("Plan"), "<Bot> · Job #N", the summary and the plan's numbered steps
 * (its handoff), then Approve plan and Send back… (a note for the bot, then
 * Send back), Open job (the chat and the Inbox only: the Jobs screen at
 * that step), Edit <bot>'s checks › and Stop job. Answered — from anywhere
 * — it says how (Approved, Sent back, Job stopped) and has no buttons.
 *
 * It replaces the Jobs screen's ApproveCard / ScreenApproveCard, the job
 * window's wait card for a "You approve" stop, and LeadJobCard's stop
 * (LeadJobNeeds): approved by John, 2026-12-18.
 */
import React, { useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Caption,
  Card,
  Paragraph2,
  StatusBadge,
  SubHeading3,
  TextArea,
} from "@trops/dash-react";
import { useJob, useJobNext } from "../../hooks/useJobs";
import { JobPicturesContext, useJobPictures } from "../../hooks/usePictures";
import { Pictures } from "../Goals/Pictures";
import { jobChange } from "./jobDetailView";
import { useGoal } from "../../hooks/useGoals";
import { goalNeedsYou } from "./NeedsYouCards";
import {
  approvalView,
  approveTitle,
  stopAsks,
  youCheckOf,
} from "./needsYouView";
import { JobChecksWindow } from "./JobChecksWindow";
import { BarButtons, BarWords, useBar, useCardButtonSize } from "./CardFrame";
import { openJobOnDashboard } from "./jobText";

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

const text = (v) => (typeof v === "string" ? v.trim() : "");
const lineOf = (v) =>
  typeof v === "string"
    ? v.trim()
    : v && typeof v === "object"
      ? text(v.title) || text(v.name) || text(v.step) || text(v.text)
      : "";

/**
 * What the card says from the bot's handoff (or its answer): { summary,
 * steps }. The plan's steps are its handoff's list (steps, plan, tasks).
 * Pure.
 */
export function planOf(handoff, work = "") {
  // The answer's own handoff block first (as the Jobs page read it), else
  // the step's.
  const view = approvalView(String(work || ""), handoff);
  const h = view.handoff || {};
  const firstLine = String(view.prose || "")
    .split("\n")
    .map((l) => l.replace(/^[-*#>\s]+/, "").trim())
    .find(Boolean);
  const summary = text(h.title) || text(h.summary) || firstLine || "";
  const list = [h.steps, h.plan, h.tasks].find((x) => Array.isArray(x)) || [];
  return { summary, steps: list.map(lineOf).filter(Boolean) };
}

/** "Plan" from "You approve the plan"; else "Approval". */
export function approvesWhat(checkName) {
  const t = approveTitle(checkName); // "Approve plan" or "Approve"
  const what = t.replace(/^Approve\s*/, "");
  return what ? what.charAt(0).toUpperCase() + what.slice(1) : "Approval";
}

/** How an answered stop ended, from its step: "Approved", … or "". */
export function outcomeOf(step) {
  const s = step && step.status;
  if (!s || s === "needs-you") return "";
  if (s === "sent-back") return "Sent back";
  if (s === "stopped") return "Job stopped";
  if (s === "failed") return "Failed";
  return "Approved";
}

/**
 * What this stop is: its name in the workflow, what you're approving, and
 * what each button does (John, 2026-12-29: "nothing telling the user what
 * the approval will do").
 */
const Asks = ({ asks, steps, links }) => (
  <div className="flex flex-col gap-2" data-testid="approval-asks">
    <SubHeading3 padding={false} title={asks.title} />
    {asks.rows.map((r, i) => (
      <div key={r.label} className="flex flex-col gap-0.5">
        <Caption>{r.label}</Caption>
        {r.lines.map((l) => (
          <Paragraph2 key={l} padding={false} text={l} />
        ))}
        {i === 0 ? steps : null}
        {i === 0 ? links : null}
      </div>
    ))}
  </div>
);

/** The card itself: what it shows and its buttons. */
export const ApprovalCard = ({
  what = "Approval",
  asks = null,
  pictures = [],
  onSeeChange = null,
  botName = "A bot",
  jobNumber = null,
  summary = "",
  steps = [],
  approveLabel = "Approve",
  outcome = "",
  busy = false,
  error = "",
  onApprove,
  onSendBack,
  onOpenJob = null,
  onEditChecks = null,
  onStop = null,
  children = null,
}) => {
  const [noting, setNoting] = useState(false);
  const [reason, setReason] = useState("");
  const bar = useBar();
  const size = useCardButtonSize();
  const note = noting ? (
    <TextArea
      label={`Note for ${botName} if you send it back`}
      rows={2}
      value={reason}
      onChange={(v) => setReason(v)}
    />
  ) : null;
  const approve = (
    <Button
      key="approve"
      size={size}
      disabled={busy}
      onClick={() => onApprove()}
    >
      {approveLabel}
    </Button>
  );
  const sendBack = noting ? (
    <Button2
      key="back"
      size={size}
      disabled={busy || !reason.trim()}
      onClick={() => onSendBack(reason.trim())}
    >
      Send back
    </Button2>
  ) : (
    <Button2
      key="back"
      size={size}
      disabled={busy}
      onClick={() => setNoting(true)}
    >
      Send back…
    </Button2>
  );
  const problem = error ? (
    <span className="text-xs dr-role-faint" role="alert">
      {error}
    </span>
  ) : null;
  const planSteps = steps.length ? (
    <ol
      style={{ margin: 0, paddingLeft: 16 }}
      className="text-sm"
      data-testid="approval-steps"
    >
      {steps.map((st, i) => (
        <li key={`${i}-${st}`} style={{ listStyleType: "decimal" }}>
          {st}
        </li>
      ))}
    </ol>
  ) : null;
  const links =
    pictures.length || onSeeChange ? (
      <div
        className="flex flex-row flex-wrap items-center gap-2"
        style={{ marginLeft: -10 }} // the words line up, not the button's edge
      >
        <Pictures
          pictures={pictures}
          title="Pictures"
          link="See the pictures"
        />
        {onSeeChange ? (
          <Button3
            size="sm"
            title="See the code change"
            onClick={() => onSeeChange()}
          />
        ) : null}
      </div>
    ) : null;
  // The Jobs screen's bar (PRD AC10a): its step has Edit <bot>'s
  // checks, the bar has Stop job. Here: what this stop asks, the reviewer's
  // verdict, the note, and the two buttons, Approve last.
  if (bar) {
    if (outcome) return problem ? <BarWords>{problem}</BarWords> : null;
    return (
      <>
        <BarWords testId="job-waiting">
          {asks ? <Asks asks={asks} steps={planSteps} links={links} /> : null}
          {children}
          {note}
          {problem}
        </BarWords>
        <BarButtons>
          {sendBack}
          {approve}
        </BarButtons>
      </>
    );
  }
  const head = [botName, jobNumber ? `Job #${jobNumber}` : ""]
    .filter(Boolean)
    .join(" · ");
  return (
    <Card className="dr-chat-answer" padding="px-3 py-3" testId="job-waiting">
      <div className="flex flex-col gap-2">
        <div className="flex flex-row items-center gap-2">
          <StatusBadge dot={false} state="warning">
            {what}
          </StatusBadge>
          <Caption>{head}</Caption>
        </div>
        {asks && !outcome ? (
          <Asks asks={asks} steps={planSteps} links={links} />
        ) : (
          <>
            {summary ? <Paragraph2 padding={false} text={summary} /> : null}
            {planSteps}
          </>
        )}
        {children}
        {outcome ? (
          <span className="self-start" data-testid="approval-outcome">
            <StatusBadge
              dot={false}
              state={outcome === "Approved" ? "success" : "neutral"}
            >
              {outcome}
            </StatusBadge>
          </span>
        ) : (
          <>
            {note}
            <div className="flex flex-row flex-wrap items-center gap-2">
              {approve}
              {sendBack}
              {onOpenJob ? (
                <Button2 size="sm" onClick={() => onOpenJob()}>
                  Open job
                </Button2>
              ) : null}
            </div>
            <div className="flex flex-row items-center justify-between gap-2">
              {onEditChecks ? (
                <Button3 size="sm" onClick={() => onEditChecks()}>
                  {`Edit ${botName}'s checks ›`}
                </Button3>
              ) : (
                <span />
              )}
              {onStop ? (
                <Button3
                  size="sm"
                  danger="text"
                  disabled={busy}
                  onClick={() => onStop()}
                >
                  Stop job
                </Button3>
              ) : null}
            </div>
          </>
        )}
        {problem}
      </div>
    </Card>
  );
};

/**
 * A stop as the card, wired: its goal's task (Approve: done; Send back:
 * send-back with the note), Stop job (bots.stopJob), the checks window,
 * and Open job (`openJob`: the Jobs screen at that step, when given).
 *
 * @param {object} job   the job (getJob: its steps with their handoffs)
 * @param {object} step  the stop's step
 * @param {object} [goal]  its goal, when the caller has it
 * @param {boolean} [withOpenJob]  the chat and the Inbox: Open job
 * @param {() => void} [onChanged]  after an answer
 * @param {node} [children]  a reviewer's verdict, when it asked
 */
export const ApprovalStop = ({
  job,
  step,
  goal: given = undefined,
  refreshGoal = null,
  withOpenJob = false,
  onOpenJob = null,
  onChanged = null,
  // The caller's own task move (taskId, action), else goals.taskAction.
  onTask = null,
  children = null,
}) => {
  const own = useGoal(given === undefined && step ? step.goalId : null);
  const goal = given === undefined ? own.goal : given;
  const refresh = refreshGoal || own.refresh;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [answered, setAnswered] = useState("");
  const [editing, setEditing] = useState(false);
  const next = useJobNext(job);
  const pictures = useJobPictures(job, !step || step.status !== "needs-you");
  if (!step) return null;
  const need = goal ? goalNeedsYou(goal) : null;
  const check = goal ? youCheckOf(goal) : null;
  const plan = planOf(
    step.handoff,
    (need && need.now && need.now.work) || step.summary,
  );
  const botName =
    step.botName || (need && need.bot && need.bot.name) || "A bot";
  const change = need ? jobChange(job) : null;
  const flowSteps = (goal && goal.flow && goal.flow.steps) || [];
  const at = check ? flowSteps.findIndex((s) => s && s.id === check.id) : -1;
  const asks = need
    ? stopAsks({
        checkName: check ? check.name : "",
        botName,
        job,
        summary: plan.summary,
        next,
        moreChecks: at >= 0 && at < flowSteps.length - 1,
        leadGoesOn: !!(job && job.leadId && job.leadId === step.botId),
      })
    : null;
  const outcome =
    answered ||
    outcomeOf(step) ||
    (goal && !need ? "Approved" : "") ||
    (job && ["stopped", "failed"].includes(job.status) ? "Job stopped" : "");
  const act = async (fn, said) => {
    setBusy(true);
    setError("");
    try {
      const r = await fn();
      if (r && r.error) setError(r.error);
      else if (said) setAnswered(said);
    } catch (e) {
      setError((e && e.message) || "That didn't work.");
    } finally {
      setBusy(false);
      if (refresh) refresh();
      if (onChanged) onChanged();
    }
  };
  const task = (action) => () => {
    if (!need || !need.task) return { error: "It isn't waiting any more." };
    if (onTask) return onTask(need.task.id, action);
    const g = goalsApi();
    return g && g.taskAction ? g.taskAction(need.task.id, action) : null;
  };
  const open =
    onOpenJob ||
    (() => job && openJobOnDashboard(job.id, step.id, job.workspaceId ?? null));
  return (
    <JobPicturesContext.Provider value={job}>
      <ApprovalCard
        what={approvesWhat(check ? check.name : "")}
        asks={asks}
        pictures={pictures}
        onSeeChange={
          change ? () => window.mainApi?.shell?.openExternal(change) : null
        }
        botName={botName}
        jobNumber={job && job.number ? job.number : null}
        summary={plan.summary}
        steps={plan.steps}
        approveLabel={approveTitle(check ? check.name : "")}
        outcome={need || busy ? "" : outcome || ""}
        busy={busy}
        error={error}
        onApprove={() => act(task("done"), "Approved")}
        onSendBack={(reason) =>
          act(task({ type: "send-back", reason }), "Sent back")
        }
        onOpenJob={withOpenJob ? open : null}
        onEditChecks={step.botId ? () => setEditing(true) : null}
        onStop={
          job
            ? () =>
                act(() => {
                  const b = botsApi();
                  return b && b.stopJob ? b.stopJob(job.id) : null;
                }, "Job stopped")
            : null
        }
      >
        {children}
      </ApprovalCard>
      {editing ? (
        <JobChecksWindow botId={step.botId} onClose={() => setEditing(false)} />
      ) : null}
    </JobPicturesContext.Provider>
  );
};

/**
 * A stop by its job and step ids (the chat's note, the Inbox): reads the
 * job (its steps' handoffs) and draws ApprovalStop with Open job.
 */
export const ApprovalStopById = ({ jobId, stepId, onOpenJob = null }) => {
  const { job } = useJob(jobId || null);
  const step =
    job && (job.steps || []).find((s) => s && String(s.id) === String(stepId));
  if (!job || !step) return null;
  return (
    <ApprovalStop job={job} step={step} withOpenJob onOpenJob={onOpenJob} />
  );
};

export default ApprovalCard;
