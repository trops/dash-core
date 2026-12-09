import React from "react";
import { Button2, Card } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useJob, useJobAhead } from "../../hooks/useJobs";
import { JobStepList, ToneChip, jobStepRows } from "../Jobs/JobBoardParts";
import { jobNumberText } from "../Jobs/jobText";
import {
  daysText,
  entryTriggers,
  parseCron,
  scheduleOf,
} from "./Workflow/workflowModel";

/**
 * TeamSetupParts — the Team setup sheet's pieces (the TeamSetup board,
 * DASH-311): a step's card and number, the "Runs" chips, the first job
 * while it runs, and the words they show.
 */

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** "just now", "2 min ago", "3 h ago": when the bots were last checked. */
export function agoText(iso, now = Date.now()) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

/**
 * What starts a job, as the board's chips: the first bot's schedule
 * ("Weekdays 09:00"), a widget event, another workflow finishing.
 */
export function triggerChips(entry, teamIds = new Set()) {
  const out = [];
  const sched = scheduleOf(entry);
  if (sched) {
    const p = parseCron(sched.cron);
    out.push(p ? `${daysText(p.days)} ${p.time}` : sched.cron);
  }
  for (const t of entryTriggers(entry, teamIds)) {
    if (t.kind === "event")
      out.push(t.sub.source?.event || t.sub.label || "An event");
    else if (t.event === "completed") out.push("After another workflow");
  }
  return [...new Set(out)];
}

// The board's "Stop and ask me before" rows the engine can keep: a team
// setting its package declares, and whether on means "stop".
export const STOP_ROWS = [
  { name: "approvePlans", label: "Starting the work", stopWhen: true },
  { name: "mergeWhenGreen", label: "Merging", stopWhen: false },
];

/** The step's number, or a tick once it's done (the board's circles). */
export const StepNumber = ({ n, done, now }) => (
  <span
    aria-hidden="true"
    className="flex-shrink-0 flex items-center justify-center rounded-full text-xs font-bold"
    style={{
      width: 24,
      height: 24,
      ...(done
        ? { background: "var(--st-done-bg)", color: "var(--st-done)" }
        : now
          ? { background: "var(--accent-fill)", color: "var(--on-accent)" }
          : { border: "1.5px solid var(--hairline-strong)" }),
    }}
  >
    {done ? "✓" : n}
  </span>
);

/** One step: its card, number, title, a line under it, and what's in it. */
export const Step = ({ n, step, now, sub, action, testId, children }) => {
  const { muted } = useConfigTokens();
  return (
    <Card
      variant="outline"
      padding="px-3.5 py-3"
      rounded="rounded-xl"
      selected={now}
      testId={testId}
    >
      <div
        className="flex flex-row items-start gap-3"
        data-done={step.done ? "true" : "false"}
      >
        <StepNumber n={n} done={step.done} now={now} />
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <strong className="text-sm font-bold">{step.title}</strong>
          {sub ? (
            <span className={muted} style={{ fontSize: 12.5 }}>
              {sub}
            </span>
          ) : null}
          {children}
        </div>
        {action}
      </div>
    </Card>
  );
};

/** A "Stop and ask me before" row: the words, the switch at the right. */
export const StopRow = ({ label, on, onFlip, disabled = false }) => (
  // The whole row flips it, as the board's rows do; dash-react's Switch
  // is only the track (a button of its own), so the row draws the same
  // 34×19 track (Switch size "sm") inside one switch button.
  <button
    type="button"
    role="switch"
    aria-checked={on ? "true" : "false"}
    disabled={disabled}
    onClick={() => onFlip(!on)}
    className="flex flex-row items-center justify-between gap-3 w-full text-left text-sm"
    style={{ padding: "6px 0", color: "var(--text)" }}
  >
    <span>{label}</span>
    <span
      aria-hidden="true"
      className="relative flex-shrink-0 rounded-full"
      style={{
        width: 34,
        height: 19,
        background: on ? "var(--accent-fill)" : "var(--hairline-strong)",
      }}
    >
      <span
        className="absolute rounded-full"
        style={{
          top: 2,
          left: on ? 17 : 2,
          width: 15,
          height: 15,
          background: "#fff",
        }}
      />
    </span>
  </button>
);

/** A trigger chip in "Runs" (the board's on buttons). */
export const RunChip = ({ children, onClick, on = true }) => (
  <button
    type="button"
    className={`dr-btn ${
      on ? "dr-list-row-selected" : "dr-btn-secondary"
    } flex flex-row whitespace-nowrap justify-center items-center`}
    data-size="sm"
    onClick={onClick}
    style={
      on
        ? { border: "1px solid var(--accent-fill)", color: "var(--text)" }
        : undefined
    }
  >
    {children}
  </button>
);

/** The first job while it runs: its number, Open job sheet, its steps. */
export const FirstJobBox = ({ jobId, onOpenSheet }) => {
  const { job } = useJob(jobId);
  const ahead = useJobAhead(job);
  const shown = job && String(job.id) === String(jobId) ? job : null;
  return (
    <div
      className="flex flex-col gap-2 rounded-xl"
      style={{
        border: "1px solid var(--st-test-bg)",
        padding: "12px 14px",
      }}
      data-testid="first-job"
    >
      <div className="flex flex-row items-center justify-between gap-2">
        <span className="flex flex-row items-center gap-2">
          <ToneChip tone="test">FIRST JOB</ToneChip>
          <strong className="text-sm font-bold">
            {shown && jobNumberText(shown)
              ? `Job ${jobNumberText(shown)}`
              : "Job"}
          </strong>
        </span>
        <Button2 size="sm" title="Open job sheet" onClick={onOpenSheet} />
      </div>
      {shown ? <JobStepList rows={jobStepRows(shown, ahead)} /> : null}
    </div>
  );
};
