/**
 * botChecks.test.js — a bot's own checks as saved and as the job's flow
 * (bot-checks PRD, DASH-9): cleaning, validation, the flow made from them
 * (fail arrows, you step), a job's title and source, what's handed on,
 * what the bot is told when its work comes back, and what the lead hears.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  cleanBotChecks,
  checksError,
  checksFlow,
  isChecksFlow,
  jobTitle,
  jobSource,
  handedOn,
  passedWork,
  retryPrompt,
  WORK_STEP,
} = require("./botChecks");
const { validateBotDefinition, withDefaults } = require("./botSchema");
const { checkedAnswer, jobMarker } = require("./teamTools");
const { inputStep } = require("../flows/flowModel");

const RULES = {
  kind: "rules",
  rules: [{ type: "required", field: "input.answer" }],
};

describe("a bot's checks as saved", () => {
  it("is null with no steps: the work goes straight on", () => {
    assert.equal(cleanBotChecks(null), null);
    assert.equal(cleanBotChecks({ steps: [] }), null);
    assert.equal(cleanBotChecks({ steps: [{ kind: "nope" }] }), null);
    assert.equal(withDefaults({}).checks, null);
  });

  it("keeps the steps in order with defaults for the rest", () => {
    const c = cleanBotChecks({
      steps: [
        { kind: "check", name: "Filled in", check: RULES },
        { kind: "reviewer", botId: "bot_r" },
        { kind: "you" },
      ],
    });
    assert.deepEqual(
      c.steps.map((s) => [s.kind, s.name]),
      [
        ["check", "Filled in"],
        ["reviewer", "Reviewer"],
        ["you", "You approve"],
      ],
    );
    assert.equal(c.onFail, "retry");
    assert.equal(c.maxTries, 3);
    assert.equal(c.handsOn, "answer");
    assert.equal(
      cleanBotChecks({ steps: [{ kind: "you" }], maxTries: 50 }).maxTries,
      10,
    );
  });

  it("drops a check with no known settings, and never reuses the work step's id", () => {
    const c = cleanBotChecks({
      steps: [
        { kind: "check", check: { kind: "unknown" } },
        { kind: "you", id: WORK_STEP },
      ],
    });
    assert.equal(c.steps.length, 1);
    assert.notEqual(c.steps[0].id, WORK_STEP);
  });

  it("keeps a step's own onFail and tries, and refuses a bad one (DASH-213)", () => {
    const c = cleanBotChecks({
      steps: [
        { kind: "check", check: RULES, onFail: "stop", maxTries: 50 },
        { kind: "check", check: RULES, onFail: "later" },
        { kind: "check", check: RULES },
      ],
    });
    assert.equal(c.steps[0].onFail, "stop");
    assert.equal(c.steps[0].maxTries, 10);
    assert.equal("onFail" in c.steps[1], false);
    assert.equal("onFail" in c.steps[2], false);
    assert.equal("maxTries" in c.steps[2], false);
    assert.match(
      checksError({
        steps: [{ kind: "check", name: "Lint", check: RULES, onFail: "x" }],
      }),
      /onFail of "Lint"/,
    );
    assert.match(
      checksError({
        steps: [{ kind: "check", name: "Lint", check: RULES, maxTries: 0 }],
      }),
      /maxTries of "Lint"/,
    );
    assert.equal(
      checksError({
        steps: [{ kind: "check", check: RULES, onFail: "you", maxTries: 2 }],
      }),
      null,
    );
  });

  it("is validated with the bot", () => {
    const bot = (checks) =>
      validateBotDefinition(
        withDefaults({ name: "B", instructions: "Do it", checks }),
      );
    assert.equal(bot(null).valid, true);
    assert.equal(bot({ steps: [{ kind: "check", check: RULES }] }).valid, true);
    assert.match(bot([]).errors.join(), /checks must be an object/);
    assert.match(
      bot({ steps: [{ kind: "check" }] }).errors.join(),
      /a check needs settings/,
    );
    assert.match(bot({ steps: [], onFail: "later" }).errors.join(), /onFail/);
    assert.equal(
      checksError({ steps: [{ kind: "you" }], handsOn: "summary" }),
      null,
    );
  });
});

describe("the flow a job follows", () => {
  const bot = {
    id: "bot_w",
    name: "Writer",
    workspaceId: "ws1",
    checks: {
      steps: [
        { kind: "check", name: "Filled in", check: RULES },
        { kind: "reviewer", name: "Reads clearly", botId: "bot_r" },
        { kind: "you" },
      ],
    },
  };

  it("is the bot's work, then each check, with fail arrows back to it", () => {
    const flow = checksFlow(bot);
    assert.ok(isChecksFlow(flow));
    assert.equal(flow.botId, "bot_w");
    assert.deepEqual(
      flow.steps.map((s) => s.kind),
      ["bot", "check", "bot", "you"],
    );
    assert.equal(flow.steps[0].id, WORK_STEP);
    assert.equal(flow.steps[2].judgment, true);
    assert.equal(flow.steps[3].sendBackTo, WORK_STEP);
    const fails = flow.edges.filter((e) => e.kind === "fail");
    assert.deepEqual(
      fails.map((e) => [e.from, e.to]),
      [
        [flow.steps[1].id, WORK_STEP],
        [flow.steps[2].id, WORK_STEP],
      ],
    );
  });

  it("has no fail arrows when a fail comes to you or stops it", () => {
    for (const onFail of ["you", "stop"]) {
      const flow = checksFlow({ ...bot, checks: { ...bot.checks, onFail } });
      assert.equal(flow.edges.filter((e) => e.kind === "fail").length, 0);
      assert.equal(flow.onFail, onFail);
    }
  });

  it("follows a step's own onFail over the bot's (DASH-213)", () => {
    const steps = (a, b) => [
      { kind: "check", name: "A", check: RULES, ...a },
      { kind: "reviewer", name: "B", botId: "bot_r", ...b },
    ];
    // A retry bot: a stop step has no fail arrow.
    const retry = checksFlow({
      ...bot,
      checks: { steps: steps({ onFail: "stop" }, {}), onFail: "retry" },
    });
    assert.deepEqual(
      retry.edges.filter((e) => e.kind === "fail").map((e) => e.from),
      [retry.steps[2].id],
    );
    assert.equal(retry.steps[1].onFail, "stop");
    assert.equal(retry.steps[2].onFail, undefined);
    // A stop bot: a retry step gets one, with its own tries.
    const stop = checksFlow({
      ...bot,
      checks: {
        steps: steps({ onFail: "retry", maxTries: 2 }, {}),
        onFail: "stop",
      },
    });
    assert.deepEqual(
      stop.edges.filter((e) => e.kind === "fail").map((e) => e.from),
      [stop.steps[1].id],
    );
    assert.equal(stop.steps[1].maxTries, 2);
  });

  it("carries no onFail on a step that has none", () => {
    for (const onFail of ["retry", "stop"]) {
      const flow = checksFlow({ ...bot, checks: { ...bot.checks, onFail } });
      for (const s of flow.steps) {
        assert.equal("onFail" in s, false);
        assert.equal("maxTries" in s, false);
      }
      assert.equal(
        flow.edges.filter((e) => e.kind === "fail").length,
        onFail === "retry" ? 2 : 0,
      );
    }
  });

  it("gives a check after the reviewer the work, not the verdict", () => {
    const flow = checksFlow({
      ...bot,
      checks: {
        steps: [
          { kind: "reviewer", botId: "bot_r" },
          { kind: "check", check: RULES },
        ],
      },
    });
    assert.equal(inputStep(flow, flow.steps[2].id).id, WORK_STEP);
  });

  it("is null for a bot with no checks", () => {
    assert.equal(checksFlow({ id: "bot_x", name: "X" }), null);
  });

  it("never has a reviewer with no bot, or the bot reviewing itself", () => {
    assert.match(
      checksError({ steps: [{ kind: "reviewer" }] }),
      /needs the bot that reviews/,
    );
    assert.match(
      checksError({ steps: [{ kind: "reviewer", botId: "bot_w" }] }, "bot_w"),
      /can't review its own work/,
    );
    const flow = checksFlow({
      ...bot,
      checks: {
        steps: [
          { kind: "reviewer", botId: "bot_w" },
          { kind: "reviewer" },
          { kind: "you" },
        ],
      },
    });
    assert.deepEqual(
      flow.steps.map((s) => s.kind),
      ["bot", "you"],
    );
  });

  it("leaves a flow's own reviewer as the input after it", () => {
    const { normalizeFlow } = require("../flows/flowModel");
    const flow = normalizeFlow({
      steps: [
        { id: "step_b", kind: "bot", name: "Builder" },
        { id: "step_r", kind: "bot", name: "Reviewer", judgment: true },
        { id: "step_c", kind: "check", name: "Lint", check: RULES },
      ],
      edges: [
        { from: "step_b", to: "step_r", kind: "next" },
        { from: "step_r", to: "step_c", kind: "next" },
      ],
    });
    assert.equal(inputStep(flow, "step_c").id, "step_r");
  });
});

describe("a job", () => {
  it("is titled by the bot and what it was asked", () => {
    assert.equal(
      jobTitle(
        { name: "Coordinator" },
        { prompt: "\n  Put together tomorrow's brief\nmore" },
      ),
      "Coordinator: Put together tomorrow's brief",
    );
    assert.equal(
      jobTitle({ name: "Coordinator" }, { trigger: "schedule" }),
      "Coordinator: its scheduled run",
    );
    assert.ok(
      jobTitle({ name: "B" }, { prompt: "x".repeat(400) }).length <= 120,
    );
  });

  it("says where it came from", () => {
    assert.deepEqual(jobSource({ via: "lead:bot_l", trigger: "ask" }), {
      kind: "lead",
      ref: "bot_l",
    });
    assert.deepEqual(jobSource({ trigger: "catch-up" }), { kind: "schedule" });
    assert.deepEqual(jobSource({ trigger: "event" }), { kind: "event" });
  });

  it("hands on the whole answer, or its first paragraph", () => {
    const text = "Summary line.\n\nThe rest of it.";
    assert.equal(handedOn({ handsOn: "answer" }, text), text);
    assert.equal(handedOn({ handsOn: "summary" }, text), "Summary line.");
  });

  it("tells the bot what it was asked, its last answer and what failed", () => {
    const task = {
      round: 2,
      maxRounds: 3,
      history: [
        { stepId: WORK_STEP, status: "passed", output: { answer: "Draft 1" } },
      ],
    };
    assert.equal(passedWork(task), "Draft 1");
    const p = retryPrompt({
      goal: { body: "Write the brief" },
      task,
      input: {
        fix: { step: "Filled in", reason: "answer is empty", details: null },
      },
    });
    assert.match(p, /try 2 of 3/);
    assert.match(p, /What you were asked:\nWrite the brief/);
    assert.match(p, /Your last answer:\nDraft 1/);
    assert.match(p, /"Filled in" failed: answer is empty/);
    const byYou = retryPrompt({
      goal: {},
      task,
      input: { fix: { step: "You", reason: "Shorter", byYou: true } },
    });
    assert.match(byYou, /The user sent it back: Shorter/);
  });
});

describe("what the lead hears", () => {
  it("ends with which job it was (the conversation shows its checks)", () => {
    assert.equal(jobMarker("goal_x1"), '\n<job id="goal_x1"/>');
    assert.equal(jobMarker('g"><x'), '\n<job id="gx"/>');
    assert.equal(jobMarker(null), "");
  });
  const job = { goalId: "goal_x", title: "Writer: the brief" };
  it("gets the answer once it passed", () => {
    const t = checkedAnswer("Writer", {
      ...job,
      state: "passed",
      round: 2,
      output: "Brief",
    });
    assert.match(
      t,
      /^Writer's answer \(it passed its checks on try 2\):\nBrief$/,
    );
  });
  it("hears where the work is otherwise", () => {
    assert.match(
      checkedAnswer("Writer", { ...job, state: "waiting" }),
      /waiting for the user to approve it \(the job "Writer: the brief" in Jobs\)/,
    );
    assert.match(
      checkedAnswer("Writer", {
        ...job,
        state: "needs-you",
        reason: "Too long",
      }),
      /didn't pass its checks.*Last check that failed: Too long/,
    );
    assert.match(
      checkedAnswer("Writer", { ...job, state: "stopped" }),
      /nothing was handed on/,
    );
    assert.match(
      checkedAnswer("Writer", { ...job, state: "checking" }),
      /still going through its checks/,
    );
  });
});

describe("a paused bot finishes a job already started (DASH-12)", () => {
  const { flowBotHooks, finishesJob } = require("../flows/flowBotHooks");
  const fakeCtl = () => {
    const calls = [];
    return {
      calls,
      _run: (botId, opts) => {
        calls.push(["run", botId, opts.via]);
        return Promise.resolve({ status: "completed" });
      },
      _asJobRun: (botId, start) => {
        calls.push(["asJob", botId]);
        return start();
      },
    };
  };

  it("knows a checks job's runs by their flow", () => {
    assert.equal(finishesJob({ via: "flow:checks_bot_w" }), true);
    assert.equal(finishesJob({ via: "flow:flow_123" }), false);
    assert.equal(finishesJob({}), false);
  });

  it("runs a checks job's step as part of work already started", async () => {
    const ctl = fakeCtl();
    await flowBotHooks(ctl).runBot("bot_w", {
      prompt: "Fix it",
      via: "flow:checks_bot_w",
    });
    assert.deepEqual(ctl.calls, [
      ["asJob", "bot_w"],
      ["run", "bot_w", "flow:checks_bot_w"],
    ]);
  });

  it("passes on that a run is the bot's own work again (DASH-208)", async () => {
    const seen = [];
    const ctl = {
      _run: (botId, opts) => {
        seen.push(opts.ownWork === true);
        return Promise.resolve({ status: "completed" });
      },
    };
    await flowBotHooks(ctl).runBot("bot_w", { via: "x", ownWork: true });
    await flowBotHooks(ctl).runBot("bot_r", { via: "x" });
    assert.deepEqual(seen, [true, false]);
  });

  it("any other run starts as it always did", async () => {
    const ctl = fakeCtl();
    await flowBotHooks(ctl).runBot("bot_w", { via: "flow:flow_123" });
    assert.deepEqual(ctl.calls, [["run", "bot_w", "flow:flow_123"]]);
  });
});

// DASH-140: a self-test's checks are told so, since what it skipped (a
// comment, a push) isn't there to check.
describe("a self-test's checks know it (DASH-140)", () => {
  const { flowBotHooks } = require("../flows/flowBotHooks");
  const ctl = (test) => ({
    _jobs: {
      jobForGoal: () => "job_1",
      contextOf: () => ({ item: { id: "DASH-97" }, workspace: null }),
      isTest: () => test,
    },
  });

  it("a test job's context says test: true", () => {
    assert.deepEqual(flowBotHooks(ctl(true)).jobContext("g"), {
      item: { id: "DASH-97" },
      workspace: null,
      test: true,
    });
  });

  it("a real job's context is as before", () => {
    assert.deepEqual(flowBotHooks(ctl(false)).jobContext("g"), {
      item: { id: "DASH-97" },
      workspace: null,
    });
  });
});

// "If it fails → Send back → To: <bot>" (DASH-337): a check names the bot
// its failures go back to; its job then ends at the failure.
describe("a check's send back (DASH-337)", () => {
  const RULE = {
    kind: "check",
    name: "Review approved",
    check: {
      kind: "rules",
      rules: [{ type: "required", field: "input.answer", on: true }],
    },
  };
  it("keeps backTo on a check, not on a stop", () => {
    const c = cleanBotChecks({
      steps: [
        { ...RULE, backTo: "bot_coder" },
        { kind: "you", name: "You approve", backTo: "bot_coder" },
      ],
    });
    assert.equal(c.steps[0].backTo, "bot_coder");
    assert.equal(c.steps[1].backTo, undefined);
  });
  it("a check sending back to another bot stops its job there; to itself it retries", () => {
    const other = checksFlow({
      id: "bot_rev",
      name: "Reviewer",
      workspaceId: "ws",
      checks: { steps: [{ ...RULE, id: "step_c1", backTo: "bot_coder" }] },
    });
    assert.deepEqual(other.sendBack, { step_c1: "bot_coder" });
    const step = other.steps.find((s) => s.id === "step_c1");
    assert.equal(step.onFail, "stop");
    assert.equal(
      other.edges.some((e) => e.from === "step_c1" && e.kind === "fail"),
      false,
    );
    const self = checksFlow({
      id: "bot_rev",
      name: "Reviewer",
      workspaceId: "ws",
      checks: { steps: [{ ...RULE, id: "step_c1", backTo: "bot_rev" }] },
    });
    assert.equal(self.sendBack, undefined);
    assert.equal(
      self.edges.some((e) => e.from === "step_c1" && e.kind === "fail"),
      true,
    );
  });
});

describe("a check from the library (DASH-350)", () => {
  it("keeps its libraryId and the step's own values", () => {
    const c = cleanBotChecks({
      steps: [
        {
          kind: "check",
          name: "Tests pass",
          libraryId: "chk_ab12",
          values: { command: "npm test", "bad key": "x" },
          check: { kind: "command", command: "npm test" },
        },
      ],
    });
    assert.equal(c.steps[0].libraryId, "chk_ab12");
    assert.deepEqual(c.steps[0].values, { command: "npm test" });
  });
  it("drops an id that isn't the library's", () => {
    const c = cleanBotChecks({
      steps: [
        {
          kind: "check",
          libraryId: "../x",
          check: { kind: "command", command: "npm test" },
        },
      ],
    });
    assert.equal(c.steps[0].libraryId, undefined);
  });
});

describe("Keep going (DASH-350, CHK-008)", () => {
  it("a check step may keep going; a bot's whole onFail may not", () => {
    const c = cleanBotChecks({
      onFail: "keep",
      steps: [
        {
          kind: "check",
          onFail: "keep",
          check: { kind: "command", command: "npm test" },
        },
        { kind: "reviewer", botId: "r", onFail: "keep" },
      ],
    });
    assert.equal(c.steps[0].onFail, "keep");
    assert.equal(c.steps[1].onFail, undefined);
    assert.equal(c.onFail, "retry");
    assert.equal(
      checksError({
        steps: [
          {
            kind: "check",
            onFail: "keep",
            check: { kind: "command", command: "npm test" },
          },
        ],
      }),
      null,
    );
    assert.match(checksError({ onFail: "keep", steps: [] }), /onFail/);
  });
  it("its flow step keeps going too", () => {
    const flow = checksFlow({
      id: "b",
      name: "B",
      checks: {
        steps: [
          {
            id: "step_c1",
            kind: "check",
            onFail: "keep",
            check: { kind: "command", command: "npm test" },
          },
        ],
      },
    });
    assert.equal(flow.steps.find((s) => s.id === "step_c1").onFail, "keep");
  });
});
