/**
 * botDryRunMethods.test.js — the Workflow's Dry run in the bot controller
 * (DASH-349, bot-teams TEAM-018 AC14): Start makes a job marked as a test
 * with its skips and run-only values, keeps the answers on the team, runs
 * the first included bot; a skipped bot is passed through (its handoff
 * goes on, the job says "Skipped in this dry run"); a bot runs with its
 * skipped checks left out and the run-only values on top. Runs are mocked:
 * no model is called. The pass-through is also checked through the real
 * botController.handleEvent, Electron stubbed like busyHandOn.test.js.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-dryrun-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_dryrun__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_dryrun__"] = {
  id: "__stub_electron_dryrun__",
  filename: "__stub_electron_dryrun__",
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

const methods = require("./botDryRunMethods");
const botController = require("./botController");
const { botEventType } = require("../bots/botEvents");
const { createJobStore } = require("../jobs/jobStore");
const { createJobTracker } = require("../jobs/jobTracker");

const WS = "ws1";
const handOn = (from) => ({
  eventType: botEventType(from, "completed"),
  label: `${from.name} › completed`,
});
const TRIAGE = {
  id: "triage",
  name: "Triage",
  workspaceId: WS,
  subscriptions: [],
  checks: { steps: [{ id: "step_c1", kind: "check", name: "Has a size" }] },
};
const CODER = {
  id: "coder",
  name: "Coder",
  workspaceId: WS,
  subscriptions: [handOn(TRIAGE)],
  checks: {
    steps: [
      { id: "step_c1", kind: "check", name: "Lint passes" },
      { id: "step_c2", kind: "you", name: "You approve opening the PR" },
    ],
  },
};
const REVIEWER = {
  id: "reviewer",
  name: "Reviewer",
  workspaceId: WS,
  subscriptions: [handOn(CODER)],
};
const LEAD = { id: "lead", name: "Lead", role: "lead", workspaceId: WS };
const BOTS = [LEAD, TRIAGE, CODER, REVIEWER];

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

let jobs;
beforeEach(() => {
  jobs = createJobTracker({
    store: createJobStore({ root: tempDir("dryrun-jobs-") }),
    setTimer: () => ({}),
    clearTimer: () => {},
  });
});

/** A controller with the dry-run methods, its runs mocked. */
function fakeCtl({ setup = { ok: true, problems: [] } } = {}) {
  const team = { workflowName: "Fix DASH bugs" };
  const ctl = {
    ...methods,
    _jobs: jobs,
    _store: {
      list: () => BOTS,
      get: (id) => BOTS.find((b) => b.id === id) || null,
      getTeamSettings: () => ({ ...team }),
      setTeamSettings: (_ws, patch) => Object.assign(team, patch),
    },
    _loadWorkspace: () => ({ name: "Code Factory" }),
    _setupBeforeJob: async () => setup,
    runs: [],
    published: [],
    _run(botId, opts) {
      this.runs.push({ botId, ...opts });
      return Promise.resolve({ status: "completed" });
    },
    _handOnJob(event, bot) {
      const id = event && event.jobId;
      const job = id ? jobs.get(id) : null;
      return job && job.workspaceId === String(bot.workspaceId) ? id : null;
    },
    _publishBotEvent(msg) {
      this.published.push(msg);
    },
  };
  return { ctl, team };
}

describe("dryRun", () => {
  it("orders the workflow's bots by their hand-ons (no lead)", () => {
    const { ctl } = fakeCtl();
    assert.deepEqual(
      ctl._dryRunOrder(WS).map((b) => b.id),
      ["triage", "coder", "reviewer"],
    );
  });

  it("starts a test job from the first included bot, keeps the answers", async () => {
    const { ctl, team } = fakeCtl();
    const opts = {
      skip: ["triage", "triage:step_c1", "coder:step_c2"],
      input: { kind: "ticket", text: "DASH-12" },
      values: { repoUrl: "https://github.com/a/b" },
    };
    const r = await ctl.dryRun(WS, opts);
    assert.equal(r.botId, "coder");
    const job = jobs.get(r.jobId);
    assert.equal(job.test, true);
    assert.equal(job.title, "Dry run: Fix DASH bugs on DASH-12");
    assert.deepEqual(job.item, { id: "DASH-12" });
    assert.deepEqual(jobs.dryRunOf(r.jobId), {
      skip: opts.skip,
      values: opts.values,
    });
    // Kept on the team for next time.
    assert.deepEqual(team.dryRun, opts);
    await tick();
    // The bot before it is listed as skipped; the first included one runs.
    const skipped = jobs
      .get(r.jobId)
      .steps.filter((s) => s.status === "skipped");
    assert.deepEqual(
      skipped.map((s) => [s.botId, s.summary]),
      [["triage", "Skipped in this dry run"]],
    );
    assert.equal(ctl.runs.length, 1);
    assert.equal(ctl.runs[0].botId, "coder");
    assert.equal(ctl.runs[0].jobId, r.jobId);
    assert.match(ctl.runs[0].prompt, /^Dry run: work on the ticket DASH-12/);
  });

  it("says what's missing", async () => {
    const { ctl } = fakeCtl();
    assert.deepEqual(await ctl.dryRun(WS, { input: { text: "" } }), {
      error: "Say what the first step works on.",
    });
    assert.deepEqual(
      await ctl.dryRun(WS, {
        skip: ["triage", "coder", "reviewer"],
        input: { text: "x" },
      }),
      { error: "Include a bot step to run." },
    );
    assert.equal(ctl.runs.length, 0);
  });

  it("checks only the included bots' setup; a value given here counts", async () => {
    const { ctl } = fakeCtl({
      setup: {
        ok: false,
        problems: [
          { botId: "reviewer", bot: "Reviewer", text: "GitHub isn't working" },
          {
            kind: "setting",
            setting: "repoUrl",
            text: "Repository URL is empty",
          },
        ],
      },
    });
    await ctl.dryRun(WS, {
      skip: ["reviewer"],
      input: { kind: "text", text: "Do it" },
      values: { repoUrl: "https://x" },
    });
    await tick();
    assert.equal(ctl.runs.length, 1);
  });

  it("a failing setup of an included bot fails the job before it runs", async () => {
    const { ctl } = fakeCtl({
      setup: {
        ok: false,
        problems: [
          { botId: "coder", bot: "Coder", text: "GitHub isn't working" },
        ],
      },
    });
    const r = await ctl.dryRun(WS, { input: { kind: "text", text: "Do it" } });
    await tick();
    assert.equal(ctl.runs.length, 0);
    const step = jobs
      .get(r.jobId)
      .steps.find((s) => s.botName === "Setup check");
    assert.equal(step.status, "failed");
  });
});

describe("_dryRunPass", () => {
  it("passes a skipped bot's handoff straight on and lists it", async () => {
    const { ctl } = fakeCtl();
    const job = jobs.startJob({
      workspaceId: WS,
      test: true,
      dryRun: { skip: ["coder"], values: {} },
    });
    const event = {
      eventType: botEventType(TRIAGE, "completed"),
      originBotId: "triage",
      chain: ["triage"],
      depth: 1,
      workspaceId: WS,
      jobId: job.id,
      content: { output: "HANDOFF from Triage" },
    };
    assert.equal(ctl._dryRunPass(CODER, event), true);
    const s = jobs.get(job.id).steps.find((x) => x.botId === "coder");
    assert.equal(s.status, "skipped");
    assert.equal(s.summary, "Skipped in this dry run");
    assert.equal(ctl.published.length, 1);
    const msg = ctl.published[0];
    assert.equal(msg.eventType, botEventType(CODER, "completed"));
    assert.equal(msg.jobId, job.id);
    assert.equal(msg.content.output, "HANDOFF from Triage");
    // Whose handoff it is: the bot before it.
    assert.equal(msg.passedFrom, "triage");
  });

  it("runs a bot it doesn't skip, and outside a dry run", () => {
    const { ctl } = fakeCtl();
    const dry = jobs.startJob({ workspaceId: WS, dryRun: { skip: ["coder"] } });
    const plain = jobs.startJob({ workspaceId: WS });
    const ev = (jobId) => ({
      eventType: botEventType(CODER, "completed"),
      originBotId: "coder",
      workspaceId: WS,
      jobId,
      content: { output: "x" },
    });
    assert.equal(ctl._dryRunPass(REVIEWER, ev(dry.id)), false);
    assert.equal(ctl._dryRunPass(CODER, ev(plain.id)), false);
    assert.equal(ctl.published.length, 0);
  });

  it("a failure handed to a skipped bot goes no further", () => {
    const { ctl } = fakeCtl();
    const job = jobs.startJob({ workspaceId: WS, dryRun: { skip: ["coder"] } });
    const event = {
      eventType: botEventType(TRIAGE, "failed"),
      originBotId: "triage",
      workspaceId: WS,
      jobId: job.id,
      content: {},
    };
    assert.equal(ctl._dryRunPass(CODER, event), true);
    assert.equal(ctl.published.length, 0);
  });
});

describe("_dryRunOpts", () => {
  it("a dry run's job gives its run's values; others nothing", () => {
    const { ctl } = fakeCtl();
    const dry = jobs.startJob({
      workspaceId: WS,
      dryRun: { values: { repoUrl: "https://x" } },
    });
    const plain = jobs.startJob({ workspaceId: WS });
    assert.deepEqual(ctl._dryRunOpts(dry.id), {
      runValues: { repoUrl: "https://x" },
    });
    assert.deepEqual(ctl._dryRunOpts(plain.id), {});
    assert.deepEqual(ctl._dryRunOpts(null), {});
    assert.equal(jobs.get(plain.id).test, undefined);
  });
});

describe("_dryRunBot", () => {
  it("leaves out skipped checks and puts the run-only values on top", () => {
    const { ctl } = fakeCtl();
    const job = jobs.startJob({
      workspaceId: WS,
      dryRun: { skip: ["coder:step_c2"], values: { repoUrl: "https://x" } },
    });
    const team = { declared: [{ name: "repoUrl" }], values: {} };
    const out = ctl._dryRunBot(CODER, team, job.id);
    assert.deepEqual(
      out.bot.checks.steps.map((s) => s.name),
      ["Lint passes"],
    );
    assert.deepEqual(out.team.values, { repoUrl: "https://x" });
    // Not a dry run: as it is.
    const plain = jobs.startJob({ workspaceId: WS });
    const same = ctl._dryRunBot(CODER, team, plain.id);
    assert.equal(same.bot, CODER);
    assert.equal(same.team, team);
  });
});

describe("handleEvent in a dry run (the real controller)", () => {
  const made = [];
  afterEach(() => {
    made.length = 0;
  });

  it("a skipped bot isn't run; the bot after it gets the handoff", async () => {
    const c = Object.create(botController);
    made.push(c);
    c._ready = true;
    c._appId = null;
    c._jobs = jobs;
    c._store = {
      list: () => BOTS,
      get: (id) => BOTS.find((b) => b.id === id) || null,
      getTeamSettings: () => ({}),
    };
    c._runner = { listActive: () => [] };
    c._checkJobs = { checkingFor: () => false };
    c._pause = { isPaused: () => false };
    c._budgets = { isOverBudget: () => false };
    c._dispatcher = { shouldDispatch: () => true, note() {} };
    c._broadcast = () => {};
    const ran = [];
    c._runEvent = (bot, event) => {
      ran.push({ bot: bot.id, passedFrom: event.passedFrom || null });
      return Promise.resolve({ status: "completed" });
    };
    const job = jobs.startJob({
      workspaceId: WS,
      test: true,
      dryRun: { skip: ["coder"], values: {} },
    });
    c.handleEvent({
      eventType: botEventType(TRIAGE, "completed"),
      originBotId: "triage",
      chain: ["triage"],
      depth: 1,
      workspaceId: WS,
      jobId: job.id,
      content: { output: "HANDOFF" },
    });
    await tick(30);
    assert.deepEqual(ran, [{ bot: "reviewer", passedFrom: "triage" }]);
    const steps = jobs.get(job.id).steps;
    assert.ok(
      steps.some(
        (s) => s.botId === "coder" && s.summary === "Skipped in this dry run",
      ),
    );
  });

  it("past a skipped bot, the next one starts on the handoff before it", () => {
    const gate = require("./botLedgerMethods")._handOnGate;
    const steps = [
      {
        botId: "triage",
        botName: "Triage",
        status: "done",
        ledger: { read: "ok", handoff: { a: 1 } },
      },
      { botId: "coder", botName: "Coder", status: "skipped" },
    ];
    const blocked = [];
    const ctl = {
      usesHandoffs: () => true,
      _jobs: {
        get: () => ({ id: "j", steps }),
        blockStep: (_id, b) => blocked.push(b),
      },
    };
    const event = {
      jobId: "j",
      eventType: "bot[coder].completed",
      originBotId: "coder",
    };
    const next = { id: "reviewer", name: "Reviewer", workspaceId: WS };
    assert.equal(
      gate.call(ctl, next, { ...event, passedFrom: "triage" }),
      true,
    );
    assert.equal(gate.call(ctl, next, event), false);
    assert.equal(blocked.length, 1);
  });
});
