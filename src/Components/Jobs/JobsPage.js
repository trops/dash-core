import React, { useEffect, useMemo, useState } from "react";
import {
  Button,
  Button3,
  ChatMessage,
  EmptyState,
  FilterMenu,
  FontAwesomeIcon,
  SearchInput,
  SegmentedControl,
  StatusBadge,
  useStatusTokens,
} from "@trops/dash-react";
import { ManageLayout } from "../AppPages/ManageLayout";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useJob, useJobs } from "../../hooks/useJobs";
import { openRunConversation } from "../Bots/runConversation";
import { JobCheckRows } from "../Goals/JobCheckRows";
import { useGoal } from "../../hooks/useGoals";
import { BotAvatar } from "../Bots/BotAvatar";
import { HandoffCard, HandoffJson, StepProse } from "./StepMessage";
import { FailureHeader } from "./FailureHeader";
import { SelfTestMarker, SelfTestSummary, StepSkips } from "./SelfTestSummary";
import { testCard, withoutPlaceholderPrs } from "./selfTestView";
import { failureStep, failureView } from "./failureView";
import { handoffCard, stepParts } from "./stepView";
import { BlockedCard, StepNeedsYou, useApprovals } from "./NeedsYouCards";
import { rowStatusText } from "./jobRowView";
import {
  JOB_STATUS,
  STEP_STATUS,
  canRunAgain,
  triesText,
  filterJobs,
  searchJobs,
  groupByDashboard,
  jobNumberText,
  jobTitleText,
  workspaceText,
  jobCounts,
  needsYouStep,
  needsYouText,
  queueText,
  startLineText,
  startedByText,
  statusTone,
  tookText,
  whenText,
  whyText,
} from "./jobText";

// How many jobs the page reads at once (jobs are kept until you delete
// them, so a long history isn't read whole).
const PAGE_SIZE = 300;

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

/** A job's or a step's status, as a dot. */
export const JobDot = ({ status, className = "" }) => {
  const tokens = useStatusTokens();
  const { hairline } = useConfigTokens();
  const tone = statusTone(status);
  // A status colour (dash-react status tokens), or an outline when muted.
  const fill = tone ? (tokens[tone] || {}).solidBg : `border ${hairline}`;
  return (
    <span
      aria-hidden="true"
      className={`inline-block w-2.5 h-2.5 rounded-full flex-shrink-0 ${fill} ${className}`}
    />
  );
};

/** A status as a small badge. */
export const JobBadge = ({ status, step = false }) => (
  <StatusBadge
    state={statusTone(status) || "neutral"}
    label={(step ? STEP_STATUS : JOB_STATUS)[status] || status}
  />
);

/**
 * A job's number (DASH-170), "#42", in the row's and header's quiet mono
 * type. Nothing for a job without one.
 */
export const JobNumber = ({ job, className = "" }) => {
  const { muted } = useConfigTokens();
  const text = jobNumberText(job);
  if (!text) return null;
  return (
    <span
      data-testid="job-number"
      className={`font-mono text-xs flex-shrink-0 ${muted} ${className}`}
    >
      {text}
    </span>
  );
};

/**
 * One job in the list (DASH-169, DASH-170): its number and title, then
 * where it is in a line ("Running · Coder · checks", "Failed at Coder ·
 * command refused") with when it started. No bot chain: the job's page
 * has every step.
 */
export const JobRow = ({ job, active = false, onClick, now, approvals }) => {
  const { muted, strong, hairline, selectedBg, selectedBorder } =
    useConfigTokens();
  const started = whenText(job.createdAt, now);
  return (
    <div role="listitem">
      <button
        type="button"
        data-testid="job-row"
        aria-current={active ? "true" : undefined}
        onClick={onClick}
        className={`w-full text-left flex flex-col gap-1 p-3 rounded-lg border ${
          active ? `${selectedBg} ${selectedBorder}` : hairline
        }`}
      >
        <span className="w-full flex flex-row items-baseline gap-2">
          <JobNumber job={job} />
          <span
            className={`flex-1 min-w-0 text-sm font-semibold break-words ${strong}`}
          >
            {jobTitleText(job)}
          </span>
        </span>
        <span className="w-full flex flex-row items-center gap-2 text-xs">
          <JobDot status={job.status} className="w-2 h-2" />
          <span
            className={`flex-1 min-w-0 truncate ${muted}`}
            data-testid="job-row-status"
          >
            {rowStatusText(job, { approvals, now })}
          </span>
          <span className={`flex-shrink-0 ${muted}`} data-testid="job-row-when">
            {job.status === "running"
              ? [started, tookText(job, now)].filter(Boolean).join(" · ")
              : started}
          </span>
        </span>
        <span className={`text-xs ${muted}`}>{startedByText(job)}</span>
      </button>
    </div>
  );
};

/** The DOM id of a step, for the header's link to it. */
export const stepAnchor = (step) => `job-step-${step.id}`;

/**
 * One step of a job's timeline (DASH-123): its bot's message — avatar,
 * name, status, why and when, its prose as Markdown in a bubble — then its
 * handoff as a card (the JSON on request), its checks, and what can be
 * done about it.
 */
const JobStep = ({ job, step, approvals = [] }) => {
  const { muted } = useConfigTokens();
  // Its checks job, read live (goals:changed), and again whenever the
  // job's step moves — so a step that starts waiting shows its action.
  const { goal, refresh: refreshGoal } = useGoal(step.goalId || null);
  useEffect(() => {
    if (step.goalId) refreshGoal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.status, step.summary]);
  const [showJson, setShowJson] = useState(false);
  const why = whyText(step.why, job);
  const inLead =
    step.botId === job.leadId || (step.why && step.why.kind === "asked");
  const parts = stepParts(step);
  const { handoff, cut } = parts;
  // A self-test opens no PR: a made-up PR link isn't shown as one (DASH-121).
  const prose = job.test ? withoutPlaceholderPrs(parts.prose) : parts.prose;
  const card = testCard(handoffCard(handoff, job), job);
  const running = step.status === "running";
  const meta = (
    <span className="inline-flex flex-row flex-wrap items-center gap-2">
      <JobBadge status={step.status} step />
      {job.test ? <SelfTestMarker /> : null}
      <span data-testid="job-step-why">
        {[why, step.startedAt ? whenText(step.startedAt) : null]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </span>
  );
  return (
    <div data-testid="job-step" id={stepAnchor(step)} className="pb-4">
      <ChatMessage
        role="reply"
        label={step.botName}
        meta={meta}
        avatar={<BotAvatar bot={{ id: step.botId, name: step.botName }} />}
        streaming={running}
        testId="job-step-message"
        footer={
          <div className="flex flex-col gap-2 pt-1">
            {job.test ? <StepSkips job={job} step={step} /> : null}
            {card ? <HandoffCard card={card} /> : null}
            {cut ? (
              <span className={`text-xs ${muted}`} data-testid="handoff-cut">
                Its handoff was cut off when this step was saved. Its activity
                has the whole answer.
              </span>
            ) : null}
            {handoff && showJson ? (
              <HandoffJson handoff={handoff} job={job} />
            ) : null}
            {goal ? <JobCheckRows goal={goal} title="Checks" /> : null}
            {step.status === "failed" && step.refusal ? (
              <BlockedCard
                refusal={step.refusal}
                botId={step.botId}
                botName={step.botName}
              />
            ) : null}
            <StepNeedsYou
              step={step}
              goal={goal}
              approvals={approvals}
              refreshGoal={refreshGoal}
            />
            <span className="flex flex-row flex-wrap gap-2">
              {handoff ? (
                <Button3
                  title={showJson ? "Hide handoff JSON" : "Show handoff JSON"}
                  size="sm"
                  onClick={() => setShowJson(!showJson)}
                />
              ) : null}
              {step.goalId ? (
                <Button3
                  title="See checks"
                  size="sm"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("dash:open-job", {
                        detail: {
                          workspaceId: job.workspaceId,
                          goalId: step.goalId,
                        },
                      }),
                    )
                  }
                />
              ) : null}
              {inLead ? (
                <Button3
                  title="Open conversation"
                  size="sm"
                  onClick={() =>
                    openRunConversation({
                      key: `lead:${job.leadId}`,
                      ...(step.conversationId || job.conversationId
                        ? {
                            recentId: step.conversationId || job.conversationId,
                          }
                        : {}),
                    })
                  }
                />
              ) : (
                <Button3
                  title="See its activity"
                  size="sm"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("dash:open-bot", {
                        detail: { botId: step.botId, tab: "activity" },
                      }),
                    )
                  }
                />
              )}
            </span>
          </div>
        }
      >
        {prose ? (
          <StepProse text={prose} />
        ) : (
          <span className={muted}>
            {running
              ? "Working…"
              : STEP_STATUS[step.status] || step.status || ""}
          </span>
        )}
      </ChatMessage>
    </div>
  );
};

/** Scroll to a step of the open job. */
function goToStep(step) {
  if (typeof document === "undefined") return;
  const el = document.getElementById(stepAnchor(step));
  if (el && typeof el.scrollIntoView === "function") {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

/** "Needs you · Drafter asks you a question", and a link to that step. */
const NeedsYouHeader = ({ text, onGo }) => {
  const status = useStatusTokens();
  return (
    <div
      data-testid="job-needs-you"
      className={`self-start flex flex-row flex-wrap items-center gap-2 px-3 py-1.5 rounded-md border text-sm ${status.warning.accentBorder} ${status.warning.bg}`}
    >
      <span className={`font-semibold ${status.warning.strongText}`}>
        {`Needs you · ${text}`}
      </span>
      <Button3 title="Go to it" size="sm" onClick={onGo} />
    </div>
  );
};

/** A job's detail: who started it, each step, Stop and Delete. */
export const JobDetail = ({ job: listed, dashboardName = null }) => {
  const { muted, strong } = useConfigTokens();
  // The list's copy has no step summaries; this one does.
  const { job: full } = useJob(listed && listed.id);
  const job = full && full.id === listed.id ? full : listed;
  // Tool approvals its bots wait on, live (DASH-113).
  const { approvals } = useApprovals();
  // Where it failed, why and the fix (DASH-122): its step's checks job,
  // read live, says which check and how many tries.
  const failing = failureStep(job);
  const { goal: failingGoal } = useGoal((failing && failing.goalId) || null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    setConfirmDelete(false);
    setNote("");
  }, [listed && listed.id]);
  if (!job) return null;
  const going = job.status === "running" || job.status === "needs-you";
  const steps = job.steps || [];
  const needs = needsYouStep(job, approvals);
  const failure = failureView(job, { goal: failingGoal });
  const failedAt = failure && steps.find((s) => s.id === failure.stepId);
  return (
    <div className="flex flex-col gap-4" data-testid="job-detail">
      <div className="flex flex-col gap-1">
        <span className="flex flex-row flex-wrap items-center gap-2">
          <JobNumber job={job} className="text-sm" />
          <span className={`text-base font-semibold break-words ${strong}`}>
            {jobTitleText(job)}
          </span>
          <JobBadge status={job.status} />
        </span>
        {failure ? (
          <FailureHeader
            job={job}
            view={failure}
            onGo={failedAt ? () => goToStep(failedAt) : null}
          />
        ) : needs ? (
          <NeedsYouHeader
            text={needsYouText(needs, approvals)}
            onGo={() => goToStep(needs)}
          />
        ) : null}
        {/* A self-test's summary (DASH-121): what it skipped. */}
        <SelfTestSummary job={job} />
        {triesText(job) ? (
          <span className={`text-xs ${muted}`} data-testid="job-tries">
            {triesText(job)}
          </span>
        ) : null}
        {job.item && job.item.url ? (
          <button
            type="button"
            className={`self-start text-xs underline ${muted}`}
            onClick={() => window.mainApi?.shell?.openExternal(job.item.url)}
            data-testid="job-item-link"
          >
            Open {job.item.id}
          </button>
        ) : null}
        {workspaceText(job) ? (
          <span className={`text-xs ${muted}`} data-testid="job-workspace">
            Workspace: {workspaceText(job)}
          </span>
        ) : null}
        <span className={`text-xs ${muted}`} data-testid="job-start-line">
          {[dashboardName, startLineText(job)].filter(Boolean).join(" · ")}
        </span>
      </div>
      <div className="flex flex-col">
        {steps.length ? (
          steps.map((s, i) => (
            <JobStep key={s.id || i} job={job} step={s} approvals={approvals} />
          ))
        ) : job.status === "queued" ? (
          <span className={`text-sm ${muted}`} data-testid="job-queue">
            Waiting its turn: {queueText(job)}. It starts when the team is free.
          </span>
        ) : (
          <span className={`text-sm ${muted}`}>
            Its team lead is about to start.
          </span>
        )}
      </div>
      <div className="flex flex-row flex-wrap items-center gap-2">
        {job.status === "queued" ? (
          <Button3
            title="Take out of the queue"
            size="sm"
            onClick={() => {
              const api = botsApi();
              if (api && api.stopJob) api.stopJob(job.id);
            }}
          />
        ) : null}
        {going ? (
          <Button3
            title="Stop job"
            size="sm"
            onClick={() => {
              const api = botsApi();
              if (api && api.stopJob) api.stopJob(job.id);
            }}
          />
        ) : null}
        {/* A failed job's header has Run the job again (DASH-165): in the
            same job, from its first bot. This one starts it as a new job. */}
        {canRunAgain(job) && !confirmDelete && !(failure && failure.rerun) ? (
          <Button
            title="Run again"
            size="sm"
            onClick={async () => {
              const api = botsApi();
              if (!api || !api.askLead) return;
              setNote(
                `${job.leadName || "Its team lead"} is starting on it again — it shows as a new job.`,
              );
              try {
                await api.askLead(job.leadId, job.request);
              } catch (e) {
                setNote("It couldn't be started again.");
              }
            }}
          />
        ) : null}
        {going ? null : confirmDelete ? (
          <>
            <span className={`text-sm ${strong}`}>Delete this job?</span>
            <Button
              title="Delete"
              size="sm"
              onClick={async () => {
                const api = botsApi();
                const r =
                  api && api.deleteJob ? await api.deleteJob(job.id) : null;
                if (!(r && r.ok)) {
                  setNote((r && r.error) || "It couldn't be deleted.");
                }
                setConfirmDelete(false);
              }}
            />
            <Button3
              title="Cancel"
              size="sm"
              onClick={() => setConfirmDelete(false)}
            />
          </>
        ) : (
          <Button3
            title="Delete"
            size="sm"
            onClick={() => setConfirmDelete(true)}
          />
        )}
        {note ? <span className={`text-xs ${muted}`}>{note}</span> : null}
      </div>
    </div>
  );
};

const FILTERS = [
  { value: "all", label: "All" },
  { value: "running", label: "Running" },
  { value: "queued", label: "Queued" },
  { value: "needs-you", label: "Needs you" },
  { value: "failed", label: "Failed" },
  { value: "done", label: "Done" },
];

/**
 * JobsPage — every job, on every dashboard (DASH-31): each chain of work
 * through a team lead, what started it and each bot's step, until it's
 * done. Filters: status and dashboard. A row opens its timeline beside the
 * list. `workspaceId`: one dashboard's jobs only (its Jobs tab).
 *
 * @param {object} jobLink  { jobId, nonce } — open on that job.
 */
export const JobsPage = ({
  workspaces = [],
  jobLink = null,
  workspaceId = null,
}) => {
  const { muted } = useConfigTokens();
  const [filter, setFilter] = useState("all");
  const [dashboards, setDashboards] = useState([]);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(
    (jobLink && jobLink.jobId) || null,
  );
  const { jobs: all, loading } = useJobs(workspaceId, { limit: PAGE_SIZE });
  // A running job's time moves on its own.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!jobLink || !jobLink.jobId) return;
    setFilter("all");
    setDashboards([]);
    setSelectedId(jobLink.jobId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobLink && jobLink.jobId, jobLink && jobLink.nonce]);

  const onDashboards =
    dashboards.length && workspaceId == null
      ? all.filter((j) => dashboards.includes(String(j.workspaceId)))
      : all;
  const counts = jobCounts(onDashboards);
  const jobs = searchJobs(filterJobs(onDashboards, filter), query);
  const groups = groupByDashboard(jobs, workspaces);
  // A job linked from elsewhere that isn't among those read: read it alone.
  const listed = jobs.find((j) => j.id === selectedId) || null;
  const { job: linked } = useJob(
    selectedId && !listed && !loading ? selectedId : null,
  );
  const shown =
    listed ||
    (linked && linked.id === selectedId ? linked : null) ||
    (jobs.length ? jobs[0] : null);
  const nameOf = (id) => {
    const w = (workspaces || []).find((d) => String(d.id) === String(id));
    return w ? w.name : null;
  };

  const dashboardOptions = useMemo(
    () =>
      (workspaces || [])
        .filter((w) => w && w.id != null)
        .map((w) => ({ value: String(w.id), label: w.name || "Untitled" })),
    [workspaces],
  );

  const filterOptions = FILTERS.map((f) => {
    const n =
      f.value === "running"
        ? counts.running
        : f.value === "queued"
          ? counts.queued
          : f.value === "needs-you"
            ? counts.needsYou
            : 0;
    return n ? { ...f, label: `${f.label} · ${n}` } : f;
  });

  const toolbar = (
    <>
      <SegmentedControl
        ariaLabel="Status"
        options={filterOptions}
        value={filter}
        onChange={setFilter}
      />
      <div className="flex-1 min-w-48 max-w-sm">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search jobs…"
        />
      </div>
      {workspaceId == null && dashboardOptions.length ? (
        <FilterMenu
          label="Dashboard"
          options={dashboardOptions}
          selected={dashboards}
          onChange={(v) => setDashboards(Array.isArray(v) ? v : [])}
        />
      ) : null}
    </>
  );

  const list = jobs.length ? (
    groups.map((g) => (
      <div key={String(g.workspaceId)} className="flex flex-col gap-2">
        {workspaceId == null ? (
          <span
            className={`text-xs font-semibold uppercase tracking-wider px-1 pt-2 ${muted}`}
          >
            {g.name}
          </span>
        ) : null}
        {g.jobs.map((j) => (
          <JobRow
            key={j.id}
            job={j}
            active={shown && shown.id === j.id}
            onClick={() => setSelectedId(j.id)}
            now={now}
          />
        ))}
      </div>
    ))
  ) : loading ? null : (
    <span className={`text-sm px-2 py-1 ${muted}`}>
      No jobs match these filters.
    </span>
  );

  const none = !loading && !all.length;

  return (
    <ManageLayout
      testId="jobs-page"
      listLabel="Jobs"
      detailTestId="job-detail-pane"
      toolbar={toolbar}
      list={list}
      detail={
        shown ? (
          <JobDetail
            key={shown.id}
            job={shown}
            dashboardName={
              workspaceId == null ? nameOf(shown.workspaceId) : null
            }
          />
        ) : (
          <span className={`text-sm ${muted}`}>
            {loading ? "" : "Pick a job to see each step."}
          </span>
        )
      }
      empty={
        none ? (
          <EmptyState
            icon={<FontAwesomeIcon icon="list-check" className="h-10 w-10" />}
            title="No jobs yet"
            description="When you ask a team lead for something — in Dash or as a task over MCP — its job shows here: each bot that works on it, until it's done."
          />
        ) : null
      }
    />
  );
};

export default JobsPage;
