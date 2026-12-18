import React, { useEffect, useState } from "react";
import { Button2, Card } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useGoal } from "../../hooks/useGoals";
import { StepNeedsYou, goalNeedsYou } from "./NeedsYouCards";
import { runAgain } from "./FailureHeader";
import { failureView } from "./failureView";
import { canRunAgain, startedByText } from "./jobText";

/**
 * JobBoardParts — a job drawn as the approved boards draw it (DASH-308):
 * the job sheet's step list (Main board, job-open) and the popped-out job
 * window's stages, details and actions (JobWindow board). Built only from
 * what the engine keeps on a job: its steps (bot, state, summary, times),
 * the bots still to come (jobAhead), its item, workspace and tries, and
 * what a waiting step needs from you (StepNeedsYou). Nothing here is
 * made up: what the job doesn't hold isn't drawn.
 */

const STEP_DONE = ["done", "skipped"];

/** "4 s", "21 s", "3 min", "2 h": how long a step took (or has waited). */
export function secondsText(s) {
  if (!Number.isFinite(s) || s < 0) return "";
  if (s < 60) return `${Math.round(s)} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  return `${Math.round(s / 3600)} h`;
}

const firstLine = (t) =>
  String(t || "")
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean) || "";

/** A step's state in the boards' words, and its tone. */
export function stepState(step) {
  const s = step && step.status;
  if (STEP_DONE.includes(s)) return { word: "Done", tone: "done" };
  if (s === "needs-you") return { word: "Needs you", tone: "wait" };
  if (s === "failed") return { word: "Failed", tone: "fail" };
  if (s === "stopped") return { word: "Stopped", tone: "stop" };
  if (s === "queued") return { word: "Next", tone: "todo" };
  return { word: "Running", tone: "run" };
}

/**
 * A job's rows, top to bottom: each step (its bot, the first line of what
 * it said, how long it took or has waited), then the bots still to come.
 * Pure.
 */
export function jobStepRows(job, ahead = [], now = Date.now()) {
  const rows = ((job && job.steps) || []).filter(Boolean).map((st) => {
    const start = Date.parse(st.startedAt || st.runAt || "");
    const end = Date.parse(st.endedAt || "");
    const waiting = st.status === "needs-you";
    const secs = Number.isFinite(start)
      ? ((Number.isFinite(end) ? end : now) - start) / 1000
      : NaN;
    const took = secondsText(secs);
    return {
      key: st.id || `${st.botId}:${st.startedAt}`,
      step: st,
      name: st.botName || st.botId || "A bot",
      text: firstLine(st.summary),
      summary: String(st.summary || "").trim(),
      time: took ? (waiting ? `waiting ${took}` : took) : "",
      ...stepState(st),
    };
  });
  for (const b of ahead || []) {
    if (!b) continue;
    rows.push({
      key: `ahead:${b.botId}`,
      step: null,
      name: b.botName || b.botId,
      text: "",
      summary: "",
      time: "",
      word: "Next",
      tone: "todo",
    });
  }
  return rows;
}

// The boards' chip colours, by tone (dash-react's status tokens).
const TONE = {
  done: { background: "var(--st-done-bg)", color: "var(--st-done)" },
  wait: { background: "var(--st-wait-bg)", color: "var(--st-wait)" },
  fail: { background: "var(--st-fail-bg)", color: "var(--st-fail)" },
  stop: { background: "var(--st-stop-bg)", color: "var(--st-stop)" },
  todo: { background: "var(--st-stop-bg)", color: "var(--st-stop)" },
  run: { background: "var(--accent-soft)", color: "var(--accent-text)" },
  test: { background: "var(--st-test-bg)", color: "var(--st-test)" },
};

/** The boards' small status chip ("Done", "Needs you", "Next"). */
export const ToneChip = ({ tone, children }) => (
  <span
    className="inline-flex items-center rounded-full text-xs font-semibold whitespace-nowrap"
    style={{ padding: "2px 8px", ...(TONE[tone] || TONE.todo) }}
  >
    {children}
  </span>
);

/** The step list's round dot: a tick when done, filled while it waits. */
const StepDot = ({ tone }) => (
  <span
    aria-hidden="true"
    className="flex-shrink-0 flex items-center justify-center rounded-full text-xs font-bold"
    style={{
      width: 20,
      height: 20,
      ...(tone === "todo"
        ? { border: "1.5px solid var(--hairline-strong)" }
        : TONE[tone] || {}),
    }}
  >
    {tone === "done" ? "✓" : tone === "fail" ? "✕" : ""}
  </span>
);

/**
 * The job sheet's steps (Main board): a dot, "Bot · what it said", and
 * how long it took on the right; the bots still to come, muted.
 */
export const JobStepList = ({ rows }) => {
  const { strong } = useConfigTokens();
  if (!rows.length) return null;
  return (
    <div className="flex flex-col" data-testid="job-step-list">
      {rows.map((r) => (
        <div
          key={r.key}
          className="flex flex-row items-center gap-2.5 text-sm py-1.5"
          data-testid="job-step-row"
        >
          <StepDot tone={r.tone} />
          <span
            className={`flex-1 min-w-0 truncate ${
              r.tone === "todo" ? "dr-role-faint" : strong
            }`}
          >
            {r.text ? `${r.name} · ${r.text}` : r.name}
          </span>
          {r.time ? (
            <span className="flex-shrink-0 text-xs dr-role-faint">
              {r.time}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
};

/**
 * What the job waits on you for, as the boards' amber card: the waiting
 * step's own cards (a "you" check's Approve / Send back, a question, a tool
 * approval, a paused bot), read live. Nothing when nothing waits.
 */
export const JobWaitCard = ({ job, approvals = [] }) => {
  const step = ((job && job.steps) || []).find(
    (s) => s && s.status === "needs-you",
  );
  const { goal, refresh } = useGoal((step && step.goalId) || null);
  if (!step) return null;
  const need = goal ? goalNeedsYou(goal) : null;
  // A "You approve" stop: the shared approval card alone (DASH-330).
  if (need && (need.kind === "approve" || need.kind === "review")) {
    return (
      <StepNeedsYou
        job={job}
        step={step}
        goal={goal}
        approvals={approvals}
        refreshGoal={refresh}
      />
    );
  }
  return (
    <div
      className="flex flex-col gap-2 rounded-xl border p-3"
      style={{ background: "var(--ask-bg)", borderColor: "var(--ask-edge)" }}
      data-testid="job-wait-card"
    >
      <span className="flex flex-row items-center gap-2 text-xs dr-role-faint">
        <ToneChip tone="wait">Needs you</ToneChip>
        {`${step.botName || "A bot"}'s turn`}
      </span>
      {step.summary ? (
        <span className="text-sm whitespace-pre-line">{step.summary}</span>
      ) : null}
      <StepNeedsYou
        job={job}
        step={step}
        goal={goal}
        approvals={approvals}
        refreshGoal={refresh}
      />
    </div>
  );
};

/** Run the job again from where it stopped (its passed work is reused). */
export function useRunAgain(job) {
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const id = job ? job.id : null;
  useEffect(() => setSaid(""), [id]);
  // A failed or stopped job runs again in place (bots.rerunJob, as the
  // lead's Retry does); a job without it needs its lead and request.
  const api =
    typeof window !== "undefined" && window.mainApi && window.mainApi.bots;
  const ended = !!job && (job.status === "failed" || job.status === "stopped");
  const can = canRunAgain(job) || (ended && !!(api && api.rerunJob));
  const run = async () => {
    if (!job) return;
    setBusy(true);
    try {
      const r = await runAgain(job, failureView(job) || {}, "");
      setSaid((r && (r.error || r.note)) || "");
    } finally {
      setBusy(false);
    }
  };
  return { can, run, busy, said };
}

/** The window's Details card (JobWindow board): label / value rows. */
export const JobDetailsCard = ({ job, dashboardName = "" }) => {
  const { strong } = useConfigTokens();
  const rows = [
    ["Dashboard", dashboardName],
    ["Started by", job ? startedByText(job) : ""],
    ["Try", job ? `${Number(job.try) || 1}` : ""],
    ["Branch", (job && job.workspace && job.workspace.branch) || ""],
  ].filter(([, v]) => v);
  return (
    <Card variant="outline" padding="p-3.5" rounded="rounded-xl">
      <div className="flex flex-col gap-2" data-testid="job-details">
        <h3
          className={`text-sm font-semibold ${strong}`}
          style={{ fontFamily: "var(--font-heading)" }}
        >
          Details
        </h3>
        <div
          className="grid text-sm gap-x-2.5 gap-y-1.5"
          style={{ gridTemplateColumns: "110px minmax(0, 1fr)" }}
        >
          {rows.map(([k, v]) => (
            <React.Fragment key={k}>
              <span className="dr-role-faint">{k}</span>
              <span className={`break-words ${strong}`}>{v}</span>
            </React.Fragment>
          ))}
        </div>
      </div>
    </Card>
  );
};

/** "Open ticket": the job's item, in the browser (when it has a link). */
export const OpenTicketButton = ({ job }) => {
  const url = job && job.item && job.item.url;
  if (!url) return null;
  return (
    <Button2
      onClick={() =>
        window.mainApi &&
        window.mainApi.shell &&
        window.mainApi.shell.openExternal(url)
      }
    >
      Open ticket
    </Button2>
  );
};
