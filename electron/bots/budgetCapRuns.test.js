/**
 * budgetCapRuns.test.js — a bot's cap a day, a week or a month stops new
 * runs (DASH-324). The real botController's hold path (_isHeld, _holdEvent)
 * with a real BudgetController on an injected clock: under the cap the bot
 * runs; at or over it, its job step waits with the cap and what was spent;
 * the next period frees it. Electron stubbed like busyHandOn.test.js.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-budgetcap-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_budgetcap__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_budgetcap__"] = {
  id: "__stub_electron_budgetcap__",
  filename: "__stub_electron_budgetcap__",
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
const BudgetController = require("./BudgetController");

const WS = "ws1";
const BOT = { id: "coder", name: "Coder", workspaceId: WS, subscriptions: [] };
const local = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
// $1 of a model priced $5 per 1M input tokens.
const DOLLAR = { inputTokens: 200_000, outputTokens: 0 };

function fake(start) {
  let now = start;
  let blob = { budgets: {}, spend: {}, overrides: {} };
  const c = Object.create(botController);
  c._budgets = new BudgetController({
    persistence: {
      read: () => blob,
      write: (o) => {
        blob = JSON.parse(JSON.stringify(o));
      },
    },
    getPricing: () => ({ input: 5, output: 25 }),
    clock: () => now,
  });
  c._store = {
    list: () => [BOT],
    get: (id) => (id === BOT.id ? BOT : null),
  };
  c._pause = { isPaused: () => false };
  c.waiting = [];
  c._jobs = {
    isOpen: () => true,
    get: (id) => ({ id, workspaceId: WS }),
    waitStep: (jobId, step) => c.waiting.push({ jobId, ...step }),
    skipStep: () => {},
  };
  c.queued = [];
  c._pausedQueue = { add: (botId, type) => c.queued.push({ botId, type }) };
  c._notifyListChanged = () => {};
  c._drainQueued = () => {};
  c._broadcast = () => {};
  c.spend = (dollars) => {
    for (let i = 0; i < dollars; i++) {
      c._budgets.recordUsage({
        botId: BOT.id,
        workspaceId: WS,
        providerId: "anthropic",
        model: "m",
        usage: DOLLAR,
      });
    }
  };
  c.setNow = (ms) => {
    now = ms;
  };
  return c;
}

const event = { eventType: "x.completed", jobId: "job_1", content: {} };

describe("a cap per period stops new runs (DASH-324)", () => {
  for (const [period, start, sameMs, nextMs, spentWord] of [
    // Thursday; later that day; local midnight.
    [
      "day",
      local(2026, 12, 10, 9),
      local(2026, 12, 10, 23),
      local(2026, 12, 11, 0),
      "today",
    ],
    // Wednesday; Sunday night; Monday.
    [
      "week",
      local(2026, 12, 9),
      local(2026, 12, 13, 23),
      local(2026, 12, 14, 0),
      "this week",
    ],
    // The 10th; the 31st; the 1st.
    [
      "month",
      local(2026, 12, 10),
      local(2026, 12, 31, 23),
      local(2027, 1, 1, 0),
      "this month",
    ],
  ]) {
    it(`${period}: runs under the cap, waits at it with the reason, runs again next ${period}`, () => {
      const c = fake(start);
      c.setBudget("bot", BOT.id, { amount: 3, period });
      c.spend(2);
      assert.equal(c._isHeld(BOT.id), false, "under the cap: it runs");

      c.spend(1);
      assert.equal(c._isHeld(BOT.id), true, "at the cap: held");
      c._holdEvent(BOT, event);
      assert.equal(c.waiting.length, 1);
      assert.equal(c.waiting[0].waiting, "budget");
      assert.equal(
        c.waiting[0].summary,
        `Coder is over its budget (its $3.00 a ${period} cap; $3.00 spent ${spentWord}), so it hasn't started.`,
      );
      assert.deepEqual(c.queued, [{ botId: BOT.id, type: event.eventType }]);

      c.setNow(sameMs);
      assert.equal(c._isHeld(BOT.id), true, "still the same period");
      c.setNow(nextMs);
      assert.equal(c._isHeld(BOT.id), false, "a new period: free");
    });
  }

  it("a saved $5 a month (before DASH-324) still stops it", () => {
    const c = fake(local(2026, 12, 10));
    c.setBudget("bot", BOT.id, 5);
    c.spend(5);
    assert.equal(c._isHeld(BOT.id), true);
  });

  it("a new day lets what waited run (onNewDay, once a day)", () => {
    const c = fake(local(2026, 12, 10, 23));
    let drained = 0;
    c._budgets.checkNewDay(); // starts counting from today
    assert.equal(
      c._budgets.checkNewDay(() => drained++),
      false,
    );
    c.setNow(local(2026, 12, 11, 0));
    assert.equal(
      c._budgets.checkNewDay(() => drained++),
      true,
    );
    c._budgets.checkNewDay(() => drained++);
    assert.equal(drained, 1);
  });

  it("onNewDay starts a check timer; stop() ends it", () => {
    const bc = new BudgetController({
      persistence: { read: () => ({}), write() {} },
      onNewDay: () => {},
    });
    assert.ok(bc._dayTimer, "a timer checks for the new day");
    bc.stop();
    assert.equal(bc._dayTimer, null);
  });
});
