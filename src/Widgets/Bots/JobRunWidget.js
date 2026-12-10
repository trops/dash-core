import React, { useEffect, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  EmptyState,
  FontAwesomeIcon,
  Panel,
  StatusBadge,
  useStatusTokens,
} from "@trops/dash-react";
import { Widget } from "../../Widget";
import { useJobs } from "../../hooks/useJobs";
import { useGoal } from "../../hooks/useGoals";
import { goalNeedsYou } from "../../Components/Jobs/NeedsYouCards";
import {
  JOB_STATUS,
  jobNumberText,
  needsYouStep,
  needsYouText,
  openJob,
  statusTone,
} from "../../Components/Jobs/jobText";
import {
  WidgetHead,
  botsApi,
  goalsApi,
  useWidgetTokens,
} from "./dashWidgetParts";

const OPEN = ["queued", "running", "checking", "needs-you"];

/** The job the widget shows: the newest still going, else the newest. */
export function shownJob(jobs) {
  const list = jobs || [];
  return list.find((j) => OPEN.includes(j.status)) || list[0] || null;
}

/** "Job run · #12 DASH-251" (or "Job run" before there's a job). */
export function jobRunTitle(job) {
  if (!job) return "Job run";
  const key = job.item && job.item.id ? job.item.id : "";
  const bits = [jobNumberText(job), key].filter(Boolean).join(" ");
  return bits ? `Job run · ${bits}` : "Job run";
}

/** One step of the pipe: "Triage ✓", "Planner · waiting", "Coder". */
export function stepNodeText(step) {
  if (!step) return "";
  if (step.status === "done") return `${step.botName} ✓`;
  if (step.status === "needs-you") return `${step.botName} · waiting`;
  if (step.status === "running" || step.status === "checking")
    return `${step.botName} · working`;
  if (step.status === "failed") return `${step.botName} · failed`;
  return step.botName;
}

/**
 * JobRunContent — Job run (DASH-314, the DashWidgets board): this
 * dashboard's job, as a pipe of its steps (done ✓, the one that waits on
 * you, the ones to come), and what it waits on with Approve (a "You
 * approve" check: the same move as the job page's Approve), Open (the job
 * page, at that step) and Stop.
 */
export const JobRunContent = ({ dashboardId }) => {
  const { muted, strong, hairline, sunken } = useWidgetTokens();
  const status = useStatusTokens();
  const { jobs, refresh } = useJobs(dashboardId ?? null, {
    limit: 10,
    skip: dashboardId == null,
  });
  const job = shownJob(jobs);
  const step = needsYouStep(job);
  const { goal, refresh: refreshGoal } = useGoal((step && step.goalId) || null);
  useEffect(() => {
    if (step && step.goalId) refreshGoal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step && step.status, step && step.summary]);
  const need = goal ? goalNeedsYou(goal) : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const act = async (fn) => {
    setBusy(true);
    setError("");
    try {
      const r = await fn();
      if (r && r.error) setError(r.error);
    } catch (e) {
      setError((e && e.message) || "That didn't work.");
    } finally {
      setBusy(false);
      refresh();
      if (refreshGoal) refreshGoal();
    }
  };
  const approve =
    need && need.kind === "approve" && need.task
      ? () =>
          act(() => {
            const g = goalsApi();
            return g && g.taskAction
              ? g.taskAction(need.task.id, "done")
              : null;
          })
      : null;
  const going = job && OPEN.includes(job.status);
  const stop = going
    ? () =>
        act(() => {
          const b = botsApi();
          return b && b.stopJob ? b.stopJob(job.id) : null;
        })
    : null;

  const nodeClass = (s) => {
    if (s.status === "done") return `${status.success.text || ""} ${hairline}`;
    if (s.status === "needs-you")
      return `${status.warning.text || ""} ${status.warning.border || ""}`;
    if (s.status === "failed")
      return `${status.error.text || ""} ${status.error.border || ""}`;
    return `${strong} ${hairline}`;
  };

  return (
    <div className="flex flex-col gap-2.5 min-w-0">
      <WidgetHead
        title={jobRunTitle(job)}
        right={
          job ? (
            <StatusBadge
              dot={false}
              size="sm"
              state={step ? "warning" : statusTone(job.status) || "neutral"}
              label={step ? "Needs you" : JOB_STATUS[job.status] || job.status}
            />
          ) : null
        }
      />
      {!job ? (
        <EmptyState
          icon={<FontAwesomeIcon icon="list-check" className="h-5 w-5" />}
          title="No jobs yet"
          description="A job shows here, step by step, once one starts."
        />
      ) : (
        <>
          <div
            className="flex flex-row flex-wrap items-center gap-1.5"
            data-testid="job-run-pipe"
          >
            {(job.steps || []).map((s, i) => (
              <React.Fragment key={s.id || i}>
                {i ? (
                  <span className={muted} aria-hidden="true">
                    →
                  </span>
                ) : null}
                <span
                  className={`px-2.5 py-1.5 rounded-lg border text-xs ${sunken} ${nodeClass(s)}`}
                >
                  {stepNodeText(s)}
                </span>
              </React.Fragment>
            ))}
          </div>
          <div
            className={`flex flex-row flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 ${
              step
                ? `${status.warning.bg || ""} ${status.warning.border || ""}`
                : hairline
            }`}
          >
            <span className={`text-xs flex-1 min-w-0 ${strong}`}>
              {step ? step.summary || needsYouText(step) : job.title || ""}
            </span>
            <span className="flex flex-row items-center gap-2">
              {approve ? (
                <Button
                  title="Approve"
                  size="sm"
                  disabled={busy}
                  onClick={approve}
                />
              ) : null}
              <Button2
                title="Open"
                size="sm"
                onClick={() => openJob(job.id, step ? step.id : null)}
              />
              {stop ? (
                <Button3
                  title="Stop"
                  size="sm"
                  disabled={busy}
                  onClick={stop}
                />
              ) : null}
            </span>
          </div>
          {error ? (
            <span role="alert" className={`text-xs ${muted}`}>
              {error}
            </span>
          ) : null}
        </>
      )}
    </div>
  );
};

/** The widget: this dashboard's job, step by step. */
export const JobRunWidget = (props) => (
  <Widget {...props} width="w-full" height="h-full">
    <Panel>
      <JobRunContent dashboardId={props.dashboardId} />
    </Panel>
  </Widget>
);

export default JobRunWidget;
