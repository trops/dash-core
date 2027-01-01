/**
 * allTeamsMcpBots.test.js — "All teams, including new ones" in the real
 * botController: which teams MCP clients may see and change. Electron is
 * stubbed, like alwaysAllowController.test.js; the store is in memory.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-allteams-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_allteams__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_allteams__"] = {
  id: "__stub_electron_allteams__",
  filename: "__stub_electron_allteams__",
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

function fake() {
  let settings = {};
  const teams = {};
  return {
    ...botController,
    _notifyTasksChanged() {},
    _store: {
      getSettings: () => settings,
      setSettings: (p) => (settings = { ...settings, ...p }),
      getTeamSettings: (id) => teams[id] || {},
      setTeamSettings: (id, p) => (teams[id] = { ...teams[id], ...p }),
      listTeamSettings: () => teams,
    },
  };
}

describe("MCP bots: all teams", () => {
  it("off by default: only a picked team", () => {
    const c = fake();
    assert.equal(c.getMcpBotSettings().allTeams, false);
    c.setTakesMcpBots("1", true);
    assert.equal(c.takesMcpBots("1"), true);
    assert.equal(c.takesMcpBots("made-later"), false);
  });

  it("on: every team, one made later too; off again keeps each choice", () => {
    const c = fake();
    c.setTakesMcpBots("1", true);
    const s = c.setTakesMcpBots("*", true);
    assert.equal(s.allTeams, true);
    assert.deepEqual(s.teams, ["1"]);
    assert.equal(c.takesMcpBots("made-later"), true);
    // Tasks too; a team's own passphrase setting still counts.
    assert.equal(c.takesMcpTasks("made-later"), true);
    assert.equal(c.asksTaskPassphrase("made-later"), false);
    c.setAsksTaskPassphrase("1", true);
    assert.deepEqual(c.listMcpTaskTeams(), [{ id: "1", asksPassphrase: true }]);
    c.setTakesMcpBots("*", false);
    assert.equal(c.takesMcpTasks("1"), false);
    assert.equal(c.takesMcpTasks("made-later"), false);
    assert.equal(c.takesMcpBots("1"), true);
    assert.equal(c.takesMcpBots("made-later"), false);
  });

  for (const [what, takes, set] of [
    ["tasks", "takesMcpTasks", "setTakesMcpTasks"],
    ["bots", "takesMcpBots", "setTakesMcpBots"],
  ]) {
    it(`one team turned off while on for all: ${what}`, () => {
      const c = fake();
      c[set]("1", true);
      c.setTakesMcpBots("*", true);
      c[set]("1", false);
      assert.equal(c[takes]("1"), false);
      assert.equal(c[takes]("2"), true);
      // Turning All teams off never opens it again.
      c.setTakesMcpBots("*", false);
      assert.equal(c[takes]("1"), false);
      // On again leaves it off; every other team is on.
      c.setTakesMcpBots("*", true);
      assert.equal(c[takes]("1"), false);
      assert.equal(c[takes]("2"), true);
      c[set]("1", true);
      assert.equal(c[takes]("1"), true);
    });

    it(`one team turned off while All teams is off: ${what}`, () => {
      const c = fake();
      c[set]("1", true);
      c[set]("1", false);
      c.setTakesMcpBots("*", true);
      assert.equal(c[takes]("1"), false);
      assert.equal(c[takes]("2"), true);
    });
  }

  it("tasks and bots are separate choices; the off team is listed", () => {
    const c = fake();
    c.setTakesMcpBots("*", true);
    assert.deepEqual(c.setTakesMcpBots("1", false).teamsOff, ["1"]);
    assert.equal(c.takesMcpTasks("1"), true);
    c.setTakesMcpTasks("2", false);
    assert.equal(c.takesMcpBots("2"), true);
    assert.deepEqual(
      c.listMcpTaskTeams().map((t) => t.id),
      ["1"],
    );
    // Saving All teams again with nothing changed keeps the choice.
    c.setTakesMcpBots("*", true);
    assert.equal(c.takesMcpBots("1"), false);
    // Turned back on by itself.
    assert.deepEqual(c.setTakesMcpBots("1", true).teamsOff, []);
    assert.equal(c.takesMcpBots("1"), true);
  });
});
