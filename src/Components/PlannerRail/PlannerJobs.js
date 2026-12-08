import React, { useEffect, useState } from "react";
import {
  Button3,
  Card,
  ListRow,
  SegmentedControl,
  StatusBadge,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { rowStatusText } from "../Jobs/jobRowView";
import { useApprovals } from "../Jobs/NeedsYouCards";
import { jobBadgeState, jobRowTitle } from "./plannerRailView";

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

/** The Jobs page, for every job. */
function openJobsPage() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("dash:open-page", { detail: { page: "jobs" } }),
  );
}

/** This dashboard's jobs, or every dashboard's (shown with a dashboard). */
export const ScopeToggle = ({ value, onChange, label = "Show jobs from" }) => (
  <SegmentedControl
    block
    ariaLabel={label}
    className="w-full"
    value={value}
    onChange={onChange}
    options={[
      { value: "here", label: "This dashboard" },
      { value: "all", label: "All" },
    ]}
  />
);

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

/**
 * A job in a line: "#12 · DASH-251 · formatCount(-1200)", what it's doing
 * ("Running · Coder"), and — while it runs — Stop. A click opens it in
 * the job sheet.
 */
export const JobLine = ({ job, now, approvals, onOpen, stoppable = false }) => {
  const { strong } = useConfigTokens();
  const words = rowStatusText(job, { approvals, now });
  const [stopping, setStopping] = useState(false);
  const title = jobRowTitle(job);
  return (
    <ListRow
      testId="planner-job"
      title={<span className={`text-sm ${strong}`}>{title}</span>}
      ariaLabel={`Open job ${title}`}
      onClick={() => onOpen({ jobId: job.id })}
      // In 400px the title keeps the row; its state goes under it.
      meta={
        <span className="flex pt-1">
          <StatusBadge dot={false} state={jobBadgeState(job)}>
            {stopping ? "Stopping…" : words}
          </StatusBadge>
        </span>
      }
      // Stop is always shown (a row's trailing actions show on hover).
      control={
        stoppable && !stopping ? (
          <Button3
            size="sm"
            ariaLabel={`Stop job ${title}`}
            onClick={() => {
              const api = botsApi();
              if (!api || !api.stopJob) return;
              setStopping(true);
              Promise.resolve(api.stopJob(job.id)).catch(() =>
                setStopping(false),
              );
            }}
          >
            Stop
          </Button3>
        ) : null
      }
    />
  );
};

/**
 * PlannerJobs — the Planner rail's Running and History (DASH-291): the
 * jobs going and queued, each with Stop; or the jobs that ended. Each
 * opens in the job sheet. This dashboard's, or every one's.
 *
 * @param {"running"|"history"} kind
 * @param {object[]} jobs  railJobs()'s list for this tab
 * @param {"here"|"all"} scope
 * @param {boolean} hasDashboard  a dashboard is shown (the toggle)
 * @param {(scope) => void} onScope
 * @param {(place) => void} onOpen  { jobId }
 * @param {React.ReactNode} [after]  under the list (History: bot runs)
 */
export const PlannerJobs = ({
  kind,
  jobs,
  scope,
  hasDashboard,
  onScope,
  onOpen,
  after = null,
}) => {
  const { muted } = useConfigTokens();
  const { approvals } = useApprovals();
  const running = kind === "running";
  const now = useNow(running && jobs.length > 0);
  const here = scope === "here" && hasDashboard;
  return (
    <div
      className="flex flex-col gap-3"
      data-testid={running ? "planner-running" : "planner-history"}
    >
      {hasDashboard ? <ScopeToggle value={scope} onChange={onScope} /> : null}
      {jobs.length ? (
        <Card variant="outline" padding="p-1">
          {jobs.map((j) => (
            <JobLine
              key={j.id}
              job={j}
              now={now}
              approvals={approvals}
              onOpen={onOpen}
              stoppable={running && j.status !== "queued"}
            />
          ))}
        </Card>
      ) : (
        <span className={`text-sm ${muted}`} data-testid="planner-jobs-empty">
          {running
            ? here
              ? "Nothing is running on this dashboard. When you ask its team lead for something, its job shows here."
              : "Nothing is running. When you ask a team lead for something, its job shows here."
            : here
              ? "No jobs have ended on this dashboard yet."
              : "No jobs have ended yet."}
        </span>
      )}
      {after}
      <div>
        <Button3 size="sm" onClick={openJobsPage}>
          Open the Jobs page
        </Button3>
      </div>
    </div>
  );
};

export default PlannerJobs;
