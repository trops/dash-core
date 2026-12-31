/**
 * sameAiAsBefore.test.js — moving the choice of AI into aiPick.js changed
 * nothing for bots saved before it (DASH-358).
 *
 * __fixtures__/ai-before-DASH-358.json was written by the code from before
 * the move. Each line: a bot and settings, then the AI its run got.
 */
"use strict";

const { it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-sameai-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_sameai__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_sameai__"] = {
  id: "__stub_electron_sameai__",
  filename: "__stub_electron_sameai__",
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

const FIXTURE = path.join(__dirname, "__fixtures__", "ai-before-DASH-358.json");

const KEYS = [
  { type: "anthropic", credentials: { apiKey: "key-first" } },
  {
    type: "anthropic",
    isDefaultForType: true,
    credentials: { apiKey: "key-default" },
  },
  { type: "openai", credentials: { apiKey: "key-openai" } },
  { type: "xai", credentials: { apiKey: "key-xai" } },
];

const SETTINGS = {
  unset: {},
  subscription: {
    ai: {
      backend: "subscription",
      defaults: {
        bots: { model: "claude-haiku-5-5", style: "brief" },
        leads: { model: "latest:sonnet" },
        planner: { model: "gpt-x" },
      },
    },
  },
  key: {
    ai: {
      backend: "api",
      defaults: { bots: { model: "latest:haiku", style: "thorough" } },
      limits: { costPerRun: 3, steps: 9 },
    },
  },
};

const ROLES = {
  bot: {},
  lead: { role: "lead", workspaceId: "ws1" },
  ...Object.fromEntries(
    ["planner", "builder", "checker", "scout", "dashlead"].map((role) => [
      role,
      { system: "dash-team", role },
    ]),
  ),
  program: { step: { use: "some-program", with: {} } },
};

const CHOICES = {
  follows: {},
  "own model": { model: "claude-sonnet-5-5" },
  "retired model": { model: "claude-sonnet-4-20250514" },
  subscription: { provider: "claude-code" },
  "Anthropic key": { provider: "anthropic", model: "claude-sonnet-5-5" },
  "Anthropic key, agent engine": {
    provider: "anthropic",
    engine: "claude-agent",
  },
  OpenAI: { provider: "openai", model: "gpt-5" },
  xAI: { provider: "xai" },
};

function run(bot, settings) {
  const self = Object.create(botController);
  Object.assign(self, {
    _appId: "app",
    _botsRoot: "/bots",
    _getMainWindow: () => null,
    _dashboardName: () => "Home",
    _providers: { listProviders: () => ({ providers: KEYS }) },
    _store: { getSettings: () => settings, get: () => bot, list: () => [bot] },
  });
  const {
    instructions: _i,
    workingDir: _w,
    ...p
  } = self._resolveRunProfile({
    id: "bot_1",
    name: "Bot",
    ...bot,
  });
  return p;
}

function everyRun() {
  const out = {};
  for (const [s, settings] of Object.entries(SETTINGS))
    for (const [r, role] of Object.entries(ROLES))
      for (const [c, choice] of Object.entries(CHOICES))
        out[`${s} / ${r} / ${c}`] = JSON.parse(
          JSON.stringify(run({ ...role, ...choice }, settings)),
        );
  return out;
}

if (process.env.WRITE_AI_BEFORE) {
  fs.writeFileSync(FIXTURE, JSON.stringify(everyRun()));
}

it("every bot saved before runs on the same AI, model and key", () => {
  const before = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
  assert.ok(Object.keys(before).length > 100);
  const now = everyRun();
  for (const [name, was] of Object.entries(before)) {
    // What the profile gained since is not a difference.
    const same = Object.fromEntries(
      Object.keys(was).map((k) => [k, now[name][k]]),
    );
    // Only Claude's engine sends a level: the profile says so now (DASH-369).
    if (was.engineId === "tool-loop") was.effort = null;
    assert.deepEqual(same, was, name);
  }
});
