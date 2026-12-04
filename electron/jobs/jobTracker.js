/**
 * jobTracker.js — a job is one chain of work that goes through a team lead
 * (DASH-28, DASH-31): the lead's run, the bots it asks, their checks, and
 * every hand-on they set off, until none is still going.
 *
 *   job:  { id, number, workspaceId, leadId, leadName, title, startedBy,
 *           conversationId, status, steps, createdAt, updatedAt, endedAt,
 *           picks?, item?, workspace? }
 *   number (DASH-170): the job's short number in its team, "#42" — given
 *   when it's made, counting up, never reused (jobStore.nextNumber). A run
 *   again keeps it. Jobs list in the order they started, newest first, and
 *   nothing that happens in a job moves it.
 *   item (DASH-100): { id, title?, url?, source? } what the job is about;
 *   workspace: { dir, branch? } where its files are (jobContext.js).
 *   repoCopies (DASH-204): [{ key, state, text, at }] the team's repo
 *   copies brought up to date before this try's first bot (repoCopies.js).
 *   step: { id, botId, botName, status, why, runAt, startedAt, endedAt,
 *           summary, goalId, conversationId, handoff? }
 *   A finished step's summary is its answer's prose (Markdown) and its
 *   handoff the JSON object the answer ended with (stepAnswer.js).
 *
 * Run again (DASH-165): a failed or stopped job runs again from its first
 * bot as its next try, in the same job. Its steps so far move to `tries`
 * ({ try, status, endedAt, failedAt?, steps }, the last MAX_TRIES), `try`
 * counts up, and the job's status is its current try's: a try that ends
 * with every step done is done, whatever the one before did.
 * Each bot of a try run again is re-checked first (DASH-185, reuseStep.js):
 * a reused step has `reused` ({ fromTry, checks, … }), a bot that ran for
 * real `rerunWhy`, and the job `realFrom` ({ stepId, botName, reason }),
 * the first bot of this try that ran for real. `startOver`: every bot of
 * this try runs for real.
 *
 * Step statuses: queued (a hand-on about to start), running, checking (its
 * checks are trying the work), needs-you (waiting on the user: a paused
 * bot, checks that need a look), done, failed, stopped, skipped.
 *
 * One job at a time per team (DASH-81): a job made while its team has one
 * going waits as `queued` (job status), in order, and starts when the one
 * before it ends. A queued job has no steps yet.
 *
 * A job is running while any step is queued, running or checking — and for
 * a moment after the last one ends, because hand-ons start a tick after the
 * bot that sets them off (botController defers bot→bot dispatch). Then it
 * is done, failed or stopped, from its steps. Needs-you wins over running,
 * so a job stuck on the user says so.
 *
 * Pure apart from the injected store, clock and timers.
 */
"use strict";

const { cleanItem, cleanWorkspace, mergeItem } = require("./jobContext");
const { refusalsOf } = require("../bots/refusals");
const { stepAnswer } = require("./stepAnswer");
const { ledgerHandoffOf, givenOf } = require("./jobLedger");

const SETTLE_MS = 2000;
const MAX_STEPS = 100;
const MAX_TITLE = 200;
const MAX_SUMMARY = 600;
// Why a step had nothing to do (DASH-179).
const MAX_REASON = 300;
// What was asked, kept so the job can be run again.
const MAX_REQUEST = 4000;
// Earlier tries kept on a job run again (DASH-165).
const MAX_TRIES = 5;

// A team's queue (DASH-81): most jobs that may wait, and how long a job let
// out of the queue may go without a step before it's stopped (nothing ran it,
// so it never holds the team up).
const MAX_QUEUED = 20;
const PICKUP_MS = 60000;

const ACTIVE = new Set(["queued", "running", "checking"]);
const WAITING = new Set(["queued", "needs-you"]);
const FINAL = new Set(["done", "failed", "stopped"]);

const clip = (s, n) => {
  const t = String(s == null ? "" : s)
    .replace(/\s+/g, " ")
    .trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** A job's status from its steps (settling: a step just ended). */
function jobStatus(steps, settling = false) {
  const list = steps || [];
  // Just made: its lead's run is about to start.
  if (!list.length) return "running";
  if (list.some((s) => s.status === "needs-you")) return "needs-you";
  if (settling || list.some((s) => ACTIVE.has(s.status))) return "running";
  if (list.some((s) => s.status === "failed")) return "failed";
  if (list.some((s) => s.status === "stopped")) return "stopped";
  // Nothing ran at all (its lead was busy): stopped, not done.
  if (list.every((s) => s.status === "skipped")) return "stopped";
  return "done";
}

/**
 * A done job that ended "nothing to do" (DASH-179): its last bot that ran
 * found nothing to do (a handoff's "none", or a check that passed with
 * nothing to hand on). { botName, reason } or null. Its status stays
 * "done"; Dash says it as "Nothing to do", neutral, with the reason.
 */
function nothingToDo(job) {
  if (!job || job.status !== "done") return null;
  const ran = (job.steps || []).filter((s) => s && s.status !== "skipped");
  const last = ran[ran.length - 1];
  if (!last || last.status !== "done" || !last.nothing) return null;
  return {
    botName: last.botName || "",
    reason: String(last.nothing.reason || ""),
  };
}

/** Newest started first; a team's numbers break a tie (DASH-170). */
function byStart(a, b) {
  return (
    String(b.createdAt || "").localeCompare(String(a.createdAt || "")) ||
    (Number(b.number) || 0) - (Number(a.number) || 0) ||
    String(b.id).localeCompare(String(a.id))
  );
}

/** A finished run's status, as a step's. */
function stepStatusOf(record) {
  const s = record && record.status;
  if (s === "completed") return "done";
  if (s === "failed" || s === "error") return "failed";
  if (s === "skipped") return "skipped";
  return "stopped";
}

/**
 * The refusal that failed a run (DASH-115), cleaned for the job: { kind,
 * what, why, fix, section, message } or null. A self-test's own block
 * never fails one.
 */
function refusalOf(record) {
  const list = refusalsOf(record);
  const r = list.find((x) => x && !x.test && x.what);
  if (!r) return null;
  const str = (v, n) => clip(typeof v === "string" ? v : "", n);
  return {
    kind: r.kind === "command" ? "command" : "tool",
    what: str(r.what, 300),
    why: str(r.why, 300),
    fix: str(r.fix, 300),
    section: str(r.section, 20),
    message: str(r.message, MAX_SUMMARY),
  };
}

/**
 * The setup problems a Setup check step failed on (DASH-122), cleaned for
 * the job: [{ kind, bot?, botId?, setting?, provider?, message }], or null.
 */
function problemsOf(record) {
  const list = record && Array.isArray(record.problems) ? record.problems : [];
  const str = (v, n) => clip(typeof v === "string" ? v : "", n);
  const out = list
    .filter((p) => p && typeof p.message === "string" && p.message)
    .slice(0, 10)
    .map((p) => {
      const o = {
        kind: str(p.kind, 20) || "setup",
        message: str(p.message, 400),
      };
      // An AI login names the bots that run on it (`bots`).
      const bot =
        typeof p.bot === "string" && p.bot
          ? p.bot
          : Array.isArray(p.bots)
            ? p.bots.filter((b) => typeof b === "string").join(", ")
            : "";
      if (bot) o.bot = str(bot, 120);
      for (const k of ["botId", "setting", "provider"]) {
        if (typeof p[k] === "string" && p[k]) o[k] = str(p[k], 120);
      }
      return o;
    });
  return out.length ? out : null;
}

/** What a run's record says, short. */
function summaryOf(record) {
  if (!record) return "";
  if (record.status === "failed" || record.status === "error") {
    return clip(record.error || "It failed.", MAX_SUMMARY);
  }
  if (record.status === "skipped") {
    return clip(
      record.reason || record.skipped || "It didn't run.",
      MAX_SUMMARY,
    );
  }
  // An answer keeps its Markdown, without the handoff (DASH-123).
  return stepAnswer(record.output || "").summary;
}

/** The handoff a finished run's answer ends with (DASH-123), or null. */
function handoffOf(record) {
  if (!record || record.status !== "completed") return null;
  return stepAnswer(record.output || "").handoff;
}

/** A reused step's record (DASH-185), kept small. */
function cleanReused(r) {
  const out = { fromTry: Math.max(1, Math.floor(Number(r.fromTry)) || 1) };
  if (r.noChecks) out.noChecks = true;
  out.checks = (Array.isArray(r.checks) ? r.checks : [])
    .slice(0, 12)
    .filter((c) => c && typeof c === "object")
    .map((c) => ({
      name: clip(c.name, 80),
      pass: c.pass === true,
      ...(c.reason ? { reason: clip(c.reason, MAX_REASON) } : {}),
    }));
  for (const k of ["approvals", "reviewers"]) {
    if (Array.isArray(r[k]) && r[k].length) {
      out[k] = r[k].slice(0, 10).map((n) => clip(n, 80));
    }
  }
  return out;
}

/**
 * @param {{
 *   store: ReturnType<import("./jobStore").createJobStore>,
 *   now?: () => number,
 *   random?: () => number,
 *   onChange?: (job: object) => void,
 *   setTimer?: Function, clearTimer?: Function, settleMs?: number,
 * }} deps
 */
function createJobTracker({
  store,
  now = Date.now,
  random = Math.random,
  onChange = () => {},
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  settleMs = SETTLE_MS,
  pickupMs = PICKUP_MS,
  // A job deleted (DASH-179): its step logs go with it.
  onRemove = () => {},
}) {
  const iso = () => new Date(now()).toISOString();
  const newId = (prefix) =>
    `${prefix}_${now().toString(36)}${Math.floor(random() * 36 ** 6)
      .toString(36)
      .padStart(6, "0")}`;
  const settling = new Map(); // jobId → timer
  const waiters = new Map(); // jobId → [resolve]
  const starters = new Map(); // jobId → [resolve(started)] (DASH-81)
  // goalId → jobId: a step's checks, found without reading every job ever
  // kept (jobs are never pruned on their own).
  let byGoal = null;
  const goalIndex = () => {
    if (!byGoal) {
      byGoal = new Map();
      for (const j of store.list()) {
        for (const st of j.steps || []) {
          if (st.goalId) byGoal.set(st.goalId, j.id);
        }
      }
    }
    return byGoal;
  };

  function commit(job) {
    job.status = job.queued
      ? "queued"
      : jobStatus(job.steps, settling.has(job.id));
    job.updatedAt = iso();
    if (FINAL.has(job.status)) job.endedAt = job.endedAt || job.updatedAt;
    else job.endedAt = null;
    try {
      store.save(job);
    } catch (_e) {
      // Kept in memory; written on its next change.
    }
    try {
      onChange(job);
    } catch (_e) {
      // A listener never stops the job.
    }
    if (FINAL.has(job.status)) {
      const list = waiters.get(job.id) || [];
      waiters.delete(job.id);
      for (const resolve of list) resolve(job);
      // Its team's next job may start (DASH-81), once this one is written.
      if (job.workspaceId != null) {
        const ws = job.workspaceId;
        setTimer(() => startNext(ws), 0);
      }
    }
    return job;
  }

  // ---- A team's queue (DASH-81) -------------------------------------------

  const sameTeam = (job, ws) =>
    ws != null &&
    job.workspaceId != null &&
    String(job.workspaceId) === String(ws);

  /** The team's job that's going (not queued, not ended), or null. */
  function activeFor(workspaceId) {
    return (
      store
        .list()
        .find(
          (j) => sameTeam(j, workspaceId) && !j.queued && !FINAL.has(j.status),
        ) || null
    );
  }

  /** The team's queued jobs, first in line first. */
  function queuedFor(workspaceId) {
    return store
      .list()
      .filter((j) => sameTeam(j, workspaceId) && j.queued)
      .sort(
        (a, b) =>
          String(a.queuedAt || a.createdAt).localeCompare(
            String(b.queuedAt || b.createdAt),
          ) || String(a.id).localeCompare(String(b.id)),
      );
  }

  /**
   * Where a queued job is: { position (1 = next), waitingFor: { id, title,
   * status } | null }, or null when it isn't queued.
   */
  function queueInfo(jobId) {
    const job = jobOf(jobId);
    if (!job || !job.queued) return null;
    const line = queuedFor(job.workspaceId);
    const active = activeFor(job.workspaceId);
    return {
      position: line.findIndex((j) => j.id === job.id) + 1,
      waitingFor: active
        ? {
            id: active.id,
            ...(active.number ? { number: active.number } : {}),
            title: active.title,
            status: active.status,
          }
        : null,
    };
  }

  /** Is the team's queue full? */
  function queueFull(workspaceId) {
    return queuedFor(workspaceId).length >= MAX_QUEUED;
  }

  /** Look again in a while (a job still preparing, DASH-204). */
  function later(fn) {
    const t = setTimer(fn, pickupMs);
    if (t && typeof t.unref === "function") t.unref();
  }

  function resolveStart(jobId, started) {
    const list = starters.get(jobId) || [];
    starters.delete(jobId);
    for (const resolve of list) resolve(started);
  }

  /**
   * Let the team's next queued job start, when nothing of the team's is
   * going. Its starter hears (waitForStart). One that nothing picks up
   * within a minute is stopped, so it never holds the team up.
   */
  function startNext(workspaceId) {
    if (activeFor(workspaceId)) return null;
    const next = queuedFor(workspaceId)[0];
    if (!next) return null;
    return releaseQueued(next.id);
  }

  /** Let a queued job start now, its turn or not (the team's queue is off). */
  function releaseQueued(jobId) {
    const next = jobOf(jobId);
    if (!next || !next.queued) return null;
    next.queued = false;
    next.startedAt = iso();
    commit(next);
    const pickup = setTimer(function check() {
      const job = store.get(next.id);
      if (!job || job.queued || FINAL.has(job.status) || job.steps.length) {
        return;
      }
      // Its repo copies are being updated (DASH-204): its bot starts after.
      if (preparing(job)) return later(check);
      const st = addStep(job, {
        botId: job.leadId,
        botName: job.leadName,
        status: "stopped",
        why: job.startedBy,
        summary: "Its turn came, but nothing started it.",
      });
      if (st) st.endedAt = iso();
      commit(job);
    }, pickupMs);
    // Never keeps Dash (or a test) running on its own.
    if (pickup && typeof pickup.unref === "function") pickup.unref();
    resolveStart(next.id, true);
    return next;
  }

  /**
   * Resolves true when the job may start (now, or when its turn comes), or
   * false when it was taken out of the queue (or is gone) before then.
   */
  function waitForStart(jobId) {
    const job = jobOf(jobId);
    if (!job) return Promise.resolve(false);
    if (!job.queued) return Promise.resolve(!FINAL.has(job.status));
    return new Promise((resolve) => {
      const list = starters.get(job.id) || [];
      list.push(resolve);
      starters.set(job.id, list);
    });
  }

  function settle(job) {
    const t = settling.get(job.id);
    if (t) clearTimer(t);
    settling.set(
      job.id,
      setTimer(() => {
        settling.delete(job.id);
        const current = store.get(job.id);
        if (current) commit(current);
      }, settleMs),
    );
  }

  function unsettle(jobId) {
    const t = settling.get(jobId);
    if (t) clearTimer(t);
    settling.delete(jobId);
  }

  const jobOf = (jobId) => (jobId ? store.get(jobId) : null);

  /** Start a job for a lead's run. */
  function startJob({
    workspaceId = null,
    leadId = null,
    leadName = "",
    title = "",
    request = "",
    startedBy = { kind: "you" },
    conversationId = null,
    // Its team has a job going (one at a time, DASH-81): it waits its turn.
    queued = false,
    // What the job is about, when the task says (DASH-100).
    item = null,
    // A team's self-test (DASH-109): outward actions off.
    test = false,
  } = {}) {
    const at = iso();
    const named = cleanItem(item);
    const ws = workspaceId == null ? null : String(workspaceId);
    const number =
      typeof store.nextNumber === "function" ? store.nextNumber(ws) : null;
    const job = {
      id: newId("job"),
      ...(number ? { number } : {}),
      workspaceId: ws,
      leadId: leadId || null,
      leadName: leadName || "",
      title: clip(title, MAX_TITLE) || "A job",
      request: String(request || title || "").slice(0, MAX_REQUEST),
      startedBy: { kind: "you", ...startedBy },
      conversationId: conversationId || null,
      status: "running",
      steps: [],
      createdAt: at,
      updatedAt: at,
      endedAt: null,
      ...(queued ? { queued: true, queuedAt: at } : {}),
      ...(named ? { item: named } : {}),
      ...(test ? { test: true, skippedInTest: [] } : {}),
    };
    return commit(job);
  }

  /** A test job (DASH-109): what an outward tool would have done. */
  function noteSkipped(jobId, note) {
    const job = jobOf(jobId);
    if (!job || !job.test) return null;
    job.skippedInTest = [
      ...(job.skippedInTest || []),
      { ...note, at: iso() },
    ].slice(-50);
    commit(job);
    return job.skippedInTest.length;
  }

  /**
   * A trigger action that fired after one of the job's bots (DASH-187):
   * `{ key, action, botId, botName, fromBotId, fromName, event, text,
   * skipped?, summary? }`, kept on the job (the last 50) so its page says
   * which fired, and so each fires once per job (hasAction).
   */
  function noteAction(jobId, entry) {
    const job = jobOf(jobId);
    if (!job || !entry) return null;
    job.actions = [...(job.actions || []), { ...entry, at: iso() }].slice(-50);
    commit(job);
    return job.actions.length;
  }

  /**
   * A repo copy brought up to date before the job's first bot (DASH-204,
   * repoCopies.js): `{ key, state: "running"|"done"|"failed", text }`, one
   * per repo (a later note for the same key replaces it), on this try.
   */
  function noteRepoCopy(jobId, entry) {
    const job = jobOf(jobId);
    if (!job || !entry || typeof entry.key !== "string") return null;
    const list = (job.repoCopies || []).filter((r) => r.key !== entry.key);
    const row = {
      key: entry.key.slice(0, 64),
      state: ["running", "done", "failed"].includes(entry.state)
        ? entry.state
        : "failed",
      text: clip(entry.text, MAX_SUMMARY),
      at: iso(),
    };
    const at = (job.repoCopies || []).findIndex((r) => r.key === entry.key);
    if (at >= 0) list.splice(at, 0, row);
    else list.push(row);
    job.repoCopies = list.slice(0, 30);
    commit(job);
    return row;
  }

  /** Are the job's repo copies still being brought up to date? */
  const preparing = (job) =>
    !!(
      job &&
      Array.isArray(job.repoCopies) &&
      job.repoCopies.some((r) => r && r.state === "running")
    );

  /** Has the trigger action `key` fired in this job already? */
  function hasAction(jobId, key) {
    const job = jobOf(jobId);
    return !!(
      job &&
      Array.isArray(job.actions) &&
      job.actions.some((a) => a && a.key === key)
    );
  }

  function isTest(jobId) {
    const job = jobOf(jobId);
    return !!(job && job.test);
  }

  function addStep(job, step) {
    if (job.steps.length >= MAX_STEPS) return null;
    const s = {
      id: newId("step"),
      botId: step.botId,
      botName: step.botName || step.botId,
      status: step.status,
      why: step.why || null,
      runAt: step.runAt || null,
      startedAt: step.status === "running" ? iso() : null,
      endedAt: null,
      summary: step.summary ? clip(step.summary, MAX_SUMMARY) : "",
      goalId: step.goalId || null,
      conversationId: step.conversationId || null,
    };
    job.steps.push(s);
    return s;
  }

  /**
   * A bot's run in the job starts. A hand-on that was waiting for it (queued,
   * or for the user to turn the bot on) becomes this run.
   */
  function startStep(jobId, { botId, botName, runAt, why, conversationId }) {
    const job = jobOf(jobId);
    if (!job) return null;
    unsettle(job.id);
    let step = job.steps.find(
      (s) => s.botId === botId && WAITING.has(s.status),
    );
    if (step) {
      step.status = "running";
      step.waiting = null;
      step.runAt = runAt || null;
      step.startedAt = iso();
      step.summary = "";
      delete step.handoff;
      delete step.ledger;
      if (conversationId) step.conversationId = conversationId;
    } else {
      step = addStep(job, {
        botId,
        botName,
        status: "running",
        why,
        runAt,
        conversationId,
      });
    }
    commit(job);
    return step;
  }

  /** A hand-on that can't start yet: waiting on the user (a paused bot). */
  function waitStep(jobId, { botId, botName, why, summary, waiting = null }) {
    const job = jobOf(jobId);
    if (!job) return null;
    unsettle(job.id);
    const step =
      job.steps.find((s) => s.botId === botId && WAITING.has(s.status)) ||
      addStep(job, { botId, botName, status: "needs-you", why });
    if (!step) return null;
    step.status = "needs-you";
    step.summary = clip(summary || "", MAX_SUMMARY);
    // What it waits on: "paused" (Turn on) or "budget".
    step.waiting = waiting || null;
    commit(job);
    return step;
  }

  /**
   * A hand-on waiting for its bot to finish another run (DASH-73). Queued
   * counts as going, so the job stays open; startStep turns it into the run.
   */
  function queueStep(jobId, { botId, botName, why, summary }) {
    const job = jobOf(jobId);
    if (!job) return null;
    unsettle(job.id);
    const step = addStep(job, {
      botId,
      botName,
      status: "queued",
      why,
      summary,
    });
    if (step) step.waiting = "busy";
    commit(job);
    return step;
  }

  /** A hand-on that won't start: what it was handed can't be read (DASH-229). */
  function blockStep(jobId, { botId, botName, why, reason }) {
    const job = jobOf(jobId);
    if (!job) return null;
    const step = addStep(job, {
      botId,
      botName,
      status: "failed",
      why,
      summary: clip(reason, MAX_SUMMARY),
    });
    if (!step) return null;
    step.endedAt = iso();
    step.blocked = { reason: clip(reason, MAX_SUMMARY) };
    settle(job);
    commit(job);
    return step;
  }

  /** What a step's bot was given when it ran (DASH-229), for the job page. */
  function noteGiven(jobId, stepId, given) {
    const job = jobOf(jobId);
    const step = job && job.steps.find((s) => s.id === stepId);
    const out = givenOf(given);
    if (!step || !out) return null;
    step.given = out;
    commit(job);
    return step;
  }

  /** A hand-on that won't run (its bot drops events while paused). */
  function skipStep(jobId, { botId, botName, why, summary }) {
    const job = jobOf(jobId);
    if (!job) return null;
    const step = addStep(job, {
      botId,
      botName,
      status: "skipped",
      why,
      summary,
    });
    if (step) step.endedAt = iso();
    settle(job);
    commit(job);
    return step;
  }

  const stepOfRun = (job, botId, runAt) =>
    job.steps.find((s) => s.botId === botId && s.runAt && s.runAt === runAt) ||
    // The run's start time is only known once it has begun; the newest
    // running step of that bot is this run.
    [...job.steps]
      .reverse()
      .find((s) => s.botId === botId && s.status === "running");

  /**
   * A bot's run in the job ended. `checking` + goalId: its checks are trying
   * the work (bot-checks), so the step goes on until they pass.
   */
  function endStep(jobId, { botId, runAt, record, checking = null }) {
    const job = jobOf(jobId);
    if (!job) return null;
    const step = stepOfRun(job, botId, runAt);
    if (!step) return null;
    if (record && record.startedAt) step.runAt = record.startedAt;
    if (checking && checking.goalId) {
      step.status = "checking";
      step.goalId = checking.goalId;
      goalIndex().set(checking.goalId, job.id);
      step.summary = summaryOf(record);
    } else {
      step.status = stepStatusOf(record);
      step.summary = summaryOf(record);
      step.endedAt = iso();
    }
    // Its earlier try's work, reused (DASH-185): where from, and the
    // checks that passed it again.
    if (record && record.reused && typeof record.reused === "object") {
      step.reused = cleanReused(record.reused);
    } else delete step.reused;
    // Its handoff, apart from its prose (DASH-123): the step's card.
    const handoff = handoffOf(record);
    if (handoff) step.handoff = handoff;
    else delete step.handoff;
    // Its whole handoff, and whether it could be read, for the job's
    // ledger (DASH-229): every later bot reads it, and the next one only
    // starts on a handoff that could be read.
    const ledger = ledgerHandoffOf(record);
    if (ledger) step.ledger = ledger;
    else delete step.ledger;
    // What its setup refused (DASH-115): the failed step's Blocked card.
    const refusal = refusalOf(record);
    if (refusal && step.status === "failed") step.refusal = refusal;
    else delete step.refusal;
    // The setup problems a Setup check failed on (DASH-122).
    const problems = problemsOf(record);
    if (problems && step.status === "failed") step.problems = problems;
    else delete step.problems;
    delete step.failed;
    // Its setup found nothing to do (DASH-221): "Nothing to do", and why.
    if (
      record &&
      typeof record.nothing === "string" &&
      step.status === "done"
    ) {
      step.nothing = { reason: clip(record.nothing, MAX_SUMMARY) };
    }
    settle(job);
    commit(job);
    return step;
  }

  /**
   * The checks on a step's work moved on (checkJobs' state for its goal).
   * "failed": they failed it out (DASH-122) — `summary` is why, kept as the
   * step's `failed` (its prose stays its answer).
   */
  /**
   * `nothing` (DASH-179): the step passed with nothing to do, and why ("DASH-145
   * is already Done"); kept as step.nothing = { reason }.
   */
  function checksMoved(goalId, state, summary = null, { nothing } = {}) {
    if (!goalId) return null;
    const job = jobOf(goalIndex().get(goalId));
    const step = job && job.steps.find((s) => s.goalId === goalId);
    if (!step) return null;
    const next =
      state === "passed"
        ? "done"
        : state === "needs-you" || state === "waiting"
          ? "needs-you"
          : state === "stopped" || state === "gone"
            ? "stopped"
            : state === "failed"
              ? "failed"
              : "checking";
    if (next === "failed" && summary) step.failed = clip(summary, MAX_SUMMARY);
    if (step.status === next) {
      if (next === "failed" && summary) commit(job);
      return step;
    }
    // Passed is final: a mark that lands after it (the reviewer's run ends
    // a moment after its verdict passed the work) never reopens the step.
    if (step.status === "done") return step;
    // Nor does a reviewer's run ending after its verdict sent the work to
    // you (its "ask", or a "you" step after it: DASH-206): it still waits.
    if (state === "review" && step.status === "needs-you") return step;
    step.status = next;
    // Passed: what its checks said is kept apart (DASH-178): the step's
    // summary stays its bot's answer, so a check's words ("Exists (exit
    // 0)…") never become what the bot did.
    if (summary && next === "done")
      step.checksSaid = clip(summary, MAX_SUMMARY);
    else if (summary && next !== "failed")
      step.summary = clip(summary, MAX_SUMMARY);
    if (next === "done" && typeof nothing === "string") {
      step.nothing = { reason: clip(nothing, MAX_REASON) };
    }
    if (FINAL.has(next)) step.endedAt = iso();
    if (!ACTIVE.has(next)) settle(job);
    else unsettle(job.id);
    commit(job);
    return step;
  }

  /**
   * Run a finished job again (DASH-165): its steps so far become its
   * earlier try, and it opens again with none, as its next try; its first
   * bot's run starts it. Its work item and picks stay (the same work), and
   * so does what its first bot was asked (`firstAsk`, kept the first time).
   * Its workspace doesn't: it goes with the earlier try, and the new try's
   * bots name it again when they rebuild it. A kept one, removed after the
   * failure, failed every folder check of the bots before the one that
   * rebuilds it ("the job's workspace isn't there"). `note`: the user's, for every bot of the new try
   * (`rerunNote`). Only a failed or stopped job.
   * @returns {object|null} the job, or null
   */
  function restartJob(
    jobId,
    { firstAsk = "", note = "", startOver = false } = {},
  ) {
    const job = jobOf(jobId);
    if (!job || !(job.status === "failed" || job.status === "stopped")) {
      return null;
    }
    const steps = job.steps || [];
    const failed = steps.find((st) => st && st.status === "failed") || null;
    const earlier = {
      try: job.try || 1,
      status: job.status,
      endedAt: job.endedAt || iso(),
      ...(failed
        ? {
            failedAt: {
              botName: failed.botName || "",
              summary: clip(failed.failed || failed.summary || "", 300),
            },
          }
        : {}),
      steps,
      ...(job.workspace ? { workspace: { ...job.workspace } } : {}),
      ...(job.test ? { skippedInTest: job.skippedInTest || [] } : {}),
    };
    delete job.workspace;
    job.tries = [...(job.tries || []), earlier].slice(-MAX_TRIES);
    job.try = (job.try || 1) + 1;
    job.steps = [];
    job.restartedAt = iso();
    if (!job.firstAsk && firstAsk) {
      job.firstAsk = String(firstAsk).slice(0, MAX_REQUEST);
    }
    if (job.test) job.skippedInTest = [];
    // Its repo copies are updated again for this try (DASH-204).
    delete job.repoCopies;
    // Run again re-checks each bot's passed work and reuses it (DASH-185);
    // Start over runs every bot for real. Which bot real work restarted
    // at is this try's.
    if (startOver) job.startOver = true;
    else delete job.startOver;
    delete job.realFrom;
    // The user's note with "Run again": every bot of this try gets it.
    const said = clip(note, 2000);
    if (said) job.rerunNote = said;
    else delete job.rerunNote;
    // Its old steps' checks belong to the earlier try now.
    for (const st of steps) {
      if (st && st.goalId && byGoal) byGoal.delete(st.goalId);
    }
    unsettle(job.id);
    commit(job);
    // Its first bot's run takes it up; one that never starts can't leave
    // the job open (and its team waiting) for good.
    const n = job.try;
    const pickup = setTimer(function check() {
      const now = store.get(job.id);
      if (!now || now.try !== n || FINAL.has(now.status) || now.steps.length) {
        return;
      }
      if (preparing(now)) return later(check);
      const st = addStep(now, {
        botId: (steps[0] && steps[0].botId) || now.leadId,
        botName: (steps[0] && steps[0].botName) || now.leadName,
        status: "stopped",
        why: now.startedBy,
        summary: "It was run again, but its first bot didn't start.",
      });
      if (st) st.endedAt = iso();
      commit(now);
    }, pickupMs);
    if (pickup && typeof pickup.unref === "function") pickup.unref();
    return job;
  }

  /**
   * A bot of a job run again runs for real (DASH-185): why (its re-check
   * failed, or its earlier work couldn't be reused), on its step; the
   * first one is where this try's real work restarted (job.realFrom).
   */
  function ranForReal(jobId, stepId, reason = "") {
    const job = jobOf(jobId);
    if (!job || !(job.try > 1)) return null;
    const step = job.steps.find((s) => s.id === stepId);
    if (!step) return null;
    const why = clip(reason, MAX_REASON);
    if (why) step.rerunWhy = why;
    if (!job.realFrom) {
      job.realFrom = {
        stepId: step.id,
        botName: step.botName || "",
        ...(why ? { reason: why } : {}),
      };
    }
    commit(job);
    return step;
  }

  /** The commit a step's work was at when it passed (DASH-185). */
  function setStepHead(jobId, stepId, head) {
    const job = jobOf(jobId);
    const step = job && job.steps.find((s) => s.id === stepId);
    if (!step || typeof head !== "string" || !/^[0-9a-f]{7,64}$/i.test(head))
      return null;
    if (step.head === head) return step;
    step.head = head;
    commit(job);
    return step;
  }

  /**
   * A check on a step ended (DASH-143): its newest result, kept on the step
   * (one per check, the last 30) so the bots after it and the job's always
   * steps can say what passed from Dash's record instead of guessing.
   */
  function noteCheck(
    jobId,
    stepId,
    { checkId, name, pass, reason, skipped } = {},
  ) {
    const job = jobOf(jobId);
    const step = job && job.steps.find((s) => s.id === stepId);
    if (!step || !checkId) return null;
    const entry = {
      checkId: String(checkId),
      name: String(name || checkId).slice(0, 200),
      pass: pass === true,
      ...(skipped ? { skipped: true } : {}),
      reason: String(reason || "").slice(0, 300),
    };
    step.checks = [
      ...(step.checks || []).filter((c) => c.checkId !== entry.checkId),
      entry,
    ].slice(-30);
    commit(job);
    return entry;
  }

  /** The job a goal's work belongs to (a check retry joins it). */
  function jobForGoal(goalId) {
    if (!goalId) return null;
    return goalIndex().get(goalId) || null;
  }

  /**
   * The handoff a goal's bot was handed (DASH-160): the last step before
   * the goal's, of another bot, that ended with one — e.g. the Planner's
   * for the Coder's checks. { from, handoff } or null.
   */
  function handedTo(goalId) {
    const job = jobOf(jobForGoal(goalId));
    if (!job) return null;
    const steps = job.steps || [];
    const at = steps.findIndex((st) => st.goalId === goalId);
    if (at < 0) return null;
    const me = steps[at];
    for (let i = at - 1; i >= 0; i--) {
      const st = steps[i];
      if (!st || st.botId === me.botId) continue;
      if (st.handoff && typeof st.handoff === "object") {
        return { from: st.botName || null, handoff: { ...st.handoff } };
      }
    }
    return null;
  }

  /** Still going (or waiting on the user): a hand-on may join it. */
  function isOpen(jobId) {
    const job = jobOf(jobId);
    return !!job && !FINAL.has(job.status);
  }

  /**
   * Hand-ons still waiting for a bot that won't take them: its queued
   * events ran (a newer one replaced theirs) or it was deleted. They're
   * skipped, said why, so their jobs can end.
   */
  function releaseWaiting(botId, summary) {
    for (const job of store.list()) {
      if (FINAL.has(job.status)) continue;
      const waiting = job.steps.filter(
        (st) => st.botId === botId && WAITING.has(st.status),
      );
      if (!waiting.length) continue;
      for (const st of waiting) {
        st.status = "skipped";
        st.summary = clip(summary, MAX_SUMMARY);
        st.endedAt = iso();
      }
      settle(job);
      commit(job);
    }
  }

  /** Stop job: its waiting hand-ons won't start. */
  function stopWaiting(jobId) {
    const job = jobOf(jobId);
    if (!job) return null;
    // Still in its team's queue: it never starts (DASH-81).
    if (job.queued) {
      job.queued = false;
      const st = addStep(job, {
        botId: job.leadId,
        botName: job.leadName,
        status: "stopped",
        why: job.startedBy,
        summary: "Taken out of the queue before it started.",
      });
      if (st) st.endedAt = iso();
      resolveStart(job.id, false);
      return commit(job);
    }
    for (const st of job.steps) {
      if (WAITING.has(st.status)) {
        st.status = "stopped";
        st.summary = "Stopped before it started.";
        st.endedAt = iso();
      }
    }
    settle(job);
    return commit(job);
  }

  /** Resolves with the job once it has finished (done, failed or stopped). */
  function waitForEnd(jobId) {
    const job = jobOf(jobId);
    if (!job) return Promise.resolve(null);
    if (FINAL.has(job.status) && !settling.has(job.id)) {
      return Promise.resolve(job);
    }
    return new Promise((resolve) => {
      const list = waiters.get(job.id) || [];
      list.push(resolve);
      waiters.set(job.id, list);
    });
  }

  /**
   * After a restart: what was still going when Dash closed is stopped, said
   * plainly. Runs don't survive a restart.
   */
  function interruptLeftovers() {
    const teams = new Set();
    for (const job of store.list()) {
      if (FINAL.has(job.status)) continue;
      // Queued (DASH-81): a task given via MCP keeps its place and runs
      // afterwards; anything else queued only lived in Dash's memory.
      if (job.queued) {
        if (job.workspaceId != null) teams.add(job.workspaceId);
        if (job.startedBy && job.startedBy.kind === "task") continue;
        job.queued = false;
        const st = addStep(job, {
          botId: job.leadId,
          botName: job.leadName,
          status: "stopped",
          why: job.startedBy,
          summary: "Dash closed while it waited for its turn.",
        });
        if (st) st.endedAt = iso();
        commit(job);
        continue;
      }
      // Made for a task whose lead never started before Dash closed.
      if (!job.steps.length) {
        const st = addStep(job, {
          botId: job.leadId,
          botName: job.leadName,
          status: "stopped",
          why: job.startedBy,
          summary: "Dash closed before it started.",
        });
        st.endedAt = iso();
        commit(job);
        continue;
      }
      let changed = false;
      for (const s of job.steps) {
        if (ACTIVE.has(s.status) || s.status === "needs-you") {
          s.status = "stopped";
          s.summary = "Dash closed while this was going.";
          s.endedAt = s.endedAt || iso();
          changed = true;
        }
      }
      if (changed || job.status !== jobStatus(job.steps)) commit(job);
    }
    // Each team's next queued job may start now.
    for (const ws of teams) startNext(ws);
  }

  function remove(jobId) {
    unsettle(jobId);
    // Anyone waiting for it (a task) hears it was stopped, never nothing.
    const job = jobOf(jobId);
    // Taken out of its team's queue (DASH-81): it never starts.
    resolveStart(jobId, false);
    const list = waiters.get(jobId) || [];
    waiters.delete(jobId);
    for (const resolve of list) {
      resolve(job ? { ...job, status: "stopped" } : null);
    }
    if (byGoal) {
      for (const [g, j] of byGoal) if (j === jobId) byGoal.delete(g);
    }
    const removed = store.remove(jobId);
    if (removed) {
      try {
        onRemove(jobId);
      } catch (_e) {
        // Its logs stay; the job is gone either way.
      }
    }
    // It was the team's job going: the next one may start.
    if (removed && job && job.workspaceId != null) {
      const ws = job.workspaceId;
      setTimer(() => startNext(ws), 0);
    }
    return removed;
  }

  /** Delete finished jobs that ended before `cutoff` (ISO); how many went. */
  function clearEndedBefore(cutoff) {
    let n = 0;
    for (const job of store.list()) {
      if (!FINAL.has(job.status) || settling.has(job.id)) continue;
      if (job.endedAt && job.endedAt < cutoff) {
        if (remove(job.id)) n += 1;
      }
    }
    return n;
  }

  /**
   * Jobs in the order they started, newest first (DASH-170): opening one,
   * a step ending or a run again never moves it.
   */
  function list({ workspaceId } = {}) {
    const all = [...store.list()].sort(byStart);
    return workspaceId == null
      ? all
      : all.filter((j) => String(j.workspaceId) === String(workspaceId));
  }

  // ---- The rows of its team's tables a job picked (DASH-84) ---------------

  /** Remember picks ({ [table]: key }) for the job's later runs. */
  function setPicks(jobId, picks) {
    const job = store.get(jobId);
    if (!job || !picks || typeof picks !== "object") return null;
    const clean = {};
    for (const [k, v] of Object.entries(picks)) {
      if (typeof v === "string" && v)
        clean[String(k).slice(0, 40)] = v.slice(0, 64);
    }
    if (!Object.keys(clean).length) return job;
    const now = job.picks || {};
    if (Object.entries(clean).every(([k, v]) => now[k] === v)) return job;
    job.picks = { ...now, ...clean };
    return commit(job);
  }

  /** The job's picks, or {}. */
  function picksOf(jobId) {
    const job = jobId ? store.get(jobId) : null;
    return (job && job.picks && { ...job.picks }) || {};
  }

  // ---- What the job is about, and where its files are (DASH-100) ---------

  /**
   * Name the job's work item. Its id never changes once set: a different
   * one is refused (`refused`), a missing title or url is filled in.
   * @returns {{ job: object|null, item: object|null, refused?: string }}
   */
  function setItem(jobId, item) {
    const job = store.get(jobId);
    if (!job) return { job: null, item: null };
    const m = mergeItem(job.item || null, item);
    if (m.changed) {
      job.item = m.item;
      commit(job);
    }
    return { job, item: m.item, ...(m.refused ? { refused: m.refused } : {}) };
  }

  /** The job's work item, or null. */
  function itemOf(jobId) {
    const job = jobId ? store.get(jobId) : null;
    return (job && job.item && { ...job.item }) || null;
  }

  /** Name the folder the job's work is in ({ dir, branch? }). */
  function setWorkspace(jobId, workspace) {
    const job = store.get(jobId);
    const ws = cleanWorkspace(workspace);
    if (!job || !ws) return job || null;
    const now = job.workspace || {};
    if (now.dir === ws.dir && (now.branch || "") === (ws.branch || "")) {
      return job;
    }
    // A later answer that only names the folder keeps the branch it had.
    job.workspace =
      now.dir === ws.dir && !ws.branch && now.branch
        ? { ...ws, branch: now.branch }
        : ws;
    return commit(job);
  }

  /** The job's workspace, or null. */
  function workspaceOf(jobId) {
    const job = jobId ? store.get(jobId) : null;
    return (job && job.workspace && { ...job.workspace }) || null;
  }

  /** Both, for filling a bot's text and a check's environment. */
  function contextOf(jobId) {
    return { item: itemOf(jobId), workspace: workspaceOf(jobId) };
  }

  return {
    startJob,
    noteSkipped,
    noteAction,
    noteRepoCopy,
    hasAction,
    isTest,
    setPicks,
    picksOf,
    setItem,
    itemOf,
    setWorkspace,
    workspaceOf,
    contextOf,
    startStep,
    waitStep,
    queueStep,
    skipStep,
    blockStep,
    noteGiven,
    endStep,
    checksMoved,
    restartJob,
    ranForReal,
    setStepHead,
    noteCheck,
    jobForGoal,
    handedTo,
    isOpen,
    clearEndedBefore,
    releaseWaiting,
    stopWaiting,
    waitForEnd,
    interruptLeftovers,
    remove,
    list,
    /** Every kept job's id, one that can't be read included (DASH-179). */
    ids: () =>
      typeof store.ids === "function"
        ? store.ids()
        : store.list().map((j) => j.id),
    get: (id) => store.get(id),
    // A team's queue (DASH-81).
    activeFor,
    queuedFor,
    queueInfo,
    queueFull,
    startNext,
    releaseQueued,
    waitForStart,
  };
}

module.exports = {
  createJobTracker,
  jobStatus,
  nothingToDo,
  byStart,
  SETTLE_MS,
  MAX_QUEUED,
  PICKUP_MS,
};
