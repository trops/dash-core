/**
 * spendingForPeriod.test.js — what a team's bots spent today, this week or
 * this month (DASH-334, Dashboard settings › Team › Each bot this period;
 * bot-teams TEAM-008 AC5): BudgetController.spentInPeriod and the real
 * botController.spendingForPeriod, with Electron stubbed like
 * aiRunProfile.test.js.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-periodspend-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_periodspend__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_periodspend__"] = {
  id: "__stub_electron_periodspend__",
  filename: "__stub_electron_periodspend__",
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

const BudgetController = require("./BudgetController");
const botController = require("../controller/botController");
const events = require("../events/botEvents");

function memPersistence() {
  let blob = { budgets: {}, spend: {}, days: {}, overrides: {} };
  return {
    read: () => blob,
    write: (o) => {
      blob = JSON.parse(JSON.stringify(o));
    },
  };
}

// $1 per 1M input tokens: a run of N million input tokens costs $N.
const PRICE = { input: 1, output: 0 };

function make() {
  // Wednesday 2026-12-16, local noon.
  let nowMs = new Date(2026, 11, 16, 12).getTime();
  const bc = new BudgetController({
    persistence: memPersistence(),
    getPricing: () => PRICE,
    clock: () => nowMs,
  });
  const run = (botId, workspaceId, usd) =>
    bc.recordUsage({
      botId,
      workspaceId,
      providerId: "anthropic",
      model: "m",
      usage: { inputTokens: usd * 1e6, outputTokens: 0 },
    });
  return {
    bc,
    run,
    at: (y, m, d) => {
      nowMs = new Date(y, m, d, 12).getTime();
    },
  };
}

describe("BudgetController.spentInPeriod", () => {
  it("adds up today, this week (from Monday) and this month per scope", () => {
    const { bc, run, at } = make();
    at(2026, 11, 1); // Tue 1 Dec: this month, not this week
    run("a", "ws1", 4);
    at(2026, 11, 14); // Mon 14 Dec: this week
    run("a", "ws1", 2);
    run("b", "ws1", 1);
    at(2026, 11, 16); // today
    run("a", "ws1", 1);
    const keys = ["bot:a", "bot:b", "workspace:ws1", "bot:nobody"];
    const day = bc.spentInPeriod(keys, "day");
    assert.equal(day.period, "day");
    assert.equal(day.periodKey, "d:2026-12-16");
    assert.deepEqual(day.usd, {
      "bot:a": 1,
      "bot:b": 0,
      "workspace:ws1": 1,
      "bot:nobody": 0,
    });
    const week = bc.spentInPeriod(keys, "week");
    assert.equal(week.periodKey, "w:2026-12-14");
    assert.equal(week.usd["bot:a"], 3);
    assert.equal(week.usd["bot:b"], 1);
    assert.equal(week.usd["workspace:ws1"], 4);
    const month = bc.spentInPeriod(keys, "month");
    assert.equal(month.periodKey, "2026-12");
    assert.equal(month.usd["bot:a"], 7);
    assert.equal(month.usd["workspace:ws1"], 8);
  });

  it("reads an unknown period as a month, and no keys as nothing", () => {
    const { bc, run } = make();
    run("a", "ws1", 2);
    const r = bc.spentInPeriod(["bot:a"], "fortnight");
    assert.equal(r.period, "month");
    assert.equal(r.usd["bot:a"], 2);
    assert.deepEqual(bc.spentInPeriod(undefined, "day").usd, {});
  });
});

describe("botController.spendingForPeriod", () => {
  function self(bots, budgets) {
    return {
      list: () => bots,
      _budgets: budgets,
    };
  }

  it("lists the team's bots, the lead first, with what each spent and the team's total", () => {
    const { bc, run } = make();
    run("coder", "7", 3);
    run("lead", "7", 1);
    run("other", "8", 9);
    const bots = [
      { id: "coder", name: "Coder", workspaceId: 7 },
      { id: "lead", name: "Code Factory lead", workspaceId: "7", role: "lead" },
      { id: "triage", name: "Triage", workspaceId: "7" },
      { id: "other", name: "Elsewhere", workspaceId: "8" },
      { id: "free", name: "No team", workspaceId: null },
    ];
    const r = botController.spendingForPeriod.call(self(bots, bc), "7", "week");
    assert.equal(r.period, "week");
    assert.equal(r.team.usd, 4);
    assert.deepEqual(r.bots, [
      { id: "lead", name: "Code Factory lead", usd: 1 },
      { id: "coder", name: "Coder", usd: 3 },
      { id: "triage", name: "Triage", usd: 0 },
    ]);
  });

  it("no team: nothing", () => {
    const { bc } = make();
    const r = botController.spendingForPeriod.call(self([], bc), null, "day");
    assert.deepEqual(r.bots, []);
    assert.equal(r.team.usd, 0);
  });

  it("is wired like the other bot APIs (event name, preload call)", () => {
    assert.equal(events.BOTS_SPENDING_FOR_PERIOD, "bots-spending-for-period");
    const fs = require("fs");
    const path = require("path");
    const api = fs.readFileSync(
      path.join(__dirname, "..", "api", "botApi.js"),
      "utf8",
    );
    // Registered by dash-core itself, like the workflow name, so the host
    // app (dash-electron) needs no change.
    const methods = fs.readFileSync(
      path.join(__dirname, "..", "controller", "botSkillMethods.js"),
      "utf8",
    );
    assert.match(
      methods,
      /ipcMain\.handle\(BOTS_SPENDING_FOR_PERIOD, \(_e, msg\) =>\s*ctl\.spendingForPeriod\(msg && msg\.teamId, msg && msg\.period\)/,
    );
    assert.match(
      api,
      /spendingForPeriod: \(teamId, period\) =>\s*ipcRenderer\.invoke\(BOTS_SPENDING_FOR_PERIOD, \{ teamId, period \}\)/,
    );
  });
});
