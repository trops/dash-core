/**
 * checkJobs.js
 *
 * A bot's work held for its checks (bot-checks PRD, DASH-9). When a bot
 * with checks finishes a run, nothing goes out: its answer becomes a job on
 * the dashboard's ledger, following the small flow its checks make
 * (botChecks.checksFlow), and the flow runner takes it from there — checks,
 * tries again with what failed, waits for you. Once the job is done the
 * held work goes on, under the cause of the run that made it: its results,
 * then its `completed` event (its next bots run, its widgets show it).
 *
 *   afterRun   a run ended: hold it as a new job, record an answer given
 *              again, or say it isn't held (it goes on as before)
 *   onChange   the ledger changed: release a passed job; fail one that
 *              ran out of tries (or "It fails"), or that you closed —
 *              its `failed` event goes out with why (DASH-12)
 *   waitFor    how a job ends, or where it is after a wait (the lead's ask)
 *
 * Held work is kept on disk too (jobs/heldWork.js): after a restart, a job
 * that passes goes on in the same job, with the results its run sent.
 *
 * Injected, no Electron.
 */
"use strict";

const { rootCause } = require("./botEvents");
const { refusalsOf } = require("./refusals");
const {
  checksFlow,
  isChecksFlow,
  jobTitle,
  jobSource,
  workOutput,
  passedWork,
  handedOn,
  WORK_STEP,
} = require("./botChecks");

const { MAX_SENDS } = require("./sendBack");
const { readHandoff } = require("./botHandoff");

const MAX_BODY = 4000;

/**
 * The run's whole answer for its checks (DASH-216): the stored `output` is
 * cut to 8 KB, which can lose the start of a long handoff.
 */
function answerOf(record) {
  return (record && (record.wholeAnswer || record.output)) || "";
}

/**
 * The pictures its setup took and its handoff names (CHK-009), and the
 * folders they may be in: its job's workspace, then its own. `given`: the
 * pictures the user gave with the request (LW-PIC-6).
 */
function picturesIn(record, bot, workspaceDir, fromSetup = [], given = null) {
  const named = readHandoff(answerOf(record)).data.pictures;
  const list = [...fromSetup, ...(Array.isArray(named) ? named : [])];
  if (!list.length && !(given && given.length)) return {};
  const roots = [workspaceDir, ...((bot && bot.projects) || [])];
  return {
    pictures: {
      list,
      roots: roots.filter(Boolean),
      ...(given && given.length ? { given } : {}),
    },
  };
}
const NOT_DONE = ["failed", "stopped", "interrupted"];

/**
 * @param {{ goals: () => object|null,
 *           getBot: (botId) => object|null,
 *           publisher: { holdRun: Function, release: Function,
 *                        fail: Function, holding: Function },
 *           patchRun: (botId, startedAt, patch) => void,
 *           getRuns: (botId) => object[],
 *           notify?: (botId, info) => void,
 *           setTimer?: Function, clearTimer?: Function }} deps
 */
function createCheckJobs(deps) {
  const {
    goals,
    getBot,
    publisher,
    patchRun,
    getRuns,
    notify = () => {},
    // A bot's team uses handoffs (DASH-101): { handoff: true, tables }, or
    // null. Its checks flow starts with the built-in Handoff check.
    handoffFor = () => null,
    // A bot's teardown (DASH-221): (bot, { goalId, output }) → a promise of
    // { ok } or { ok: false, error }, or null when it has none. Its work
    // goes on only once it's done; a failed one fails the work out.
    beforeRelease = null,
    // A check's retry answered: (goalId, record) → the job's step shows
    // that answer and its handoff, not the first try's.
    stepAnswered = null,
    // A job's workspace folder: (jobId | null, goalId | null) → dir | null.
    workspaceDirOf = () => null,
    // The pictures its setup's checks took: (jobId, goalId, botId) => [].
    setupPicturesOf = () => [],
    // Where held work is kept through a restart: { load, save }.
    heldWork = null,
    // The job a goal's work is in: goalId → jobId | null.
    jobIdOf = () => null,
    setTimer = setTimeout,
    clearTimer = clearTimeout,
  } = deps;
  const flowFor = (bot) => {
    let opts = null;
    try {
      opts = bot ? handoffFor(bot) : null;
    } catch (_e) {
      opts = null;
    }
    return checksFlow(bot, opts || {});
  };
  // goalId → what goes out when the job passes.
  const held = new Map();
  // What an earlier session held, taken up when its job moves again (never
  // before: a job nobody touches isn't one being checked now).
  const earlier = new Map(Object.entries(heldWork ? heldWork.load() : {}));
  const keep = () => {
    if (heldWork)
      heldWork.save(Object.fromEntries([...earlier, ...held.entries()]));
  };
  // Work with nothing kept (from before it was): still part of its job.
  const causeOf = (goalId) => {
    const jobId = jobIdOf(goalId);
    return { ...rootCause(), ...(jobId ? { jobId } : {}) };
  };
  const heldFor = (goalId) => {
    if (!held.has(goalId) && earlier.has(goalId)) {
      held.set(goalId, earlier.get(goalId));
      earlier.delete(goalId);
    }
    return held.get(goalId) || null;
  };
  // goalIds already let go (released or stopped), so a change twice is once.
  const settled = new Set();
  // goalIds whose teardown is running (DASH-221).
  const releasing = new Set();
  // job|from|to → how many times its work was sent back (DASH-337).
  const sentBack = new Map();
  // goalId → [resolve] for waitFor.
  const waiters = new Map();
  // goalId → "needs-you" | "waiting": what the views were last told, so the
  // job's step and the sidebar clear when the user answers (DASH-214).
  const lastNotified = new Map();

  const store = () => {
    try {
      return goals();
    } catch (_e) {
      return null;
    }
  };

  /** The job a goal id names, with its task, or null. */
  function jobOf(goalId) {
    const s = store();
    if (!s || !goalId) return null;
    const goal = s.getGoal ? s.getGoal(goalId) : null;
    if (!goal || !isChecksFlow(goal.flow)) return null;
    const task = (goal.tasks || [])[0] || null;
    return { goal, task };
  }

  /** The id of the check or stop a job is at, or null. */
  function stepWaiting(goalId) {
    const job = jobOf(goalId);
    return (job && job.task && job.task.stepId) || null;
  }

  /**
   * What a goal waits for from the user that a reply can give: { taskId,
   * kind: "question" | "ok", mark, work }, or null. `mark` is this one
   * wait: a later one of the same step has another. `work`: the bot's whole
   * answer.
   */
  function waitOf(goalId) {
    const { state, ask, reviewAsk } = stateOf(goalId);
    const kind = ask
      ? "question"
      : state === "waiting" || reviewAsk
        ? "ok"
        : null;
    if (!kind) return null;
    const { task } = jobOf(goalId);
    const mark = `${task.id}:${(task.history || []).length}`;
    return { taskId: task.id, kind, mark, work: passedWork(task) };
  }

  /** The bot whose work a goal's checks try, or null. */
  function workerOf(goalId) {
    const job = jobOf(goalId);
    return (job && job.goal.flow.botId) || null;
  }

  /** Where a job is, in a word, with what the lead or a widget needs. */
  function stateOf(goalId) {
    const job = jobOf(goalId);
    if (!job) return { state: "gone" };
    const { goal, task } = job;
    const base = { goalId, title: goal.title, round: task ? task.round : 1 };
    if (!task) return { ...base, state: "checking" };
    const lastFail = [...(task.history || [])]
      .reverse()
      .find((r) => r && r.status === "failed");
    const reason = lastFail ? lastFail.summary || "" : "";
    if (task.status === "done") {
      // A check passed it with nothing to hand on (DASH-65): done, and
      // nothing goes out.
      const last = (task.history || [])[(task.history || []).length - 1];
      if (last && last.handOn === false) {
        return {
          ...base,
          state: "passed",
          handOn: false,
          reason: last.summary || "",
          // A handoff's "none" or "split" (DASH-101).
          ...(last.ended ? { ended: last.ended } : {}),
        };
      }
      return {
        ...base,
        state: "passed",
        output: handedOn(goal.flow, passedWork(task)),
      };
    }
    if (goal.closed || task.status === "closed") {
      return { ...base, state: "stopped", reason };
    }
    if (task.status === "ready") return { ...base, state: "waiting" };
    if (task.status === "needs-you") {
      const last = (task.history || [])[task.history.length - 1];
      // Its handoff asked a person (DASH-101): their answer is what's
      // needed, not a judgment on the work.
      if (last && last.ask) {
        return {
          ...base,
          state: "needs-you",
          ask: last.ask,
          reason: `It asks: ${last.ask}`,
        };
      }
      // Its reviewer is unsure (DASH-206): the user decides, whatever
      // onFail says. Not a failed try.
      if (last && last.verdict === "ask") {
        return {
          ...base,
          state: "needs-you",
          reviewAsk: true,
          reason: `${last.botName || "The reviewer"} asks you: ${last.summary || ""}`,
        };
      }
      // Its check can't reach its provider (DASH-202): the setup is the
      // user's to fix, so it waits for them.
      if (last && last.setup) {
        return {
          ...base,
          state: "needs-you",
          setup: true,
          reason: last.summary || "",
        };
      }
      return {
        ...base,
        state: "needs-you",
        reason: reason || (last && last.summary) || "",
      };
    }
    return { ...base, state: "checking" };
  }

  /**
   * Whether a bot's checks are still trying one of its runs (DASH-73): a
   * new run of it would mix with that work, so a hand-on waits for it.
   * Waiting on the user doesn't count: that can take any time.
   */
  function checkingFor(botId) {
    for (const [goalId, entry] of held) {
      if (!entry || entry.botId !== botId || settled.has(goalId)) continue;
      if (stateOf(goalId).state === "checking") return true;
    }
    return false;
  }

  /** Whether a run of this bot should hold the results it sends. */
  function holdsRun(bot, opts = {}) {
    if (!bot) return false;
    // A run for a flow: held only when the flow is a job's (a bot used as a
    // step in another flow publishes as it always did).
    if (opts.trigger === "flow") {
      return !!jobOf(opts.goal && opts.goal.goalId);
    }
    return !!flowFor(bot) && bot.workspaceId != null;
  }

  function mark(botId, record, goalId, state) {
    if (!record || !record.startedAt) return;
    try {
      patchRun(botId, record.startedAt, { checks: { goalId, state } });
    } catch (_e) {
      // The run's mark is for the views; the job goes on without it.
    }
  }

  /**
   * A run ended (after BotRunner wrote its record). Returns true when its
   * work is held — the caller then publishes nothing.
   * @param {{ botId: string, opts: object, record: object }} p
   */
  function afterRun({ botId, opts = {}, record, jobId = null }) {
    // Its checks filled in with the rows of its team's tables this answer
    // (or its input, or its job) picked (DASH-84).
    // As it is on the run's team (DASH-347: a bot on several teams), so its
    // job is that team's and its retries run for that team, not its first.
    const runTeam =
      record && record.workspaceId != null
        ? record.workspaceId
        : opts.workspaceId;
    const bot = getBot(botId, {
      jobId,
      prompt: opts.prompt,
      output: record && record.output,
      ...(runTeam != null ? { workspaceId: runTeam } : {}),
    });
    if (!bot || !record || record.skipped) return false;
    const s = store();
    if (!s) return false;
    // A run for a job (an answer given again, or a reviewer's verdict):
    // the job decides what goes out, so nothing does now.
    if (opts.trigger === "flow") {
      // Started held for a job: whatever happened since (the job deleted
      // meanwhile), nothing of this run goes out on its own.
      const startedHeld = publisher.holding(botId);
      const job = jobOf(record.goalId || (opts.goal && opts.goal.goalId));
      if (!job) {
        if (!startedHeld) return false;
        publisher.holdRun(botId);
        return true;
      }
      const kept = publisher.holdRun(botId);
      // Its job already ended (the bot closed its checks' task while it
      // answered again, so the step failed): nothing more is checked.
      if (settled.has(job.goal.id) || job.goal.closed) {
        mark(botId, record, job.goal.id, "stopped");
        return true;
      }
      const own = job.goal.flow.botId === botId;
      const done = !NOT_DONE.includes(record.status);
      mark(botId, record, job.goal.id, own ? "checking" : "review");
      const { task } = job;
      if (own && done && task && task.stepId === WORK_STEP) {
        // This try's answer is the step's now (its card, its handoff).
        if (stepAnswered) stepAnswered(job.goal.id, record);
        // This try's answer replaces the last one, and so do its results.
        const entry = heldFor(job.goal.id);
        if (entry) {
          entry.results = (kept && kept.results) || [];
          keep();
        }
        try {
          s.writeStepRecord(task.id, {
            stepId: WORK_STEP,
            status: "passed",
            summary: `Answered again (try ${task.round || 1})`,
            output: workOutput(answerOf(record), refusalsOf(record)),
            bot: { botId, botName: bot.name },
            ...picturesIn(
              record,
              bot,
              workspaceDirOf(jobId, job.goal.id),
              setupPicturesOf(jobId, job.goal.id, botId),
            ),
          });
        } catch (_e) {
          // Not recorded: the runner starts it once more, then asks you.
        }
      }
      return true;
    }
    const flow = flowFor(bot);
    if (!flow || bot.workspaceId == null) return false;
    // Failed or stopped: nothing to check, it goes on as before.
    if (NOT_DONE.includes(record.status)) return false;
    const kept = publisher.holdRun(botId) || {
      cause: rootCause(),
      results: [],
    };
    const prompt = String(opts.prompt || "");
    let r = null;
    try {
      r = s.createGoal({
        workspaceId: bot.workspaceId,
        title: jobTitle(bot, { prompt, trigger: opts.trigger }),
        body: prompt.slice(0, MAX_BODY),
        source: jobSource({ trigger: opts.trigger, via: opts.via }),
        ...(opts.conversationId
          ? { conversationId: String(opts.conversationId) }
          : {}),
        createdBy: { botId, botName: bot.name },
        flow,
        startAfter: {
          stepId: WORK_STEP,
          botId,
          botName: bot.name,
          summary: "Did the work",
          output: workOutput(answerOf(record), refusalsOf(record)),
          ...picturesIn(
            record,
            bot,
            workspaceDirOf(jobId, null),
            setupPicturesOf(jobId, null, botId),
            opts.images,
          ),
        },
      });
    } catch (_e) {
      r = null;
    }
    if (!r || r.error || !r.goal) {
      // Couldn't make the job: the work goes on unchecked, as before.
      publisher.release(bot, {
        cause: kept.cause,
        results: kept.results,
        trigger: record.trigger || null,
        output: record.output || "",
      });
      return true;
    }
    const goalId = r.goal.id;
    held.set(goalId, {
      botId,
      cause: kept.cause,
      results: kept.results,
      trigger: record.trigger || null,
      // What it was given and its picks (DASH-92), for its `failed` event.
      input: kept.input || prompt,
      picks: kept.picks || null,
    });
    keep();
    mark(botId, record, goalId, "checking");
    // The caller (the lead's ask) reads where its answer went.
    record.checks = { goalId, state: "checking", title: r.goal.title };
    notify(botId, { goalId, state: "checking" });
    return true;
  }

  /**
   * The bot's runs that made the job's work, newest last: marked with the
   * job when they ended (the first run was started before its job was).
   */
  function jobRuns(botId, goalId) {
    let runs = [];
    try {
      runs = getRuns(botId) || [];
    } catch (_e) {
      runs = [];
    }
    return runs.filter(
      (r) =>
        r &&
        r.checks &&
        r.checks.goalId === goalId &&
        r.checks.state !== "review",
    );
  }

  /**
   * Why a job ended without passing, for its `failed` event: the check it
   * didn't pass on its last try, why it couldn't go on, or that you closed
   * it.
   */
  function failReason(goal, task) {
    const history = (task && task.history) || [];
    const tries = history.filter((r) => r && r.stepId === WORK_STEP).length;
    const closedBy = history[history.length - 1];
    const before = [...history]
      .reverse()
      .find((r) => r && !(r.by === "you" && r.status === "close"));
    if (before && before.status === "failed") {
      const step = (goal.flow.steps || []).find((s) => s.id === before.stepId);
      const name = (step && step.name) || before.botName || "A check";
      return `Didn't pass "${name}" on try ${Math.max(1, tries)}${
        before.summary ? `: ${before.summary}` : ""
      }`;
    }
    if (before && before.ask) {
      return `It asked "${before.ask}", and was closed without an answer`;
    }
    if (before && before.status === "needs-you" && before.summary) {
      return `It couldn't finish: ${before.summary}`;
    }
    return closedBy && closedBy.by === "you"
      ? "You closed it before it was handed on"
      : "It was closed before it was handed on";
  }

  /**
   * The bot a failed job's check sends its work back to (DASH-337), or
   * null: the step it last failed at, when its flow says so.
   */
  function sendBackOf(goal, task) {
    const map = (goal && goal.flow && goal.flow.sendBack) || null;
    if (!map) return null;
    const last = [...((task && task.history) || [])]
      .reverse()
      .find((r) => r && r.status === "failed" && r.stepId);
    return (last && map[last.stepId]) || null;
  }

  /** What happens when the step a job waits at fails (DASH-213). */
  function stepOnFail(goal, task) {
    const step = ((goal.flow && goal.flow.steps) || []).find(
      (s) => task && s.id === task.stepId,
    );
    return (step && step.onFail) || goal.flow.onFail;
  }

  function settle(goalId, info) {
    settled.add(goalId);
    const kept = held.delete(goalId);
    if (earlier.delete(goalId) || kept) keep();
    lastNotified.delete(goalId);
    const list = waiters.get(goalId) || [];
    waiters.delete(goalId);
    for (const resolve of list) resolve(info);
  }

  /** The ledger changed: a job that passed goes on; one that stopped doesn't. */
  function onChange(change) {
    if (!change || !change.goalId || settled.has(change.goalId)) return;
    if (change.type === "deleted") {
      // Its first run (not removed with the job's own runs) isn't shown as
      // being checked any more.
      const entry = heldFor(change.goalId);
      const botId = (entry && entry.botId) || change.botId;
      if (botId) {
        for (const run of jobRuns(botId, change.goalId)) {
          mark(botId, run, change.goalId, "stopped");
        }
        notify(botId, { goalId: change.goalId, state: "stopped" });
      }
      settle(change.goalId, { goalId: change.goalId, state: "gone" });
      return;
    }
    const job = jobOf(change.goalId);
    if (!job) return;
    const { goal } = job;
    const info = stateOf(goal.id);
    const botId = goal.flow.botId;
    const bot = getBot(botId);
    // A question waits for its answer (DASH-101), whatever onFail says.
    // So does a setup problem (DASH-202): no retry or close can fix it. So
    // does a reviewer's "ask" (DASH-206).
    if (
      info.state === "needs-you" &&
      !info.ask &&
      !info.setup &&
      !info.reviewAsk &&
      stepOnFail(goal, job.task) !== "you"
    ) {
      // Out of tries, or "It fails": closed — it failed (below), nothing
      // handed on. Only "It comes to you" waits for you.
      const s = store();
      if (s && job.task)
        s.userAction(job.task.id, { type: "close", dash: true });
      return; // The close comes back as its own change.
    }
    if (info.state === "passed") {
      const entry = heldFor(goal.id) || {
        cause: causeOf(goal.id),
        results: [],
        trigger: null,
      };
      const runs = jobRuns(botId, goal.id);
      // Already handed on (before a restart): never twice.
      if (runs.some((r) => r.checks.state === "passed")) {
        settle(goal.id, info);
        return;
      }
      // The runs' mark ends the job's step (patchRun → checksMoved), so
      // it waits for the teardown (DASH-245): a job never ends, or
      // reports, while its teardown still runs, and a teardown that fails
      // fails the step ("passed" is final).
      const markRuns = (state) =>
        runs.forEach((run, i) =>
          mark(botId, run, goal.id, i === runs.length - 1 ? state : "replaced"),
        );
      // Nothing to hand on (DASH-65): no results, no `completed`, no
      // `failed`. What it held is let go.
      if (info.handOn === false) {
        markRuns("passed");
        settle(goal.id, info);
        notify(botId, {
          goalId: goal.id,
          state: "passed",
          handOn: false,
          reason: info.reason || "",
          ...(info.ended ? { ended: info.ended } : {}),
        });
        return;
      }
      const release = () => {
        markRuns("passed");
        if (bot) {
          publisher.release(bot, {
            cause: entry.cause,
            results: entry.results,
            trigger: entry.trigger,
            output: info.output,
          });
        }
        settle(goal.id, info);
        notify(botId, { goalId: goal.id, state: "passed" });
      };
      // Its teardown first (DASH-221), once: a change while it runs waits.
      const tearing =
        bot && typeof beforeRelease === "function" && !releasing.has(goal.id)
          ? beforeRelease(bot, { goalId: goal.id, output: info.output })
          : null;
      if (releasing.has(goal.id)) return;
      if (tearing && typeof tearing.then === "function") {
        releasing.add(goal.id);
        Promise.resolve(tearing)
          .catch((e) => ({
            ok: false,
            error: `Teardown: ${(e && e.message) || e}`,
          }))
          .then((r) => {
            releasing.delete(goal.id);
            if (r && r.ok === false) {
              const reason = String(r.error || "Its teardown failed");
              markRuns("stopped");
              publisher.fail(bot, {
                cause: entry.cause,
                trigger: entry.trigger,
                error: reason,
                input: entry.input || (goal && goal.body) || "",
                picks: entry.picks || null,
              });
              settle(goal.id, { ...info, reason });
              notify(botId, {
                goalId: goal.id,
                state: "stopped",
                failed: true,
                reason,
              });
              return;
            }
            release();
          });
        return;
      }
      release();
      return;
    }
    if (info.state === "stopped") {
      const runs = jobRuns(botId, goal.id);
      // Already failed (before a restart), or closed before failing sent
      // anything (no mark on its close): never sent again.
      const close = [...((job.task && job.task.history) || [])]
        .reverse()
        .find((r) => r && r.status === "close");
      if (
        runs.some((r) => r.checks.state === "stopped") ||
        !(close && close.failed)
      ) {
        for (const run of runs) mark(botId, run, goal.id, "stopped");
        settle(goal.id, info);
        return;
      }
      for (const run of runs) {
        mark(botId, run, goal.id, "stopped");
      }
      // It failed: its `failed` event goes out with why, under the cause
      // of the run that started it (whatever listens for failures runs).
      const entry = heldFor(goal.id) || {
        cause: causeOf(goal.id),
        trigger: null,
      };
      const reason = failReason(goal, job.task);
      // A check that sends its failures back to another bot (DASH-337):
      // the held work is dropped, and that bot runs again with the failure
      // as its input (the failed event names it, botController sends it).
      // At most MAX_SENDS times per job, from this bot to that one: then
      // the failure stays a failure (sendBack.js counts the same).
      let to = sendBackOf(goal, job.task);
      if (to) {
        const c = entry.cause || {};
        const key = `${c.jobId || (c.chain || []).join(">")}|${botId}|${to}`;
        const n = sentBack.get(key) || 0;
        if (n >= MAX_SENDS) to = null;
        else sentBack.set(key, n + 1);
      }
      if (bot) {
        publisher.fail(bot, {
          cause: entry.cause,
          trigger: entry.trigger,
          error: reason,
          // What it was given (DASH-92): kept with the held work, else the
          // job's body (it's the input, after a restart too).
          input: entry.input || (goal && goal.body) || "",
          picks: entry.picks || null,
          ...(to ? { sendBackTo: to } : {}),
        });
      }
      settle(goal.id, { ...info, reason });
      // Sent back to another bot (DASH-337): the step ends "sent back", and
      // the job goes on with that bot.
      if (to) {
        notify(botId, { goalId: goal.id, state: "sent-back", reason });
        return;
      }
      // It failed out (DASH-122): the job's step fails, saying why.
      notify(botId, {
        goalId: goal.id,
        state: "stopped",
        failed: true,
        reason,
      });
      return;
    }
    // Waiting for the user: someone waiting on it hears now.
    if (info.state === "waiting" || info.state === "needs-you") {
      const list = waiters.get(goal.id) || [];
      waiters.delete(goal.id);
      for (const resolve of list) resolve(info);
      lastNotified.set(goal.id, info.state);
      notify(botId, { goalId: goal.id, state: info.state });
      return;
    }
    // The user answered (or approved, or sent it back): the bot runs again,
    // so the job's step and the sidebar stop saying it waits for you.
    if (
      info.state === "checking" &&
      (lastNotified.has(goal.id) || earlier.has(goal.id))
    ) {
      heldFor(goal.id);
      lastNotified.delete(goal.id);
      notify(botId, { goalId: goal.id, state: "checking" });
    }
  }

  /**
   * How a job ends, or where it is: resolves when it passes, stops, or
   * waits for the user — or after `ms` with it still being checked.
   */
  function waitFor(goalId, ms) {
    const now = stateOf(goalId);
    if (now.state !== "checking") return Promise.resolve(now);
    return new Promise((resolve) => {
      let timer = null;
      const done = (info) => {
        if (timer) clearTimer(timer);
        resolve(info);
      };
      const list = waiters.get(goalId) || [];
      list.push(done);
      waiters.set(goalId, list);
      timer = setTimer(
        () => {
          const rest = (waiters.get(goalId) || []).filter((f) => f !== done);
          if (rest.length) waiters.set(goalId, rest);
          else waiters.delete(goalId);
          resolve(stateOf(goalId));
        },
        Math.max(0, Number(ms) || 0),
      );
    });
  }

  return {
    ...{ afterRun, onChange, waitFor, stateOf, holdsRun, checkingFor },
    stepWaiting,
    waitOf,
    workerOf,
  };
}

module.exports = {
  answerOf,
  createCheckJobs,
};
