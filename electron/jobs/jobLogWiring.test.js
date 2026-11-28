/**
 * jobLogWiring.test.js — the job step log's wiring (DASH-168): a check's
 * command streams what it prints (teeSpawn), a logged check says it
 * started and how it ended, and the bot controller finds a goal's step,
 * reads a step's log (this try's or an earlier one's) and the bots still
 * to come.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-joblog-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_joblog__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_joblog__"] = {
  id: "__stub_electron_joblog__",
  filename: "__stub_electron_joblog__",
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
const { teeSpawn, runLoggedCheck } = require("../controller/flowController");
const { runCommand } = require("../checks/kinds/command");
const { createJobLog } = require("./jobLog");
const { flowHandlers } = require("../flows/flowHandlers");
const { JOBS_STEP_LOG, JOBS_AHEAD } = require("../events/flowEvents");
const { botEventType } = require("../bots/botEvents");

const manual = { setTimer: () => 1, clearTimer: () => {} };

describe("a check's output, as it prints it", () => {
  it("teeSpawn hands each piece on and the check still gets it all", async () => {
    const pieces = [];
    const res = await runCommand(
      {
        command: `node -e "console.log('one'); console.error('two')"`,
      },
      {},
      {
        cwd: stubDir,
        tmpDir: stubDir,
        spawn: teeSpawn((t) => pieces.push(t)),
      },
    );
    assert.equal(res.pass, true);
    const all = pieces.join("");
    assert.match(all, /one/);
    assert.match(all, /two/);
    assert.match(res.output, /one/);
  });

  it("runLoggedCheck says it started and how it ended", async () => {
    const said = [];
    const log = {
      start: () => said.push("start"),
      output: () => {},
      end: (r) => said.push(`end:${r.pass}`),
    };
    const res = await runLoggedCheck(
      { kind: "rules", rules: [] },
      { input: {} },
      { log },
    );
    assert.equal(typeof res.pass, "boolean");
    assert.deepEqual(said, ["start", `end:${res.pass}`]);
    // No log: it runs as before.
    const plain = await runLoggedCheck({ kind: "nope" }, {}, {});
    assert.equal(plain.pass, false);
  });
});

describe("botController's step logs", () => {
  const setUp = () => {
    const jobs = {
      job_1: {
        id: "job_1",
        status: "running",
        leadId: null,
        steps: [{ id: "step_b", botId: "coder", goalId: "goal_1" }],
        tries: [{ try: 1, steps: [{ id: "step_a", botId: "coder" }] }],
      },
    };
    const ctl = Object.create(botController);
    ctl._jobs = {
      get: (id) => jobs[id] || null,
      jobForGoal: (g) => (g === "goal_1" ? "job_1" : null),
    };
    ctl._jobLog = createJobLog({ root: tempDir("joblog-ctl-"), ...manual });
    const triage = { id: "triage", name: "Triage", workspaceId: "ws" };
    const coder = {
      id: "coder",
      name: "Coder",
      workspaceId: "ws",
      subscriptions: [{ eventType: botEventType(triage, "completed") }],
    };
    const pr = {
      id: "pr",
      name: "PR Bot",
      workspaceId: "ws",
      subscriptions: [{ eventType: botEventType(coder, "completed") }],
    };
    const bots = [triage, coder, pr];
    ctl._store = {
      get: (id) => bots.find((b) => b.id === id) || null,
      list: () => bots,
    };
    return { ctl, jobs };
  };

  it("a goal's check goes on the step it belongs to", () => {
    const { ctl } = setUp();
    const log = ctl.checkLog("goal_1", {
      id: "validate",
      name: "Validate passes",
      round: 2,
    });
    log.start();
    log.output("Jest: 12 passed\n");
    log.end({ pass: true, reason: "Passed (exit 0)", ms: 4200, exitCode: 0 });
    const { events } = ctl.jobStepLog("job_1", "step_b");
    assert.deepEqual(
      events.map((e) => e.type),
      ["check", "check-output", "check-end"],
    );
    assert.equal(events[0].name, "Validate passes");
    assert.equal(events[2].round, 2);
    assert.equal(events[2].ms, 4200);
    // A goal with no job: nothing happens, nothing throws.
    ctl.checkLog("goal_x", { id: "c" }).start();
  });

  it("reads an earlier try's step, and never another job's", () => {
    const { ctl } = setUp();
    ctl._logStep(
      { jobId: "job_1", stepId: "step_a" },
      { type: "text", who: "Coder", text: "try 1" },
    );
    assert.equal(ctl.jobStepLog("job_1", "step_a").events[0].text, "try 1");
    assert.deepEqual(ctl.jobStepLog("job_1", "step_zzz").events, []);
    assert.deepEqual(ctl.jobStepLog("job_2", "step_a").events, []);
  });

  it("names the bots still to come in its chain", () => {
    const { ctl, jobs } = setUp();
    assert.deepEqual(ctl.jobAhead("job_1"), [
      { botId: "pr", botName: "PR Bot" },
    ]);
    jobs.job_1.status = "done";
    assert.deepEqual(ctl.jobAhead("job_1"), []);
  });

  it("is reachable over the checks window's IPC map", () => {
    const handlers = flowHandlers();
    assert.equal(typeof handlers[JOBS_STEP_LOG], "function");
    assert.equal(typeof handlers[JOBS_AHEAD], "function");
  });
});

describe("a check's output never carries its token", () => {
  const { hideToken } = require("../controller/flowController");
  it("hides it, even split across pieces", () => {
    const out = [];
    const token = "ghp_abcdefghijklmnop";
    const h = hideToken((t) => out.push(t), token);
    h.write("remote: https://x:ghp_abcdef");
    h.write("ghijklmnop@github.com ok\n");
    h.flush();
    const all = out.join("");
    assert.equal(all, "remote: https://x:[GitHub token]@github.com ok\n");
  });
  it("passes text on as is without a token", () => {
    const out = [];
    const h = hideToken((t) => out.push(t), null);
    h.write("a");
    h.flush();
    assert.deepEqual(out, ["a"]);
  });
});
