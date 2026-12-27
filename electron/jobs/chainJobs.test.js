/**
 * chainJobs.test.js — a chain that starts from a team's bot is one job
 * (DASH-70), and a scheduled run with nothing to hand on leaves no job
 * behind (DASH-65). Helpers, plus the real botController's
 * _nothingToHandOn on a real job tracker.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-chainjobs-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_chainjobs__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_chainjobs__"] = {
  id: "__stub_electron_chainjobs__",
  filename: "__stub_electron_chainjobs__",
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
const { startsChain, chainStartedBy, chainTitle } = require("./chainJobs");
const { itemFromEvent } = require("./jobContext");
const { createJobTracker } = require("./jobTracker");
const { botEventType } = require("../bots/botEvents");

const TICKET = { id: "t", name: "Ticket Bot", workspaceId: "ws" };
const WORKSPACE = {
  id: "w",
  name: "Workspace Bot",
  workspaceId: "ws",
  subscriptions: [{ eventType: botEventType(TICKET, "completed") }],
};
const LONE = { id: "l", name: "Daily Digest", workspaceId: "ws" };
const store = (bots) => ({ list: () => bots });

function memoryStore() {
  const jobs = new Map();
  return {
    get: (id) => jobs.get(id) || null,
    put: (job) => {
      jobs.set(job.id, job);
      return job;
    },
    save: (job) => {
      jobs.set(job.id, job);
      return job;
    },
    remove: (id) => jobs.delete(id),
    list: () => [...jobs.values()],
  };
}

describe("startsChain (DASH-70)", () => {
  it("a bot another bot on its team listens to starts a chain", () => {
    assert.equal(startsChain(store([TICKET, WORKSPACE, LONE]), TICKET), true);
  });

  it("a bot nobody listens to doesn't (no job per scheduled run)", () => {
    assert.equal(startsChain(store([TICKET, WORKSPACE, LONE]), LONE), false);
  });

  it("listeners on another team don't count", () => {
    const other = { ...WORKSPACE, id: "o", workspaceId: "elsewhere" };
    assert.equal(startsChain(store([TICKET, other]), TICKET), false);
  });

  it("a failed listener counts too (the Reporter)", () => {
    const reporter = {
      id: "r",
      name: "Reporter",
      workspaceId: "ws",
      subscriptions: [{ eventType: botEventType(TICKET, "failed") }],
    };
    assert.equal(startsChain(store([TICKET, reporter]), TICKET), true);
  });

  it("a bot with no team doesn't", () => {
    assert.equal(
      startsChain(store([WORKSPACE]), { ...TICKET, workspaceId: null }),
      false,
    );
  });
});

describe("chainStartedBy (DASH-70)", () => {
  it("says a schedule started it", () => {
    assert.deepEqual(chainStartedBy(TICKET, { trigger: "schedule" }), {
      kind: "schedule",
      label: "Ticket Bot",
    });
    assert.equal(
      chainStartedBy(TICKET, { trigger: "catch-up" }).kind,
      "schedule",
    );
  });

  it("a trigger, or who ran it", () => {
    assert.equal(chainStartedBy(TICKET, { trigger: "event" }).kind, "trigger");
    assert.deepEqual(chainStartedBy(TICKET, { trigger: "manual" }), {
      kind: "you",
      label: "Ticket Bot",
    });
    assert.equal(
      chainStartedBy(TICKET, {}, { kind: "task", label: "slack" }).label,
      "slack",
    );
  });
});

describe("_nothingToHandOn — no empty jobs (DASH-65 + DASH-70)", () => {
  function setup() {
    const jobs = createJobTracker({ store: memoryStore() });
    const c = Object.create(botController);
    c._jobs = jobs;
    c.broadcasts = [];
    c._broadcast = (channel, msg) => c.broadcasts.push({ channel, msg });
    return { c, jobs };
  }

  function chainJob(
    jobs,
    { leadId = null, test = false, item = null, by = "schedule" } = {},
  ) {
    const job = jobs.startJob({
      workspaceId: "ws",
      leadId,
      leadName: "Ticket Bot",
      title: "Ticket Bot: take the next ticket",
      startedBy: { kind: by, label: "Ticket Bot" },
      test,
    });
    if (item) jobs.setItem(job.id, item);
    jobs.startStep(job.id, { botId: TICKET.id, botName: TICKET.name });
    jobs.endStep(job.id, {
      botId: TICKET.id,
      record: { status: "completed", output: "No ticket." },
      checking: { goalId: "goal_1" },
    });
    return job;
  }

  it("a scheduled chain job that only found nothing isn't kept", () => {
    const { c, jobs } = setup();
    const job = chainJob(jobs);
    c._nothingToHandOn({ goalId: "goal_1", reason: "No ticket to take" });
    assert.equal(jobs.get(job.id), null);
    assert.ok(c.broadcasts.some((b) => b.msg && b.msg.status === "deleted"));
  });

  it("a lead's job keeps the step, done, saying why", () => {
    const { c, jobs } = setup();
    const job = chainJob(jobs, { leadId: "lead" });
    c._nothingToHandOn({ goalId: "goal_1", reason: "No ticket to take" });
    const kept = jobs.get(job.id);
    assert.ok(kept);
    assert.equal(kept.steps[0].status, "done");
    // Its checks' words are kept apart (DASH-178): its summary stays
    // what the bot said.
    assert.equal(kept.steps[0].summary, "No ticket.");
    assert.match(
      kept.steps[0].checksSaid,
      /Nothing to hand on: No ticket to take/,
    );
  });

  // DASH-179: a self-test on DASH-145 (already Done) vanished.
  const DONE_ALREADY = {
    goalId: "goal_1",
    ended: "none",
    reason: "Nothing to do: DASH-145 is already Done",
  };

  it("a self-test that had nothing to do is kept, saying why", () => {
    const { c, jobs } = setup();
    const job = chainJob(jobs, { test: true, by: "you" });
    c._nothingToHandOn(DONE_ALREADY);
    const kept = jobs.get(job.id);
    assert.ok(kept, "the self-test's job is kept");
    assert.equal(kept.steps[0].status, "done");
    assert.deepEqual(kept.steps[0].nothing, {
      reason: "DASH-145 is already Done",
    });
    assert.ok(!c.broadcasts.some((b) => b.msg && b.msg.status === "deleted"));
  });

  it("a scheduled job about a work item is kept", () => {
    const { c, jobs } = setup();
    const job = chainJob(jobs, { item: { id: "DASH-145" } });
    c._nothingToHandOn(DONE_ALREADY);
    assert.ok(jobs.get(job.id));
  });

  it("a job you started is kept, even with no item", () => {
    const { c, jobs } = setup();
    const job = chainJob(jobs, { by: "you" });
    c._nothingToHandOn({ goalId: "goal_1", reason: "No ticket to take" });
    const kept = jobs.get(job.id);
    assert.ok(kept);
    assert.deepEqual(kept.steps[0].nothing, { reason: "No ticket to take" });
  });

  it("a split isn't nothing to do", () => {
    const { c, jobs } = setup();
    const job = chainJob(jobs, { leadId: "lead" });
    c._nothingToHandOn({
      goalId: "goal_1",
      ended: "split",
      reason: "Split into DASH-1, DASH-2",
    });
    assert.equal(jobs.get(job.id).steps[0].nothing, undefined);
  });
});

describe("nothing to do, in the job tracker (DASH-179)", () => {
  const { nothingToDo } = require("./jobTracker");

  it("a done job whose last bot had nothing to do says so, with why", () => {
    const jobs = createJobTracker({ store: memoryStore(), settleMs: 0 });
    const job = jobs.startJob({ workspaceId: "ws", test: true });
    jobs.startStep(job.id, { botId: TICKET.id, botName: TICKET.name });
    jobs.endStep(job.id, {
      botId: TICKET.id,
      record: { status: "completed", output: "Done already." },
      checking: { goalId: "g" },
    });
    jobs.checksMoved("g", "passed", "Nothing to do: DASH-145 is already Done", {
      nothing: "DASH-145 is already Done",
    });
    const kept = { ...jobs.get(job.id), status: "done" };
    assert.deepEqual(nothingToDo(kept), {
      botName: "Ticket Bot",
      reason: "DASH-145 is already Done",
    });
    // A failed one, or a step that handed on, isn't.
    assert.equal(nothingToDo({ ...kept, status: "failed" }), null);
    assert.equal(
      nothingToDo({ ...kept, steps: [{ status: "done", botName: "A" }] }),
      null,
    );
    assert.equal(nothingToDo(null), null);
  });

  it("a deleted job's logs go with it: onRemove", () => {
    const removed = [];
    const jobs = createJobTracker({
      store: memoryStore(),
      onRemove: (id) => removed.push(id),
    });
    const job = jobs.startJob({ workspaceId: "ws" });
    assert.equal(jobs.remove(job.id), true);
    assert.deepEqual(removed, [job.id]);
    // Gone already: not again.
    jobs.remove(job.id);
    assert.deepEqual(removed, [job.id]);
  });
});

describe("a widget's event names the ticket (LJV-005)", () => {
  const event = (content, eventType = "ai-built.x.Ticket[3].jobRequested") => ({
    eventType,
    content,
  });
  it("its item is the job's, cleaned", () => {
    assert.deepEqual(
      itemFromEvent(
        event({
          item: {
            id: "DASH-266",
            title: "Permission\nprompt",
            url: "javascript:alert(1)",
            extra: "x",
          },
        }),
      ),
      { id: "DASH-266", title: "Permission prompt" },
    );
  });
  it("no item, or a bot's own event: none", () => {
    assert.equal(itemFromEvent(event({ id: "DASH-266" })), null);
    assert.equal(itemFromEvent(event(null)), null);
    assert.equal(itemFromEvent(null), null);
    assert.equal(
      itemFromEvent(event({ item: { id: "X" } }, "bot:local/t[b].completed")),
      null,
    );
  });
  it("the job is named after it", () => {
    const item = { id: "DASH-266", title: "Permission prompt" };
    assert.equal(
      chainTitle(TICKET, "An event", item),
      "DASH-266 Permission prompt",
    );
    assert.equal(chainTitle(TICKET, "An event"), "Ticket Bot: An event");
    assert.equal(chainTitle(TICKET, ""), "Ticket Bot");
  });
});
