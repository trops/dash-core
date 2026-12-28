import React, { useEffect, useState } from "react";
import {
  Button2,
  Button3,
  Card,
  EmptyState,
  FontAwesomeIcon,
  ListRow,
  SearchInput,
  SegmentedControl,
  StatusBadge,
  SubHeading,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useGoal, useGoals } from "../../hooks/useGoals";
import { GoalRow } from "./GoalRow";
import { GoalDetail } from "./GoalDetail";
import { shownGoals } from "./goalText";
import { useJobs } from "../../hooks/useJobs";
import { JobScreenDetail } from "../Jobs/JobScreenDetail";
import { useRunAgain } from "../Jobs/JobBoardParts";
import { jobIndex, searchJobs } from "../Jobs/jobText";
import {
  JOB_FILTERS,
  goalInFilter,
  goalMatches,
  isQuestion,
  jobInFilter,
  jobRowTitle,
  jobRowWord,
  jobState,
} from "../Jobs/jobScreenView";

const HAIRLINE = "1px solid var(--hairline)";

const Label = ({ icon, children }) => (
  <span className="inline-flex items-center gap-1.5">
    <FontAwesomeIcon icon={icon} className="h-3 w-3" />
    {children}
  </span>
);

/** Retry on a failed job's row: it runs again from where it stopped. */
const RowRetry = ({ job }) => {
  const again = useRunAgain(job);
  if (!again.can || job.status !== "failed") return null;
  return (
    <Button2
      size="sm"
      title={again.busy ? "Retrying…" : "Retry"}
      disabled={again.busy}
      onClick={again.run}
    />
  );
};

/**
 * GoalsView — a dashboard's own Jobs screen (DASH-339, the screen map's
 * Jobs story, John's call 2 A; goals-ledger PRD, DASH-31): "← <dashboard>"
 * and Workflow in its header; the list on the left (Search jobs, Show: All
 * / Needs you / Running / Done / Failed, its jobs, then checked runs that
 * aren't part of one); the picked job on the right. The team bar's and the
 * Workflow's Jobs, and the lead's Running and History, open it.
 */
export const GoalsView = ({
  workspace,
  now,
  openGoal = null,
  onOpenedGoal = null,
  onBack = null,
  onOpenWorkflow = null,
  // The dashboard's stage (DashboardStage's setStageMode): ← <dashboard>
  // goes to "dashboard", Workflow to "bots".
  onStage = null,
}) => {
  const back = onBack || (onStage ? () => onStage("dashboard") : null);
  const toWorkflow = onOpenWorkflow || (onStage ? () => onStage("bots") : null);
  const { muted } = useConfigTokens();
  const workspaceId = workspace ? workspace.id : null;
  const dashboardName = String((workspace && workspace.name) || "").replace(
    /^./,
    (c) => c.toUpperCase(),
  );
  const { goals: allGoals, loading } = useGoals(workspaceId);
  const { jobs: allJobs, loading: jobsLoading } = useJobs(workspaceId, {
    limit: 300,
  });
  // Questions to the lead aren't work (PRD AC10e).
  const jobs = allJobs.filter((j) => !isQuestion(j));
  // A checks job that's a stage of one of these shows there instead.
  const inJobs = new Set(
    jobs.flatMap((j) => (j.steps || []).map((st) => st.goalId).filter(Boolean)),
  );
  // Checked runs (DASH-170): newest started first, like jobs.
  const index = jobIndex(jobs);
  const goals = shownGoals(allGoals)
    .filter((g) => !inJobs.has(g.id))
    .sort(
      (a, b) =>
        String(b.createdAt || "").localeCompare(String(a.createdAt || "")) ||
        String(b.id).localeCompare(String(a.id)),
    );
  const [jobId, setJobId] = useState(null);
  const [goTo, setGoTo] = useState(null);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  // A job opened from elsewhere ({ goalId | jobId, stepId?, seq }).
  const [selectedId, setSelectedId] = useState(
    openGoal && !openGoal.jobId ? openGoal.goalId : null,
  );
  const openSeq = openGoal ? openGoal.seq : null;
  const openGoalId = openGoal ? openGoal.goalId : null;
  const openJobId = openGoal ? openGoal.jobId : null;
  useEffect(() => {
    if (!openGoal) return;
    setQuery("");
    setFilter("all");
    // A job named by its number (DASH-170): that job, at its step.
    if (openGoal.jobId) {
      setSelectedId(null);
      setJobId(openGoal.jobId);
      setGoTo(
        openGoal.stepId
          ? { stepId: openGoal.stepId, nonce: openGoal.seq || Date.now() }
          : null,
      );
      if (onOpenedGoal) onOpenedGoal();
      return;
    }
    if (!openGoal.goalId) return;
    // From a job's step (See checks): its checks replace the job shown.
    setJobId(null);
    setSelectedId(openGoal.goalId);
    if (onOpenedGoal) onOpenedGoal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSeq, openGoalId, openJobId]);
  const { goal: opened } = useGoal(selectedId);
  // The jobs waiting on you first (the board's Job #12 above #13), the
  // rest newest first.
  const shownJobs = searchJobs(jobs, query)
    .filter((j) => jobInFilter(j, filter))
    .map((j, i) => [j, i])
    .sort(
      ([a, i], [b, k]) =>
        (b.status === "needs-you") - (a.status === "needs-you") || i - k,
    )
    .map(([j]) => j);
  const shown = goals.filter(
    (g) => goalInFilter(g, filter) && goalMatches(g, query),
  );
  // Open only while it's in the list shown (a filter can hide it). With
  // nothing picked, the first job shown is (the board always shows one).
  const pickedJob = jobId
    ? shownJobs.find((j) => String(j.id) === String(jobId)) ||
      // A question opened from the lead's panel shows, though not listed.
      (filter === "all" && !query
        ? allJobs.find((j) => String(j.id) === String(jobId) && isQuestion(j))
        : null)
    : null;
  const selectedJob =
    pickedJob || (!selectedId && shownJobs.length ? shownJobs[0] : null);
  const shownJobId = selectedJob ? selectedJob.id : null;
  // A checks job opened from elsewhere (See checks) shows even when it's
  // listed as a stage of its job rather than a row of its own.
  const selected =
    !selectedJob &&
    selectedId &&
    (shown.some((g) => g.id === selectedId) ||
      (filter === "all" && inJobs.has(selectedId)));
  const pick = (kind, id) => {
    setGoTo(null);
    if (kind === "job") {
      setJobId(id);
      setSelectedId(null);
    } else {
      setSelectedId(id);
      setJobId(null);
    }
  };
  const none = !loading && !jobsLoading && !goals.length && !jobs.length;

  return (
    <div
      data-testid="goals-view"
      className="relative flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      <div
        className="flex-shrink-0 flex flex-row items-center justify-between gap-3 px-6 py-3"
        style={{ minHeight: 64, borderBottom: HAIRLINE }}
      >
        <div className="flex flex-row items-center gap-3 min-w-0">
          <Button3
            onClick={back || undefined}
            ariaLabel={`Back to ${dashboardName}`}
          >
            <Label icon="arrow-left">{dashboardName}</Label>
          </Button3>
          <SubHeading padding={false} title="Jobs" />
        </div>
        <Button3 onClick={toWorkflow || undefined}>
          <Label icon="bars-staggered">Workflow</Label>
        </Button3>
      </div>
      <div className="flex-1 min-h-0 flex flex-row items-stretch">
        <section
          aria-label="Jobs list"
          className="min-h-0 overflow-y-auto flex flex-col gap-3 px-6 py-4"
          // Gives up its width first: with the lead's panel open in a small
          // window, the job beside it stays readable (PRD AC10d).
          style={{ flex: "0 1 520px", minWidth: 0 }}
        >
          <SearchInput
            placeholder="Search jobs"
            ariaLabel="Search jobs"
            value={query}
            onChange={setQuery}
          />
          <SegmentedControl
            size="sm"
            ariaLabel="Show"
            // On two lines where the list is narrow.
            className="flex-wrap"
            value={filter}
            onChange={setFilter}
            options={JOB_FILTERS}
          />
          {none ? (
            <Card variant="outline" padding="p-2">
              <EmptyState
                title="No jobs yet"
                description="Run the workflow, or Test it first."
              />
            </Card>
          ) : (
            <>
              {shownJobs.length ? (
                <Card variant="outline" padding="p-2">
                  <div role="list" aria-label="Jobs">
                    {shownJobs.map((j, i) => (
                      // A line between jobs: long titles ran together
                      // (John, 2026-12-27).
                      <div
                        role="listitem"
                        key={j.id}
                        className="py-1"
                        style={i ? { borderTop: HAIRLINE } : undefined}
                      >
                        <ListRow
                          testId="job-row"
                          title={jobRowTitle(j)}
                          chosen={String(j.id) === String(shownJobId)}
                          ariaCurrent={String(j.id) === String(shownJobId)}
                          onClick={() => pick("job", j.id)}
                          control={
                            <>
                              {/* Before the badge, so every row's badge ends
                                  at the same edge; shown like a trailing
                                  action (on hover or focus). */}
                              <span className="dr-list-row-trail flex items-center pr-2">
                                <RowRetry job={j} />
                              </span>
                              <StatusBadge dot={false} state={jobState(j)}>
                                {jobRowWord(j, now)}
                              </StatusBadge>
                            </>
                          }
                        />
                      </div>
                    ))}
                  </div>
                </Card>
              ) : null}
              {shown.length ? (
                <div className="flex flex-col gap-2">
                  {shownJobs.length ? (
                    <span
                      className={`text-xs font-semibold uppercase tracking-wider px-1 pt-2 ${muted}`}
                    >
                      Checked runs
                    </span>
                  ) : null}
                  {shown.map((g) => (
                    <GoalRow
                      key={g.id}
                      goal={g}
                      job={index.ofGoal(g.id)}
                      now={now}
                      active={g.id === selectedId}
                      onClick={() => pick("goal", g.id)}
                    />
                  ))}
                </div>
              ) : null}
              {!shown.length && !shownJobs.length && !loading ? (
                <Card variant="outline" padding="p-2">
                  <EmptyState title="No jobs here" />
                </Card>
              ) : null}
            </>
          )}
        </section>
        <section
          aria-label="Job"
          className="min-w-0 min-h-0 flex flex-col overflow-hidden"
          style={{ borderLeft: HAIRLINE, flex: "1 0 min(480px, 58%)" }}
        >
          {selectedJob ? (
            <div
              data-testid="job-detail-pane"
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <JobScreenDetail
                key={selectedJob.id}
                job={selectedJob}
                dashboardName={dashboardName}
                goTo={goTo}
                onDeleted={() => setJobId(null)}
              />
            </div>
          ) : selected ? (
            <div
              data-testid="goal-detail-pane"
              className="flex-1 min-h-0 overflow-y-auto px-5 py-4"
            >
              {opened && opened.id === selectedId ? (
                <GoalDetail
                  goal={opened}
                  now={now}
                  workspace={workspace}
                  onDeleted={() => setSelectedId(null)}
                />
              ) : null}
            </div>
          ) : (
            <EmptyState
              title="No job picked"
              description="Pick a job to see its steps."
            />
          )}
        </section>
      </div>
    </div>
  );
};

export default GoalsView;
