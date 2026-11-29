import React, { useEffect, useState } from "react";
import { FontAwesomeIcon, useStatusTokens } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { TextLink } from "../LeadWorkspace/WidgetWizard/TextLink";
import { useJob, useJobAhead } from "../../hooks/useJobs";
import { useApprovals } from "./NeedsYouCards";
import { JobBuildLog } from "./JobBuildLog";
import { JobDot, JobLogHead, JobNumber } from "./JobsPage";
import { rowStatusText } from "./jobRowView";
import { jobNumberText, jobTitleText, openJob, shownStatus } from "./jobText";

/** The Jobs page, from the panel's header. */
function openJobsPage() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("dash:open-page", { detail: { page: "jobs" } }),
  );
}

/** A section's small capitals: NEEDS YOU, RUNNING, RECENT. */
const SectionLabel = ({ children, className }) => (
  <span
    className={`text-xs font-semibold uppercase tracking-wider ${className}`}
  >
    {children}
  </span>
);

/**
 * One thing a job needs you for (SidePanel mockup): "#43 · Triage asks you
 * a question", the job's title under it; a click opens job #43 at that
 * step on the Jobs page.
 */
const NeedCard = ({ need, job }) => {
  const { muted, strong, selectedBg } = useConfigTokens();
  const status = useStatusTokens();
  const number = jobNumberText(need.job);
  return (
    <button
      type="button"
      onClick={() => openJob(need.job.id, need.job.stepId)}
      data-testid="jobs-panel-need"
      data-kind={need.kind}
      className={`w-full text-left flex flex-col gap-1 p-3 rounded-xl border ${status.warning.accentBorder} ${selectedBg}`}
    >
      <span className={`text-sm font-semibold ${strong}`}>
        {number ? <span className={`font-mono ${muted}`}>{number}</span> : null}
        {number ? " · " : ""}
        {need.title}
      </span>
      <span className={`text-xs ${muted}`}>
        {(job && jobTitleText(job)) || need.text}
      </span>
    </button>
  );
};

/**
 * A running job as a compact Build log (SidePanel mockup): its number and
 * title, "Bot 6 of 9 · running for 12m 40s", the bots done folded to one
 * line, the working bot open with its feed and checks, the bots to come,
 * and Open job #44.
 */
const RunningJob = ({ job: listed, approvals, now }) => {
  const { strong, hairline } = useConfigTokens();
  // The list's copy has no step summaries; this one does.
  const { job: full } = useJob(listed.id);
  const job = full && full.id === listed.id ? full : listed;
  const ahead = useJobAhead(job);
  const number = jobNumberText(job);
  return (
    <div
      className={`flex flex-col rounded-xl border overflow-hidden ${hairline}`}
      data-testid="jobs-panel-running"
    >
      <div className={`flex flex-col gap-1 px-4 py-3 border-b ${hairline}`}>
        <span className="flex flex-row items-baseline gap-2">
          <JobNumber job={job} />
          <span className={`text-sm font-semibold break-words ${strong}`}>
            {jobTitleText(job)}
          </span>
        </span>
        <JobLogHead job={job} now={now} ahead={ahead} />
      </div>
      <div className="px-4 py-3 min-w-0" data-testid="jobs-panel-running-log">
        <JobBuildLog
          job={job}
          approvals={approvals}
          now={now}
          ahead={ahead}
          compact
        />
      </div>
      <div className={`px-4 py-2 border-t ${hairline} text-xs`}>
        <TextLink
          title={number ? `Open job ${number}` : "Open the job"}
          onClick={() => openJob(job.id)}
        />
      </div>
    </div>
  );
};

/** An ended or queued job, in a line: #42 · DASH-141 · Done. */
const JobLine = ({ job, approvals, now }) => {
  const { muted, strong } = useConfigTokens();
  return (
    <button
      type="button"
      onClick={() => openJob(job.id)}
      data-testid="jobs-panel-recent"
      className="w-full text-left flex flex-row items-center gap-2 px-1 py-1.5 text-xs"
    >
      <JobDot status={shownStatus(job)} className="w-2 h-2" />
      <JobNumber job={job} />
      <span className={`flex-1 min-w-0 truncate ${strong}`}>
        {job.item && job.item.id ? job.item.id : jobTitleText(job)}
      </span>
      <span className={`flex-shrink-0 truncate max-w-xs ${muted}`}>
        {rowStatusText(job, { approvals, now })}
      </span>
    </button>
  );
};

/**
 * JobsSidePanel — a dashboard's jobs beside it (DASH-166, SidePanel
 * mockup), opened from the header's "Jobs · 1 running · 1 needs you":
 * NEEDS YOU first (the same items as the dashboard's Needs you, checks
 * waiting for your look included, each opening its job at its step), then
 * RUNNING as a compact Build log of each job, then RECENT. Each opens the
 * job on the Jobs page.
 *
 * @param {object} view     jobsPanelView(): { needs, running, queued, recent }
 * @param {object[]} jobs   this dashboard's jobs (for the needs' titles)
 * @param {() => void} onClose
 */
export const JobsSidePanel = ({
  view,
  jobs = [],
  onClose = null,
  // The rail's panel (DASH-175): "This dashboard / All", under the title.
  toolbar = null,
  emptyText = "No jobs on this dashboard yet. When you ask its team lead for something, its job shows here.",
  bordered = true,
}) => {
  const { muted, strong, hairline } = useConfigTokens();
  const status = useStatusTokens();
  const { approvals } = useApprovals();
  const live = view.running.length > 0;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);
  const byId = new Map((jobs || []).map((j) => [String(j.id), j]));
  const nothing =
    !view.needs.length &&
    !view.running.length &&
    !view.queued.length &&
    !view.recent.length;
  return (
    <aside
      aria-label="Jobs"
      className={`flex flex-col gap-4 h-full min-h-0 overflow-y-auto p-4 ${
        bordered ? `border-l ${hairline}` : ""
      }`}
      data-testid="jobs-side-panel"
    >
      <div className="flex flex-row items-center gap-2">
        <span className={`flex-1 text-sm font-semibold ${strong}`}>Jobs</span>
        <span className="text-xs">
          <TextLink title="Open the Jobs page" onClick={openJobsPage} />
        </span>
        {onClose ? (
          <button
            type="button"
            aria-label="Close the jobs panel"
            onClick={onClose}
            className={`flex items-center justify-center h-8 w-8 rounded-lg ${muted}`}
          >
            <FontAwesomeIcon icon="xmark" className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      {toolbar}

      {view.needs.length ? (
        <section
          aria-label="Needs you"
          className="flex flex-col gap-2"
          data-testid="jobs-panel-needs"
        >
          <SectionLabel className={status.warning.icon}>Needs you</SectionLabel>
          {view.needs.map((n) => (
            <NeedCard key={n.id} need={n} job={byId.get(String(n.job.id))} />
          ))}
        </section>
      ) : null}

      {view.running.length || view.queued.length ? (
        <section
          aria-label="Running"
          className="flex flex-col gap-2"
          data-testid="jobs-panel-running-list"
        >
          <SectionLabel className={muted}>Running</SectionLabel>
          {view.running.map((j) => (
            <RunningJob key={j.id} job={j} approvals={approvals} now={now} />
          ))}
          {view.queued.map((j) => (
            <JobLine key={j.id} job={j} approvals={approvals} now={now} />
          ))}
        </section>
      ) : null}

      {view.recent.length ? (
        <section
          aria-label="Recent"
          className="flex flex-col gap-1"
          data-testid="jobs-panel-recent-list"
        >
          <SectionLabel className={muted}>Recent</SectionLabel>
          {view.recent.map((j) => (
            <JobLine key={j.id} job={j} approvals={approvals} now={now} />
          ))}
        </section>
      ) : null}

      {nothing ? (
        <span className={`text-sm ${muted}`} data-testid="jobs-panel-empty">
          {emptyText}
        </span>
      ) : null}
    </aside>
  );
};

export default JobsSidePanel;
