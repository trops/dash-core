/**
 * JobPageDetail — one job on Settings › Jobs (DASH-302, the "Settings ›
 * Jobs" mockup): a header (the job icon, "Job · <dashboard> · <bot>", its
 * title, its status and only the actions its state allows), then flat
 * sections, never a card in a card:
 *
 *   Needs you      what its step waits on you for, with its actions
 *   Why it failed  failed jobs only (FailureHeader, flat)
 *   Steps          one line per step: the bot, what it did, its state
 *   Result         its link, when there is one
 *   Log            each step's activity and checks (JobBuildLog, flat),
 *                  the ledger, and Copy log for the whole job
 *
 * The planner rail's sheet and Goals keep JobsPage's JobDetail.
 */
import React, { useEffect, useRef, useState } from "react";
import {
  Button2,
  ButtonIcon3,
  ConfirmationModal,
  FontAwesomeIcon,
  SectionLabel,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { DetailSection } from "../AppPages/ManageLayout";
import { TextLink } from "../LeadWorkspace/WidgetWizard/TextLink";
import { useJob, useJobAhead } from "../../hooks/useJobs";
import { useGoal } from "../../hooks/useGoals";
import { askAgain } from "../../utils/leadAsk";
import { FailureHeader, runAgain } from "./FailureHeader";
import { SelfTestSummary } from "./SelfTestSummary";
import { failureStep, failureView } from "./failureView";
import { StepNeedsYou, useApprovals } from "./NeedsYouCards";
import { FlatCards } from "./CardFrame";
import { JobBuildLog, stepAnchor } from "./JobBuildLog";
import { JobLedger } from "./JobLedger";
import { CopyLink } from "./JobLog";
import { feedLines, logText } from "./jobLogView";
import {
  STEP_STATUS,
  jobTitleText,
  needsYouStep,
  needsYouText,
  queueText,
  shownStatus,
  startLineText,
  statusTone,
  triesText,
  workspaceText,
} from "./jobText";
import { JobBadge, JobDot, JobLogHead, JobNumber } from "./JobParts";
import {
  jobHeaderActions,
  jobResult,
  jobWhereText,
  stepLines,
} from "./jobDetailView";

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

/** Scroll to a step of the open job's log. */
function goToStep(step) {
  if (typeof document === "undefined" || !step) return;
  const el = document.getElementById(stepAnchor(step));
  if (el && typeof el.scrollIntoView === "function") {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

/** The whole job's log as text (Copy log): each step's, read in turn. */
export async function jobLogText(job) {
  const api = botsApi();
  const out = [];
  for (const s of (job && job.steps) || []) {
    let lines = [];
    if (api && api.jobStepLog) {
      try {
        const r = await api.jobStepLog(job.id, s.id);
        lines = feedLines((r && Array.isArray(r.events) && r.events) || []);
      } catch (_e) {
        lines = [];
      }
    }
    out.push(`${s.botName || "A bot"} · ${STEP_STATUS[s.status] || s.status}`);
    out.push(lines.length ? logText(lines) : "(no activity kept)");
    out.push("");
  }
  return out.join("\n").trim();
}

/**
 * JobIcon — a job's mark (the mockup): a square outline with an arrow, as
 * SkillIcon's. `large` is the detail header's (40px).
 */
export const JobIcon = ({ large = false }) => {
  const { muted, hairline } = useConfigTokens();
  const size = large
    ? "h-10 w-10 rounded-lg text-lg"
    : "h-6 w-6 rounded-md text-xs";
  return (
    <span
      aria-hidden="true"
      data-testid="job-icon"
      className={`flex-shrink-0 flex items-center justify-center border ${size} ${hairline} ${muted}`}
    >
      <FontAwesomeIcon icon="arrow-right" />
    </span>
  );
};

/** A status in its status colour (dash-react status tokens), else muted. */
const useToneText = () => {
  const status = useStatusTokens();
  const { muted } = useConfigTokens();
  return (s) => {
    const tone = statusTone(s);
    return tone && status[tone] ? status[tone].text : muted;
  };
};

/**
 * @param {object}   job            the list's copy (the full one is read)
 * @param {string}   dashboardName  its dashboard's name
 * @param {object}   goTo           { stepId, nonce }: scroll there once
 * @param {Function} onDeleted      after Delete
 */
export const JobPageDetail = ({
  job: listed,
  dashboardName = null,
  goTo = null,
  onDeleted = null,
}) => {
  const { muted, hairline } = useConfigTokens();
  const status = useStatusTokens();
  const toneText = useToneText();
  // The list's copy has no step summaries; this one does.
  const { job: full } = useJob(listed && listed.id);
  const job = full && full.id === listed.id ? full : listed;
  const ahead = useJobAhead(job);
  const live = !!job && ["running", "needs-you"].includes(job.status);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);
  // Tool approvals its bots wait on, live (DASH-113).
  const { approvals } = useApprovals();
  const failing = failureStep(job);
  const { goal: failingGoal } = useGoal((failing && failing.goalId) || null);
  const needs = job ? needsYouStep(job, approvals) : null;
  // The waiting step's checks job, read live: its cards act on it.
  const { goal: needsGoal, refresh: refreshNeedsGoal } = useGoal(
    (needs && needs.goalId) || null,
  );
  useEffect(() => {
    if (needs && needs.goalId) refreshNeedsGoal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needs && needs.id, needs && needs.status, needs && needs.summary]);
  // Opened at a step (a "needs you" anywhere): there, once it's drawn.
  const goneTo = useRef(null);
  const stepCount = ((job && job.steps) || []).length;
  useEffect(() => {
    if (!goTo || !goTo.stepId || goneTo.current === goTo.nonce) return;
    if (!((job && job.steps) || []).some((s) => s.id === goTo.stepId)) return;
    goneTo.current = goTo.nonce;
    goToStep({ id: goTo.stepId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goTo && goTo.stepId, goTo && goTo.nonce, stepCount]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (!job) return null;

  const failure = failureView(job, { goal: failingGoal });
  const failedAt =
    failure && (job.steps || []).find((s) => s.id === failure.stepId);
  const acts = jobHeaderActions(job, { failure });
  // A failed (or stopped) job's failure is Why it failed. One that still
  // waits — at a bot over its budget, say — is what needs you, in its
  // place (as the generic needs-you line gave way to it before).
  const ended = job.status === "failed" || job.status === "stopped";
  const whyFailed = failure && ended ? failure : null;
  const waitsHere = failure && !ended ? failure : null;
  const askStep = waitsHere ? null : needs;
  const result = jobResult(job);
  const lines = stepLines(job, ahead);
  // Who started it and when, its try, its files: muted lines under it.
  const info = [
    {
      testId: "job-start-line",
      // Its dashboard is in the kicker already.
      text: startLineText(job),
    },
    { testId: "job-tries", text: triesText(job) },
    {
      testId: "job-workspace",
      text: workspaceText(job) ? `Workspace: ${workspaceText(job)}` : "",
    },
  ].filter((l) => l.text);

  const stop = () => {
    const api = botsApi();
    if (api && api.stopJob) api.stopJob(job.id);
  };
  // A failed job with a first bot runs again in the same job (DASH-165),
  // its passed work reused; any other asks its lead again, as a new job.
  const again = async () => {
    setBusy(true);
    try {
      if (failure && failure.rerun) {
        const r = await runAgain(job, failure, "");
        setNote((r && (r.error || r.note)) || "");
        return;
      }
      const api = botsApi();
      if (!api || !api.askLead) return;
      setNote(
        `${job.leadName || "Its team lead"} is starting on it again — it shows as a new job.`,
      );
      try {
        await askAgain(api, job);
      } catch (e) {
        setNote("It couldn't be started again.");
      }
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    const api = botsApi();
    const r = api && api.deleteJob ? await api.deleteJob(job.id) : null;
    setConfirmDelete(false);
    if (!(r && r.ok)) setNote((r && r.error) || "It couldn't be deleted.");
    else if (onDeleted) onDeleted();
  };

  return (
    <div className="flex flex-col" data-testid="job-detail">
      <div
        className="flex flex-row items-center gap-3 pb-4 min-w-0"
        data-testid="job-header"
      >
        <JobIcon large />
        <div className="flex-1 min-w-0 flex flex-col">
          <SectionLabel
            text={["Job", jobWhereText(job, dashboardName)]
              .filter(Boolean)
              .join(" · ")}
          />
          <h1 className="flex flex-row items-baseline gap-2 min-w-0 text-xl font-semibold">
            <JobNumber job={job} className="text-sm" />
            <span className="truncate" title={jobTitleText(job)}>
              {jobTitleText(job)}
            </span>
          </h1>
        </div>
        <JobBadge status={shownStatus(job)} />
        {acts.runAgain ? (
          // A normal button, not the primary (DASH-302 review).
          <Button2
            title="Run again"
            size="sm"
            disabled={busy}
            onClick={again}
          />
        ) : null}
        {acts.unqueue ? (
          <Button2 title="Take out of the queue" size="sm" onClick={stop} />
        ) : null}
        {acts.stop ? (
          <ButtonIcon3
            icon="stop"
            variant="outline"
            ariaLabel="Stop job"
            tooltip="Stop job"
            danger
            onClick={stop}
          />
        ) : null}
        {acts.remove ? (
          <ButtonIcon3
            icon="trash"
            variant="outline"
            ariaLabel="Delete job"
            tooltip="Delete job"
            danger
            onClick={() => setConfirmDelete(true)}
          />
        ) : null}
      </div>
      <div className="flex flex-col gap-1 pb-4 text-xs" data-testid="job-info">
        <JobLogHead job={job} now={now} ahead={ahead} />
        {info.map((l) => (
          <span key={l.testId} className={muted} data-testid={l.testId}>
            {l.text}
          </span>
        ))}
        {note ? (
          <span className={muted} role="status" data-testid="job-note">
            {note}
          </span>
        ) : null}
        <SelfTestSummary job={job} />
      </div>

      {waitsHere ? (
        <DetailSection
          title={<span className={status.warning.text}>Needs you</span>}
          label="Needs you"
          testId="job-needs-you-section"
        >
          <FailureHeader
            job={job}
            view={waitsHere}
            flat
            onGo={failedAt ? () => goToStep(failedAt) : null}
          />
        </DetailSection>
      ) : askStep ? (
        <DetailSection
          title={<span className={status.warning.text}>Needs you</span>}
          label="Needs you"
          testId="job-needs-you-section"
          help={
            <span data-testid="job-needs-you">
              {needsYouText(askStep, approvals)}
            </span>
          }
        >
          <FlatCards.Provider value={true}>
            <StepNeedsYou
              job={job}
              step={askStep}
              goal={needsGoal}
              approvals={approvals}
              refreshGoal={refreshNeedsGoal}
            />
          </FlatCards.Provider>
        </DetailSection>
      ) : null}

      {whyFailed ? (
        <DetailSection
          title={<span className={status.error.text}>Why it failed</span>}
          label="Why it failed"
          testId="job-why-failed"
        >
          <FailureHeader
            job={job}
            view={whyFailed}
            flat
            onGo={failedAt ? () => goToStep(failedAt) : null}
          />
        </DetailSection>
      ) : null}

      <DetailSection title="Steps" testId="job-steps-section">
        {lines.length ? (
          <div className="flex flex-col">
            {lines.map((l) => (
              <div
                key={l.id}
                data-testid="job-step-line"
                className={`flex flex-row items-center gap-2.5 py-1.5 border-b text-sm min-w-0 ${hairline}`}
              >
                <JobDot status={l.status} className="w-2 h-2" />
                <span className="flex-1 min-w-0 truncate">
                  {l.who}
                  {l.what ? <span className={muted}> · {l.what}</span> : null}
                </span>
                <span
                  className={`text-xs whitespace-nowrap ${toneText(l.status)}`}
                >
                  {l.state}
                </span>
              </div>
            ))}
          </div>
        ) : job.status === "queued" ? (
          <span className={`text-sm ${muted}`} data-testid="job-queue">
            Waiting its turn: {queueText(job)}. It starts when the team is free.
          </span>
        ) : (
          <span className={`text-sm ${muted}`}>
            Its team lead is about to start.
          </span>
        )}
      </DetailSection>

      {result ? (
        <DetailSection title="Result" testId="job-result">
          <span className="text-sm" data-testid="job-result-link">
            <TextLink
              title={result.text}
              onClick={() => window.mainApi?.shell?.openExternal(result.url)}
            />
          </span>
        </DetailSection>
      ) : null}

      {(job.steps || []).length || (job.tries || []).length ? (
        <DetailSection
          title="Log"
          testId="job-log-section"
          action={
            (job.steps || []).length ? (
              <span className="text-xs">
                <CopyLink title="Copy log" text={() => jobLogText(job)} />
              </span>
            ) : null
          }
        >
          <JobBuildLog
            job={job}
            approvals={approvals}
            now={now}
            ahead={ahead}
            flat
            needsYouStepId={askStep ? askStep.id : null}
          />
          <JobLedger job={job} />
        </DetailSection>
      ) : null}

      <ConfirmationModal
        isOpen={confirmDelete}
        setIsOpen={(open) => setConfirmDelete(!!open)}
        title="Delete this job?"
        message="Its steps and log go with it. This can't be undone."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
};

export default JobPageDetail;
