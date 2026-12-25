/**
 * messageMethods.test.js — what a step does when it passes or fails, and the
 * messages when a job waits or ends (bot-teams TEAM-018 AC30, AC31, AC33).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  methods,
  cleanAfter,
  cleanEndMessage,
  saidBy,
} = require("./messageMethods");

const coder = {
  id: "c",
  name: "Coder",
  workspaceId: "7",
  after: {
    pass: [{ do: "lead" }],
    fail: [{ do: "message", ways: ["way_a"] }],
  },
  checks: { steps: [{ id: "step_ok", name: "Looks right", askIn: ["mac"] }] },
};
const lead = { id: "l", name: "Lead", role: "lead", workspaceId: "7" };

function rig({ bot = coder, team = {}, job = null, jobs = [] } = {}) {
  const sent = [];
  const asked = [];
  const acted = new Set();
  const ctl = {
    ...methods,
    _store: {
      list: () => [bot, lead],
      get: (id) => [bot, lead].find((b) => b.id === id) || null,
      getTeamSettings: () => team,
    },
    _jobs: {
      list: () => jobs,
      get: () => job,
      hasAction: (_id, key) => acted.has(key),
      noteAction: (_id, a) => acted.add(a.key),
    },
    _checkJobs: { stepWaiting: () => "step_ok" },
    _dashboardName: () => "Code Factory",
    askLead: (id, q, o) => asked.push([id, q, o]),
  };
  ctl._initMessages(null);
  ctl._messenger = { stop() {}, send: async (n, o) => sent.push([n, o]) };
  return { ctl, sent, asked };
}
const ev = (name, content = {}, extra = {}) => ({
  eventType: `bot:coder[c].${name}`,
  originBotId: "c",
  jobId: "j",
  content,
  ...extra,
});

describe("what's saved", () => {
  it("each action once; nothing added is null", () => {
    assert.equal(cleanAfter({ pass: [], fail: [{ do: "run" }] }), null);
    assert.deepEqual(
      cleanAfter({
        pass: [{ do: "message" }, { do: "message", ways: ["mac"] }],
      }),
      { pass: [{ do: "message" }], fail: [] },
    );
  });
  it("ways only with Every time", () => {
    assert.deepEqual(cleanEndMessage(null), { when: "same" });
    assert.deepEqual(cleanEndMessage({ when: "never", ways: ["mac"] }), {
      when: "never",
    });
  });
  it("an answer's words, without its handoff's code", () => {
    assert.equal(saidBy('Done.\n```json\n{"a":1}\n```'), "Done.");
  });
});

describe("after a step", () => {
  const job = { id: "j", try: 1 };
  it("fails: a message, the ways picked for it, once per try", () => {
    const { ctl, sent } = rig({ job });
    ctl._afterStep(ev("failed", { error: "2 tests fail\nstack" }));
    ctl._afterStep(ev("failed", { error: "again" }));
    assert.equal(sent.length, 1);
    assert.equal(sent[0][0].title, "Code Factory · Coder failed");
    assert.equal(sent[0][0].body, "2 tests fail");
    assert.deepEqual(sent[0][1], { ways: ["way_a"], always: true });
  });
  it("passes: the lead is told, its words fenced off", () => {
    const { ctl, sent, asked } = rig({ job });
    ctl._afterStep(ev("completed", { output: "Opened the pull request." }));
    assert.equal(sent.length, 0);
    assert.equal(asked[0][0], "l");
    assert.match(asked[0][1], /<<<\nOpened the pull request\.\n>>>/);
    assert.equal(asked[0][2].via, "step");
  });
  it("sent back to another bot, or a test: nothing", () => {
    const { ctl, sent } = rig({ job });
    ctl._afterStep(ev("failed", {}, { sendBackTo: "p" }));
    assert.equal(sent.length, 0);
    const t = rig({ job: { ...job, test: true } });
    t.ctl._afterStep(ev("failed"));
    assert.equal(t.sent.length, 0);
  });
});

describe("a job that moves", () => {
  const step = (o) => ({ id: "s", botId: "c", botName: "Coder", ...o });
  const job = (o) => ({ id: "j", workspaceId: "7", leadId: "l", ...o });

  it("waits: told once, in the check's own ways, again if it waits again", () => {
    const { ctl, sent } = rig();
    const wait = job({
      status: "needs-you",
      steps: [step({ status: "needs-you" })],
    });
    ctl._jobMoved(wait);
    ctl._jobMoved(wait);
    assert.equal(sent.length, 1);
    assert.match(sent[0][0].title, /Coder needs your OK/);
    assert.match(sent[0][0].body, /^Looks right\n/);
    assert.deepEqual(sent[0][1], { ways: ["mac"] });
    ctl._jobMoved(
      job({ status: "running", steps: [step({ status: "running" })] }),
    );
    ctl._jobMoved(wait);
    assert.equal(sent.length, 2);
  });

  it("one already waiting when Dash starts isn't told again", () => {
    const wait = job({
      status: "needs-you",
      steps: [step({ status: "needs-you" })],
    });
    const { ctl, sent } = rig({ jobs: [wait] });
    ctl._jobMoved(wait);
    assert.equal(sent.length, 0);
  });

  it("fails: once, about the same thing as the step's own message", () => {
    const { ctl, sent } = rig({ job: { id: "j", try: 1 } });
    ctl._afterStep(ev("failed", { error: "x" }));
    const end = job({
      status: "failed",
      endedAt: "t",
      steps: [step({ status: "failed", failed: "2 tests fail" })],
    });
    ctl._jobMoved(end);
    ctl._jobMoved(end);
    assert.equal(sent.length, 2);
    assert.equal(sent[0][0].about, sent[1][0].about);
    assert.match(sent[1][0].body, /2 tests fail The job stopped\./);
  });

  it("its workflow decides: never, or every time and where", () => {
    const end = job({
      status: "done",
      endedAt: "t",
      steps: [step({ status: "done", summary: "All good" })],
    });
    const never = rig({ team: { endMessage: { when: "never" } } });
    never.ctl._jobMoved(end);
    assert.equal(never.sent.length, 0);
    const every = rig({
      team: { endMessage: { when: "every", ways: ["mac"] } },
    });
    every.ctl._jobMoved(end);
    assert.deepEqual(every.sent[0][1], { ways: ["mac"], always: true });
  });
});

describe("a bot on its own, no job", () => {
  const alone = (state, team = {}) => {
    const r = rig({ team });
    r.ctl._jobs.jobForGoal = () => null;
    r.ctl._checkJobs = {
      stepWaiting: () => "step_ok",
      workerOf: () => "c",
      stateOf: () => state.now,
    };
    return r;
  };
  const every = { endMessage: { when: "every", ways: ["way_a"] } };

  it("waits: told once, in the check's own ways", () => {
    const state = { now: { state: "waiting" } };
    const { ctl, sent } = alone(state);
    ctl._aloneMoved("g");
    ctl._aloneMoved("g");
    assert.equal(sent.length, 1);
    assert.equal(sent[0][0].kind, "approval");
    assert.match(sent[0][0].body, /^Looks right\n/);
    assert.deepEqual(sent[0][1], { ways: ["mac"] });
    assert.equal(ctl._stillWaits(sent[0][0].wait), true);
    state.now = { state: "passed" };
    assert.equal(ctl._stillWaits(sent[0][0].wait), false);
  });
  it("one in a job is the job's to tell", () => {
    const { ctl, sent } = alone({ now: { state: "waiting" } });
    ctl._jobs.jobForGoal = () => "j";
    ctl._aloneMoved("g");
    assert.equal(sent.length, 0);
  });
  it("its checks fail: once, about the same as the step's own message", () => {
    const { ctl, sent } = alone({
      now: { state: "stopped", reason: "2 tests fail" },
    });
    ctl._afterStep(ev("failed", { error: "2 tests fail" }, { jobId: null }));
    ctl._aloneMoved("g");
    ctl._aloneMoved("g");
    assert.equal(sent.length, 2);
    assert.equal(sent[0][0].about, sent[1][0].about);
    // Its next run is another one.
    ctl._endedAlone({ botId: "c", record: { status: "failed", error: "x" } });
    assert.notEqual(sent[2][0].about, sent[1][0].about);
  });
  it("Run now follows When it ends; a chat only says it failed", () => {
    const { ctl, sent } = alone({ now: { state: "passed" } }, every);
    const record = { status: "completed", output: "All good." };
    ctl._endedAlone({ botId: "c", opts: {}, record });
    assert.equal(sent.length, 1);
    assert.equal(sent[0][0].body, "All good.");
    assert.deepEqual(sent[0][1], { ways: ["way_a"], always: true });
    ctl._endedAlone({ botId: "c", opts: { prompt: "Hi" }, record });
    assert.equal(sent.length, 1);
    ctl._endedAlone({
      botId: "c",
      opts: { prompt: "Hi" },
      record: { status: "failed", error: "No key" },
    });
    assert.equal(sent.pop()[0].body, "Coder: No key");
    const held = { ...record, checks: { goalId: "g" } };
    ctl._endedAlone({
      botId: "c",
      opts: { prompt: "Hi" },
      record: held,
      held: true,
    });
    ctl._aloneMoved("g");
    assert.equal(sent.length, 1);
  });
  it("never: nothing, a failure too", () => {
    const { ctl, sent } = alone(
      { now: { state: "stopped" } },
      { endMessage: { when: "never" } },
    );
    ctl._aloneMoved("g");
    assert.equal(sent.length, 0);
  });
});
