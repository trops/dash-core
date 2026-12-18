import React, { useMemo, useState } from "react";
import {
  Button2,
  Button3,
  Card,
  EmptyState,
  ListRow,
  SegmentedControl,
  StatusBadge,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useApprovals } from "../Jobs/NeedsYouCards";
import { failureStep } from "../Jobs/failureView";
import { jobNumberText, jobTitleText, tookText } from "../Jobs/jobText";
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

/**
 * A job's word on its row (the screen map's JobRows, DASH-330): "Needs you
 * · Planner", "Coder · step 5 of 9", "Queued", "Done · 30 s", "Failed at
 * Coder", "Stopped".
 */
export function jobRowWord(job, approvals, now = Date.now()) {
  if (!job) return "";
  const progress = jobProgress(job, approvals);
  if (job.status === "needs-you") {
    return progress.bot ? `Needs you · ${progress.bot}` : "Needs you";
  }
  if (job.status === "running") {
    if (!progress.total) return "Running";
    const step = `step ${progress.at} of ${progress.total}`;
    return progress.bot ? `${progress.bot} · ${step}` : step;
  }
  if (job.status === "done") {
    const took = tookText(job, now);
    const word = jobChipText(job);
    return took ? `${word} · ${took}` : word;
  }
  return jobChipText(job);
}

/** "Job #12 · DASH-251 · formatCount(-1200)" — a row's title. */
export function jobRowName(job) {
  const number = jobNumberText(job);
  return [number ? `Job ${number}` : "Job", jobTitleText(job)]
    .filter(Boolean)
    .join(" · ");
}

/**
 * A job as the board's row (the screen map's JobRows): "Job #N · title",
 * its state as a badge, and its buttons. A click on the row opens it on the
 * Jobs screen. Today's buttons stay (kept, DASH-330): Open and Stop while
 * it goes, Retry and Open when it failed.
 */
export const JobRow = ({ job, approvals, now, onOpen }) => {
  const [stopping, setStopping] = useState(false);
  const [retried, setRetried] = useState(null);
  const going = job.status === "running" || job.status === "needs-you";
  const name = jobRowName(job);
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
  return (
    <ListRow
      testId="planner-job"
      title={name}
      ariaLabel={`Open ${name.replace(/^Job/, "job")}`}
      onClick={open}
      control={
        <StatusBadge dot={false} state={jobBadgeState(job)}>
          {stopping ? "Stopping…" : retried || jobRowWord(job, approvals, now)}
        </StatusBadge>
      }
      trailing={
        going ? (
          <>
            <Button2 size="sm" onClick={open}>
              Open
            </Button2>
            {stopping ? null : (
              <Button3 size="sm" danger onClick={stop}>
                Stop
              </Button3>
            )}
          </>
        ) : job.status === "failed" ? (
          <>
            {retried ? null : (
              <Button2 size="sm" onClick={retry}>
                Retry
              </Button2>
            )}
            <Button2 size="sm" onClick={open}>
              Open
            </Button2>
          </>
        ) : null
      }
    />
  );
};

/**
 * History's filter (the screen map's lead panel): All, Done N, Failed N,
 * Stopped N, Tests — shown in every state, with 0s when nothing ended yet.
 */
export const HistoryFilter = ({ jobs, value, onChange }) => (
  <div data-testid="planner-history-filter">
    <SegmentedControl
      size="sm"
      ariaLabel="Show"
      value={value}
      onChange={onChange}
      options={historyOptions(jobs)}
    />
  </div>
);

/**
 * PlannerJobs — the lead panel's Running and History (DASH-291; drawn as
 * the screen map's LeadPanel, DASH-330): the jobs as rows in one box.
 * Running: going and queued; none shows "Nothing running". History: the
 * filter, then the ones that ended; none shows "No jobs yet". Each opens on
 * the Jobs screen (`onOpen`).
 *
 * @param {"running"|"history"} kind
 * @param {object[]} jobs  railJobs()'s list for this tab
 * @param {(place) => void} onOpen  { jobId }
 */
export const PlannerJobs = ({ kind, jobs, onOpen }) => {
  const { muted } = useConfigTokens();
  const { approvals } = useApprovals();
  const running = kind === "running";
  const [filter, setFilter] = useState("all");
  const shown = useMemo(
    () => (running ? jobs : historyFilter(jobs, filter)),
    [running, jobs, filter],
  );
  const now = Date.now();
  return (
    <div
      className="flex flex-col gap-2"
      data-testid={running ? "planner-running" : "planner-history"}
    >
      {running ? null : (
        <HistoryFilter jobs={jobs} value={filter} onChange={setFilter} />
      )}
      {shown.length ? (
        <Card variant="outline" padding="p-2">
          {shown.map((j) => (
            <JobRow
              key={j.id}
              job={j}
              approvals={approvals}
              now={now}
              onOpen={onOpen}
            />
          ))}
        </Card>
      ) : jobs.length ? (
        <span className={`text-sm ${muted}`} data-testid="planner-jobs-empty">
          None here.
        </span>
      ) : running ? (
        <EmptyState
          testId="planner-jobs-empty"
          title="Nothing running"
          description="A job shows here while it runs."
        />
      ) : (
        <EmptyState
          testId="planner-jobs-empty"
          title="No jobs yet"
          description="Finished jobs show here."
        />
      )}
    </div>
  );
};

export default PlannerJobs;
