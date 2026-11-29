/**
 * triggerDispatch.test.js — a subscription's action, through the real
 * botController.handleEvent (DASH-187): hand on (as before), run fresh as
 * a new job with no item, pause, turn on, notify; "only when"; the loop
 * guard; failure actions once per job. Electron stubbed like
 * chainLimit.test.js.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-trigger-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_trigger__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_trigger__"] = {
  id: "__stub_electron_trigger__",
  filename: "__stub_electron_trigger__",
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
const { botEventType } = require("./botEvents");
const { chainStartedBy, startsChain } = require("../jobs/chainJobs");

const WS = "1795815256417";
const reporter = { id: "rep", name: "Reporter", workspaceId: WS };
const triage = { id: "tri", name: "Triage", workspaceId: WS };

function ticketBot(subscriptions) {
  return { id: "tkt", name: "Ticket Bot", workspaceId: WS, subscriptions };
}

const sub = (from, event, extra = {}) => ({
  eventType: botEventType(from, event),
  label: `${from.name} › ${event}`,
  ...extra,
});

/** `from`'s event, in job_1, its answer ending with `handoff`. */
function fired(from, event, handoff = { status: "ok" }, jobId = "job_1") {
  return {
    eventType: botEventType(from, event),
    originBotId: from.id,
    chain: [from.id],
    depth: 1,
    workspaceId: WS,
    jobId,
    content: {
      output: `Done.\n\n\`\`\`json\n${JSON.stringify(handoff)}\n\`\`\``,
    },
  };
}

function fake(bots) {
  const c = Object.create(botController);
  c._ready = true;
  c._appId = null;
  c._store = {
    list: () => bots,
    get: (id) => bots.find((b) => b.id === id) || null,
  };
  c.pausedIds = new Set();
  c._pause = { isPaused: (id) => c.pausedIds.has(id) };
  c._budgets = { isOverBudget: () => false };
  c._dispatcher = { shouldDispatch: () => true, note() {} };
  c.handedOn = [];
  c._runEvent = (bot, event) => c.handedOn.push({ bot: bot.name, event });
  c.runs = [];
  c._run = (botId, opts) => {
    c.runs.push({ botId, opts });
    return Promise.resolve({ botId });
  };
  c.pauseBot = (id) => c.pausedIds.add(id);
  c.resumeBot = (id) => c.pausedIds.delete(id);
  c._notifyListChanged = () => {};
  c._broadcast = () => {};
  c.notices = [];
  c._notify = (n) => c.notices.push(n);
  const actions = new Map();
  c._jobs = {
    isOpen: () => true,
    get: (id) => ({ id, workspaceId: WS }),
    skipStep() {},
    noteAction: (jobId, e) =>
      actions.set(jobId, [...(actions.get(jobId) || []), e]),
    hasAction: (jobId, key) =>
      (actions.get(jobId) || []).some((a) => a.key === key),
  };
  c.actions = actions;
  return c;
}

describe("trigger actions (DASH-187)", () => {
  it("an old subscription still hands on in the same job", () => {
    const c = fake([reporter, ticketBot([sub(reporter, "completed")])]);
    c.handleEvent(fired(reporter, "completed"));
    assert.deepEqual(
      c.handedOn.map((h) => h.bot),
      ["Ticket Bot"],
    );
    assert.equal(c.runs.length, 0);
    assert.equal(c.handedOn[0].event.jobId, "job_1");
  });

  it("run fresh starts a new job: no cause, no job, no handoff, its prompt", () => {
    const c = fake([
      reporter,
      ticketBot([
        sub(reporter, "completed", {
          action: "run",
          note: "Take the next ticket",
        }),
      ]),
    ]);
    c.handleEvent(fired(reporter, "completed"));
    assert.equal(c.handedOn.length, 0);
    assert.equal(c.runs.length, 1);
    const { botId, opts } = c.runs[0];
    assert.equal(botId, "tkt");
    assert.equal(opts.prompt, "Take the next ticket");
    assert.equal(opts.trigger, "event");
    assert.equal(opts.cause, undefined, "no cause: no job, chain or item");
    assert.equal(opts.jobId, undefined);
    assert.equal(opts.source.fresh, true);
    assert.equal(opts.source.originBotId, null);
    assert.doesNotMatch(opts.prompt, /```/, "no handoff in what it's told");
    // Its job reads as a fresh run, not a hand-on.
    assert.deepEqual(chainStartedBy(ticketBot([]), opts), {
      kind: "fresh",
      label: "Ticket Bot",
      by: "Reporter",
    });
    // The job before says what fired.
    const fired1 = c.actions.get("job_1");
    assert.equal(fired1.length, 1);
    assert.equal(fired1[0].action, "run");
    assert.match(
      fired1[0].text,
      /Reporter › completed → run Ticket Bot \(fresh\)/,
    );
  });

  it("run fresh doesn't start after nothing to do", () => {
    const c = fake([ticketBot([])]);
    const self = c._store.get("tkt");
    self.subscriptions = [sub(self, "completed", { action: "run" })];
    c.handleEvent(fired(self, "completed", { status: "none" }));
    assert.equal(c.runs.length, 0);
    assert.equal(c.actions.get("job_1")[0].skipped, true);
    assert.match(c.actions.get("job_1")[0].text, /nothing to do/);
  });

  it("a bot may run itself fresh, up to maxPerHour an hour", () => {
    const self = ticketBot([]);
    self.subscriptions = [
      sub(self, "completed", { action: "run", maxPerHour: 2 }),
    ];
    const c = fake([self]);
    for (let i = 1; i <= 3; i++) {
      c.handleEvent(fired(self, "completed", { status: "ok" }, `job_${i}`));
    }
    assert.equal(c.runs.length, 2);
    assert.match(c.actions.get("job_3")[0].text, /2 times in the last hour/);
    assert.equal(c.notices.at(-1).title, "Bot loop stopped");
  });

  it("a hand-on to itself is still refused", () => {
    const self = ticketBot([]);
    self.subscriptions = [sub(self, "completed")];
    const c = fake([self]);
    c.handleEvent(fired(self, "completed"));
    assert.equal(c.handedOn.length, 0);
    assert.equal(c.runs.length, 0);
  });

  it("pause and turn on act on the bot, and run nothing", () => {
    const c = fake([
      triage,
      ticketBot([
        sub(triage, "failed", { action: "pause" }),
        sub(triage, "completed", { action: "resume" }),
      ]),
    ]);
    c.handleEvent(fired(triage, "failed"));
    assert.equal(c.pausedIds.has("tkt"), true);
    c.handleEvent(fired(triage, "completed", { status: "ok" }, "job_2"));
    assert.equal(c.pausedIds.has("tkt"), false);
    assert.equal(c.runs.length + c.handedOn.length, 0);
  });

  it("notify sends a notice with the bot's summary", () => {
    const rep = { ...reporter };
    rep.subscriptions = [sub(rep, "completed", { action: "notify" })];
    const c = fake([rep]);
    c.handleEvent(
      fired(rep, "completed", { status: "ok", summary: "Commented; PR open" }),
    );
    assert.equal(c.notices.length, 1);
    assert.equal(c.notices[0].kind, "trigger");
    assert.equal(c.notices[0].title, "Reporter finished");
    assert.equal(c.notices[0].body, "Commented; PR open");
    assert.equal(c.runs.length + c.handedOn.length, 0);
  });

  it("only when: an action fires only when the handoff matches", () => {
    const c = fake([
      reporter,
      ticketBot([
        sub(reporter, "completed", {
          action: "run",
          when: "outcome = pr-open",
        }),
      ]),
    ]);
    c.handleEvent(fired(reporter, "completed", { outcome: "failed" }));
    assert.equal(c.runs.length, 0);
    c.handleEvent(
      fired(reporter, "completed", { outcome: "pr-open" }, "job_2"),
    );
    assert.equal(c.runs.length, 1);
  });

  it("only when holds for a hand-on too", () => {
    const c = fake([
      reporter,
      ticketBot([sub(reporter, "completed", { when: "status = ok" })]),
    ]);
    c.handleEvent(fired(reporter, "completed", { status: "failed" }));
    assert.equal(c.handedOn.length, 0);
    c.handleEvent(fired(reporter, "completed", { status: "ok" }, "job_2"));
    assert.equal(c.handedOn.length, 1);
  });

  it("a failure action runs once per failed job, not once per try", () => {
    const c = fake([
      triage,
      ticketBot([sub(triage, "failed", { action: "notify" })]),
    ]);
    c.handleEvent(fired(triage, "failed"));
    c.handleEvent(fired(triage, "failed"));
    assert.equal(c.notices.length, 1);
    c.handleEvent(fired(triage, "failed", { status: "failed" }, "job_2"));
    assert.equal(c.notices.length, 2);
  });

  it("only hand-ons make a chain's job", () => {
    const store = (bots) => ({ list: () => bots });
    const fresh = ticketBot([sub(reporter, "completed", { action: "run" })]);
    assert.equal(startsChain(store([reporter, fresh]), reporter), false);
    const handOn = ticketBot([sub(reporter, "completed")]);
    assert.equal(startsChain(store([reporter, handOn]), reporter), true);
  });
});
