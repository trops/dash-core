/**
 * reviewAsk.test.js — a reviewer in a bot's checks can say "ask"
 * (DASH-206): it's unsure, so the user decides with the reviewer's reason,
 * whatever onFail is. Through the real ledger, goal tools and runner:
 *
 *   Triage (its work) → Plan Reviewer → [Approve the plan, when on]
 *
 * With the "you" step there, an ask lands on it (one approval); without
 * it, the job waits at the reviewer, where Approve goes on and Send back
 * returns the work to Triage with the note. Pass and fail work as before.
 * A reviewer that ends its answer with "VERDICT: …" and no done record
 * has its verdict recorded by Dash.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createGoalStore } = require("../goals/goalStore");
const { handleGoalTool } = require("../goals/goalTools");
const { createFlowRunner, stepPrompt } = require("./flowRunner");
const { checksFlow, workOutput, WORK_STEP } = require("../bots/botChecks");
const { afterStep, afterUserInFlow, reviewAskOf } = require("./flowMoves");
const { buildInput } = require("../checks/stepInput");

const settle = () => new Promise((r) => setImmediate(r));

const triage = (approvePlans, onFail = "retry") => ({
  id: "bot_triage",
  name: "Triage",
  workspaceId: "ws1",
  checks: {
    steps: [
      {
        id: "step_review",
        kind: "reviewer",
        name: "Plan Reviewer",
        botId: "bot_rev",
      },
      {
        id: "step_you",
        kind: "you",
        name: "Approve the plan",
        when: approvePlans ? "yes" : "no",
      },
    ],
    onFail,
    maxTries: 3,
  },
});

let dir;
let goals;
let runner;
let verdict;
let runs;

function start(flow, reuseVerdict = null) {
  runner = createFlowRunner({
    store: goals,
    runBot: async (botId, opts) => {
      runs.push({ botId, opts });
      const { taskId } = opts.goal;
      if (botId === "bot_triage") {
        goals.writeStepRecord(taskId, {
          stepId: WORK_STEP,
          status: "passed",
          summary: "Answered again",
          output: workOutput("Plan v2"),
          bot: { botId, botName: "Triage" },
        });
        return { status: "completed" };
      }
      const c = {
        workspaceId: "ws1",
        botId: "bot_rev",
        botName: "Plan Reviewer",
      };
      if (verdict.text) {
        // No done record: the verdict is its answer's last line.
        return {
          status: "completed",
          botName: "Plan Reviewer",
          output: verdict.text,
        };
      }
      handleGoalTool(goals, c, "claim_task", { taskId });
      const r = handleGoalTool(goals, c, "write_done", {
        taskId,
        status: verdict.status,
        summary: verdict.summary,
      });
      assert.equal(r.isError, false, r.text);
      return { status: "completed" };
    },
    runCheck: async () => ({ pass: true }),
    reuseVerdict,
  });
  const r = goals.createGoal({
    workspaceId: "ws1",
    title: "Triage: DASH-1",
    body: "Plan DASH-1.",
    createdBy: { botId: "bot_triage", botName: "Triage" },
    flow,
    startAfter: {
      stepId: WORK_STEP,
      botId: "bot_triage",
      botName: "Triage",
      summary: "Did the work",
      output: workOutput("Plan v1"),
    },
  });
  assert.ok(r.goal, r.error);
  return r.goal;
}

const taskOf = (goal) => goals.getGoal(goal.id).tasks[0];

async function drive(goal, done) {
  for (let i = 0; i < 20; i++) {
    runner.pass();
    for (let j = 0; j < 5; j++) await settle();
    if (done(taskOf(goal))) break;
  }
  return taskOf(goal);
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-review-ask-"));
  goals = createGoalStore({ root: path.join(dir, "goals") });
  runs = [];
  verdict = { status: "passed", summary: "Reuses useStatusTokens" };
});

afterEach(() => {
  if (runner) runner.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("a reviewer's verdict: pass | fail | ask (DASH-206)", () => {
  it("the reviewer is told the verdict shape, so its instructions needn't", () => {
    const flow = checksFlow(triage(false));
    const step = flow.steps.find((s) => s.id === "step_review");
    const goal = { id: "g", title: "T", flow };
    const task = { id: "task_1", round: 1, maxRounds: 3, history: [] };
    const prompt = stepPrompt({
      goal,
      task,
      step,
      input: { input: {}, from: {} },
    });
    assert.match(prompt, /"passed".*"failed".*"ask"/s);
    assert.match(prompt, /VERDICT: PASS/);
    assert.match(prompt, /VERDICT: ASK/);
    assert.doesNotMatch(prompt, /"needs-you" if you need the user/);
  });

  it("approvePlans off: a pass goes straight on, with no approval", async () => {
    const goal = start(checksFlow(triage(false)));
    const task = await drive(goal, (t) => t.status === "done");
    assert.equal(task.status, "done");
  });

  it("approvePlans off: an ask waits for you at the reviewer, whatever onFail", async () => {
    for (const onFail of ["retry", "stop", "you"]) {
      verdict = { status: "ask", summary: "The ticket leaves the colour open" };
      const goal = start(checksFlow(triage(false, onFail)));
      const task = await drive(goal, (t) => t.status === "needs-you");
      assert.equal(task.status, "needs-you", onFail);
      assert.equal(task.stepId, "step_review");
      const last = task.history[task.history.length - 1];
      assert.equal(last.verdict, "ask");
      assert.equal(last.status, "needs-you");
      assert.equal(last.summary, "The ticket leaves the colour open");
      assert.equal(task.round, 1, "an ask isn't a failed try");
      assert.ok(reviewAskOf(goals.getGoal(goal.id).flow, task));
      runner.stop();
    }
  });

  it("Approve at an ask goes on past the reviewer", async () => {
    verdict = { status: "ask", summary: "Risky: it deletes data" };
    const goal = start(checksFlow(triage(false)));
    const task = await drive(goal, (t) => t.status === "needs-you");
    const r = goals.userAction(task.id, "done");
    assert.ok(!r.error, r.error);
    assert.equal(r.task.status, "done");
  });

  it("Send back at an ask returns the work to the bot with your note", async () => {
    verdict = { status: "ask", summary: "Which repo?" };
    const goal = start(checksFlow(triage(false)));
    let task = await drive(goal, (t) => t.status === "needs-you");
    const r = goals.userAction(task.id, {
      type: "send-back",
      reason: "Use dash-core",
    });
    assert.ok(!r.error, r.error);
    assert.equal(r.task.stepId, WORK_STEP);
    assert.equal(r.task.round, 2);
    const g = goals.getGoal(goal.id);
    const input = buildInput({
      goal: g,
      task: r.task,
      flow: g.flow,
      stepId: WORK_STEP,
    });
    assert.equal(input.fix.reason, "Use dash-core");
    assert.equal(input.fix.byYou, true);
    // Triage answers again; the reviewer now passes it.
    verdict = { status: "passed", summary: "Good" };
    task = await drive(goal, (t) => t.status === "done");
    assert.equal(task.status, "done");
    const triageRun = runs.filter((x) => x.botId === "bot_triage").pop();
    assert.match(triageRun.opts.prompt, /Use dash-core/);
  });

  it("approvePlans on: an ask lands on the approval step, so you decide once", async () => {
    verdict = { status: "ask", summary: "Security change" };
    const goal = start(checksFlow(triage(true)));
    const task = await drive(goal, (t) => t.status === "ready");
    assert.equal(task.status, "ready");
    assert.equal(task.stepId, "step_you");
    assert.equal(task.history[task.history.length - 1].verdict, "ask");
    const r = goals.userAction(task.id, "done");
    assert.equal(r.task.status, "done");
  });

  it("approvePlans on: a pass still waits for your approval", async () => {
    const goal = start(checksFlow(triage(true)));
    const task = await drive(goal, (t) => t.status === "ready");
    assert.equal(task.stepId, "step_you");
    assert.equal(task.history[task.history.length - 1].status, "passed");
  });

  it("a fail goes back to the bot as before", async () => {
    verdict = { status: "failed", summary: "Hard-codes a colour" };
    const goal = start(checksFlow(triage(false)));
    const task = await drive(goal, (t) => (t.round || 1) > 1);
    assert.ok(task.round >= 2);
    assert.equal(
      task.history.find((r) => r.stepId === "step_review").status,
      "failed",
    );
    assert.ok(runs.some((x) => x.botId === "bot_triage"));
  });

  it("a verdict line at the end of its answer is recorded when it wrote no record", async () => {
    verdict = {
      text: "I read the plan.\n\nVERDICT: ASK — the ticket leaves the layout open",
    };
    const goal = start(checksFlow(triage(false)));
    const task = await drive(goal, (t) => t.status === "needs-you");
    const last = task.history[task.history.length - 1];
    assert.equal(last.verdict, "ask");
    assert.equal(last.summary, "the ticket leaves the layout open");
    assert.equal(last.botName, "Plan Reviewer");
    assert.equal(
      runs.filter((x) => x.botId === "bot_rev").length,
      1,
      "not started again",
    );
  });

  it("an ask at the approval step is never answered by an earlier try's approval", async () => {
    verdict = { status: "ask", summary: "Unsure" };
    let asked = 0;
    const goal = start(checksFlow(triage(true)), (g, t, step) => {
      if (step.kind === "you") asked += 1;
      return step.kind === "you" ? { summary: "Reused" } : null;
    });
    const task = await drive(goal, (t) => t.status === "ready");
    runner.pass();
    await settle();
    assert.equal(taskOf(goal).status, "ready");
    assert.equal(asked, 0);
    assert.equal(task.stepId, "step_you");
  });
});

describe("flowMoves: ask", () => {
  const flow = checksFlow(triage(false));
  it("only a reviewer of a bot's checks can ask", () => {
    const r = afterStep(flow, { stepId: WORK_STEP, round: 1 }, "ask");
    assert.match(r.error, /Only a reviewer/);
  });
  it("Approve / Send back only at an ask, not at other needs-you", () => {
    const task = {
      stepId: "step_review",
      status: "needs-you",
      round: 1,
      history: [{ stepId: "step_review", status: "needs-you" }],
    };
    assert.ok(afterUserInFlow(flow, task, "done").error);
    const asked = {
      ...task,
      history: [{ stepId: "step_review", status: "needs-you", verdict: "ask" }],
    };
    assert.equal(afterUserInFlow(flow, asked, "done").status, "done");
    assert.equal(afterUserInFlow(flow, asked, "send-back").stepId, WORK_STEP);
  });
});
