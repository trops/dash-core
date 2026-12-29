/**
 * jobDetailView.js — Settings › Jobs on the list + flat detail layout
 * (DASH-302, the "Settings › Jobs" mockup), in words. Pure.
 *
 *   JOB_GROUPS       the list's groups, in order
 *   groupJobs        jobs under Needs you, Running, Queued, Done, Failed
 *   jobBotName       the bot a job is at (or its lead)
 *   jobWhereText     "<dashboard> · <bot>"
 *   jobHeaderActions which header actions a job's state allows
 *   jobResult        its result link ({ text, url }) or null
 *   stepLines        one line per step: bot, what it did, its state
 */
import { STEP_STATUS } from "./jobText";
import { stepOutcome } from "./jobLogView";
import { handoffCard, linkOf, stepParts } from "./stepView";

/** The list's groups (the mockup): each job's status lands in one. */
export const JOB_GROUPS = [
  { key: "needs-you", label: "Needs you" },
  { key: "running", label: "Running" },
  { key: "queued", label: "Queued" },
  { key: "done", label: "Done" },
  { key: "failed", label: "Failed" },
];

const GROUP_OF = {
  "needs-you": "needs-you",
  running: "running",
  queued: "queued",
  done: "done",
  failed: "failed",
  // Stopped jobs ended without finishing: with the failed ones, as the
  // old Failed filter had them.
  stopped: "failed",
};

/** Jobs under their group's label, in the list's order; empty ones left out. */
export function groupJobs(jobs) {
  const at = new Map(JOB_GROUPS.map((g) => [g.key, []]));
  for (const j of jobs || []) {
    const key = GROUP_OF[j && j.status] || "done";
    at.get(key).push(j);
  }
  return JOB_GROUPS.map((g) => ({ ...g, jobs: at.get(g.key) })).filter(
    (g) => g.jobs.length,
  );
}

const ACTIVE = ["needs-you", "running", "checking", "failed"];

/**
 * The bot a job is at: the one waiting on you, working or that failed;
 * else its team lead; else its last bot.
 */
export function jobBotName(job) {
  const steps = (job && job.steps) || [];
  for (const status of ACTIVE) {
    const s = steps.find((x) => x && x.status === status && x.botName);
    if (s) return s.botName;
  }
  if (job && job.leadName) return job.leadName;
  const last = [...steps].reverse().find((s) => s && s.botName);
  return last ? last.botName : "";
}

/** "<dashboard> · <bot>": a row's second line and the header's kicker. */
export function jobWhereText(job, dashboardName = null) {
  return [dashboardName, jobBotName(job)].filter(Boolean).join(" · ");
}

/**
 * What the header offers for a job's state (the mockup): Run again when
 * it's done or failed (and we know what was asked, or its failure can run
 * it again in the same job: `failure`, failureView's), Stop while it runs
 * or waits on you, Take out of the queue while queued, Delete once
 * finished.
 */
export function jobHeaderActions(job, { failure = null } = {}) {
  const status = job && job.status;
  const going = status === "running" || status === "needs-you";
  const ended = ["done", "failed", "stopped"].includes(status);
  return {
    runAgain:
      ended &&
      (!!(failure && failure.rerun) ||
        (!!job.leadId && !!String(job.request || "").trim())),
    stop: going,
    unqueue: status === "queued",
    remove: ended,
  };
}

const PR_URL_KEYS = ["prUrl", "pr_url", "url"];

/** A handoff's result link: its PR (as "PR #12"), else a URL it gave. */
function handoffLink(step, job) {
  const { handoff } = stepParts(step);
  if (!handoff || typeof handoff !== "object") return null;
  const card = handoffCard(handoff, job);
  const pr = card && (card.details || []).find((d) => d.label === "PR");
  if (pr && pr.url) return { text: pr.text, url: pr.url };
  for (const k of PR_URL_KEYS) {
    const url = typeof handoff[k] === "string" ? linkOf(handoff[k]) : null;
    if (url) return { text: url, url };
  }
  return null;
}

/**
 * A job's result (the mockup's Result): the newest link a bot handed on
 * (its PR), else its work item ("Open DASH-93"). null when there's none.
 */
export function jobResult(job) {
  if (!job) return null;
  const steps = [...(job.steps || [])].reverse();
  // A self-test opens no PR: its made-up links aren't a result (DASH-121).
  if (!job.test) {
    for (const s of steps) {
      if (!s || s.status !== "done") continue;
      const link = handoffLink(s, job);
      if (link) return link;
    }
  }
  const item = job.item;
  if (item && item.url && linkOf(item.url)) {
    return { text: `Open ${item.id || item.url}`, url: item.url };
  }
  return null;
}

/** The pull request a job's bots opened: its url, or null. */
export function jobChange(job) {
  const r = jobResult(job);
  return r && /\/(pull|pulls|merge_requests|pull-requests)\/\d+/.test(r.url)
    ? r.url
    : null;
}

/**
 * The Steps section's lines (the mockup): each step's bot, what it did
 * (why it failed, for a failed one) and its state; then the bots still to
 * come (`ahead`), not started.
 */
export function stepLines(job, ahead = []) {
  const lines = ((job && job.steps) || []).map((s) => ({
    id: s.id,
    step: s,
    who: s.botName || "A bot",
    // A failed step's why is in Why it failed: not again here.
    what: s.status === "failed" ? "" : stepOutcome(s, 120),
    status: s.status,
    state: STEP_STATUS[s.status] || s.status || "",
  }));
  for (const b of ahead || []) {
    lines.push({
      id: `ahead-${b.botId}`,
      step: null,
      who: b.botName || "A bot",
      what: "",
      status: "queued",
      state: "Not started",
    });
  }
  return lines;
}
