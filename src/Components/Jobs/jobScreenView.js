/**
 * jobScreenView.js — the dashboard's Jobs screen, pure (DASH-339, the
 * screen map's Jobs story, John's call 2 A): its Show filter, each job
 * row's word and colour, and the picked job's step rows as the board
 * draws them.
 */
import { failureStep } from "./failureView";
import { jobStepRows } from "./JobBoardParts";
import { jobNumberText, jobTitleText, tookText } from "./jobText";
import { goalBucket, goalLabel, shownStatus } from "../Goals/goalText";
import { isBotJob } from "../Goals/jobTimeline";

/** The board's Show: All / Needs you / Running / Done / Failed. */
export const JOB_FILTERS = [
  { value: "all", label: "All" },
  { value: "needs", label: "Needs you" },
  { value: "running", label: "Running" },
  { value: "done", label: "Done" },
  { value: "failed", label: "Failed" },
];

/**
 * Is a job shown under `filter`? As the board's groups: Running holds the
 * jobs still going (one waiting on you, or queued, too); a stopped job
 * shows under All only.
 */
export function jobInFilter(job, filter) {
  const s = job && job.status;
  if (!filter || filter === "all") return true;
  if (filter === "needs") return s === "needs-you";
  if (filter === "running")
    return s === "running" || s === "needs-you" || s === "queued";
  if (filter === "done") return s === "done";
  if (filter === "failed") return s === "failed";
  return false;
}

/**
 * A question to the lead, not work: you (or an app over MCP) asked, and only
 * the lead has answered. The Jobs list leaves it out (John, 2026-12-27,
 * "Keep them out"; lead-workspace PRD AC10e); it's in the lead's History.
 * It's a job once another bot works on it, or while it waits on you.
 */
export function isQuestion(job) {
  const by = job && job.startedBy && job.startedBy.kind;
  const steps = (job && job.steps) || [];
  return (
    !!(job && job.leadId) &&
    (by === "you" || by === "mcp") &&
    !job.test &&
    job.status !== "needs-you" &&
    steps.every((s) => s.botId === job.leadId && !s.goalId)
  );
}

/** A bot's own run (a goal) under the same filter. */
export function goalInFilter(goal, filter) {
  if (!filter || filter === "all") return true;
  const failed = shownStatus(goal) === "failed";
  if (filter === "failed") return failed;
  const b = goalBucket(goal);
  if (filter === "needs") return b === "needs-you";
  if (filter === "running") return b === "working";
  if (filter === "done") return b === "done" && !failed;
  return false;
}

/** A bot's own run found by "Search jobs": its title or its tasks'. */
export function goalMatches(goal, query) {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  if (!q) return true;
  return [
    goal && goal.title,
    ...((goal && goal.tasks) || []).map((t) => t.title),
  ]
    .filter(Boolean)
    .some((t) => String(t).toLowerCase().includes(q));
}

const when = (v) => {
  const t = typeof v === "number" ? v : Date.parse(v || "");
  return Number.isFinite(t) ? t : 0;
};

/**
 * The Jobs list: the jobs and the bots' own runs together, what waits on
 * you first, then newest started first (LJV-003, John 2026-12-28: a run
 * under a heading of its own, below every job, wasn't found).
 * [{ kind: "job"|"goal", id, job? | goal? }]
 */
export function jobsAndRuns(jobs = [], goals = []) {
  const items = [
    ...jobs.map((job) => ({
      kind: "job",
      id: job.id,
      job,
      at: when(job.createdAt),
      needs: job.status === "needs-you",
    })),
    ...goals.map((goal) => ({
      kind: "goal",
      id: goal.id,
      goal,
      at: when(goal.startedAt || goal.createdAt || goal.updatedAt),
      needs: goalBucket(goal) === "needs-you",
    })),
  ];
  return items
    .map((x, i) => [x, i])
    .sort(([a, i], [b, k]) => b.needs - a.needs || b.at - a.at || i - k)
    .map(([x]) => x);
}

/** A run's word, as a job's: "Done · 2 min", "Needs you", "Failed". */
export function goalRowWord(goal) {
  if (goalBucket(goal) === "needs-you") return "Needs you";
  const word = goalLabel(shownStatus(goal));
  if (word !== "Done" || !isBotJob(goal) || !goal.startedAt) return word;
  const took = tookText({
    createdAt: new Date(when(goal.startedAt)).toISOString(),
    endedAt: new Date(when(goal.updatedAt || goal.startedAt)).toISOString(),
  });
  return took ? `${word} · ${took}` : word;
}

/** A job's colour (dash-react StatusBadge state). */
export function jobState(job) {
  const s = job && job.status;
  if (s === "needs-you") return "warning";
  if (s === "running" || s === "queued") return "info";
  if (s === "done") return "success";
  if (s === "failed") return "error";
  return "neutral";
}

const STEP_DONE = ["done", "skipped"];

/**
 * The row's word (the board's "Needs you · Planner", "Coder · step 5 of
 * 9", "Done · 30 s", "Failed at Coder", "Stopped").
 */
export function jobRowWord(job, now = Date.now()) {
  if (!job) return "";
  const steps = (job.steps || []).filter(Boolean);
  if (job.status === "needs-you") {
    const at = steps.find((s) => s.status === "needs-you");
    return at && at.botName ? `Needs you · ${at.botName}` : "Needs you";
  }
  if (job.status === "queued") return "Queued";
  if (job.status === "running") {
    const i = steps.findIndex((s) => !STEP_DONE.includes(s.status));
    if (i < 0 || !steps.length) return "Running";
    const bot = steps[i].botName;
    const where = `step ${i + 1} of ${steps.length}`;
    return bot ? `${bot} · ${where}` : where;
  }
  if (job.status === "done") {
    const took = tookText(job, now);
    const word = job.test ? "Passed" : "Done";
    return took ? `${word} · ${took}` : word;
  }
  if (job.status === "failed") {
    const at = failureStep(job);
    return at && at.botName ? `Failed at ${at.botName}` : "Failed";
  }
  if (job.status === "stopped") {
    const closed = steps.some((st) =>
      /^Dash closed/.test(String(st.summary || "")),
    );
    return closed ? "Stopped when Dash closed" : "Stopped";
  }
  return job.status || "";
}

/** The header's word (the board's "Waiting on you", "Failed at Coder"). */
export function jobHeadWord(job) {
  const s = job && job.status;
  if (s === "failed") {
    const at = failureStep(job);
    return at && at.botName ? `Failed at ${at.botName}` : "Failed";
  }
  if (s === "needs-you") return "Waiting on you";
  if (s === "running") return "Working";
  if (s === "queued") return "Queued";
  if (s === "done") return job.test ? "Passed" : "Done";
  if (s === "stopped") return "Stopped";
  return s || "";
}

/** "Job #12 · DASH-251 · formatCount(-1200)": a row's title. */
export function jobRowTitle(job) {
  const n = jobNumberText(job);
  return [n ? `Job ${n}` : "Job", jobTitleText(job)]
    .filter(Boolean)
    .join(" · ");
}

/** "Job #12 · Code Factory · try 1": the picked job's caption. */
export function jobCaption(job, dashboardName = "") {
  if (!job) return "";
  const n = jobNumberText(job);
  return [n ? `Job ${n}` : "Job", dashboardName, `try ${Number(job.try) || 1}`]
    .filter(Boolean)
    .join(" · ");
}

const TONE_STATE = {
  done: "success",
  wait: "warning",
  fail: "error",
  stop: "neutral",
  todo: "neutral",
  run: "info",
};

/**
 * The picked job's steps as the board's rows: "Bot · what it said", its
 * colour, and on the right how long a finished step took, else its word
 * (Needs you, Working, To do, Failed, Skipped, Stopped). The bots still
 * to come are "To do".
 */
export function jobScreenSteps(job, ahead = [], now = Date.now()) {
  return jobStepRows(job, ahead, now).map((r) => {
    const skipped = r.step && r.step.status === "skipped";
    const state = skipped ? "neutral" : TONE_STATE[r.tone] || "neutral";
    const word = skipped
      ? "Skipped"
      : r.word === "Next"
        ? "To do"
        : r.word === "Running"
          ? "Working"
          : r.word;
    const ended = r.tone === "done" && !skipped;
    return {
      key: r.key,
      name: r.name,
      text: r.text,
      title: r.text ? `${r.name} · ${r.text}` : r.name,
      state,
      word,
      // A finished step says how long it took; the rest say their state.
      time: ended && r.time ? r.time : "",
      step: r.step,
    };
  });
}
