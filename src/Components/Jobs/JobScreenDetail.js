/**
 * JobScreenDetail — the picked job on a dashboard's Jobs screen (DASH-339,
 * the screen map's Jobs story): a header with its state, "Job #12 · Code
 * Factory · try 1", Open <ticket> and ⋯ (Copy log, Delete job); its title;
 * its steps; what it waits on you for (the step's own cards: Approve /
 * Send back, a question, a tool approval); Files; What the bots know;
 * Message the team (through its lead); and Stop job / Run again from here
 * at the foot.
 *
 * Kept from the job view before it (nothing a job showed goes): the line
 * of where it is and how long it took, who started it, its tries, a
 * self-test's summary, Why it failed, its Result link, Take out of the
 * queue, and the Log (the conversation view's build-log rows,
 * JobBuildLog).
 */
import React, { useEffect, useRef, useState } from "react";
import {
  ActionMenu,
  Button2,
  Button3,
  Caption,
  Card,
  Code,
  ConfirmationModal,
  FontAwesomeIcon,
  InputText,
  ListRow,
  Panel,
  PanelHeader,
  StatusBadge,
  SubHeading2,
} from "@trops/dash-react";
import { TextLink } from "../LeadWorkspace/WidgetWizard/TextLink";
import { useJob, useJobAhead } from "../../hooks/useJobs";
import { useGoal } from "../../hooks/useGoals";
import { FailureHeader } from "./FailureHeader";
import { SelfTestSummary } from "./SelfTestSummary";
import { failureStep, failureView } from "./failureView";
import { StepNeedsYou, useApprovals } from "./NeedsYouCards";
import { FlatCards, ScreenCards } from "./CardFrame";
import { JobBuildLog, stepAnchor } from "./JobBuildLog";
import { JobLedger } from "./JobLedger";
import { copyText } from "./JobLog";
import { jobLogText } from "./JobPageDetail";
import { JobLogHead } from "./JobParts";
import { useRunAgain } from "./JobBoardParts";
import { jobResult } from "./jobDetailView";
import {
  jobNumberText,
  jobTitleText,
  needsYouStep,
  needsYouText,
  queueText,
  startLineText,
  triesText,
  workspaceText,
} from "./jobText";
import {
  jobCaption,
  jobHeadWord,
  jobScreenSteps,
  jobState,
} from "./jobScreenView";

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

const firstLine = (t) =>
  String(t || "")
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean) || "";

const restLines = (t) => {
  const lines = String(t || "").split("\n");
  const i = lines.findIndex((l) => l.trim());
  return i < 0
    ? ""
    : lines
        .slice(i + 1)
        .join("\n")
        .trim();
};

/**
 * @param {object}   job            the list's copy (the full one is read)
 * @param {string}   dashboardName  its dashboard's name
 * @param {object}   goTo           { stepId, nonce }: scroll there once
 * @param {Function} onDeleted      after Delete
 */
export const JobScreenDetail = ({
  job: listed,
  dashboardName = "",
  goTo = null,
  onDeleted = null,
}) => {
  // The list's copy has no step summaries; this one does.
  const { job: full } = useJob(listed && listed.id);
  const job = full && listed && full.id === listed.id ? full : listed;
  const ahead = useJobAhead(job);
  const live = !!job && ["running", "needs-you"].includes(job.status);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);
  const { approvals } = useApprovals();
  const failing = failureStep(job);
  const { goal: failingGoal } = useGoal((failing && failing.goalId) || null);
  const needs = job ? needsYouStep(job, approvals) : null;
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
  const again = useRunAgain(job);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const jobId = job ? job.id : null;
  useEffect(() => {
    setConfirmDelete(false);
    setNote("");
    setMessage("");
  }, [jobId]);
  if (!job) return null;

  const failure = failureView(job, { goal: failingGoal });
  const failedAt =
    failure && (job.steps || []).find((s) => s.id === failure.stepId);
  const ended = job.status === "failed" || job.status === "stopped";
  const whyFailed = failure && ended ? failure : null;
  const waitsHere = failure && !ended ? failure : null;
  const askStep = waitsHere ? null : needs;
  const result = jobResult(job);
  const steps = jobScreenSteps(job, ahead, now);
  const ticket = job.item && job.item.url ? job.item : null;
  const files = workspaceText(job);
  const hasLog = (job.steps || []).length || (job.tries || []).length;
  const info = [
    { testId: "job-start-line", text: startLineText(job) },
    { testId: "job-tries", text: triesText(job) },
  ].filter((l) => l.text);

  const stop = () => {
    const api = botsApi();
    if (api && api.stopJob) api.stopJob(job.id);
  };
  const copyLog = async () => {
    const ok = await copyText(await jobLogText(job));
    setNote(ok ? "Log copied." : "The log couldn't be copied.");
  };
  const remove = async () => {
    const api = botsApi();
    const r = api && api.deleteJob ? await api.deleteJob(job.id) : null;
    setConfirmDelete(false);
    if (!(r && r.ok)) setNote((r && r.error) || "It couldn't be deleted.");
    else if (onDeleted) onDeleted();
  };
  // Message the team (through its lead): the lead's conversation, about
  // this job.
  const send = async () => {
    const text = message.trim();
    const api = botsApi();
    if (!text || !job.leadId || !api || !api.askLead) return;
    setSending(true);
    const number = jobNumberText(job);
    try {
      const about = [number ? `job ${number}` : "this job", jobTitleText(job)]
        .filter(Boolean)
        .join(" · ");
      await api.askLead(job.leadId, `About ${about}: ${text}`, true);
      setMessage("");
      setNote(`Sent to ${job.leadName || "the team's lead"}.`);
    } catch (e) {
      setNote("It couldn't be sent.");
    } finally {
      setSending(false);
    }
  };

  return (
    <Panel padding={false} spacing="p-0" className="dr-modal-surface h-full">
      <div className="flex flex-col h-full min-h-0" data-testid="job-detail">
        <PanelHeader
          title={
            <span className="flex flex-row items-center gap-2 min-w-0">
              <StatusBadge dot={false} state={jobState(job)}>
                {jobHeadWord(job)}
              </StatusBadge>
              <Caption>{jobCaption(job, dashboardName)}</Caption>
            </span>
          }
          actions={
            <>
              {ticket ? (
                <Button3
                  size="sm"
                  title={`Open ${ticket.id || "ticket"}`}
                  onClick={() =>
                    window.mainApi?.shell?.openExternal(ticket.url)
                  }
                />
              ) : null}
              {job.status === "queued" ? (
                <Button3
                  size="sm"
                  title="Take out of the queue"
                  onClick={stop}
                />
              ) : null}
              <ActionMenu
                label="Job actions"
                items={[
                  {
                    key: "copy",
                    label: "Copy log",
                    disabled: !(job.steps || []).length,
                    onSelect: copyLog,
                  },
                  {
                    key: "del",
                    label: "Delete job",
                    danger: true,
                    // A job still going is stopped first.
                    disabled: live,
                    onSelect: () => setConfirmDelete(true),
                  },
                ]}
              />
            </>
          }
        />
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-4 px-5 py-4">
          <div className="flex flex-col gap-1">
            <SubHeading2 padding={false} title={jobTitleText(job)} />
            <div
              className="flex flex-col gap-0.5 text-xs"
              data-testid="job-info"
            >
              <JobLogHead job={job} now={now} ahead={ahead} />
              {info.map((l) => (
                <Caption key={l.testId} block>
                  <span data-testid={l.testId}>{l.text}</span>
                </Caption>
              ))}
              {note ? (
                <span role="status" data-testid="job-note">
                  <Caption>{note}</Caption>
                </span>
              ) : null}
              {again.said ? (
                <span role="status">
                  <Caption>{again.said}</Caption>
                </span>
              ) : null}
              <SelfTestSummary job={job} />
            </div>
          </div>

          <div data-testid="job-steps-section">
            {steps.length ? (
              steps.map((r) => (
                <ListRow
                  key={r.key}
                  testId="job-step-line"
                  title={r.title}
                  leading={<StatusBadge compact state={r.state} />}
                  control={
                    r.time ? (
                      <Caption>{r.time}</Caption>
                    ) : (
                      <StatusBadge dot={false} state={r.state}>
                        {r.word}
                      </StatusBadge>
                    )
                  }
                />
              ))
            ) : job.status === "queued" ? (
              <Caption block>
                <span data-testid="job-queue">
                  Waiting its turn: {queueText(job)}. It starts when the team is
                  free.
                </span>
              </Caption>
            ) : (
              <Caption block>Its team lead is about to start.</Caption>
            )}
          </div>

          {waitsHere ? (
            <Card
              className="dr-chat-answer"
              padding="px-3 py-3"
              title="Needs you"
              actions={
                <StatusBadge dot={false} state="warning">
                  Needs you
                </StatusBadge>
              }
              testId="job-needs-you-section"
            >
              <FailureHeader
                job={job}
                view={waitsHere}
                flat
                onGo={failedAt ? () => goToStep(failedAt) : null}
              />
            </Card>
          ) : askStep ? (
            <Card
              className="dr-chat-answer"
              padding="px-3 py-3"
              title={
                firstLine(askStep.summary) || needsYouText(askStep, approvals)
              }
              actions={
                <StatusBadge dot={false} state="warning">
                  Needs you
                </StatusBadge>
              }
              testId="job-needs-you-section"
            >
              <div className="flex flex-col gap-3">
                <span className="sr-only" data-testid="job-needs-you">
                  {needsYouText(askStep, approvals)}
                </span>
                {restLines(askStep.summary) ? (
                  <span className="text-sm whitespace-pre-line">
                    {restLines(askStep.summary)}
                  </span>
                ) : null}
                <FlatCards.Provider value={true}>
                  <ScreenCards.Provider value={true}>
                    <StepNeedsYou
                      step={askStep}
                      goal={needsGoal}
                      approvals={approvals}
                      refreshGoal={refreshNeedsGoal}
                    />
                  </ScreenCards.Provider>
                </FlatCards.Provider>
              </div>
            </Card>
          ) : whyFailed ? (
            <Card variant="outline" padding="px-3 py-3" testId="job-why-failed">
              <FailureHeader
                job={job}
                view={whyFailed}
                flat
                onGo={failedAt ? () => goToStep(failedAt) : null}
              />
            </Card>
          ) : (
            <Card variant="outline" padding="px-3 py-3">
              <Caption block>Nothing needs you on this job.</Caption>
            </Card>
          )}

          <div className="flex flex-col gap-2" data-testid="job-files">
            <Caption>Files</Caption>
            {files ? (
              <Code>{files}</Code>
            ) : (
              <Caption block>No files changed.</Caption>
            )}
          </div>

          {result ? (
            <div className="flex flex-col gap-2" data-testid="job-result">
              <Caption>Result</Caption>
              <span className="text-sm" data-testid="job-result-link">
                <TextLink
                  title={result.text}
                  onClick={() =>
                    window.mainApi?.shell?.openExternal(result.url)
                  }
                />
              </span>
            </div>
          ) : null}

          <JobLedger job={job} />

          {hasLog ? (
            <div className="flex flex-col gap-2" data-testid="job-log-section">
              <Caption>Log</Caption>
              <JobBuildLog
                job={job}
                approvals={approvals}
                now={now}
                ahead={ahead}
                flat
                needsYouStepId={askStep ? askStep.id : null}
              />
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <Caption>Message the team (through its lead)</Caption>
            <div className="flex flex-row items-center gap-2">
              <div className="flex-1 min-w-0">
                <InputText
                  ariaLabel="Message the team"
                  value={message}
                  onChange={setMessage}
                  disabled={!job.leadId || sending}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") send();
                  }}
                />
              </div>
              <Button2
                title="Send"
                disabled={!message.trim() || !job.leadId || sending}
                onClick={send}
              />
            </div>
          </div>
        </div>
        <div
          className="flex-shrink-0 flex flex-row items-center justify-between gap-2 px-5 py-3"
          data-testid="job-foot"
        >
          <Button3 danger="text" disabled={!live} onClick={stop}>
            <span className="inline-flex items-center gap-1.5">
              <FontAwesomeIcon icon="stop" className="h-3 w-3" />
              Stop job
            </span>
          </Button3>
          <Button2
            title="Run again from here"
            disabled={!again.can || again.busy}
            onClick={again.run}
          />
        </div>
      </div>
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
    </Panel>
  );
};

export default JobScreenDetail;
