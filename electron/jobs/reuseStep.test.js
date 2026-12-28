/**
 * reuseStep.test.js — Run again re-checks each bot's passed work and
 * reuses it when its checks still pass (DASH-185).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  sameHandoff,
  earlierStep,
  reusePlan,
  answerOf,
  reusedLine,
  reusedRecord,
  recheckNote,
  reusedVerdict,
  earlierVerdict,
  isOnceCheck,
} = require("./reuseStep");
const { checksFlow } = require("../bots/botChecks");

const plan = { status: "ok", plan: { cause: "null date" } };
const handon = { kind: "handon", by: "Triage", label: "Completed" };

const step = (o = {}) => ({
  id: `s_${o.botId || "pl"}`,
  botId: "pl",
  botName: "Planner",
  status: "done",
  summary: "Planned it.",
  handoff: plan,
  why: handon,
  ...o,
});

const job = (o = {}) => ({
  id: "job_1",
  try: 2,
  steps: [],
  tries: [{ try: 1, status: "failed", steps: [step()] }],
  ...o,
});

const bot = (checks) => ({
  id: "pl",
  name: "Planner",
  workspaceId: "ws",
  ...(checks ? { checks } : {}),
});
const cmd = (name, extra = {}) => ({
  kind: "check",
  name,
  check: { kind: "command", command: "true", ...extra },
});
const flowOf = (steps, opts = {}) =>
  checksFlow(bot(steps ? { steps, onFail: "retry", maxTries: 2 } : null), opts);

describe("reusePlan (DASH-185)", () => {
  it("reuses a passed step with a handoff, listing its checks to run again", () => {
    const flow = flowOf([cmd("Plan names the cause")]);
    const p = reusePlan({ job: job(), botId: "pl", flow, why: handon });
    assert.equal(p.reuse, true);
    assert.equal(p.fromTry, 1);
    assert.deepEqual(
      p.checks.map((c) => c.name),
      ["Plan names the cause"],
    );
    assert.equal(p.noChecks, false);
  });

  it("runs it for real on a first try, or when started over", () => {
    assert.equal(reusePlan({ job: job({ try: 1 }), botId: "pl" }).reuse, false);
    const p = reusePlan({ job: job({ startOver: true }), botId: "pl" });
    assert.equal(p.reuse, false);
    assert.match(p.reason, /started over/);
  });

  it("runs it for real when its last try failed, it never ran, or it handed nothing on", () => {
    const failed = job({
      tries: [{ try: 1, steps: [step({ status: "failed" })] }],
    });
    assert.match(
      reusePlan({ job: failed, botId: "pl" }).reason,
      /its last try \(try 1\) didn't pass/,
    );
    assert.match(
      reusePlan({ job: job(), botId: "pr" }).reason,
      /didn't run in an earlier try/,
    );
    const none = job({
      tries: [{ try: 1, steps: [step({ handoff: undefined })] }],
    });
    assert.match(
      reusePlan({ job: none, botId: "pl" }).reason,
      /handed nothing/,
    );
    const clipped = job({
      tries: [{ try: 1, steps: [step({ handoff: { clipped: true } })] }],
    });
    assert.match(reusePlan({ job: clipped, botId: "pl" }).reason, /too big/);
  });

  it("uses the bot's step in the newest try it was in (a failure there wins)", () => {
    const j = job({
      try: 3,
      tries: [
        { try: 1, steps: [step()] },
        { try: 2, steps: [step({ status: "failed" })] },
      ],
    });
    assert.equal(reusePlan({ job: j, botId: "pl" }).reuse, false);
  });

  it("a step that was itself reused points at the try that really did the work", () => {
    const j = job({
      try: 3,
      tries: [
        { try: 1, steps: [step()] },
        { try: 2, steps: [step({ reused: { fromTry: 1 } })] },
      ],
    });
    assert.equal(earlierStep(j, "pl").fromTry, 1);
    assert.equal(reusePlan({ job: j, botId: "pl" }).fromTry, 1);
  });

  it("a hand-on is only reused for the same hand-on (not its bot before's failure)", () => {
    const p = reusePlan({
      job: job(),
      botId: "pl",
      why: { kind: "handon", by: "Triage", label: "Failed" },
    });
    assert.equal(p.reuse, false);
    assert.match(p.reason, /started another way/);
  });

  it("a check that only makes sense right after its bot runs: the bot runs", () => {
    const gone = flowOf([
      cmd("The ticket's folder is gone", { ifNoWorkspace: "run" }),
    ]);
    const p = reusePlan({ job: job(), botId: "pl", flow: gone });
    assert.equal(p.reuse, false);
    assert.match(p.reason, /"The ticket's folder is gone" only makes sense/);
    const once = flowOf([{ ...cmd("Posted once"), once: true }]);
    assert.equal(
      reusePlan({ job: job(), botId: "pl", flow: once }).reuse,
      false,
    );
    assert.equal(isOnceCheck(once.steps[1]), true);
  });

  it("a bot with no checks reuses its handoff, unless a bot before it ran for real", () => {
    const p = reusePlan({ job: job(), botId: "pl", flow: null });
    assert.equal(p.reuse, true);
    assert.equal(p.noChecks, true);
    // Its team's built-in Handoff check isn't a check of its own.
    const handoffOnly = flowOf(null, { handoff: true });
    assert.equal(
      reusePlan({ job: job(), botId: "pl", flow: handoffOnly }).noChecks,
      true,
    );
    const after = reusePlan({
      job: job({ realFrom: { botName: "Workspace Bot" } }),
      botId: "pl",
      flow: null,
    });
    assert.equal(after.reuse, false);
    assert.match(after.reason, /Workspace Bot ran for real in this try/);
    // A bot with checks lets them decide, after a real run too.
    const own = reusePlan({
      job: job({ realFrom: { botName: "Workspace Bot" } }),
      botId: "pl",
      flow: flowOf([cmd("Plan names the cause")]),
    });
    assert.equal(own.reuse, true);
  });

  it("a reviewer's verdict on another commit isn't reused", () => {
    const flow = flowOf([{ kind: "reviewer", name: "Reviewer", botId: "rev" }]);
    const j = job({
      tries: [{ try: 1, steps: [step({ head: "aaaaaaa1" })] }],
    });
    const p = reusePlan({ job: j, botId: "pl", flow, head: "bbbbbbb2" });
    assert.equal(p.reuse, false);
    assert.match(
      p.reason,
      /Reviewer judged commit aaaaaaa; the work is at bbbbbbb now/,
    );
    const same = reusePlan({ job: j, botId: "pl", flow, head: "aaaaaaa1" });
    assert.equal(same.reuse, true);
    assert.deepEqual(
      same.reviewers.map((r) => r.name),
      ["Reviewer"],
    );
  });

  it("an approval is reused with the handoff it approved", () => {
    const flow = flowOf([{ kind: "you", name: "You approve the plan" }]);
    const p = reusePlan({ job: job(), botId: "pl", flow });
    assert.equal(p.reuse, true);
    assert.deepEqual(reusedRecord(p, []).approvals, ["You approve the plan"]);
  });
});

describe("what a reused step hands on and says", () => {
  it("hands on the run's whole answer, else its prose and handoff put back", () => {
    assert.equal(answerOf(step(), "The whole answer"), "The whole answer");
    const a = answerOf(step());
    assert.match(a, /^Planned it\.\n\n```json\n/);
    assert.match(a, /"cause": "null date"/);
    assert.equal(answerOf(step({ handoff: { clipped: true } })), "");
  });

  it("knows where the reused work's pictures are, however often it's reused", () => {
    const of = (st) =>
      reusedRecord({ fromTry: 1, step: st, approvals: [], reviewers: [] });
    assert.equal(of(step({ goalId: "g1" })).goalId, "g1");
    assert.equal(of(step({ reused: { goalId: "g1" } })).goalId, "g1");
    assert.equal("goalId" in of(step()), false);
  });

  it("says where it's from and what was checked again", () => {
    const p = reusePlan({
      job: job(),
      botId: "pl",
      flow: flowOf([cmd("Plan names the cause")]),
    });
    const r = reusedRecord(p, [
      { name: "Plan names the cause", pass: true, reason: "exit 0" },
    ]);
    assert.deepEqual(r.checks, [
      { name: "Plan names the cause", pass: true, reason: "exit 0" },
    ]);
    assert.equal(reusedLine(r), "Reused from try 1 · checks passed again");
    assert.equal(
      reusedLine({ fromTry: 2, noChecks: true }),
      "Reused from try 2 · it has no checks, so its handoff was reused",
    );
  });

  it("tells a bot that runs for real what failed when it was checked again", () => {
    const n = recheckNote({
      fromTry: 1,
      failed: { name: "On the ticket's branch", reason: "the folder is gone" },
    });
    assert.match(
      n,
      /work you handed on in try 1 again before running you, and "On the ticket's branch" failed now: the folder is gone\./,
    );
    assert.match(
      recheckNote({ reason: "its last try (try 1) didn't pass" }),
      /couldn't reuse your earlier work \(its last try \(try 1\) didn't pass\)/,
    );
  });
});

describe("reusedVerdict: a bot that ran for real (DASH-185)", () => {
  const you = { id: "step_c1", kind: "you", name: "You approve" };
  const reviewer = {
    id: "step_c2",
    kind: "bot",
    name: "Reviewer",
    judgment: true,
  };

  it("reuses the approval when its new handoff is the one approved", () => {
    const r = reusedVerdict({
      job: job(),
      botId: "pl",
      step: you,
      handoff: plan,
    });
    assert.match(
      r.summary,
      /Reused from try 1: you approved this same handoff then\./,
    );
  });

  it("asks again when its handoff changed", () => {
    const changed = { status: "ok", plan: { cause: "time zone" } };
    assert.equal(
      reusedVerdict({ job: job(), botId: "pl", step: you, handoff: changed }),
      null,
    );
  });

  it("reuses a reviewer's verdict on the same work, at the same commit", () => {
    const j = job({ tries: [{ try: 1, steps: [step({ head: "abc1234" })] }] });
    assert.match(
      reusedVerdict({
        job: j,
        botId: "pl",
        step: reviewer,
        handoff: plan,
        head: "abc1234",
      }).summary,
      /Reviewer passed this same work then/,
    );
    assert.equal(
      reusedVerdict({
        job: j,
        botId: "pl",
        step: reviewer,
        handoff: plan,
        head: "def5678",
      }),
      null,
    );
  });

  it("never on a first try, when started over, or for a plain check", () => {
    assert.equal(
      reusedVerdict({
        job: job({ try: 1 }),
        botId: "pl",
        step: you,
        handoff: plan,
      }),
      null,
    );
    assert.equal(
      reusedVerdict({
        job: job({ startOver: true }),
        botId: "pl",
        step: you,
        handoff: plan,
      }),
      null,
    );
    assert.equal(
      reusedVerdict({
        job: job(),
        botId: "pl",
        step: { id: "step_c3", kind: "check", name: "x" },
        handoff: plan,
      }),
      null,
    );
  });

  it("compares handoffs whatever their keys' order", () => {
    assert.equal(
      sameHandoff({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 }),
      true,
    );
    assert.equal(sameHandoff({ a: 1 }, { a: 2 }), false);
    assert.equal(sameHandoff(null, { a: 1 }), false);
  });
});

describe("reusedVerdict: a reviewer that asked (DASH-206)", () => {
  const reviewer = {
    id: "step_c2",
    kind: "bot",
    name: "Plan Reviewer",
    judgment: true,
  };
  const j = () => job({ tries: [{ try: 1, steps: [step({ goalId: "g1" })] }] });
  const ask = { stepId: "step_c2", status: "needs-you", verdict: "ask" };

  it("an ask nobody answered is judged again", () => {
    assert.equal(earlierVerdict([ask], "step_c2"), "ask");
    assert.equal(
      reusedVerdict({
        job: j(),
        botId: "pl",
        step: reviewer,
        handoff: plan,
        recordsOf: () => [ask],
      }),
      null,
    );
  });

  it("an ask you approved is reused, and says so", () => {
    const records = [ask, { by: "you", status: "done", stepId: "step_c2" }];
    assert.equal(earlierVerdict(records, "step_c2"), "ask-answered");
    assert.match(
      reusedVerdict({
        job: j(),
        botId: "pl",
        step: reviewer,
        handoff: plan,
        recordsOf: () => records,
      }).summary,
      /Plan Reviewer asked you about this same work then, and you approved it/,
    );
  });

  it("a pass is reused as before; with no records kept, as before too", () => {
    const passed = [{ stepId: "step_c2", status: "passed" }];
    assert.equal(earlierVerdict(passed, "step_c2"), "pass");
    assert.match(
      reusedVerdict({
        job: j(),
        botId: "pl",
        step: reviewer,
        handoff: plan,
        recordsOf: () => passed,
      }).summary,
      /passed this same work then/,
    );
    assert.match(
      reusedVerdict({
        job: j(),
        botId: "pl",
        step: reviewer,
        handoff: plan,
        recordsOf: () => null,
      }).summary,
      /passed this same work then/,
    );
    assert.equal(earlierVerdict(null, "step_c2"), null);
  });
});
