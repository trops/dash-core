import React, { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Button,
  Button3,
  EmptyState,
  FontAwesomeIcon,
  ListRow,
  SearchInput,
  SegmentedControl,
  useStatusTokens,
} from "@trops/dash-react";
import { SettingsFooterSlot } from "../Settings/SettingsSaveBar";
import { JobPageDetail } from "./JobPageDetail";
import { groupJobs, jobWhereText } from "./jobDetailView";
import { ManageLayout } from "../AppPages/ManageLayout";
import { JobBadge, JobDot, JobLogHead, JobNumber } from "./JobParts";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useJob, useJobAhead, useJobs } from "../../hooks/useJobs";
import { useGoal } from "../../hooks/useGoals";
import { FailureHeader } from "./FailureHeader";
import { SelfTestSummary } from "./SelfTestSummary";
import { failureStep, failureView } from "./failureView";
import { useApprovals } from "./NeedsYouCards";
import { rowStatusText } from "./jobRowView";
import { JobBuildLog, stepAnchor } from "./JobBuildLog";
import { JobLedger } from "./JobLedger";
import {
  REMOVED_TEXT,
  pickShownJob,
  shownStatus,
  canRunAgain,
  triesText,
  filterJobs,
  searchJobs,
  jobTitleText,
  workspaceText,
  jobCounts,
  needsYouStep,
  needsYouText,
  queueText,
  startLineText,
  startedByText,
  tookText,
  whenText,
} from "./jobText";

// How many jobs the page reads at once (jobs are kept until you delete
// them, so a long history isn't read whole).
const PAGE_SIZE = 300;

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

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
          <JobDot status={shownStatus(job)} className="w-2 h-2" />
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

export { stepAnchor };
// Its marks live in JobParts (DASH-302); here too, as they always were.
export { JobBadge, JobDot, JobLogHead, JobNumber };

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

/**
 * A job's detail: who started it, each step, Stop and Delete. `goTo`:
 * { stepId, nonce } — scroll to that step once it shows (DASH-166).
 */
export const JobDetail = ({
  job: listed,
  dashboardName = null,
  goTo = null,
  // You deleted it (DASH-179): the page shows the newest job instead.
  onDeleted = null,
  // In the Planner rail's job sheet (DASH-308): its head has the title and
  // state, and its foot Stop job, as the board draws them.
  inSheet = false,
}) => {
  const { muted, strong } = useConfigTokens();
  // The list's copy has no step summaries; this one does.
  const { job: full } = useJob(listed && listed.id);
  const job = full && full.id === listed.id ? full : listed;
  // Its bots still to come, and its time counting on while it runs.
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
  // Where it failed, why and the fix (DASH-122): its step's checks job,
  // read live, says which check and how many tries.
  const failing = failureStep(job);
  const { goal: failingGoal } = useGoal((failing && failing.goalId) || null);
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
        {/* Its title, and Stop by it, top right (DASH-175): no scrolling. */}
        <div className="flex flex-row flex-wrap items-start gap-3">
          <div className="flex flex-col gap-1 flex-1 min-w-0">
            {inSheet ? null : (
              <span className="flex flex-row flex-wrap items-center gap-2">
                <JobNumber job={job} className="text-sm" />
                <span
                  className={`text-base font-semibold break-words ${strong}`}
                >
                  {jobTitleText(job)}
                </span>
                <JobBadge status={shownStatus(job)} />
              </span>
            )}
            <JobLogHead job={job} now={now} ahead={ahead} />
          </div>
          {going && !inSheet ? (
            <Button3
              title="Stop job"
              size="sm"
              onClick={() => {
                const api = botsApi();
                if (api && api.stopJob) api.stopJob(job.id);
              }}
            />
          ) : null}
        </div>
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
        {steps.length || (job.tries || []).length ? (
          <>
            <JobLedger job={job} />
            <JobBuildLog
              job={job}
              approvals={approvals}
              now={now}
              ahead={ahead}
            />
          </>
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
                } else if (onDeleted) {
                  onDeleted();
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

// The list's filter (the mockup): All, This dashboard, Needs you. Its
// status filters are the list's groups now; a dashboard's jobs, This
// dashboard or its name in the search.
const CHIPS = [
  { value: "all", label: "All" },
  { value: "here", label: "This dashboard" },
  { value: "needs-you", label: "Needs you" },
];
const FOOTER_NOTE =
  "Answer what needs you right here. The job carries on by itself.";

/** The Settings window's footer note (DASH-298's slot), when in Settings. */
const FooterNote = ({ text }) => {
  const slot = useContext(SettingsFooterSlot);
  return slot && slot.note ? createPortal(text, slot.note) : null;
};

/**
 * JobsPage — Settings › Jobs (DASH-31; DASH-302: the list + flat detail
 * layout): every job on every dashboard, under Needs you, Running,
 * Queued, Done and Failed, each row its status dot, title and
 * "<dashboard> · <bot>". The picked job (the newest until one is) shows
 * beside the list (JobPageDetail). `workspaceId`: one dashboard's jobs
 * only.
 *
 * @param {object} jobLink  { jobId, stepId?, nonce } — open on that job,
 *   at that step (DASH-166).
 * @param {string|number} currentWorkspaceId  the dashboard in front: This
 *   dashboard's
 */
export const JobsPage = ({
  workspaces = [],
  jobLink = null,
  workspaceId = null,
  currentWorkspaceId = null,
}) => {
  const { muted } = useConfigTokens();
  const [chip, setChip] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(
    (jobLink && jobLink.jobId) || null,
  );
  const { jobs: all, loading } = useJobs(workspaceId, { limit: PAGE_SIZE });

  useEffect(() => {
    if (!jobLink || !jobLink.jobId) return;
    setChip("all");
    setSelectedId(jobLink.jobId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobLink && jobLink.jobId, jobLink && jobLink.nonce]);

  const nameOf = (id) => {
    const w = (workspaces || []).find((d) => String(d.id) === String(id));
    return w ? w.name : null;
  };
  const here = workspaceId == null ? currentWorkspaceId : null;
  const chips = here == null ? CHIPS.filter((c) => c.value !== "here") : CHIPS;
  const counts = jobCounts(all);
  const chipOptions = chips.map((c) =>
    c.value === "needs-you" && counts.needsYou
      ? { ...c, label: `${c.label} · ${counts.needsYou}` }
      : c,
  );
  const shownChip = chips.some((c) => c.value === chip) ? chip : "all";
  const onChip =
    shownChip === "here"
      ? all.filter((j) => String(j.workspaceId) === String(here))
      : shownChip === "needs-you"
        ? filterJobs(all, "needs-you")
        : all;
  // What's typed finds a job's words, its bots, or its dashboard's name.
  const q = query.trim().toLowerCase();
  const found = searchJobs(onChip, query);
  const jobs = q
    ? onChip.filter(
        (j) =>
          found.includes(j) ||
          String(nameOf(j.workspaceId) || "")
            .toLowerCase()
            .includes(q),
      )
    : onChip;
  const groups = groupJobs(jobs);
  // The list's order: the first group's first job is the one shown.
  const ordered = groups.flatMap((g) => g.jobs);
  // A job linked from elsewhere that isn't among those read: read it alone.
  const listed = jobs.find((j) => j.id === selectedId) || null;
  const { job: linked, gone: linkedGone } = useJob(
    selectedId && !listed && !loading ? selectedId : null,
  );
  // Never another job in its place (DASH-179): one deleted says so.
  const { job: shown, removed } = pickShownJob({
    selectedId,
    listed,
    linked,
    linkedGone,
    jobs: ordered,
  });
  const whereOf = (j) =>
    jobWhereText(j, workspaceId == null ? nameOf(j.workspaceId) : null);

  const list = jobs.length ? (
    groups.map((g) => (
      <div
        key={g.key}
        className="flex flex-col gap-px mb-2"
        data-testid="job-group"
      >
        <div
          className={`flex flex-row items-center gap-2 px-2 pt-2 pb-1 text-xs font-semibold uppercase tracking-wider ${muted}`}
        >
          <span data-testid="job-group-label" className="flex-1 truncate">
            {g.label}
          </span>
          <span className="font-medium tracking-normal">{g.jobs.length}</span>
        </div>
        {g.jobs.map((j) => (
          <ListRow
            key={j.id}
            testId="job-row"
            size="sm"
            icon={<JobDot status={shownStatus(j)} className="mx-1.5" />}
            title={
              <span className="flex flex-row items-baseline gap-1.5 min-w-0">
                <JobNumber job={j} />
                <span className="truncate">{jobTitleText(j)}</span>
              </span>
            }
            meta={
              whereOf(j) ? (
                // One line, cut with an ellipsis (DASH-302 review).
                <span className="block truncate">{whereOf(j)}</span>
              ) : null
            }
            ariaLabel={`${jobTitleText(j)}: ${g.label}`}
            selected={!!shown && shown.id === j.id}
            onClick={() => setSelectedId(j.id)}
          />
        ))}
      </div>
    ))
  ) : loading ? null : (
    <span className={`text-sm px-2 ${muted}`}>
      {q ? `No jobs match \u201c${query.trim()}\u201d.` : "No jobs here."}
    </span>
  );

  const none = !loading && !all.length;

  return (
    <ManageLayout
      layout="columns"
      testId="jobs-page"
      heading="Jobs"
      listLabel="Jobs"
      detailLabel="Job"
      detailTestId="job-detail-pane"
      toolbar={
        <>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search jobs"
          />
          <SegmentedControl
            ariaLabel="Show"
            options={chipOptions}
            value={shownChip}
            onChange={setChip}
            size="xs"
            block
          />
        </>
      }
      list={list}
      detail={
        shown ? (
          <JobPageDetail
            key={shown.id}
            job={shown}
            onDeleted={() => setSelectedId(null)}
            goTo={
              jobLink && jobLink.jobId === shown.id && jobLink.stepId
                ? { stepId: jobLink.stepId, nonce: jobLink.nonce }
                : null
            }
            dashboardName={
              workspaceId == null ? nameOf(shown.workspaceId) : null
            }
          />
        ) : removed ? (
          <span
            className={`text-sm ${muted}`}
            data-testid="job-removed"
            role="status"
          >
            {REMOVED_TEXT}
          </span>
        ) : (
          <span className={`text-sm ${muted}`}>
            {loading || selectedId ? "" : "Pick a job to see each step."}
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
    >
      <FooterNote text={FOOTER_NOTE} />
    </ManageLayout>
  );
};

export default JobsPage;
