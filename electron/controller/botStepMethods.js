/**
 * botStepMethods.js — running a bot's setup, teardown and always (DASH-221)
 * for the bot controller: its providers, commands and checks, its job's
 * item and folder, its step's log, and a self-test's skips.
 *
 *   setupThenRun   before a job's bot runs: its setup, then its AI run told
 *                  what setup found (or a record that ends it)
 *   teardownAfter  after its work passed its checks: its teardown
 *   alwaysAtEnd    once a job ended (done, failed or stopped): each of its
 *                  bots' always
 *
 * The steps themselves are botSteps.js; this is only where they run.
 */
"use strict";

const fs = require("fs");
const { runSteps, hasSteps, setupPromptSection } = require("../bots/botSteps");
const { runStepCommand, testBlockOf } = require("../bots/stepCommand");
const { skipsInTest, skippedAnswer, SKIP_PREFIX } = require("../bots/selfTest");
const { runEnv } = require("../bots/runEnv");
const { gitSignInEnv } = require("../bots/gitSignIn");
const { contextEnv } = require("../jobs/jobContext");
const { lastJsonObject } = require("../bots/answerJson");

const FINAL = new Set(["done", "failed", "stopped"]);
const LABEL = { setup: "Setup", teardown: "Teardown", always: "Always" };

/** This job try's saved step values for a bot: { setup, teardown }. */
function savedValues(ctl, jobId, botId) {
  if (!ctl._stepValues) ctl._stepValues = new Map();
  const job = jobId && ctl._jobs && ctl._jobs.get ? ctl._jobs.get(jobId) : null;
  const key = `${jobId}:${(job && job.try) || 1}:${botId}`;
  if (!ctl._stepValues.has(key)) ctl._stepValues.set(key, {});
  // Kept small: the newest jobs' only.
  if (ctl._stepValues.size > 200) {
    const first = ctl._stepValues.keys().next().value;
    ctl._stepValues.delete(first);
  }
  return ctl._stepValues.get(key);
}

/** A step list's lines on a job step's log, as check lines. */
function stepLog(ctl, where) {
  if (!where || typeof ctl._stepCheckLog !== "function") return () => {};
  return (e) => {
    const log = ctl._stepCheckLog(where, {
      id: `${e.which}:${e.step}`,
      name: e.what ? `${e.label}: ${e.what}` : e.label,
      round: 1,
    });
    if (e.type === "start") log.start();
    else if (e.type === "end") {
      log.end({
        pass: e.pass === true,
        reason: e.skipped
          ? `Skipped: ${e.reason || "in a self-test"}`
          : e.reason || "",
        ms: typeof e.ms === "number" ? e.ms : null,
        exitCode: e.exitCode,
        output: e.output || "",
      });
    } else if (e.type === "skip") {
      log.start();
      log.end({ pass: true, reason: `Skipped: ${e.reason}` });
    }
  };
}

/** The folder a step's command runs in when it names none. */
function defaultCwd(ctx, bot) {
  const ws = ctx && ctx.workspace && ctx.workspace.dir;
  if (ws && fs.existsSync(ws)) return ws;
  const first = bot && Array.isArray(bot.projects) ? bot.projects[0] : null;
  return first && fs.existsSync(first) ? first : null;
}

/**
 * Run one of a bot's lists for its job.
 * @returns {Promise<{ status: "ok"|"end"|"failed", values, step?, reason?,
 *                     environment? }>}
 */
async function runBotSteps(
  ctl,
  {
    botId,
    which,
    jobId,
    where = null,
    answer = "",
    job = null,
    selfTest = false,
  },
) {
  const resolved =
    typeof ctl.resolvedBot === "function"
      ? ctl.resolvedBot(botId, { jobId, output: answer || null })
      : ctl._store.get(botId);
  const list = resolved && resolved[which];
  if (!Array.isArray(list) || !list.length) return { status: "ok", values: {} };
  const botName = resolved.name || botId;
  // Its providers started and its tools known, as for a run; its GitHub
  // sign-in for git and gh.
  let token = null;
  try {
    const t = await ctl._resolveTools(resolved, {});
    token = (t && t.gitToken) || null;
  } catch (_e) {
    token = null;
  }
  const ctx =
    typeof ctl._runContext === "function"
      ? ctl._runContext(jobId, answer || null)
      : { item: null, workspace: null };
  const saved = savedValues(ctl, jobId, botId);
  const handoff = answer ? lastJsonObject(answer) : null;
  const res = await runSteps(list, {
    which,
    scope: {
      setup: saved.setup || {},
      teardown: saved.teardown || {},
      answer: handoff && typeof handoff === "object" ? handoff : {},
      ...(job ? { job } : {}),
      ...(ctx.item ? { item: ctx.item } : {}),
      ...(ctx.workspace ? { workspace: ctx.workspace } : {}),
    },
    cwd: defaultCwd(ctx, resolved),
    callTool: async (provider, tool, args) => {
      if (!(resolved.mcpServers || []).includes(provider)) {
        return {
          isError: true,
          text: `"${provider}" isn't one of ${botName}'s providers: add it to the bot, or fix the step`,
        };
      }
      // A self-test (DASH-109): a tool that could change something isn't
      // called; the job keeps what it would have sent.
      if (selfTest && skipsInTest(tool)) {
        const { result, note } = skippedAnswer(provider, tool, args);
        if (ctl._jobs.noteSkipped) {
          ctl._jobs.noteSkipped(jobId, { ...note, botName });
        }
        return { ...result, skipped: true };
      }
      return ctl._callTool(provider, tool, args, {
        workspaceId: resolved.workspaceId,
        botId,
        botName,
      });
    },
    runCommand: async (command, { cwd, timeoutSec }) => {
      if (selfTest) {
        const rule = testBlockOf(command);
        if (rule) {
          if (ctl._jobs.noteSkipped) {
            ctl._jobs.noteSkipped(jobId, { command, botName });
          }
          return {
            skipped: true,
            note: `${SKIP_PREFIX} \`${command}\` wasn't run (outward commands are off in a self-test)`,
          };
        }
      }
      const now =
        typeof ctl._runContext === "function" ? ctl._runContext(jobId) : ctx;
      const env = {
        ...runEnv(process.env),
        ...(token ? gitSignInEnv(token, process.env) : {}),
        ...contextEnv(now || {}),
        ...(selfTest ? { DASH_TEST: "1" } : {}),
      };
      return runStepCommand(command, {
        cwd,
        timeoutSec,
        env,
        secret: token,
        ...(ctl._stepSpawn ? { spawn: ctl._stepSpawn } : {}),
      });
    },
    runCheck: async (check, step) => {
      const flowController = require("./flowController");
      const now =
        typeof ctl._runContext === "function"
          ? ctl._runContext(jobId, answer || null)
          : ctx;
      const results = await flowController.recheck({
        botId,
        workspaceId: resolved.workspaceId,
        steps: [
          {
            id: `${which}-${step.name}`,
            name: `${LABEL[which]} › ${step.name}`,
            check,
          },
        ],
        answer,
        jobContext: { ...(now || {}), ...(selfTest ? { test: true } : {}) },
        selfTest,
      });
      return (
        (results && results[0]) || {
          pass: false,
          reason: "The check didn't run",
        }
      );
    },
    setContext: (c) => {
      if (!jobId || !ctl._jobs) return;
      if (c.item && ctl._jobs.setItem) ctl._jobs.setItem(jobId, c.item);
      if (c.workspace && ctl._jobs.setWorkspace) {
        ctl._jobs.setWorkspace(jobId, c.workspace);
      }
    },
    log: stepLog(ctl, where),
  });
  saved[which] = res.values;
  return res;
}

/**
 * A job's bot with a setup (DASH-221): its setup runs first, on its step's
 * log; the AI runs told what it found. Setup that fails, or finds nothing to
 * do, ends the run without the AI: a record the caller handles like a run's.
 */
async function setupThenRun(
  ctl,
  {
    botId,
    jobId,
    where,
    runOpts,
    selfTest,
    run = (o) => ctl._runner.run(botId, o),
  },
) {
  const res = await runBotSteps(ctl, {
    botId,
    which: "setup",
    jobId,
    where,
    selfTest,
  });
  if (res.status === "failed") {
    return {
      botId,
      status: "failed",
      error: res.reason,
      trigger: runOpts.trigger || null,
      setupFailed: true,
      ...(res.environment ? { environment: true } : {}),
    };
  }
  if (res.status === "end") {
    // Nothing it sent goes out: nothing ran.
    if (ctl._events && ctl._events.holdRun) ctl._events.holdRun(botId);
    return {
      botId,
      status: "completed",
      output: res.reason,
      trigger: runOpts.trigger || null,
      nothing: res.reason,
      setupEnded: true,
    };
  }
  const found = setupPromptSection(res.values);
  const prompt = found
    ? runOpts.prompt
      ? `${runOpts.prompt}\n\n${found}`
      : found
    : runOpts.prompt;
  // Setup may have named the job's item or workspace (sets): the run
  // reads the job as it is now, not as it was before setup.
  const now =
    jobId && ctl._jobs && typeof ctl._jobs.contextOf === "function"
      ? ctl._jobs.contextOf(jobId)
      : null;
  const before = runOpts.teamContext || null;
  const teamContext =
    now || before
      ? {
          item: (now && now.item) || (before && before.item) || null,
          workspace:
            (now && now.workspace) || (before && before.workspace) || null,
        }
      : undefined;
  return run({
    ...runOpts,
    prompt,
    ...(teamContext ? { teamContext } : {}),
  });
}

/**
 * Its teardown, after its work passed (DASH-221). { ok: true } or
 * { ok: false, error } — a failed step fails the job; nothing is handed on.
 */
async function teardownAfter(ctl, { botId, jobId, where, answer, selfTest }) {
  const res = await runBotSteps(ctl, {
    botId,
    which: "teardown",
    jobId,
    where,
    answer: typeof answer === "string" ? answer : "",
    selfTest,
  });
  return res.status === "failed"
    ? { ok: false, error: res.reason }
    : { ok: true };
}

/**
 * Its teardown for work with no checks to wait for (DASH-221; reused work
 * goes on without them too): a promise of its record, failed when a step
 * failed so nothing is handed on — or null when there's none to run. Work
 * its checks hold has its teardown after they pass (beforeRelease).
 */
function afterWork(ctl, record, { botId, opts, jobId, where, selfTest }) {
  if (!jobId || !record || record.status !== "completed" || record.setupEnded) {
    return null;
  }
  const bot = ctl._store.get(botId);
  if (!hasSteps(bot, "teardown")) return null;
  if (
    !record.reused &&
    ctl._checkJobs &&
    ctl._checkJobs.holdsRun(bot, opts || {})
  ) {
    return null;
  }
  return teardownAfter(ctl, {
    botId,
    jobId,
    where,
    answer: record.wholeAnswer || record.output || "",
    selfTest,
  })
    .catch((e) => ({ ok: false, error: `Teardown: ${(e && e.message) || e}` }))
    .then((r) =>
      r.ok ? record : { ...record, status: "failed", error: r.error },
    );
}

/** checkJobs' beforeRelease (DASH-221): its teardown, or null when none. */
function beforeRelease(ctl, bot, { goalId, output }, stepOfGoal) {
  if (!bot || !hasSteps(ctl._store.get(bot.id), "teardown")) return null;
  const jobId = ctl._jobs ? ctl._jobs.jobForGoal(goalId) : null;
  if (!jobId) return null;
  return teardownAfter(ctl, {
    botId: bot.id,
    jobId,
    where: stepOfGoal(ctl, jobId, goalId),
    answer: typeof output === "string" ? output : "",
    selfTest: !!(ctl._jobs.isTest && ctl._jobs.isTest(jobId)),
  });
}

/** What `always` knows about the job that ended: {job.status}, {job.summary}. */
function jobScope(job) {
  const steps = (job.steps || []).filter((s) => s && s.status !== "skipped");
  const failed = steps.find((s) => s.status === "failed");
  const last = steps[steps.length - 1];
  const nothing = last && last.nothing ? String(last.nothing.reason || "") : "";
  return {
    id: job.id,
    number: job.number || null,
    try: job.try || 1,
    status: job.status,
    test: !!job.test,
    nothing: !!nothing,
    summary:
      job.status === "failed" && failed
        ? `${failed.botName || "A bot"} failed: ${failed.failed || failed.summary || ""}`.trim()
        : nothing
          ? `Nothing to do: ${nothing}`
          : (last && last.summary) || "",
  };
}

/**
 * A job ended (DASH-221): each of its bots that has an `always` runs it,
 * once per try, in the order they ran, on its own step's log.
 */
function alwaysAtEnd(ctl, job) {
  try {
    return runAlways(ctl, job);
  } catch (e) {
    console.warn(`[jobs] ${job && job.id}: always: ${(e && e.message) || e}`);
    return null;
  }
}

function runAlways(ctl, job) {
  if (!job || !FINAL.has(job.status)) return null;
  if (!ctl._alwaysRan) ctl._alwaysRan = new Set();
  const key = `${job.id}:${job.try || 1}`;
  if (ctl._alwaysRan.has(key)) return null;
  const order = [];
  for (const st of job.steps || []) {
    if (!st || !st.botId) continue;
    const bot = ctl._store.get(st.botId);
    if (!hasSteps(bot, "always")) continue;
    const at = order.findIndex((o) => o.botId === st.botId);
    if (at >= 0) order[at].step = st;
    else order.push({ botId: st.botId, step: st });
  }
  if (!order.length) return null;
  ctl._alwaysRan.add(key);
  const scope = jobScope(job);
  return (async () => {
    for (const { botId, step } of order) {
      try {
        await runBotSteps(ctl, {
          botId,
          which: "always",
          jobId: job.id,
          where: { jobId: job.id, stepId: step.id },
          // Its handoff, as the job's ledger kept it (DASH-229).
          answer:
            step.ledger && step.ledger.handoff
              ? `\`\`\`json\n${JSON.stringify(step.ledger.handoff)}\n\`\`\``
              : "",
          job: scope,
          selfTest: !!job.test,
        });
      } catch (e) {
        console.warn(
          `[jobs] ${job.id}: ${botId}'s always steps failed: ${(e && e.message) || e}`,
        );
      }
    }
  })();
}

module.exports = {
  hasSteps,
  runBotSteps,
  setupThenRun,
  teardownAfter,
  afterWork,
  beforeRelease,
  alwaysAtEnd,
  jobScope,
};
