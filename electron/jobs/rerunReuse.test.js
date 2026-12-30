/**
 * rerunReuse.test.js — Run again in the real botController._run (DASH-185):
 * each bot's passed work is checked again by its own checks (no AI), and
 * reused when they pass; a check that fails runs that bot for real, and a
 * bot with no checks after it runs too; Start over runs every bot. A
 * chain job (no lead): Ticket Bot → Workspace Bot → Planner → PR Bot, the
 * PR Bot failing in try 1. The runner and store are stand-ins; the checks
 * are real command checks in the job's workspace folder.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-rerunreuse-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_rerunreuse__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_rerunreuse__"] = {
  id: "__stub_electron_rerunreuse__",
  filename: "__stub_electron_rerunreuse__",
  loaded: true,
  exports: {
    app: {
      getPath: () => stubDir,
      getAppPath: () => stubDir,
      isPackaged: false,
      getVersion: () => "0.0.0",
    },
    ipcMain: { handle() {}, on() {} },
    BrowserWindow: { getAllWindows: () => [] },
    Notification: function () {},
    shell: {},
    dialog: {},
  },
};

const botController = require("../controller/botController");
const goalController = require("../controller/goalController");
const pictureMethods = require("../controller/pictureMethods");
const { createJobStore } = require("./jobStore");
const { createJobTracker } = require("./jobTracker");

goalController.release = () => {};

let dir;
let home;
let wsDir;
let timers;
let BOTS;

const onBranch = {
  steps: [
    {
      kind: "check",
      name: "On the ticket's branch",
      check: { kind: "command", command: "true" },
    },
  ],
  onFail: "retry",
  maxTries: 2,
};

function makeBots() {
  return {
    tb: { id: "tb", name: "Ticket Bot", workspaceId: "ws1" },
    wb: {
      id: "wb",
      name: "Workspace Bot",
      workspaceId: "ws1",
      projects: [home],
      checks: onBranch,
    },
    pl: { id: "pl", name: "Planner", workspaceId: "ws1", projects: [home] },
    pr: { id: "pr", name: "PR Bot", workspaceId: "ws1", projects: [home] },
  };
}

const answer = (prose, handoff) =>
  `${prose}\n\n\`\`\`json\n${JSON.stringify(handoff)}\n\`\`\``;

function fakeCtl() {
  const active = new Map();
  const runs = [];
  const ctl = {
    _store: { get: (id) => BOTS[id] || null },
    _jobs: createJobTracker({
      store: createJobStore({ root: dir }),
      setTimer: (fn) => {
        const t = { fn };
        timers.push(t);
        return t;
      },
      clearTimer: (t) => {
        t.cleared = true;
      },
    }),
    _runner: {
      listActive: () => [...active.keys()],
      startedAt: () => null,
      run: (botId, opts) => {
        runs.push({
          botId,
          prompt: (opts && opts.prompt) || "",
          images: (opts && opts.images) || null,
        });
        return new Promise((resolve) => {
          active.set(botId, (output, record = null) => {
            active.delete(botId);
            resolve(
              record || {
                status: "completed",
                output,
                startedAt: `t-${botId}-${runs.length}`,
              },
            );
          });
        });
      },
    },
    _events: { startRun() {}, onRunEvent() {}, endRun() {} },
    _checkJobs: { holdsRun: () => false, afterRun: () => false },
    _broadcast() {},
    _broadcastRunActive() {},
    _sendNotice() {},
    _recordRunIssues() {},
    _rememberPicks() {},
    _learnItemTitle() {},
    resolvedBot: (id) => BOTS[id] || null,
    finish: (botId, output, record) => active.get(botId)(output, record),
    runs,
  };
  for (const m of [
    "_run",
    "_handOnJob",
    "_gateTeamJob",
    "getJob",
    "rerunStep",
    "rerunJob",
    "_firstAsk",
    "_followTaskRerun",
    "_rememberContext",
    "_rememberAnswer",
    "_reusePlanFor",
    "_reuseOrRun",
    "_reuseContext",
    "_runOutputOf",
    "_lastRunOf",
    "_answerFromOf",
    "_handedBefore",
    "_noteHead",
    "_stepCheckLog",
    "reuseVerdict",
  ]) {
    ctl[m] = botController[m].bind(ctl);
  }
  ctl._teamBusy = () => false;
  ctl._asUserRun = (botId, start) => start();
  return ctl;
}

const tick = () => new Promise((r) => setImmediate(r));
const until = async (fn, n = 200) => {
  for (let i = 0; i < n; i++) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("timed out");
};
const settle = () => {
  for (const t of timers.splice(0)) if (!t.cleared) t.fn();
};

/** The bot before's hand-on, as handleEvent would start it. */
const handOn = (ctl, jobId, from, to) =>
  ctl._run(to, {
    prompt: `Your turn, ${BOTS[to].name}`,
    trigger: "event",
    cause: { chain: [], depth: 0, jobId },
    source: { originBotId: from, label: "Completed" },
  });

/** Try 1: every bot passes but the PR Bot (a 403). */
async function failedJob(ctl) {
  const job = ctl._jobs.startJob({
    workspaceId: "ws1",
    leadId: null,
    leadName: "Ticket Bot",
    title: "Ticket Bot: DASH-141",
    request: "",
    startedBy: { kind: "schedule" },
  });
  const steps = [
    [
      "tb",
      null,
      answer("Took DASH-141.", { status: "ok", item: { id: "DASH-141" } }),
    ],
    [
      "wb",
      "tb",
      answer("Cloned it.", {
        status: "ok",
        workspace: { dir: wsDir, branch: "DASH-141" },
      }),
    ],
    [
      "pl",
      "wb",
      answer("Planned it.", { status: "ok", plan: { cause: "null date" } }),
    ],
  ];
  for (const [bot, from, out] of steps) {
    const p = from
      ? handOn(ctl, job.id, from, bot)
      : ctl._run(bot, {
          prompt: "Take the next ticket",
          trigger: "schedule",
          jobId: job.id,
        });
    ctl.finish(bot, out);
    await p;
    await tick();
  }
  const p = handOn(ctl, job.id, "pl", "pr");
  ctl.finish("pr", null, {
    status: "failed",
    error: "gh: 403 Forbidden",
    startedAt: "t-pr",
  });
  await p;
  await tick();
  settle();
  assert.equal(ctl._jobs.get(job.id).status, "failed");
  ctl.runs.length = 0;
  return job.id;
}

const stepOf = (ctl, jobId, botId) =>
  ctl._jobs.get(jobId).steps.find((s) => s.botId === botId);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-rerunreuse-"));
  home = fs.mkdtempSync(path.join(os.tmpdir(), "dash-rerunreuse-home-"));
  wsDir = path.join(home, "DASH-141");
  fs.mkdirSync(wsDir);
  timers = [];
  BOTS = makeBots();
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
});

describe("Run again reuses what still passes (DASH-185)", () => {
  it("every earlier check still passes: it reaches the failed bot without running the others", async () => {
    const ctl = fakeCtl();
    const jobId = await failedJob(ctl);
    assert.equal(ctl.rerunJob(jobId).ok, true);
    // Ticket Bot (no checks, nothing ran for real before it): reused.
    await until(() => (stepOf(ctl, jobId, "tb") || {}).status === "done");
    assert.deepEqual(stepOf(ctl, jobId, "tb").reused, {
      fromTry: 1,
      noChecks: true,
      checks: [],
    });
    // Workspace Bot: its check runs again in the job's workspace, passes.
    const wb = handOn(ctl, jobId, "tb", "wb");
    await wb;
    const wbStep = stepOf(ctl, jobId, "wb");
    assert.equal(wbStep.status, "done");
    assert.equal(wbStep.reused.fromTry, 1);
    assert.deepEqual(
      wbStep.reused.checks.map((c) => [c.name, c.pass]),
      [["On the ticket's branch", true]],
    );
    // Its handoff goes on: the job's workspace is named again.
    assert.equal(ctl._jobs.contextOf(jobId).workspace.dir, wsDir);
    assert.deepEqual(wbStep.handoff.workspace, {
      dir: wsDir,
      branch: "DASH-141",
    });
    await handOn(ctl, jobId, "wb", "pl");
    assert.equal(stepOf(ctl, jobId, "pl").reused.fromTry, 1);
    // No AI so far.
    assert.deepEqual(ctl.runs, []);
    // The PR Bot failed in try 1: it runs for real, told why.
    const pr = handOn(ctl, jobId, "pl", "pr");
    await tick();
    assert.deepEqual(
      ctl.runs.map((r) => r.botId),
      ["pr"],
    );
    assert.match(
      ctl.runs[0].prompt,
      /Dash couldn't reuse your earlier work \(its last try \(try 1\) didn't pass\)/,
    );
    const job = ctl._jobs.get(jobId);
    assert.equal(job.realFrom.botName, "PR Bot");
    assert.match(stepOf(ctl, jobId, "pr").rerunWhy, /didn't pass/);
    ctl.finish("pr", "Opened PR https://github.com/o/r/pull/9");
    await pr;
    await tick();
    settle();
    assert.equal(ctl._jobs.get(jobId).status, "done");
  });

  it("a missing workspace fails Workspace Bot's check: it runs, and the bot after it with no checks runs too", async () => {
    const ctl = fakeCtl();
    const jobId = await failedJob(ctl);
    // The Reporter removed the folder after the failure.
    fs.rmSync(wsDir, { recursive: true, force: true });
    ctl.rerunJob(jobId);
    await until(() => (stepOf(ctl, jobId, "tb") || {}).status === "done");
    assert.ok(stepOf(ctl, jobId, "tb").reused);
    const wb = handOn(ctl, jobId, "tb", "wb");
    await until(() => ctl.runs.length === 1);
    assert.equal(ctl.runs[0].botId, "wb");
    assert.match(
      ctl.runs[0].prompt,
      /"On the ticket's branch" failed now: .*isn't there/,
    );
    const step = stepOf(ctl, jobId, "wb");
    assert.match(
      step.rerunWhy,
      /"On the ticket's branch" failed when Dash checked its try 1 work again/,
    );
    assert.equal(ctl._jobs.get(jobId).realFrom.botName, "Workspace Bot");
    fs.mkdirSync(wsDir);
    ctl.finish(
      "wb",
      answer("Cloned it again.", {
        status: "ok",
        workspace: { dir: wsDir, branch: "DASH-141" },
      }),
    );
    await wb;
    await tick();
    assert.equal(stepOf(ctl, jobId, "wb").reused, undefined);
    // The Planner has no checks, and a bot before it ran for real: it runs.
    const pl = handOn(ctl, jobId, "wb", "pl");
    await tick();
    assert.deepEqual(
      ctl.runs.map((r) => r.botId),
      ["wb", "pl"],
    );
    assert.match(ctl.runs[1].prompt, /Workspace Bot ran for real in this try/);
    ctl.finish("pl", answer("Planned.", { status: "ok" }));
    await pl;
  });

  // A step's own commands, counted: each run adds a line to a file.
  const ran = (name) => {
    try {
      return fs.readFileSync(path.join(home, name), "utf8").length;
    } catch (_e) {
      return 0;
    }
  };
  const count = (name, more = {}) => ({
    name,
    run: `node -e "require('fs').appendFileSync('${name}','x')"`,
    in: home,
    ...more,
  });
  async function withSetups(ctl, setups) {
    const jobId = await failedJob(ctl);
    for (const [id, setup] of Object.entries(setups)) BOTS[id].setup = setup;
    ctl.rerunJob(jobId);
    await until(() => (stepOf(ctl, jobId, "tb") || {}).status === "done");
    return jobId;
  }

  it("a finished step's own commands aren't run again, only one that names the folder", async () => {
    const ctl = fakeCtl();
    const jobId = await withSetups(ctl, {
      wb: [
        count("folder", { sets: { workspace: { dir: wsDir, branch: "b" } } }),
      ],
      pl: [count("picture")],
      pr: [count("push")],
    });
    await handOn(ctl, jobId, "tb", "wb");
    await handOn(ctl, jobId, "wb", "pl");
    assert.ok(stepOf(ctl, jobId, "wb").reused);
    assert.ok(stepOf(ctl, jobId, "pl").reused);
    assert.deepEqual([ran("folder"), ran("picture")], [1, 0]);
    // The one that failed: its commands run, then its work.
    const pr = handOn(ctl, jobId, "pl", "pr");
    await until(() => ctl.runs.length === 1);
    assert.equal(ran("push"), 1);
    ctl.finish("pr", "Opened it.");
    await pr;
  });

  it("a bot that asked you and went on: its last answer is reused, not its question", () => {
    const ctl = fakeCtl();
    ctl._store.getRuns = (id) =>
      id === "pl"
        ? [
            { startedAt: "a1", status: "completed", output: "Which one?" },
            { startedAt: "a2", status: "completed", output: "The last one." },
            { startedAt: "a4", status: "completed", output: "Another job." },
          ]
        : [];
    assert.equal(ctl._lastRunOf("pl", { runAt: "a1", endedAt: "a3" }), "a2");
    assert.equal(ctl._lastRunOf("pl", { runAt: "a1" }), "a1");
    assert.equal(ctl._lastRunOf("tb", { runAt: "a1", endedAt: "a3" }), "a1");
  });

  it("work that can't be reused after all runs its commands first", async () => {
    const ctl = fakeCtl();
    BOTS.pl.checks = {
      ...onBranch,
      steps: [
        {
          kind: "check",
          name: "The plan is there",
          check: { kind: "command", command: "false" },
        },
      ],
    };
    const jobId = await withSetups(ctl, { pl: [count("picture")] });
    await handOn(ctl, jobId, "tb", "wb");
    const pl = handOn(ctl, jobId, "wb", "pl");
    await until(() => ctl.runs.length === 1);
    assert.equal(ctl.runs[0].botId, "pl");
    assert.equal(ran("picture"), 1);
    ctl.finish("pl", answer("Planned.", { status: "ok" }));
    await pl;
  });

  it("Start over runs every bot for real", async () => {
    const ctl = fakeCtl();
    const jobId = await failedJob(ctl);
    const r = ctl.rerunStep(jobId, "start-over", "");
    assert.equal(r.ok, true);
    assert.equal(r.startOver, true);
    await tick();
    await tick();
    assert.deepEqual(
      ctl.runs.map((x) => x.botId),
      ["tb"],
    );
    assert.match(ctl.runs[0].prompt, /It was started over/);
    assert.match(ctl.runs[0].prompt, /the job was started over/);
    assert.equal(ctl._jobs.get(jobId).startOver, true);
    ctl.finish("tb", answer("Took it.", { status: "ok" }));
    await tick();
    const wb = handOn(ctl, jobId, "tb", "wb");
    await tick();
    assert.deepEqual(
      ctl.runs.map((x) => x.botId),
      ["tb", "wb"],
    );
    ctl.finish("wb", "ok");
    await wb;
  });

  it("a job's pictures go to its first bot, again after it failed, and later bots are told (LW-PIC-6)", async () => {
    const ctl = fakeCtl();
    Object.assign(ctl, pictureMethods.methods);
    const kept = { mimeType: "image/png", data: "UE5H" };
    ctl._talkPictures = { read: (f) => (f === "pic_hook01" ? kept : null) };
    const job = ctl._jobs.startJob({ workspaceId: "ws1", title: "Hook" });
    let p = ctl._run("tb", {
      prompt: "Make a hook",
      trigger: "manual",
      jobId: job.id,
      images: [{ ...kept, file: "pic_hook01" }],
    });
    assert.equal(ctl.runs[0].images[0].data, "UE5H");
    ctl.finish("tb", null, { status: "failed", error: "No model" });
    await p;
    settle();
    assert.equal(ctl.getJob(job.id).status, "failed");
    assert.equal(ctl.rerunJob(job.id).ok, true);
    await until(() => ctl.runs.length === 2);
    assert.equal(ctl.runs[1].botId, "tb");
    assert.equal(ctl.runs[1].images[0].data, "UE5H");
    // Its work is kept with the pictures by now: the next bot is told.
    ctl._picturesOfJob = () => [{ given: true }];
    ctl.finish("tb", answer("Took it.", { status: "ok" }));
    await tick();
    p = handOn(ctl, job.id, "tb", "pl");
    assert.match(ctl.runs[2].prompt, /The user gave a picture with this job/);
    assert.equal(ctl.runs[2].images, null);
    ctl.finish("pl", answer("Planned it.", { status: "ok" }));
    await p;
  });

  it("a plain Run again after a Start over reuses again", async () => {
    const ctl = fakeCtl();
    const jobId = await failedJob(ctl);
    ctl.rerunJob(jobId, "", { startOver: true });
    assert.equal(ctl._jobs.get(jobId).startOver, true);
    // Its Ticket Bot fails this time: try 2 fails.
    await tick();
    ctl.finish("tb", null, { status: "failed", error: "x", startedAt: "t2" });
    await tick();
    await tick();
    settle();
    assert.equal(ctl._jobs.get(jobId).status, "failed");
    ctl.runs.length = 0;
    ctl.rerunJob(jobId);
    assert.equal(ctl._jobs.get(jobId).startOver, undefined);
    // Try 2's Ticket Bot failed: it runs for real in try 3.
    await tick();
    await tick();
    assert.deepEqual(
      ctl.runs.map((x) => x.botId),
      ["tb"],
    );
  });

  it("a bot that runs for real gets its approval reused when its handoff is the one approved", async () => {
    BOTS.pl.checks = {
      steps: [
        {
          kind: "check",
          name: "Plan posted",
          once: true,
          check: { kind: "command", command: "true" },
        },
        { kind: "you", name: "You approve the plan" },
      ],
      onFail: "retry",
      maxTries: 2,
    };
    const ctl = fakeCtl();
    const jobId = await failedJob(ctl);
    ctl.rerunJob(jobId);
    await until(() => (stepOf(ctl, jobId, "tb") || {}).status === "done");
    await handOn(ctl, jobId, "tb", "wb");
    // Its "once" check means the Planner runs for real; its work is held.
    ctl._checkJobs = {
      holdsRun: () => true,
      afterRun: ({ record }) => {
        record.checks = { goalId: "goal_pl2" };
        return true;
      },
    };
    const pl = handOn(ctl, jobId, "wb", "pl");
    await tick();
    assert.deepEqual(
      ctl.runs.map((r) => r.botId),
      ["pl"],
    );
    assert.match(
      ctl.runs[0].prompt,
      /"Plan posted" only makes sense right after it runs/,
    );
    const same = answer("Planned it again.", {
      status: "ok",
      plan: { cause: "null date" },
    });
    ctl.finish("pl", same);
    await pl;
    assert.equal(stepOf(ctl, jobId, "pl").status, "checking");
    const goal = { id: "goal_pl2", flow: { botId: "pl" } };
    const you = { id: "step_c2", kind: "you", name: "You approve the plan" };
    const task = (out) => ({
      history: [
        { stepId: "step_work", status: "passed", output: { answer: out } },
      ],
    });
    assert.match(
      ctl.reuseVerdict(goal, task(same), you).summary,
      /Reused from try 1: you approved this same handoff then\./,
    );
    // A changed plan is asked about again.
    const changed = answer("Planned.", {
      status: "ok",
      plan: { cause: "time zone" },
    });
    assert.equal(ctl.reuseVerdict(goal, task(changed), you), null);
  });
});
