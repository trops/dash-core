"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { stillWorking, whenDone } = require("./stillWorking");
const { createJobTracker } = require("../jobs/jobTracker");

const names = (now) => stillWorking(now).map((w) => w.name);

/** A tracker on a store in memory: the real one's states. */
function tracker(settleMs = 20) {
  const jobs = new Map();
  let n = 0;
  return createJobTracker({
    settleMs,
    store: {
      get: (id) => jobs.get(id) || null,
      list: () => [...jobs.values()],
      save: (j) => jobs.set(j.id, j),
      remove: (id) => jobs.delete(id),
      nextNumber: () => ++n,
    },
  });
}
const AT = "2027-01-01T10:00:00.000Z";

describe("stillWorking", () => {
  it("nothing going", () => {
    assert.deepEqual(stillWorking(), []);
    assert.deepEqual(
      names({ jobs: [{ status: "done", steps: [{ status: "done" }] }] }),
      [],
    );
  });

  it("names each bot once, its job's step included", () => {
    assert.deepEqual(
      names({
        running: [{ id: "b1", name: "Planner" }],
        jobs: [
          {
            status: "running",
            steps: [{ botId: "b1", botName: "Planner", status: "running" }],
          },
          {
            status: "running",
            steps: [{ botId: "b2", botName: "Coder", status: "checking" }],
          },
        ],
      }),
      ["Planner", "Coder"],
    );
  });

  it("a job between two bots is going, then ends", async () => {
    const jobs = tracker();
    const job = jobs.startJob({ workspaceId: "w", leadId: "b1" });
    jobs.startStep(job.id, { botId: "b1", botName: "Planner", runAt: AT });
    jobs.endStep(job.id, {
      botId: "b1",
      runAt: AT,
      record: { status: "completed", output: "ok" },
    });
    // No bot runs here: Dash used to close, and cut the job off.
    assert.deepEqual(names({ jobs: jobs.list() }), ["Planner"]);
    await whenDone({
      list: () => stillWorking({ jobs: jobs.list() }),
      pollMs: 5,
      timeoutMs: 1000,
    });
    assert.equal(jobs.get(job.id).status, "done");
  });

  it("work that waits for the user, and a job in line, don't count", () => {
    assert.deepEqual(
      names({
        jobs: [
          {
            status: "needs-you",
            steps: [{ botId: "b1", status: "needs-you", goalId: "g" }],
          },
          { status: "queued", queued: true, steps: [] },
        ],
      }),
      [],
    );
  });

  it("a build between its steps counts; one waiting or read back doesn't", () => {
    const build = {};
    assert.deepEqual(
      names({ builds: [{ build, state: { status: "running" } }] }),
      ["The Dash team"],
    );
    assert.deepEqual(
      names({
        builds: [
          { build, state: { status: "waiting" } },
          { build: null, state: { status: "running" } },
        ],
      }),
      [],
    );
  });
});

describe("whenDone", () => {
  it("a gap between two pieces of work isn't the end", async () => {
    const seen = [["a"], [], ["b"], [], []];
    assert.equal(await whenDone({ list: () => seen.shift(), pollMs: 1 }), true);
    assert.equal(seen.length, 0);
  });

  it("gives up after the time it's given", async () => {
    assert.equal(
      await whenDone({ list: () => ["a"], pollMs: 1, timeoutMs: 10 }),
      false,
    );
  });
});
