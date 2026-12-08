import React, { useContext } from "react";
import {
  Button3,
  ButtonIcon3,
  FontAwesomeIcon,
  Panel,
  PanelHeader,
  StatusBadge,
  ThemeContext,
} from "@trops/dash-react";
import { useJob } from "../../hooks/useJobs";
import { JobDetail } from "../Jobs/JobsPage";
import { JOB_STATUS, jobNumberText, openJob } from "../Jobs/jobText";
import { jobBadgeState } from "./plannerRailView";

/**
 * JobSheet — a job opened from the Planner rail (DASH-291, the mockup's
 * job sheet): over the dashboard, beside the rail, which stays usable
 * (no backdrop, as in the mockup; × or the rail's Escape closes it). The
 * job's detail is the Jobs page's (JobDetail: its steps, the plan waiting
 * on you, Stop, Run again);
 * "Pop out" opens it on the Jobs page.
 *
 * @param {{ jobId, stepId?, nonce }} sheet
 * @param {number} right  how far from the window's right edge (the rail)
 * @param {object} dashboards  { id: name }
 * @param {() => void} onClose
 */
export const JobSheet = ({ sheet, right = 0, dashboards = {}, onClose }) => {
  const { currentTheme } = useContext(ThemeContext) || {};
  const muted = (currentTheme && currentTheme["text-neutral-medium"]) || "";
  const { job, gone } = useJob(sheet ? sheet.jobId : null);
  if (!sheet) return null;
  const shown = job && String(job.id) === String(sheet.jobId) ? job : null;
  const number = shown ? jobNumberText(shown) : "";
  const where = shown ? dashboards[String(shown.workspaceId)] || "" : "";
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
          <PanelHeader
            title={
              <span className="flex flex-row items-center gap-2 min-w-0">
                {shown ? (
                  <StatusBadge dot={false} state={jobBadgeState(shown)} live>
                    {JOB_STATUS[shown.status] || shown.status}
                  </StatusBadge>
                ) : null}
                <span className={`truncate text-sm font-normal ${muted}`}>
                  {[number ? `Job ${number}` : "Job", where]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            }
            actions={
              <>
                <Button3
                  size="sm"
                  ariaLabel="Pop out to the Jobs page"
                  onClick={() => {
                    openJob(sheet.jobId, sheet.stepId || null);
                    onClose();
                  }}
                >
                  <FontAwesomeIcon
                    icon="arrow-up-right-from-square"
                    className="h-3 w-3"
                  />
                  Pop out
                </Button3>
                <ButtonIcon3
                  icon="xmark"
                  ariaLabel="Close job"
                  onClick={onClose}
                />
              </>
            }
          />
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
            {shown ? (
              <JobDetail
                job={shown}
                dashboardName={where || null}
                goTo={
                  sheet.stepId
                    ? { stepId: sheet.stepId, nonce: sheet.nonce }
                    : null
                }
                onDeleted={onClose}
              />
            ) : (
              <span
                className={`text-sm ${muted}`}
                data-testid="job-sheet-empty"
              >
                {gone ? "This job isn't there any more." : "Loading…"}
              </span>
            )}
          </div>
        </Panel>
      </aside>
    </>
  );
};

export default JobSheet;
