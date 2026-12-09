import React, { useEffect, useMemo, useState } from "react";
import { Button, Button2, Button3, Card, StatusBadge } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useApprovals } from "../Jobs/NeedsYouCards";
import { failureStep } from "../Jobs/failureView";
import {
  jobNumberText,
  jobTitleText,
  tookText,
  whenText,
} from "../Jobs/jobText";
import {
  historyFilter,
  historyOptions,
  jobBadgeState,
  jobProgress,
} from "./plannerRailView";

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

/** The seconds counting on while a job runs. */
function useNow(live) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);
  return now;
}

/** The board's TEST chip (teal: no StatusBadge state draws it). */
const TestChip = () => (
  <span
    className="inline-flex items-center rounded-full text-xs font-semibold"
    style={{
      padding: "2px 8px",
      background: "var(--st-test-bg)",
      color: "var(--st-test)",
    }}
    data-testid="planner-job-test"
  >
    TEST
  </span>
);

/** "Waiting on you", "Running", "Failed at Coder", "Stopped"… */
export function jobChipText(job) {
  if (!job) return "";
  if (job.status === "needs-you") return "Waiting on you";
  if (job.status === "queued") return "Queued";
  if (job.status === "running") return "Running";
  if (job.status === "failed") {
    const at = failureStep(job);
    return at && at.botName ? `Failed at ${at.botName}` : "Failed";
  }
  // The board's "Stopped by you": the job doesn't keep who stopped it,
  // only when Dash closed under it.
  if (job.status === "stopped") {
    const closed = (job.steps || []).some(
      (st) => st && /^Dash closed/.test(String(st.summary || "")),
    );
    return closed ? "Stopped when Dash closed" : "Stopped";
  }
  if (job.status === "done") return job.test ? "Passed" : "Done";
  return job.status || "";
}

/** The card's first line: where and when (the board's words). */
export function jobFromText(job, dashboards = {}, now = Date.now()) {
  if (!job) return "";
  const number = jobNumberText(job);
  const where = dashboards[String(job.workspaceId)] || "";
  const ended = ["done", "failed", "stopped"].includes(job.status);
  const parts = ended
    ? [
        number ? `Job ${number}` : "Job",
        whenText(job.endedAt || job.updatedAt || job.createdAt, now),
        where,
      ]
    : [
        where,
        number ? `Job ${number}` : "Job",
        job.createdAt ? `started ${whenText(job.createdAt, now)}` : "",
      ];
  return parts.filter(Boolean).join(" · ");
}

/**
 * A job as the board's card (the Inbox board's Running and History):
 * where and when, its title, a progress bar while it runs, its state and
 * step, and Open / Stop (running) or Retry / Open (failed). A click on the
 * card opens it in the job sheet too.
 */
export const JobCard = ({ job, dashboards = {}, approvals, now, onOpen }) => {
  const { strong } = useConfigTokens();
  const [stopping, setStopping] = useState(false);
  const [retried, setRetried] = useState(null);
  const going = job.status === "running" || job.status === "needs-you";
  const ended = ["done", "failed", "stopped"].includes(job.status);
  const number = jobNumberText(job);
  const progress = jobProgress(job, approvals);
  const title = jobTitleText(job).replace(/^Test · /, "");
  const open = () => onOpen({ jobId: job.id });
  const stop = () => {
    const api = botsApi();
    if (!api || !api.stopJob) return;
    setStopping(true);
    Promise.resolve(api.stopJob(job.id)).catch(() => setStopping(false));
  };
  const retry = () => {
    const api = botsApi();
    if (!api || !api.rerunJob) return;
    setRetried("Retrying…");
    Promise.resolve(api.rerunJob(job.id, "", {}))
      .then((r) => setRetried(r && r.ok ? "Running again" : null))
      .catch(() => setRetried(null));
  };
  // The card opens the job; its own buttons don't open it twice.
  const own = (fn) => (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    fn();
  };
  const step =
    going && progress.total
      ? `${progress.bot ? `${progress.bot} · ` : ""}${progress.at} of ${progress.total}`
      : ended
        ? tookText(job, now)
        : "";
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open job ${[number, title].filter(Boolean).join(" · ")}`}
      className="cursor-pointer"
      onClick={open}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      }}
      data-testid="planner-job"
    >
      <Card variant="outline" padding="p-3" rounded="rounded-xl">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs dr-role-faint">
            {jobFromText(job, dashboards, now)}
          </span>
          <span className={`text-sm ${strong}`}>{title}</span>
          {going ? (
            <span
              className="block h-1 rounded-full overflow-hidden"
              style={{ background: "var(--hairline)" }}
              aria-hidden="true"
              data-testid="planner-job-progress"
            >
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${Math.round(progress.share * 100)}%`,
                  background: "var(--accent-fill)",
                }}
              />
            </span>
          ) : null}
          <span className="flex flex-row flex-wrap items-center justify-between gap-2">
            <span className="flex flex-row flex-wrap items-center gap-2 min-w-0">
              {job.test ? <TestChip /> : null}
              {job.test && job.status === "running" && !stopping ? null : (
                <StatusBadge dot={false} state={jobBadgeState(job)}>
                  {stopping ? "Stopping…" : retried || jobChipText(job)}
                </StatusBadge>
              )}
              {step ? (
                <span className="text-xs dr-role-faint">{step}</span>
              ) : null}
            </span>
            {going ? (
              <span className="flex flex-row items-center gap-2">
                <Button2 size="sm" onClick={own(open)}>
                  Open
                </Button2>
                {stopping ? null : (
                  <Button3 size="sm" danger onClick={own(stop)}>
                    Stop
                  </Button3>
                )}
              </span>
            ) : job.status === "failed" ? (
              <span className="flex flex-row items-center gap-2">
                {retried ? null : (
                  <Button2 size="sm" onClick={own(retry)}>
                    Retry
                  </Button2>
                )}
                <Button2 size="sm" onClick={own(open)}>
                  Open
                </Button2>
              </span>
            ) : null}
          </span>
        </div>
      </Card>
    </div>
  );
};

/**
 * History's filter (the Inbox board): All, Done 13, Failed 2, Stopped 1,
 * Tests — the picked one filled.
 */
export const HistoryFilter = ({ jobs, value, onChange }) => (
  <div
    className="flex flex-row flex-wrap gap-2"
    role="group"
    aria-label="Show ended jobs"
    data-testid="planner-history-filter"
  >
    {historyOptions(jobs).map((o) =>
      o.value === value ? (
        <Button key={o.value} size="sm" onClick={() => onChange(o.value)}>
          {o.label}
        </Button>
      ) : (
        <Button2 key={o.value} size="sm" onClick={() => onChange(o.value)}>
          {o.label}
        </Button2>
      ),
    )}
  </div>
);

/**
 * PlannerJobs — the Planner rail's Running and History (DASH-291; drawn as
 * the approved Inbox board, DASH-308): every dashboard's jobs as cards.
 * Running: going and queued, each with Open and Stop. History: the ones
 * that ended, with the filter. Each opens in the job sheet.
 *
 * @param {"running"|"history"} kind
 * @param {object[]} jobs  railJobs()'s list for this tab
 * @param {object} dashboards  { id: name }
 * @param {(place) => void} onOpen  { jobId }
 * @param {boolean} [quiet]  say nothing when there are none (History with
 *   past chats above it)
 */
export const PlannerJobs = ({
  kind,
  jobs,
  dashboards = {},
  onOpen,
  quiet = false,
}) => {
  const { muted } = useConfigTokens();
  const { approvals } = useApprovals();
  const running = kind === "running";
  const now = useNow(running && jobs.length > 0);
  const [filter, setFilter] = useState("all");
  const shown = useMemo(
    () => (running ? jobs : historyFilter(jobs, filter)),
    [running, jobs, filter],
  );
  if (!jobs.length && quiet) return null;
  return (
    <div
      className="flex flex-col gap-3"
      data-testid={running ? "planner-running" : "planner-history"}
    >
      {!running && jobs.length ? (
        <HistoryFilter jobs={jobs} value={filter} onChange={setFilter} />
      ) : null}
      {shown.map((j) => (
        <JobCard
          key={j.id}
          job={j}
          dashboards={dashboards}
          approvals={approvals}
          now={now}
          onOpen={onOpen}
        />
      ))}
      {shown.length ? null : (
        <span className={`text-sm ${muted}`} data-testid="planner-jobs-empty">
          {jobs.length
            ? "None here."
            : running
              ? "Nothing is running. When you ask a team lead for something, its job shows here."
              : "Nothing here yet. Your past chats with the leads and the jobs that ended show here."}
        </span>
      )}
    </div>
  );
};

export default PlannerJobs;
