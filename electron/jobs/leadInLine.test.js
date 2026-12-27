/**
 * leadInLine.test.js — a lead in the middle of a workflow line (DASH-312).
 *
 * The approved Workflow board: Triage → Planner (the team's lead) → "You
 * approve the plan" → Coder. The real botController._run, the real event
 * publisher and the real checks (ledger + flow runner), with stand-in bot
 * runs (no model calls):
 *
 *   - handed on by Triage, the Planner's work waits for your approval,
 *     then goes on to the Coder, all in one job;
 *   - a Planner run that fails or is stopped hands nothing on;
 *   - a lead that isn't in the line keeps today's behaviour (nothing on the
 *     bus);
 *   - talking to the Planner in Dash (the rail) never starts the Coder.
 *
 * Electron is stubbed like jobWiring.test.js.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-leadinline-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_leadinline__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_leadinline__"] = {
  id: "__stub_electron_leadinline__",
  filename: "__stub_electron_leadinline__",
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
const { createJobStore } = require("./jobStore");
const { createJobTracker } = require("./jobTracker");
const { leadInLine, leadTalks } = require("./chainJobs");
const {
  botEventType,
  causeFromEvent,
  sourceFromEvent,
} = require("../bots/botEvents");
const { matchSubscriptions } = require("../bots/eventMatcher");
const { isHandOn } = require("../bots/triggerActions");
const BotEventPublisher = require("../bots/BotEventPublisher");
const { createCheckJobs } = require("../bots/checkJobs");
const { createGoalStore } = require("../goals/goalStore");
const { createFlowRunner } = require("../flows/flowRunner");
const { runCheck } = require("../checks/checkRunner");

goalController.release = () => {};

const settle = () => new Promise((r) => setImmediate(r));
async function until(fn, tries = 300) {
  for (let i = 0; i < tries; i++) {
    if (fn()) return true;
    await settle();
  }
  return false;
}

let dir;
let timers;
let bots;
let sent;
let goals;
let flows;

/** The board's line: Triage → Planner (lead) → You approve → Coder. */
function boardLine() {
  const triage = { id: "bot_triage", name: "Triage", workspaceId: "ws1" };
  const planner = {
    id: "bot_planner",
    role: "lead",
    name: "Planner",
    workspaceId: "ws1",
    subscriptions: [{ eventType: botEventType(triage, "completed") }],
    checks: { steps: [{ kind: "you", name: "You approve the plan" }] },
  };
  const coder = {
    id: "bot_coder",
    name: "Coder",
    workspaceId: "ws1",
    subscriptions: [{ eventType: botEventType(planner, "completed") }],
  };
  return { triage, planner, coder };
}

function fakeCtl(list) {
  bots = Object.fromEntries(list.map((b) => [b.id, b]));
  const active = new Map(); // botId → finish
  const store = {
    get: (id) => bots[id] || null,
    list: () => Object.values(bots),
  };
  const publisher = new BotEventPublisher({
    publish: (msg) => sent.push(msg),
    providerType: () => null,
  });
  goals = createGoalStore({
    root: path.join(dir, "goals"),
    onChange: (change) => {
      checkJobs.onChange(change);
      flows.schedule();
    },
  });
  const checkJobs = createCheckJobs({
    goals: () => goals,
    getBot: (id) => bots[id] || null,
    publisher,
    patchRun: () => {},
    getRuns: () => [],
  });
  // A step sent back starts its bot again, as the app does.
  flows = createFlowRunner({
    store: goals,
    runCheck: (check, input, ctx) => runCheck(check, input, ctx),
    runBot: (botId, opts) => ctl._run(botId, opts),
  });
  flows.start();
  const ctl = {
    _store: store,
    _jobs: createJobTracker({
      store: createJobStore({ root: path.join(dir, "jobs") }),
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
      // A run stays going until the test finishes it (no model calls).
      run: (botId, opts) =>
        new Promise((resolve) => {
          active.set(botId, (output, record = null) => {
            active.delete(botId);
            if (output) opts.emit({ type: "text", text: output });
            resolve({
              status: "completed",
              output,
              startedAt: `t${Date.now()}`,
              trigger: opts.trigger || "manual",
              ...(record || {}),
            });
          });
        }),
    },
    _events: publisher,
    _checkJobs: checkJobs,
    _broadcast() {},
    _broadcastRunActive() {},
    _sendNotice() {},
    _recordRunIssues() {},
    running: (botId) => active.has(botId),
    finish: (botId, output, record) => active.get(botId)(output, record),
  };
  ctl._run = botController._run.bind(ctl);
  ctl._handOnJob = botController._handOnJob.bind(ctl);
  ctl._gateTeamJob = botController._gateTeamJob.bind(ctl);
  ctl._teamBusy = () => false;
  ctl._asUserRun = (botId, start) => start();
  ctl.jobAhead = botController.jobAhead.bind(ctl);
  /**
   * The hand-on part of handleEvent: each bot whose hand-on subscription
   * the event matches runs, joining the event's job.
   */
  ctl.dispatch = (msg) =>
    matchSubscriptions(Object.values(bots), msg, {
      excludeBotId: msg.originBotId,
    })
      .filter(({ sub }) => isHandOn(sub))
      .map(({ bot }) =>
        ctl._run(bot.id, {
          prompt: `Handed on: ${msg.content.output}`,
          trigger: "event",
          cause: causeFromEvent(msg),
          source: sourceFromEvent(bot, msg),
        }),
      );
  return ctl;
}

const eventsOf = (botId, event) =>
  sent.filter(
    (m) => m.originBotId === botId && String(m.eventType).endsWith(`.${event}`),
  );

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-leadinline-"));
  timers = [];
  sent = [];
});
afterEach(() => {
  if (flows) flows.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Triage runs and hands on to the Planner: the Planner's run, going. */
async function untilPlannerRuns(ctl, b) {
  const triageRun = ctl._run(b.triage.id, {
    prompt: "Take the next ticket",
    trigger: "schedule",
  });
  ctl.finish(b.triage.id, "DASH-1: size M, label engine");
  await triageRun;
  const [done] = eventsOf(b.triage.id, "completed");
  assert.ok(done, "Triage's work went on");
  const [plannerRun] = ctl.dispatch(done);
  assert.ok(ctl.running(b.planner.id), "the Planner was handed Triage's work");
  return { plannerRun, jobId: done.jobId };
}

describe("a lead in the middle of the line (DASH-312)", () => {
  it("Planner → You approve the plan → Coder, in one job", async () => {
    const b = boardLine();
    const ctl = fakeCtl([b.triage, b.planner, b.coder]);
    const { plannerRun, jobId } = await untilPlannerRuns(ctl, b);
    assert.ok(jobId, "Triage's run started the line's job");
    // While the Planner works, the job shows the Coder still to come.
    assert.deepEqual(ctl.jobAhead(jobId), [
      { botId: b.coder.id, botName: "Coder" },
    ]);
    ctl.finish(b.planner.id, "Plan: 1. parse 2. store 3. test");
    await plannerRun;
    // Held for the approval stop: nothing goes on yet.
    assert.equal(eventsOf(b.planner.id, "completed").length, 0);
    const [goal] = goals.listGoals({ workspaceId: "ws1" });
    assert.ok(goal, "the Planner's work waits at its checks");
    assert.equal(goal.flow.botId, b.planner.id);
    assert.ok(await until(() => goals.getGoal(goal.id).tasks[0]));
    // You approve the plan.
    goals.userAction(goals.getGoal(goal.id).tasks[0].id, "done");
    assert.ok(await until(() => eventsOf(b.planner.id, "completed").length));
    const [planned] = eventsOf(b.planner.id, "completed");
    assert.match(planned.content.output, /Plan: 1\. parse/);
    assert.equal(planned.jobId, jobId, "the plan goes on in the same job");
    const [coderRun] = ctl.dispatch(planned);
    assert.ok(coderRun, "the Coder is handed the plan");
    ctl.finish(b.coder.id, "Built it");
    await coderRun;
    assert.deepEqual(
      ctl._jobs.get(jobId).steps.map((s) => s.botName),
      ["Triage", "Planner", "Coder"],
    );
  });

  it("a plan you send back is written again, and that one goes on", async () => {
    const b = boardLine();
    const ctl = fakeCtl([b.triage, b.planner, b.coder]);
    const { plannerRun, jobId } = await untilPlannerRuns(ctl, b);
    ctl.finish(b.planner.id, "Plan: 1. parse");
    await plannerRun;
    const [goal] = goals.listGoals({ workspaceId: "ws1" });
    const task = () => goals.getGoal(goal.id).tasks[0];
    const stop = () => {
      const t = task();
      const at = t && goal.flow.steps.find((x) => x.id === t.stepId);
      return !!at && at.kind === "you";
    };
    assert.ok(await until(stop));
    goals.userAction(task().id, { type: "send-back", reason: "Add a test" });
    assert.ok(await until(() => ctl.running(b.planner.id)), "it plans again");
    ctl.finish(b.planner.id, "Plan: 1. parse 2. test");
    // Its new answer is the work now: it waits for you again.
    assert.ok(await until(stop));
    assert.equal(ctl.running(b.planner.id), false);
    assert.equal(eventsOf(b.planner.id, "completed").length, 0);
    goals.userAction(task().id, "done");
    assert.ok(await until(() => eventsOf(b.planner.id, "completed").length));
    const [planned] = eventsOf(b.planner.id, "completed");
    assert.match(planned.content.output, /2\. test/);
    assert.equal(planned.jobId, jobId);
  });

  it("a Planner run that fails hands nothing on", async () => {
    const b = boardLine();
    const ctl = fakeCtl([b.triage, b.planner, b.coder]);
    const { plannerRun } = await untilPlannerRuns(ctl, b);
    ctl.finish(b.planner.id, "", { status: "failed", error: "boom" });
    await plannerRun;
    await settle();
    assert.equal(eventsOf(b.planner.id, "completed").length, 0);
    assert.equal(goals.listGoals({ workspaceId: "ws1" }).length, 0);
    for (const msg of sent) ctl.dispatch(msg);
    assert.equal(ctl.running(b.coder.id), false, "the Coder never starts");
  });

  it("a Planner run that's stopped hands nothing on", async () => {
    const b = boardLine();
    const ctl = fakeCtl([b.triage, b.planner, b.coder]);
    const { plannerRun } = await untilPlannerRuns(ctl, b);
    ctl.finish(b.planner.id, "Half a plan", { status: "stopped" });
    await plannerRun;
    await settle();
    assert.equal(eventsOf(b.planner.id, "completed").length, 0);
    assert.equal(goals.listGoals({ workspaceId: "ws1" }).length, 0);
    for (const msg of sent) ctl.dispatch(msg);
    assert.equal(ctl.running(b.coder.id), false, "the Coder never starts");
  });
});

describe("a lead outside the line keeps today's behaviour", () => {
  it("a lead not in the line puts nothing on the bus", async () => {
    const lead = {
      id: "bot_lead",
      role: "lead",
      name: "Lead",
      workspaceId: "ws1",
      subscriptions: [{ eventType: "Widget[w1].clicked" }],
      checks: { steps: [{ kind: "you", name: "You approve" }] },
    };
    const ctl = fakeCtl([lead]);
    // A widget's event, not a teammate's hand-on.
    const p = ctl._run(lead.id, {
      prompt: "Clicked",
      trigger: "event",
      source: { eventType: "Widget[w1].clicked", originBotId: null },
    });
    ctl.finish(lead.id, "Answered");
    await p;
    assert.deepEqual(sent, []);
    assert.equal(goals.listGoals({ workspaceId: "ws1" }).length, 0);
  });

  it("a hand-on from another dashboard's bot isn't the lead's line", async () => {
    const other = { id: "bot_other", name: "Other", workspaceId: "ws2" };
    const b = boardLine();
    const ctl = fakeCtl([other, b.planner, b.coder]);
    const p = ctl._run(b.planner.id, {
      prompt: "From elsewhere",
      trigger: "event",
      source: { originBotId: other.id },
    });
    ctl.finish(b.planner.id, "Answered");
    await p;
    assert.equal(eventsOf(b.planner.id, "completed").length, 0);
    assert.equal(goals.listGoals({ workspaceId: "ws1" }).length, 0);
  });

  it("talking to the Planner in Dash (the rail) never starts the Coder", async () => {
    const b = boardLine();
    const ctl = fakeCtl([b.triage, b.planner, b.coder]);
    const p = ctl._run(b.planner.id, {
      prompt: "What's next on the board?",
      trigger: "manual",
      conversationId: "conv_1",
    });
    ctl.finish(b.planner.id, "Plan: talk it over first");
    await p;
    await settle();
    assert.deepEqual(sent, [], "the rail's answer never goes on the bus");
    assert.equal(goals.listGoals({ workspaceId: "ws1" }).length, 0);
    assert.equal(ctl.running(b.coder.id), false);
  });
});

describe("leadInLine", () => {
  const store = (list) => ({
    get: (id) => list.find((b) => b.id === id) || null,
  });
  const lead = { id: "l", role: "lead", workspaceId: "ws1" };
  const mate = { id: "m", workspaceId: "ws1" };
  const away = { id: "a", workspaceId: "ws2" };
  const s = store([lead, mate, away]);

  it("is a teammate's hand-on to the lead", () => {
    assert.equal(
      leadInLine(s, lead, { trigger: "event", source: { originBotId: "m" } }),
      true,
    );
  });

  it("isn't a chat, ask, schedule, widget event, fresh run, or another team's bot", () => {
    const no = [
      { trigger: "manual", conversationId: "c" },
      { trigger: "ask" },
      { trigger: "schedule" },
      { trigger: "event", source: { originBotId: null } },
      { trigger: "event", source: { originBotId: "m", fresh: true } },
      { trigger: "event", source: { originBotId: "a" } },
      { trigger: "event", source: { originBotId: "l" } },
      { trigger: "event" },
    ];
    for (const opts of no) assert.equal(leadInLine(s, lead, opts), false);
  });

  it("isn't a bot that isn't a lead", () => {
    assert.equal(
      leadInLine(s, mate, { trigger: "event", source: { originBotId: "m" } }),
      false,
    );
  });

  it("leadTalks: a lead's run off the line is a conversation; a step isn't", () => {
    const line = { trigger: "event", source: { originBotId: "m" } };
    assert.equal(leadTalks(s, "l", { trigger: "manual" }), true);
    assert.equal(leadTalks(s, "l", line), false);
    const flow = { trigger: "flow" };
    assert.equal(leadTalks(s, "l", { ...flow, ownWork: true }), false);
    assert.equal(leadTalks(s, "l", flow), true);
    assert.equal(leadTalks(s, "m", { trigger: "manual" }), false);
    assert.equal(leadTalks(s, "nobody", line), false);
  });
});
