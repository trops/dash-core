/**
 * JobParts — a job's small marks, shared by the Jobs page, its Settings
 * detail (JobPageDetail), the Jobs panel and a lead's job strip: its
 * status dot and badge, its number and its "Bot 6 of 9" line.
 */
import React from "react";
import { StatusBadge, useStatusTokens } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useLogTones } from "../LeadWorkspace/BuildLogRows";
import { jobLogHead } from "./jobLogView";
import { JOB_STATUS, STEP_STATUS, jobNumberText, statusTone } from "./jobText";

/** A job's or a step's status, as a dot. */
export const JobDot = ({ status, className = "" }) => {
  const tokens = useStatusTokens();
  const { hairline } = useConfigTokens();
  const tone = statusTone(status);
  // A status colour (dash-react status tokens), or an outline when muted.
  const fill = tone ? (tokens[tone] || {}).solidBg : `border ${hairline}`;
  return (
    <span
      aria-hidden="true"
      className={`inline-block w-2.5 h-2.5 rounded-full flex-shrink-0 ${fill} ${className}`}
    />
  );
};

/** A status as a small badge. */
export const JobBadge = ({ status, step = false }) => (
  <StatusBadge
    state={statusTone(status) || "neutral"}
    label={(step ? STEP_STATUS : JOB_STATUS)[status] || status}
  />
);

/**
 * A job's number (DASH-170), "#42", in the row's and header's quiet mono
 * type. Nothing for a job without one.
 */
export const JobNumber = ({ job, className = "" }) => {
  const { muted } = useConfigTokens();
  const text = jobNumberText(job);
  if (!text) return null;
  return (
    <span
      data-testid="job-number"
      className={`font-mono text-xs flex-shrink-0 ${muted} ${className}`}
    >
      {text}
    </span>
  );
};

/**
 * "Bot 6 of 9 · running for 12m 40s" (DASH-168): the job's top line, like
 * the Build log's, counting on each second while it runs.
 */
export const JobLogHead = ({ job, now, ahead }) => {
  const { muted, strong, tone } = useLogTones();
  const head = jobLogHead(job, { now, ahead });
  if (!head.lead) return null;
  const color =
    { running: tone.running, bad: tone.bad, warn: tone.warn, ok: tone.ok }[
      head.tone
    ] || strong;
  return (
    <span className="text-sm" data-testid="job-log-head">
      <span className={`font-semibold ${color}`}>{head.lead}</span>
      {head.rest ? <span className={muted}>{` · ${head.rest}`}</span> : null}
    </span>
  );
};
