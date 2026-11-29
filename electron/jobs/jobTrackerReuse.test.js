/**
 * jobTrackerReuse.test.js — what a job keeps of a rerun's reuse (DASH-185):
 * a reused step's record, why a bot ran for real and where real work
 * restarted, the commit a step passed at, and Start over.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createJobStore } = require("./jobStore");
const { createJobTracker } = require("./jobTracker");

let dir;
let jobs;
let timers;
const settle = () => {
  for (const t of timers.splice(0)) t.fn();
};
beforeEach(() => {
  timers = [];
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-jobreuse-"));
  jobs = createJobTracker({
    store: createJobStore({ root: dir }),
    setTimer: (fn) => {
      const t = { fn };
      timers.push(t);
      return t;
    },
    clearTimer: () => {},
  });
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function failedJob() {
  const job = jobs.startJob({
    workspaceId: "w",
    leadName: "Ticket Bot",
    title: "t",
  });
  jobs.startStep(job.id, { botId: "tb", botName: "Ticket Bot" });
  jobs.endStep(job.id, {
    botId: "tb",
    record: { status: "failed", error: "403" },
  });
  settle();
  assert.equal(jobs.get(job.id).status, "failed");
  return job.id;
}

describe("a job's rerun record (DASH-185)", () => {
  it("a reused step keeps where it's from and its checks, cut to size", () => {
    const id = failedJob();
    assert.ok(jobs.restartJob(id));
    timers.length = 0;
    jobs.startStep(id, { botId: "tb", botName: "Ticket Bot" });
    const step = jobs.endStep(id, {
      botId: "tb",
      record: {
        status: "completed",
        output: 'Took it.\n\n```json\n{"status":"ok"}\n```',
        reused: {
          fromTry: "1",
          checks: [{ name: "x".repeat(200), pass: true, reason: "ok" }, null],
          approvals: ["You approve"],
          extra: "dropped",
        },
      },
    });
    assert.equal(step.status, "done");
    assert.equal(step.reused.fromTry, 1);
    assert.equal(step.reused.checks.length, 1);
    assert.equal(step.reused.checks[0].name.length, 80);
    assert.deepEqual(step.reused.approvals, ["You approve"]);
    assert.equal(step.reused.extra, undefined);
    assert.deepEqual(step.handoff, { status: "ok" });
  });

  it("the first bot that runs for real is where real work restarted; a new try forgets it", () => {
    const id = failedJob();
    // Not on a first try.
    assert.equal(jobs.ranForReal(id, jobs.get(id).steps[0].id, "x"), null);
    assert.ok(jobs.restartJob(id));
    timers.length = 0;
    const a = jobs.startStep(id, { botId: "wb", botName: "Workspace Bot" });
    const b = jobs.startStep(id, { botId: "co", botName: "Coder" });
    jobs.ranForReal(id, a.id, "Its check failed.");
    jobs.ranForReal(id, b.id, "Its check failed too.");
    const job = jobs.get(id);
    assert.deepEqual(job.realFrom, {
      stepId: a.id,
      botName: "Workspace Bot",
      reason: "Its check failed.",
    });
    assert.equal(job.steps[1].rerunWhy, "Its check failed too.");
    jobs.endStep(id, { botId: "wb", record: { status: "failed", error: "x" } });
    jobs.endStep(id, { botId: "co", record: { status: "failed", error: "x" } });
    settle();
    assert.ok(jobs.restartJob(id, { startOver: true }));
    assert.equal(jobs.get(id).realFrom, undefined);
    assert.equal(jobs.get(id).startOver, true);
  });

  it("keeps the commit a step passed at, only a real sha", () => {
    const id = failedJob();
    const sid = jobs.get(id).steps[0].id;
    assert.equal(jobs.setStepHead(id, sid, "not a sha"), null);
    jobs.setStepHead(id, sid, "abc1234def");
    assert.equal(jobs.get(id).steps[0].head, "abc1234def");
  });
});
