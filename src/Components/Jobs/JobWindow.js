import React, { useEffect, useState } from "react";
import { Button2, Button3 } from "@trops/dash-react";
import { DashboardWrapper } from "../../Context";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useJob, useJobAhead } from "../../hooks/useJobs";
import { useApprovals } from "./NeedsYouCards";
import { jobNumberText, jobTitleText } from "./jobText";
import { jobChipText } from "../PlannerRail/PlannerJobs";
import {
  JobDetailsCard,
  JobWaitCard,
  OpenTicketButton,
  ToneChip,
  jobStepRows,
  useRunAgain,
} from "./JobBoardParts";

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

const CHIP_TONE = {
  "needs-you": "wait",
  running: "run",
  queued: "todo",
  done: "done",
  failed: "fail",
  stopped: "stop",
};

/** One stage of the window's log: its chip, bot, time and what it said. */
const Stage = ({ row, current, children }) => {
  const { strong } = useConfigTokens();
  return (
    <div
      className="flex flex-col gap-1.5 rounded-xl border px-3.5 py-3"
      style={
        current
          ? { background: "var(--ask-bg)", borderColor: "var(--ask-edge)" }
          : { background: "var(--raised)", borderColor: "var(--hairline)" }
      }
      data-testid="job-stage"
    >
      <span className="flex flex-row flex-wrap items-center gap-2">
        <ToneChip tone={row.tone}>{row.word}</ToneChip>
        <strong className={`text-sm ${strong}`}>{row.name}</strong>
        {row.time ? (
          <span className="text-xs dr-role-faint">{row.time}</span>
        ) : null}
      </span>
      {children ||
        (row.summary ? (
          <pre
            className="m-0 text-xs whitespace-pre-wrap dr-role-muted"
            style={{ fontFamily: "var(--mono)" }}
          >
            {row.summary}
          </pre>
        ) : null)}
    </div>
  );
};

/**
 * JobWindow — a job popped out into its own window (DASH-308, the approved
 * JobWindow board): a bar with its state and title, Back to dashboard and
 * Stop job; the job's stages as cards (the one waiting on you holds what
 * it needs, answered here), the bots still to come in one "Next" card; at
 * the side its Details, Run again from here and Open ticket.
 *
 * @param {string} jobId
 * @param {object} [dashboards]  { id: name }
 * @param {() => void} [onBack]  back to the dashboard (the window closes)
 */
export const JobWindow = ({ jobId, dashboards = {}, onBack = null }) => {
  const { strong, hairline } = useConfigTokens();
  const { job, gone } = useJob(jobId);
  const ahead = useJobAhead(job);
  const { approvals } = useApprovals();
  const again = useRunAgain(job);
  const [now, setNow] = useState(() => Date.now());
  const going = !!job && ["running", "needs-you"].includes(job.status);
  useEffect(() => {
    if (!going) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [going]);
  const back =
    onBack ||
    (() => {
      if (typeof window !== "undefined") window.close();
    });
  if (!job) {
    return (
      <div
        className="flex h-full w-full items-center justify-center text-sm dr-role-faint"
        data-testid="job-window-empty"
      >
        {gone ? "This job isn't there any more." : "Loading…"}
      </div>
    );
  }
  const rows = jobStepRows(job, [], now);
  const next = (ahead || []).map((b) => b && b.botName).filter(Boolean);
  const number = jobNumberText(job);
  return (
    <div
      className="flex flex-col h-full w-full min-h-0"
      data-testid="job-window"
    >
      <div
        className={`flex-shrink-0 flex flex-row flex-wrap items-center justify-between gap-3 px-5 py-3 border-b ${hairline}`}
      >
        <span className="flex flex-row items-center gap-2 min-w-0">
          <ToneChip tone={CHIP_TONE[job.status] || "todo"}>
            {jobChipText(job)}
          </ToneChip>
          <strong className={`text-sm truncate ${strong}`}>
            {[number ? `Job ${number}` : "Job", jobTitleText(job)]
              .filter(Boolean)
              .join(" · ")}
          </strong>
        </span>
        <span className="flex flex-row items-center gap-2">
          <Button3 size="sm" onClick={back}>
            Back to dashboard
          </Button3>
          {going ? (
            <Button3
              size="sm"
              danger
              onClick={() => {
                const api = botsApi();
                if (api && api.stopJob) api.stopJob(job.id);
              }}
            >
              Stop job
            </Button3>
          ) : null}
        </span>
      </div>
      <div className="flex-1 min-h-0 flex flex-row flex-wrap">
        <section
          aria-label="Job log"
          className="flex-1 min-w-0 min-h-0 overflow-y-auto flex flex-col gap-3.5 px-6 py-5"
          style={{ flexBasis: 560, flexGrow: 999 }}
        >
          {rows.map((r) =>
            r.step && r.step.status === "needs-you" ? (
              <Stage key={r.key} row={r} current>
                <JobWaitCard job={job} approvals={approvals} />
              </Stage>
            ) : (
              <Stage key={r.key} row={r} />
            ),
          )}
          {next.length ? (
            <div style={{ opacity: 0.6 }}>
              <Stage
                row={{
                  tone: "todo",
                  word: "Next",
                  name: next.join(" → "),
                  time: "",
                  summary: "",
                }}
              />
            </div>
          ) : null}
        </section>
        <aside
          aria-label="Job details"
          className={`flex flex-col gap-4 px-5 py-5 border-l ${hairline}`}
          style={{ flex: "1 1 300px", maxWidth: 360 }}
        >
          <JobDetailsCard
            job={job}
            dashboardName={dashboards[String(job.workspaceId)] || ""}
          />
          <div className="flex flex-row flex-wrap gap-2">
            {again.can ? (
              <Button2 onClick={again.run} disabled={again.busy}>
                Run again from here
              </Button2>
            ) : null}
            <OpenTicketButton job={job} />
          </div>
          {again.said ? (
            <span className="text-sm dr-role-faint" role="status">
              {again.said}
            </span>
          ) : null}
        </aside>
      </div>
    </div>
  );
};

/** Its dashboards' names, read once (the window has no dashboard). */
function useDashboardNames(dashApi, credentials) {
  const [names, setNames] = useState({});
  useEffect(() => {
    if (!dashApi || !credentials || !dashApi.listWorkspaces) return;
    dashApi.listWorkspaces(
      credentials.appId,
      (e, message) => {
        const out = {};
        for (const w of (message && message.workspaces) || []) {
          if (w && w.id != null) out[String(w.id)] = w.name || "";
        }
        setNames(out);
      },
      () => {},
    );
  }, [dashApi, credentials]);
  return names;
}

const JobWindowInner = ({ dashApi, credentials, jobId }) => {
  const names = useDashboardNames(dashApi, credentials);
  return <JobWindow jobId={jobId} dashboards={names} />;
};

/**
 * JobWindowStage — the job window's page (dash-electron's
 * `#/popout-job/:jobId` route, opened by the job sheet's Pop out): the
 * app's theme and APIs around JobWindow, as the widget popout does.
 */
export const JobWindowStage = ({ dashApi, credentials, jobId }) => (
  <DashboardWrapper dashApi={dashApi} credentials={credentials}>
    <div className="flex flex-col h-screen w-full">
      <JobWindowInner
        dashApi={dashApi}
        credentials={credentials}
        jobId={jobId}
      />
    </div>
  </DashboardWrapper>
);

export default JobWindow;
