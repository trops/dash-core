import React, { useContext } from "react";
import { Button3 } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useJobs } from "../../hooks/useJobs";
import { JobBadge } from "./JobsPage";
import { OpenJobContext } from "./openJobContext";
import { isQuestion } from "../../utils/leadQuestion";
import { STEP_STATUS, aheadText, shownStatus, tookText } from "./jobText";

const GOING = ["running", "queued", "needs-you"];

/**
 * The job a conversation set going, or null. A question the lead answered
 * itself isn't one (DASH-370): after it, only a job from before that's
 * still going shows.
 */
export function jobForConversation(jobs, conversationId) {
  if (!conversationId) return null;
  const id = String(conversationId);
  const mine = (jobs || []).filter(
    (j) =>
      String(j.conversationId || "") === id ||
      (j.steps || []).some((s) => String(s.conversationId || "") === id),
  );
  if (!mine.length || !isQuestion(mine[0])) return mine[0] || null;
  return mine.find((j) => !isQuestion(j) && GOING.includes(j.status)) || null;
}

/** "Designer done · Drafter running" — each step in a few words. */
export function stepsLine(job) {
  return ((job && job.steps) || [])
    .map(
      (s) =>
        `${s.botName} ${String(STEP_STATUS[s.status] || s.status).toLowerCase()}`,
    )
    .join(" · ");
}

/**
 * JobStrip — under a team lead's latest answer (DASH-31): the job that
 * answer set going, step by step, until it's done, with a way to the Jobs
 * page. Nothing when the conversation started no job, or the lead just
 * answered (DASH-370).
 *
 * @param {boolean} [atAnswer]  it's under the lead's answer. Once the chat
 *   has moved on (a fix sent to the Builder), a done job isn't shown: its
 *   Done read as the newer step's (John, 2026-12-24)
 */
export const JobStrip = ({
  conversationId,
  workspaceId = null,
  atAnswer = true,
}) => {
  const { muted, strong, hairline } = useConfigTokens();
  // In the Planner rail, the job opens in its sheet (DASH-291).
  const openHere = useContext(OpenJobContext);
  // Its lead's dashboard's newest jobs (the Dash Lead's make none).
  const { jobs } = useJobs(workspaceId, {
    limit: 30,
    skip: workspaceId == null,
  });
  const job = jobForConversation(jobs, conversationId);
  if (!job || (job.status === "done" && !atAnswer)) return null;
  return (
    <div
      data-testid="job-strip"
      className={`self-start w-full max-w-2xl flex flex-row flex-wrap items-center gap-2 px-3 py-2 rounded-lg border ${hairline}`}
    >
      <JobBadge status={shownStatus(job)} />
      <span
        className={`flex-1 text-sm break-words ${strong}`}
        // Narrow (the rail): its own line rather than a sliver.
        style={{ minWidth: 180 }}
      >
        {aheadText(job) || stepsLine(job) || "Starting"}
      </span>
      <span className={`text-xs ${muted}`}>{tookText(job)}</span>
      <Button3
        title="See the job"
        size="sm"
        onClick={() =>
          openHere
            ? openHere({ jobId: job.id })
            : window.dispatchEvent(
                new CustomEvent("dash:open-page", {
                  detail: { page: "jobs", jobId: job.id },
                }),
              )
        }
      />
    </div>
  );
};

export default JobStrip;
