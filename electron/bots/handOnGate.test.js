/**
 * handOnGate.test.js — a hand-on starts only when the bot that finished left
 * a handoff that can be read (DASH-229); otherwise the bot's step fails with
 * one sentence and it never runs.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-gate-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_gate__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_gate__"] = {
  id: "__stub_electron_gate__",
  filename: "__stub_electron_gate__",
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

const fence = "```";
function fake({ handoffs = true, ledgerRead = "ok" } = {}) {
  const blocked = [];
  const job = {
    id: "job1",
    title: "DASH-1",
    steps: [
      {
        botId: "triage",
        botName: "Triage",
        status: "done",
        summary: "Planned.",
        ledger:
          ledgerRead === "ok"
            ? { read: "ok", handoff: { plan: {} } }
            : { read: ledgerRead, error: "the JSON block is cut off" },
      },
    ],
  };
  return {
    blocked,
    self: {
      usesHandoffs: () => handoffs,
      _jobs: {
        get: () => job,
        blockStep: (id, s) => blocked.push({ id, ...s }),
      },
      _store: { get: () => ({ id: "triage", name: "Triage" }) },
      _ledgerOf: botController._ledgerOf,
    },
  };
}
const coder = {
  id: "coder",
  name: "Coder",
  workspaceId: "ws",
  subscriptions: [],
};
const event = {
  eventType: "bot:local/triage[triage].completed",
  jobId: "job1",
  originBotId: "triage",
  content: { output: `x ${fence}json\n{}\n${fence}` },
};
const gate = (f, ev = event) =>
  botController._handOnGate.call(f.self, coder, ev);

describe("the hand-on gate (DASH-229)", () => {
  it("starts the bot when the handoff can be read", () => {
    const f = fake();
    assert.equal(gate(f), true);
    assert.deepEqual(f.blocked, []);
  });

  it("doesn't start it, and fails its step with the reason, when it can't", () => {
    const f = fake({ ledgerRead: "broken" });
    assert.equal(gate(f), false);
    assert.equal(f.blocked.length, 1);
    assert.equal(f.blocked[0].botName, "Coder");
    assert.equal(
      f.blocked[0].reason,
      "Triage finished, but its handoff couldn't be read (the JSON block is cut off), so Coder didn't start.",
    );
  });

  it("only on a team with handoffs, and only after a bot completed", () => {
    assert.equal(gate(fake({ handoffs: false, ledgerRead: "broken" })), true);
    assert.equal(
      gate(fake({ ledgerRead: "broken" }), {
        ...event,
        eventType: "bot:local/triage[triage].failed",
      }),
      true,
    );
    assert.equal(
      gate(fake({ ledgerRead: "broken" }), { ...event, jobId: null }),
      true,
    );
  });
});
