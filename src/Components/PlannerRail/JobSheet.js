import React from "react";
import {
  Button2,
  Button3,
  FontAwesomeIcon,
  Panel,
  StatusBadge,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useJob } from "../../hooks/useJobs";
import { useApprovals } from "../Jobs/NeedsYouCards";
import { useJobAhead } from "../../hooks/useJobs";
import {
  JobStepList,
  JobWaitCard,
  jobStepRows,
  useRunAgain,
} from "../Jobs/JobBoardParts";
import { jobNumberText, jobTitleText, openJob } from "../Jobs/jobText";
import { jobChipText } from "./PlannerJobs";
import { jobBadgeState } from "./plannerRailView";

/**
 * JobSheet — a job opened from the Planner rail (DASH-291, the mockup's
 * job sheet): over the dashboard, beside the rail, which stays usable
 * (no backdrop, as in the mockup; × or the rail's Escape closes it). The
 * sheet is the Main board's (DASH-308): the state, "Job #12 · Code
 * Factory · try 1", Pop out, ×, the title; its steps as a list (each bot,
 * what it said, how long), the card for what it waits on you for; Stop job
 * (or Run again from here) under it. "Pop out" opens the job in its own
 * window (dash-electron's job window), or on the Jobs page in an app
 * without one.
 *
 * @param {{ jobId, stepId?, nonce }} sheet
 * @param {number} right  how far from the window's right edge (the rail)
 * @param {object} dashboards  { id: name }
 * @param {() => void} onClose
 */
/**
 * Pop out: the job in its own window when the app has one (the JobWindow
 * board), else on the Jobs page.
 */
export function popOutJob(jobId, stepId = null) {
  const api =
    typeof window !== "undefined" && window.mainApi
      ? window.mainApi.jobPopout
      : null;
  if (api && typeof api.open === "function") {
    api.open(String(jobId));
    return;
  }
  openJob(jobId, stepId);
}

/** The sheet's body: the steps, then what the job waits on you for. */
export const JobSheetBody = ({ job }) => {
  const ahead = useJobAhead(job);
  const { approvals } = useApprovals();
  return (
    <div className="flex flex-col gap-3.5" data-testid="job-detail">
      <JobStepList rows={jobStepRows(job, ahead)} />
      <JobWaitCard job={job} approvals={approvals} />
    </div>
  );
};

export const JobSheet = ({ sheet, right = 0, dashboards = {}, onClose }) => {
  const { muted, strong, hairline } = useConfigTokens();
  const { job, gone } = useJob(sheet ? sheet.jobId : null);
  const again = useRunAgain(
    sheet && job && String(job.id) === String(sheet.jobId) ? job : null,
  );
  if (!sheet) return null;
  const shown = job && String(job.id) === String(sheet.jobId) ? job : null;
  const number = shown ? jobNumberText(shown) : "";
  const where = shown ? dashboards[String(shown.workspaceId)] || "" : "";
  const going =
    !!shown && (shown.status === "running" || shown.status === "needs-you");

  return (
    <>
      <aside
        aria-label={number ? `Job ${number}` : "Job"}
        data-testid="job-sheet"
        className="fixed top-0 bottom-0 z-50 flex flex-col"
        style={{ right, width: "min(560px, calc(100vw - 96px))" }}
      >
        <Panel
          padding={false}
          spacing="p-0"
          rounded="rounded-none"
          className="dr-modal-surface flex flex-col h-full min-h-0"
        >
          {/* The board's head: state and "Job #12 · Code Factory · try
              1", Pop out and ×, then the job's title. */}
          <div
            className={`flex-shrink-0 flex flex-col gap-2 px-5 py-4 border-b ${hairline}`}
            data-testid="job-sheet-head"
          >
            <div className="flex flex-row items-center justify-between gap-2">
              <span className="flex flex-row items-center gap-2 min-w-0">
                {shown ? (
                  <StatusBadge dot={false} state={jobBadgeState(shown)} live>
                    {jobChipText(shown)}
                  </StatusBadge>
                ) : null}
                <span className="truncate text-xs dr-role-faint">
                  {[
                    number ? `Job ${number}` : "Job",
                    where,
                    shown ? `try ${Number(shown.try) || 1}` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className="flex flex-row items-center gap-1 flex-shrink-0">
                <Button3
                  size="sm"
                  ariaLabel="Pop out to the Jobs page"
                  onClick={() => {
                    popOutJob(sheet.jobId, sheet.stepId || null);
                    onClose();
                  }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <FontAwesomeIcon
                      icon="arrow-up-right-from-square"
                      className="h-3 w-3"
                    />
                    Pop out
                  </span>
                </Button3>
                <Button3
                  size="sm"
                  ariaLabel="Close job"
                  className="font-medium"
                  onClick={onClose}
                >
                  ✕
                </Button3>
              </span>
            </div>
            {shown ? (
              <h2
                className={`font-semibold break-words ${strong}`}
                style={{ fontSize: 17, fontFamily: "var(--font-heading)" }}
              >
                {jobTitleText(shown)}
              </h2>
            ) : null}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
            {shown ? (
              <JobSheetBody job={shown} />
            ) : (
              <span
                className={`text-sm ${muted}`}
                data-testid="job-sheet-empty"
              >
                {gone ? "This job isn't there any more." : "Loading…"}
              </span>
            )}
          </div>
          {shown && (going || again.can) ? (
            <div
              className={`flex-shrink-0 flex flex-row flex-wrap items-center justify-between gap-2 px-5 py-3 border-t ${hairline}`}
              data-testid="job-sheet-foot"
            >
              {going ? (
                <Button3
                  danger
                  onClick={() => {
                    const api =
                      typeof window !== "undefined" && window.mainApi
                        ? window.mainApi.bots
                        : null;
                    if (api && api.stopJob) api.stopJob(shown.id);
                  }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <FontAwesomeIcon icon="stop" className="h-3 w-3" />
                    Stop job
                  </span>
                </Button3>
              ) : (
                <span className="text-sm dr-role-faint" role="status">
                  {again.said}
                </span>
              )}
              {again.can ? (
                <Button2 onClick={again.run} disabled={again.busy}>
                  Run again from here
                </Button2>
              ) : null}
            </div>
          ) : null}
        </Panel>
      </aside>
    </>
  );
};

export default JobSheet;
