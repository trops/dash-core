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
const {
  accountsResolver,
  runnerWorkspaceDeps,
} = require("../bots/botAccounts");
const { hasSteps, setupPromptSection } = require("../bots/botSteps");
const { runStepCommand, testBlockOf } = require("../bots/stepCommand");
const { skipsInTest, skippedAnswer, SKIP_PREFIX } = require("../bots/selfTest");
const { runEnv } = require("../bots/runEnv");
const { gitSignInEnv } = require("../bots/gitSignIn");
const { contextEnv } = require("../jobs/jobContext");
const { isJobStep, passedOn, runStepsOf } = require("../bots/botJobs");
const { lastJsonObject } = require("../bots/answerJson");
const { callWithRetry } = require("../bots/stepRetry");
const { checksLine, ledgerOf } = require("../jobs/jobLedger");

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

/**
 * What a check in a bot's steps is told was handed on, as a program bot is:
 * { from, handoff, job } — the last handoff before this bot's step and the
 * whole job, so a check finds what an earlier bot said ("screen") too.
 */
function handedTo(ctl, jobId, botId) {
  const job = jobId && ctl._jobs && ctl._jobs.get ? ctl._jobs.get(jobId) : null;
  if (!job) return null;
  const ledger = ledgerOf(job);
  const steps = job.steps || [];
  const at = steps.map((s) => s.botId).lastIndexOf(botId);
  const before = steps
    .slice(0, at < 0 ? steps.length : at)
    .filter((s) => s.botId !== botId && s.handoff)
    .pop();
  if (!before) return null;
  const whole = ledger.entries.find((e) => e.botId === before.botId);
  return {
    from: before.botName || null,
    handoff: { ...((whole && whole.handoff) || before.handoff) },
    job: ledger,
  };
}

/**
 * {before.x} in a job's steps (TEAM-018 AC39): what the step before handed
 * on, and `answer`, what the last bot that isn't a helper said in words.
 */
function beforeScope(ctl, jobId, botId) {
  const job = jobId && ctl._jobs && ctl._jobs.get ? ctl._jobs.get(jobId) : null;
  if (!job) return {};
  const handed = handedTo(ctl, jobId, botId);
  const steps = job.steps || [];
  const at = steps.map((s) => s.botId).lastIndexOf(botId);
  const said = steps
    .slice(0, at < 0 ? steps.length : at)
    .filter((s) => s.botId !== botId && !isJobStep(ctl._store.get(s.botId)))
    .pop();
  const answer = said && (said.answer || said.summary);
  return {
    ...((handed && handed.handoff) || {}),
    ...(answer ? { answer } : {}),
  };
}

/** One call of a step, tried again when its connection drops (AC41). */
function stepCall(ctl, { bot, which, jobId, tool, provider, onRetry }, call) {
  return callWithRetry(call, {
    changes: skipsInTest(tool),
    onRetry,
    goOn: () =>
      which === "always" ||
      !jobId ||
      !ctl._jobs.isOpen ||
      ctl._jobs.isOpen(jobId),
    reconnect: async () => {
      // Its program may have gone while Dash still lists it: start afresh.
      if (ctl._mcp && ctl._mcp.stopServer) {
        const win = ctl._getMainWindow ? ctl._getMainWindow() : null;
        await ctl._mcp.stopServer(win, provider, null);
      }
      await ctl._resolveTools(bot, {});
    },
    ...(ctl._retrySleep ? { sleep: ctl._retrySleep } : {}),
  });
}

/**
 * The pictures a bot's setup checks took on this job's try (CHK-009), as
 * its handoff would name them: [{ label, path, note }].
 */
function setupPictures(ctl, jobId, botId) {
  if (!jobId || !botId) return [];
  return Object.values(savedValues(ctl, jobId, botId).setup || {}).flatMap(
    (v) => (v && Array.isArray(v.pictures) ? v.pictures : []),
  );
}

/** setupPictures for checkJobs, which may know only the bot's goal. */
const setupPicturesOf = (ctl) => (jobId, goalId, botId) =>
  setupPictures(
    ctl,
    jobId || (goalId && ctl._jobs ? ctl._jobs.jobForGoal(goalId) : null),
    botId,
  );

/** A step list's lines on a job step's log, as check lines. */
function stepLog(ctl, where) {
  if (!where || typeof ctl._stepCheckLog !== "function") return () => {};
  let tried = false; // it said it's trying again
  return (e) => {
    const log = ctl._stepCheckLog(where, {
      id: `${e.which}:${e.step}`,
      name: e.what ? `${e.label}: ${e.what}` : e.label,
      round: 1,
    });
    if (e.type === "start") {
      tried = false;
      log.start();
    } else if (e.type === "retry") {
      tried = true;
      log.output(`${e.text}\n`);
    } else if (e.type === "end") {
      // The log shows what was streamed, else what's kept: both, then.
      if (tried && e.output) log.output(e.output);
      log.end({
        pass: e.pass === true,
        // Carried on (ifFails): neither passed nor failed, and why is said.
        ...(e.skipped || e.carriedOn ? { skipped: true } : {}),
        reason: e.skipped
          ? `Skipped: ${e.reason || "in a self-test"}`
          : e.reason || "",
        ms: typeof e.ms === "number" ? e.ms : null,
        exitCode: e.exitCode,
        output: e.output || "",
      });
    } else if (e.type === "skip") {
      log.start();
      log.end({ pass: true, skipped: true, reason: `Skipped: ${e.reason}` });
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
  // On the accounts its dashboard uses, as its AI runs (DASH-335).
  const resolved = accountsResolver(runnerWorkspaceDeps(ctl).accountsFor)(
    typeof ctl.resolvedBot === "function"
      ? ctl.resolvedBot(botId, { jobId, output: answer || null })
      : ctl._store.get(botId),
  );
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
  const send = stepLog(ctl, where);
  let running = null; // the step that's running, for a line on its log
  const handoff = answer ? lastJsonObject(answer) : null;
  const res = await runStepsOf(resolved, list, {
    which,
    scope: {
      setup: saved.setup || {},
      teardown: saved.teardown || {},
      answer: handoff && typeof handoff === "object" ? handoff : {},
      before: beforeScope(ctl, jobId, botId),
      ...(job ? { job } : {}),
      ...(ctx.item ? { item: ctx.item } : {}),
      ...(ctx.workspace ? { workspace: ctx.workspace } : {}),
    },
    cwd: defaultCwd(ctx, resolved),
    callTool: async (provider, tool, args) => {
      if (!(resolved.mcpServers || []).includes(provider)) {
        return {
          isError: true,
          text: `"${provider}" isn't one of ${botName}'s connections: add it to the bot, or fix the step`,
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
      const onRetry = (text) => send({ ...running, type: "retry", text });
      return stepCall(
        ctl,
        { bot: resolved, which, jobId, tool, provider, onRetry },
        () =>
          ctl._callTool(provider, tool, args, {
            workspaceId: resolved.workspaceId,
            botId,
            botName,
            // What its connections allow, not what its AI was given: a step
            // names its tool itself, so a bot whose step merges a pull request
            // needn't be able to merge one.
            ...(typeof ctl._providerToolLimits === "function"
              ? { stepLimits: ctl._providerToolLimits() }
              : {}),
          }),
      );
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
      const handed = handedTo(ctl, jobId, botId);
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
        // Its folder, filled in for this job: a check on its own can't.
        folder: defaultCwd(now, resolved),
        jobContext: {
          ...(now || {}),
          ...(handed ? { handedOn: handed } : {}),
          ...(selfTest ? { test: true } : {}),
        },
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
    log: (e) => {
      if (e.type === "start") running = e;
      send(e);
    },
  });
  saved[which] = res.values;
  return res;
}

/**
 * Whether a bot's setup runs again though its work is reused (Run again
 * goes on where it failed, 2026-12-29): it names this try's item or folder
 * (and makes the folder again if it's gone), or its closing steps read what
 * it found. Any other is done already: a picture, a ticket's move, a push.
 */
function setupForReuse(bot) {
  if (!hasSteps(bot, "setup")) return false;
  if (bot.setup.some((s) => s && s.sets)) return true;
  const closing = [bot.teardown, bot.always].filter(Boolean);
  return JSON.stringify(closing).includes("{setup.");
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
  // A helper's step passes on what it was handed and what its job adds.
  const own = ctl._store.get(botId);
  const given = isJobStep(own) ? handedTo(ctl, jobId, botId) : null;
  const handedOn = isJobStep(own)
    ? {
        ...(runOpts.handedOn || {}),
        ...(given || {}),
        handoff: passedOn(
          (given || runOpts.handedOn || {}).handoff,
          own.gives,
          res.values,
        ),
        undone: res.undone || null,
      }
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
    ...(handedOn ? { handedOn } : {}),
    ...(teamContext ? { teamContext } : {}),
  });
}

/**
 * Starts a bot's run: its setup, then its work. `plan`: its earlier work is
 * reused (DASH-185), with only a setup that's needed again; if that work
 * can't be reused after all, it runs for real, its setup first.
 */
function startRun(ctl, bot, { jobStep, runOpts, plan, ...where }) {
  const { botId, jobId, selfTest } = where;
  const work = (o) => ctl._runner.run(botId, o);
  const withSetup = (o, run = work) =>
    setupThenRun(ctl, { ...where, runOpts: o, run });
  const forReal = jobStep && hasSteps(bot, "setup") ? withSetup : work;
  if (!plan) return forReal(runOpts);
  const reused = (run) => (o) =>
    ctl._reuseOrRun(botId, bot, {
      jobId,
      stepId: jobStep.id,
      plan,
      runOpts: o,
      selfTest,
      run,
    });
  return setupForReuse(bot)
    ? withSetup(runOpts, reused(work))
    : reused((o) => forReal(o))(runOpts);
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

/**
 * Web links in a step's value: a tool's html_url / web_url / webUrl, from
 * the shallowest level that has any (DASH-249), so a PR's own link counts
 * and not its user's or repo's.
 */
const LINK_KEYS = new Set(["html_url", "web_url", "webUrl"]);
function linksIn(value, depth = 3) {
  let level = value && typeof value === "object" ? [value] : [];
  for (let d = 0; d <= depth && level.length; d++) {
    const out = [];
    const next = [];
    for (const node of level) {
      for (const [k, v] of Object.entries(node)) {
        if (
          LINK_KEYS.has(k) &&
          typeof v === "string" &&
          /^https?:\/\/\S+$/.test(v)
        ) {
          if (!out.includes(v)) out.push(v);
        } else if (v && typeof v === "object") next.push(v);
      }
    }
    if (out.length) return out;
    level = next;
  }
  return [];
}

/**
 * What its bots' teardowns did (DASH-245): [{ botName, values }] in the
 * order they ran → { values, links, line }. The last bot's answer was
 * written before its teardown ran, so the report says what teardown did.
 */
function teardownSummary(teardowns) {
  const values = {};
  const links = [];
  const done = [];
  for (const t of teardowns || []) {
    for (const [name, v] of Object.entries((t && t.values) || {})) {
      values[name] = v;
      done.push(name);
      for (const l of linksIn(v)) if (!links.includes(l)) links.push(l);
    }
  }
  const line = done.length
    ? `Then its teardown ran: ${done.join(", ")}.${links.length ? ` ${links.join(" ")}` : ""}`
    : "";
  return { values, links, line };
}

/**
 * What `always` knows about the job that ended: {job.status}, {job.summary},
 * {job.links}, {job.teardown.<step>} and {job.checks} (each bot's check
 * results, from Dash's record: DASH-143).
 */
function jobScope(job, teardowns = []) {
  const steps = (job.steps || []).filter((s) => s && s.status !== "skipped");
  const failed = steps.find((s) => s.status === "failed");
  const last = steps[steps.length - 1];
  const nothing = last && last.nothing ? String(last.nothing.reason || "") : "";
  const td = teardownSummary(teardowns);
  const base =
    job.status === "failed" && failed
      ? `${failed.botName || "A bot"} failed: ${failed.failed || failed.summary || ""}`.trim()
      : nothing
        ? `Nothing to do: ${nothing}`
        : (last && last.summary) || "";
  return {
    id: job.id,
    number: job.number || null,
    try: job.try || 1,
    status: job.status,
    test: !!job.test,
    nothing: !!nothing,
    summary: td.line ? (base ? `${base}\n\n${td.line}` : td.line) : base,
    links: td.links.join(" "),
    teardown: td.values,
    checks: steps
      .filter((s) => Array.isArray(s.checks) && s.checks.length)
      .map((s) => `${s.botName || "A bot"}: ${checksLine(s.checks)}`)
      .join(". "),
  };
}

/** Its bots' teardown values, in the order they ran (DASH-245). */
function teardownsOf(ctl, job) {
  const teardowns = [];
  const seen = new Set();
  for (const st of (job && job.steps) || []) {
    if (!st || !st.botId || seen.has(st.botId)) continue;
    seen.add(st.botId);
    const saved = ctl._stepValues
      ? ctl._stepValues.get(`${job.id}:${job.try || 1}:${st.botId}`)
      : null;
    if (saved && saved.teardown && Object.keys(saved.teardown).length) {
      teardowns.push({
        botName: st.botName || st.botId,
        values: saved.teardown,
      });
    }
  }
  return teardowns;
}

/** How a job ended, with what its teardowns did: jobScope's shape. */
function jobOutcome(ctl, job) {
  return jobScope(job, teardownsOf(ctl, job));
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
  const scope = jobOutcome(ctl, job);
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
  setupPictures,
  setupPicturesOf,
  setupForReuse,
  startRun,
  setupThenRun,
  teardownAfter,
  afterWork,
  beforeRelease,
  alwaysAtEnd,
  jobScope,
  jobOutcome,
  teardownSummary,
};
