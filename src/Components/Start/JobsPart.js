import React from "react";
import {
  Button2,
  Card,
  EmptyState,
  ListRow,
  StatusBadge,
} from "@trops/dash-react";
import { useJobs } from "../../hooks/useJobs";
import { jobRowWord, jobState } from "../Jobs/jobScreenView";
import { jobTitleText, openJobOnDashboard, whenText } from "../Jobs/jobText";
import { homeJobs } from "./homeCards";

/**
 * JobsPart — the home screen's jobs (first-screen PRD AC10): what waits on
 * you, then what's running, then the latest that ended. A row opens the job
 * on its dashboard.
 */
export const JobsPart = ({ workspaces, onViewMore }) => {
  // The list keeps every profile's jobs: homeJobs leaves only this one's.
  const { jobs, loading } = useJobs(null, { work: true });
  const rows = homeJobs(jobs, workspaces);
  return (
    <section className="ds-part" aria-label="Jobs">
      <div className="ds-line-head">
        <h2 className="ds-step">Running and recent jobs</h2>
        <div className="ds-acts">
          <Button2
            title="View more"
            ariaLabel="View more jobs"
            onClick={onViewMore}
          />
        </div>
      </div>
      <div className="ds-jobs">
        <Card padding="p-2">
          {rows.length ? (
            rows.map(({ job, dashboard }) => (
              <ListRow
                key={job.id}
                testId="home-job"
                title={jobTitleText(job)}
                meta={[dashboard, whenText(job.createdAt)]
                  .filter(Boolean)
                  .join(" · ")}
                onClick={() =>
                  openJobOnDashboard(job.id, null, job.workspaceId)
                }
                control={
                  <StatusBadge dot={false} state={jobState(job)}>
                    {jobRowWord(job)}
                  </StatusBadge>
                }
              />
            ))
          ) : loading ? null : (
            <EmptyState
              title="No jobs yet"
              description="When your bots do some work, it shows here."
            />
          )}
        </Card>
      </div>
    </section>
  );
};
