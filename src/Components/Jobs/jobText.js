/**
 * jobText.js — a job in words (DASH-31): a chain of work through a team
 * lead, as electron/jobs/jobTracker.js keeps it. Pure.
 */

export const JOB_STATUS = {
  // Waiting for its team's job before it (one at a time, DASH-81).
  queued: "Queued",
  running: "Running",
  "needs-you": "Needs you",
  done: "Done",
  // A done job whose last bot found nothing to do (DASH-179): neutral.
  nothing: "Nothing to do",
  failed: "Failed",
  stopped: "Stopped",
};

export const STEP_STATUS = {
  queued: "Waiting to start",
  running: "Running",
  checking: "Being checked",
  "needs-you": "Needs you",
  done: "Done",
  failed: "Failed",
  stopped: "Stopped",
  skipped: "Didn't run",
  // Its check sent the work back to another bot (DASH-337).
  "sent-back": "Sent back",
};

/**
 * A done job whose last bot found nothing to do (DASH-179): { botName,
 * reason } ("DASH-145 is already Done"), or null. Dash keeps it as
 * step.nothing on that bot's step (electron/jobs/jobTracker.js
 * nothingToDo); the job's status stays "done".
 */
export function nothingToDo(job) {
  if (!job || job.status !== "done") return null;
  const ran = (job.steps || []).filter((s) => s && s.status !== "skipped");
  const last = ran[ran.length - 1];
  if (!last || last.status !== "done" || !last.nothing) return null;
  return {
    botName: last.botName || "",
    reason: String(last.nothing.reason || ""),
  };
}

/** The status a job is shown with: "nothing" for nothing to do (DASH-179). */
export function shownStatus(job) {
  if (!job) return "";
  return nothingToDo(job) ? "nothing" : job.status;
}

/**
 * The job the Jobs page shows (DASH-179): the one picked or linked, never
 * another one in its place. A picked job that's gone (deleted) is
 * `removed`, said as such; with none picked, the newest.
 * @returns {{ job: object|null, removed: boolean }}
 */
export function pickShownJob({
  selectedId = null,
  listed = null,
  linked = null,
  linkedGone = false,
  jobs = [],
} = {}) {
  if (listed) return { job: listed, removed: false };
  if (selectedId) {
    if (linked && linked.id === selectedId) {
      return { job: linked, removed: false };
    }
    return { job: null, removed: !!linkedGone };
  }
  return { job: (jobs && jobs[0]) || null, removed: false };
}

export const REMOVED_TEXT = "This job was removed.";

/** The status roles a job's dot and pill use (dash-react status tokens). */
export function statusTone(status) {
  if (status === "done") return "success";
  if (status === "failed") return "error";
  if (status === "needs-you") return "warning";
  if (status === "running" || status === "checking") return "info";
  return null; // queued, stopped, skipped: muted
}

/** 2 → "2nd", 11 → "11th". */
export function ordinalText(n) {
  const v = n % 100;
  const suffix =
    v >= 11 && v <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th";
  return `${n}${suffix}`;
}

/**
 * A queued job's place (DASH-81): "Next in line · after “Spool holder”",
 * "2nd in line · after “Spool holder”, which needs you". "" when it isn't
 * queued.
 */
export function queueText(job) {
  if (!job || job.status !== "queued") return "";
  const q = job.queue || {};
  const place =
    !q.position || q.position === 1
      ? "Next in line"
      : `${ordinalText(q.position)} in line`;
  const w = q.waitingFor;
  if (!w) return place;
  return `${place} · after “${w.title}”${w.status === "needs-you" ? ", which needs you" : ""}`;
}

/** Under a lead's answer: "Queued · 1 ahead" (the running job counts). */
export function aheadText(job) {
  if (!job || job.status !== "queued") return "";
  const n = (job.queue && job.queue.position) || 1;
  return `Queued · ${n} ahead`;
}

/** Who started the job: "Task from slack", "You, in Woodworking Lead". */
export function startedByText(job) {
  const by = (job && job.startedBy) || {};
  const lead = (job && job.leadName) || "its team lead";
  // A team's self-test (DASH-109, DASH-123).
  if (job && job.test) return "Self-test started by you";
  if (by.kind === "task") return `Task from ${by.label || "MCP"}`;
  if (by.kind === "mcp") return `Asked over MCP, in ${lead}`;
  // A chain that starts from one of the team's bots (DASH-70).
  if (by.kind === "schedule") return `${by.label || lead} on its schedule`;
  if (by.kind === "trigger") return `${by.label || lead}, from a trigger`;
  // Run fresh after another bot (DASH-187).
  if (by.kind === "fresh")
    return `${by.label || lead}, run fresh after ${by.by || "a bot"}`;
  if (job && !job.leadId && by.label) return `You ran ${by.label}`;
  return `You, in ${lead}`;
}

/**
 * Why a step started, in a few words. `job`: a self-test's first step was
 * started by the self-test, not asked by you (DASH-123).
 */
export function whyText(why, job = null) {
  const w = why || {};
  if (w.kind === "task")
    return `Got the task${w.label ? ` from ${w.label}` : ""}`;
  if (w.kind === "mcp") return "Asked over MCP";
  if ((w.kind === "you" || w.kind === "manual") && job && job.test) {
    return "Started by the self-test";
  }
  if (w.kind === "you") return "You asked";
  if (w.kind === "asked") return `Asked by ${w.by || "its team lead"}`;
  if (w.kind === "schedule" || w.kind === "catch-up") return "On its schedule";
  if (w.kind === "manual") return "You ran it";
  if (w.kind === "handon") return `Handed on by ${w.by || "a bot"}`;
  // Run fresh after another bot (DASH-187): a new job, not a hand-on.
  if (w.kind === "fresh") return `Run fresh after ${w.by || "a bot"}`;
  return "";
}

/**
 * A job's start line (DASH-123): "Self-test started by you · 7:56 AM ·
 * running 7 min", "Started by you, in Woodworking Lead · Tue 9:41 · 2 h".
 */
export function startLineText(job, now = Date.now()) {
  if (!job) return "";
  const by = startedByText(job);
  const who = /^You, in /.test(by)
    ? `Started by you, in ${by.slice("You, in ".length)}`
    : by;
  const took = tookText(job, now);
  return [
    who,
    whenText(job.createdAt, now),
    // While it runs, the header counts its time (DASH-175): not twice.
    job.status === "running" || job.status === "needs-you" ? "" : took,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "9:41", or "Tue 16:20" before today, or "Nov 3" before this week. */
export function whenText(iso, now = Date.now()) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const d = new Date(t);
  const today = new Date(now);
  const hm = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return hm;
  if (now - t < 6 * 24 * 3600 * 1000) {
    return `${d.toLocaleDateString([], { weekday: "short" })} ${hm}`;
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

/** "1 min", "2 h", "3 days": how long it ran (or has been running). */
export function tookText(job, now = Date.now()) {
  const a = Date.parse((job && job.createdAt) || "");
  const b = job && job.endedAt ? Date.parse(job.endedAt) : now;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return "";
  const s = Math.max(0, Math.round((b - a) / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} days`;
}

/** How many are running and how many need you. */
export function jobCounts(jobs) {
  const out = {
    running: 0,
    queued: 0,
    needsYou: 0,
    failed: 0,
    done: 0,
    all: 0,
  };
  for (const j of jobs || []) {
    out.all += 1;
    if (j.status === "running") out.running += 1;
    else if (j.status === "queued") out.queued += 1;
    else if (j.status === "needs-you") out.needsYou += 1;
    else if (j.status === "failed") out.failed += 1;
    else if (j.status === "done") out.done += 1;
  }
  return out;
}

/** A filter of the Jobs list: all, running, needs-you, failed, done. */
export function filterJobs(jobs, filter) {
  if (!filter || filter === "all") return jobs || [];
  return (jobs || []).filter((j) =>
    filter === "failed"
      ? j.status === "failed" || j.status === "stopped"
      : j.status === filter,
  );
}

/** Jobs grouped by dashboard, in order of their newest job. */
export function groupByDashboard(jobs, dashboards = []) {
  const name = (id) => {
    const d = (dashboards || []).find((w) => String(w.id) === String(id));
    return d ? d.name : id == null ? "On no dashboard" : "A deleted dashboard";
  };
  const groups = [];
  const at = new Map();
  for (const j of jobs || []) {
    const key = j.workspaceId == null ? "" : String(j.workspaceId);
    if (!at.has(key)) {
      at.set(key, groups.length);
      groups.push({
        workspaceId: j.workspaceId,
        name: name(j.workspaceId),
        jobs: [],
      });
    }
    groups[at.get(key)].jobs.push(j);
  }
  return groups;
}

/** Jobs whose title, lead or bots match what's typed. */
/**
 * A job's title (DASH-100): "DASH-93 · Slugs drop accented letters" when it
 * has a work item, else what was asked.
 */
export function jobTitleText(job) {
  const item = job && job.item;
  // A team's self-test (DASH-109) says so first.
  const test = job && job.test ? "Test · " : "";
  const own = String((job && job.title) || "").trim();
  if (!item || !item.id) {
    return `${test}${test ? withoutTest(own) : own}`.replace(/ · $/, "");
  }
  // The ticket's own title once (DASH-175): never "Test" or its key twice.
  const plain = (t) => withoutKey(test ? withoutTest(t) : t, item.id);
  const words = plain(item.title) || plain(own);
  return `${test}${item.id}${words ? ` · ${words}` : ""}`;
}

const escapeRe = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// "Test: Ticket Bot on DASH-137" → "Ticket Bot on DASH-137".
const withoutTest = (t) =>
  String(t || "")
    .replace(/^\s*(self-)?test\s*[:·—–-]\s*/i, "")
    .trim();

// "Ticket Bot on DASH-137" → "Ticket Bot"; "DASH-137: Fix x" → "Fix x".
const withoutKey = (t, key) => {
  if (!key) return String(t || "").trim();
  const k = escapeRe(key);
  return String(t || "")
    .replace(new RegExp(`\\s+(on|for|of|in)\\s+${k}\\b`, "gi"), "")
    .replace(new RegExp(`\\b${k}\\b\\s*[:·—–-]?\\s*`, "gi"), "")
    .replace(/^[\s:·—–-]+|[\s:·—–-]+$/g, "")
    .trim();
};

/** The label of a bot's past runs (DASH-175): "Ticket Bot's earlier runs". */
export function earlierRunsLabel(botName) {
  const name = String(botName || "").trim();
  return name ? `${name}'s earlier runs` : "Its earlier runs";
}

/**
 * A self-test's skipped outward actions (DASH-109), one line each:
 * "Reporter: addOrEditJiraIssueComment on Atlassian MCP {…}".
 */
export function skippedLines(job) {
  return ((job && job.test && job.skippedInTest) || []).map((s) =>
    // A command its test blocked (DASH-115).
    s.command
      ? `${s.botName ? `${s.botName}: ` : ""}\`${s.command}\` (blocked in a test)`
      : `${s.botName ? `${s.botName}: ` : ""}${s.tool} on ${s.server} ${s.args || ""}`.trim(),
  );
}

/** Where a job's files are (DASH-100): "~/DashFactory/DASH-93 on fix/…". */
export function workspaceText(job) {
  const ws = job && job.workspace;
  if (!ws || !ws.dir) return "";
  return ws.branch ? `${ws.dir} on ${ws.branch}` : ws.dir;
}

const namesOf = (v) =>
  Array.isArray(v)
    ? v.filter(Boolean).join(" · ")
    : typeof v === "string"
      ? v.trim()
      : "";

/**
 * The files a step's handoff says it changed, or "". `files` alone can be a
 * plan's, so it counts only with the branch or commit the change is on.
 */
function changedNames(h) {
  if (!h || typeof h !== "object") return "";
  return (
    namesOf(h.files_changed || h.filesChanged || h.changed_files) ||
    (h.branch || h.commit ? namesOf(h.files) : "")
  );
}

/**
 * A step's files: { label, names }. Files its handoff only names (a plan's)
 * say so, not that it changed them.
 */
export function stepFilesView(step) {
  const h = (step && step.handoff) || null;
  const changed = changedNames(h);
  const named = h && typeof h === "object" ? namesOf(h.files) : "";
  return changed || !named
    ? { label: "Files it changed", names: changed }
    : { label: "Files it named", names: named };
}

/**
 * The files a job changed: where its work is, else what the last bot that
 * changed files handed on.
 */
export function jobFilesText(job) {
  const where = workspaceText(job);
  if (where) return where;
  for (const step of [...((job && job.steps) || [])].reverse()) {
    const h = step && step.handoff;
    const names = changedNames(h);
    const branch = h && typeof h.branch === "string" ? h.branch.trim() : "";
    if (names) return branch ? `${names} on ${branch}` : names;
  }
  return "";
}

export function searchJobs(jobs, query) {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  if (!q) return jobs || [];
  return (jobs || []).filter((j) =>
    [
      j.title,
      j.item && j.item.id,
      j.item && j.item.title,
      j.leadName,
      ...(j.steps || []).map((s) => s.botName),
    ]
      .filter(Boolean)
      .some((t) => String(t).toLowerCase().includes(q)),
  );
}

/**
 * A job run again (DASH-165): "Try 2 · try 1 failed at Coder: …", or "".
 * Its steps are this try's; the earlier ones are in job.tries.
 */
export function triesText(job) {
  const n = Number(job && job.try) || 1;
  if (n < 2) return "";
  const list = (job && Array.isArray(job.tries) && job.tries) || [];
  const prev = list[list.length - 1];
  if (!prev) return `Try ${n}`;
  const how =
    prev.status === "failed"
      ? prev.failedAt && prev.failedAt.botName
        ? `failed at ${prev.failedAt.botName}${
            prev.failedAt.summary ? `: ${prev.failedAt.summary}` : ""
          }`
        : "failed"
      : prev.status === "stopped"
        ? "was stopped"
        : prev.status || "ended";
  return `Try ${n} · try ${prev.try || n - 1} ${how}`;
}

/** Can it be run again: it ended without finishing, and we know what was asked. */
export function canRunAgain(job) {
  return (
    !!job &&
    (job.status === "failed" || job.status === "stopped") &&
    !!job.leadId &&
    !!String(job.request || "").trim()
  );
}

/** The step a "Needs you" job waits on, and what turns it on. */
export function waitingStep(job) {
  return (
    ((job && job.steps) || []).find((s) => s.status === "needs-you") || null
  );
}

const approvalOfStep = (step, approvals) =>
  (approvals || []).find(
    (a) =>
      a &&
      a.request &&
      step &&
      ["running", "checking", "needs-you"].includes(step.status) &&
      String(a.request.botId) === String(step.botId),
  ) || null;

/**
 * The step a job waits on you at (DASH-113): one that needs you, or one
 * whose bot waits on a tool approval (its step still runs). null if none.
 */
export function needsYouStep(job, approvals = []) {
  const steps = (job && job.steps) || [];
  return (
    steps.find((s) => s.status === "needs-you") ||
    steps.find((s) => approvalOfStep(s, approvals)) ||
    null
  );
}

/** The header's words for it: "Drafter asks you a question". */
export function needsYouText(step, approvals = []) {
  if (!step) return "";
  const bot = step.botName || "A bot";
  if (approvalOfStep(step, approvals)) return `${bot} asks to use a tool`;
  if (step.waiting === "paused") return `${bot} is paused`;
  if (/^It asks:/.test(String(step.summary || ""))) {
    return `${bot} asks you a question`;
  }
  return `${bot} is waiting for you`;
}

const SECTION_WORDS = {
  commands: "Commands",
  folders: "Folders",
  tools: "Built-in tools",
  providers: "Connections",
  instructions: "Instructions",
};

/** A refusal's settings section, in words: "Commands" (DASH-115). */
export function refusalSectionText(section) {
  return SECTION_WORDS[section] || "settings";
}

/**
 * A job's number in its team (DASH-170): "#42", or "" for a job kept
 * before numbers (it gets one when Dash next loads its jobs).
 */
export function jobNumberText(jobOrNumber) {
  const n =
    jobOrNumber && typeof jobOrNumber === "object"
      ? jobOrNumber.number
      : jobOrNumber;
  return Number.isInteger(n) && n > 0 ? `#${n}` : "";
}

/**
 * Open a job on the Jobs page (DASH-170): anything naming #N links here.
 * `stepId` (DASH-166): the step it scrolls to — the one that needs you.
 */
export function openJob(jobId, stepId = null) {
  if (!jobId || typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("dash:open-page", {
      detail: {
        page: "jobs",
        jobId: String(jobId),
        ...(stepId ? { stepId: String(stepId) } : {}),
      },
    }),
  );
}

/**
 * Open a job on its dashboard's Jobs screen (DASH-339, call 2 A) at that
 * step; a job on no dashboard opens on Settings › Jobs.
 */
export function openJobOnDashboard(jobId, stepId = null, workspaceId = null) {
  if (!jobId || typeof window === "undefined") return;
  if (workspaceId === null || workspaceId === undefined || workspaceId === "") {
    openJob(jobId, stepId);
    return;
  }
  window.dispatchEvent(
    new CustomEvent("dash:open-job", {
      detail: {
        workspaceId: String(workspaceId),
        jobId: String(jobId),
        ...(stepId ? { stepId: String(stepId) } : {}),
      },
    }),
  );
}

const ENDED = ["done", "failed", "stopped"];

/**
 * Every job that waits on you now (DASH-166), one each with the step it
 * waits at: a check waiting for your look (a "You approve" step, such as
 * Triage's plan), a question, a paused bot, or a tool approval its bot
 * asks for. The one definition every "needs you" count is made from —
 * the dashboard's Needs you, the Jobs panel and its toggle, the Jobs tab.
 * @returns {{ job, step, text }[]}
 */
export function jobsNeedingYou(jobs, approvals = []) {
  const out = [];
  for (const job of jobs || []) {
    if (!job || ENDED.includes(job.status)) continue;
    const step = needsYouStep(job, approvals);
    if (step) out.push({ job, step, text: needsYouText(step, approvals) });
  }
  return out;
}

/**
 * Which job a run or a checked run was part of (DASH-170), from a list of
 * jobs (listJobs): its current steps and its earlier tries' `refs`.
 * byRun: `${botId}|${runAt}` → job; byGoal: goalId → job.
 */
export function jobIndex(jobs) {
  const byRun = new Map();
  const byGoal = new Map();
  const add = (job, ref) => {
    if (!ref) return;
    if (ref.goalId && !byGoal.has(ref.goalId)) byGoal.set(ref.goalId, job);
    if (ref.botId && ref.runAt) {
      const k = `${ref.botId}|${ref.runAt}`;
      if (!byRun.has(k)) byRun.set(k, job);
    }
  };
  for (const job of jobs || []) {
    if (!job) continue;
    for (const st of job.steps || []) add(job, st);
    for (const t of job.tries || []) {
      for (const r of t.refs || []) add(job, r);
    }
  }
  return {
    ofRun: (botId, runAt) =>
      (botId && runAt && byRun.get(`${botId}|${runAt}`)) || null,
    ofGoal: (goalId) => (goalId && byGoal.get(goalId)) || null,
  };
}

/**
 * The open job a bot is working in now (DASH-170): its step running,
 * being checked or waiting on you. For a tool approval it asks for.
 */
export function openJobOfBot(jobs, botId) {
  if (botId == null) return null;
  return (
    (jobs || []).find(
      (j) =>
        j &&
        !["done", "failed", "stopped"].includes(j.status) &&
        (j.steps || []).some(
          (s) =>
            String(s.botId) === String(botId) &&
            ["running", "checking", "needs-you"].includes(s.status),
        ),
    ) || null
  );
}

/** The job a Start set going: the newest one made since `since` (ms). */
export function startedJob(jobs, since) {
  if (!since) return null;
  return (
    (jobs || []).find((j) => {
      const at = Date.parse(j.createdAt || j.startedAt || "");
      return Number.isFinite(at) && at >= since - 1000;
    }) || null
  );
}

/**
 * Where a dash:open-job event points on its dashboard's Jobs screen:
 * { workspaceId, goalId, jobId (DASH-170: the job by its number), stepId
 * (DASH-339: the step that needs you) }.
 */
export function jobFocusOf(d) {
  const s = (v) => (v ? String(v) : null);
  return {
    workspaceId: String(d.workspaceId),
    goalId: s(d.goalId),
    jobId: s(d.jobId),
    stepId: s(d.stepId),
  };
}
