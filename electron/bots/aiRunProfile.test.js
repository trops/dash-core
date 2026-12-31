/**
 * aiRunProfile.test.js — Settings › AI in the real botController: what a
 * run is set up with (backend, model, engine, style, limits, cache), the
 * one-time move of bots that saved Claude Code only as the default, and the
 * `ai` settings patch. Electron is stubbed, like botProfiles.test.js.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-aiprof-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_aiprof__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_aiprof__"] = {
  id: "__stub_electron_aiprof__",
  filename: "__stub_electron_aiprof__",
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
const aiMethods = require("../controller/botAiMethods");

const FIVE = ["low", "medium", "high", "xhigh", "max"];

function fake({ ai, bots = [] } = {}) {
  let settings = ai ? { ai } : {};
  const byId = new Map(bots.map((b) => [b.id, { ...b }]));
  return {
    _appId: "app",
    _botsRoot: "/tmp/bots",
    ...aiMethods,
    _pause: { isPaused: () => false },
    _notifyListChanged() {
      this.notified = (this.notified || 0) + 1;
    },
    _getMainWindow: () => null,
    _providers: {
      listProviders: () => ({
        providers: [
          {
            type: "anthropic",
            isDefaultForType: true,
            credentials: { apiKey: "sk-test" },
          },
          { type: "openai", credentials: { apiKey: "sk-openai" } },
        ],
      }),
    },
    _store: {
      getSettings: () => settings,
      setSettings: (patch) => {
        settings = { ...settings, ...patch };
        return settings;
      },
      get: (id) => byId.get(id) || null,
      list: () => [...byId.values()],
      update: (id, patch) => byId.set(id, { ...byId.get(id), ...patch }),
    },
    settings: () => settings,
    bot: (id) => byId.get(id),
  };
}

const profile = (self, bot) =>
  botController._resolveRunProfile.call(self, { id: "bot_1", ...bot });

describe("the run profile — Settings › AI", () => {
  it("with nothing set: Claude Code, Opus as before, the built-in step and time limits, no cost cap", () => {
    const p = profile(fake(), { provider: null });
    assert.equal(p.providerId, "claude-code");
    assert.equal(p.engineId, "claude-agent");
    assert.equal(p.model, "claude-opus-5-5");
    assert.equal(p.effort, null);
    assert.equal(p.maxTurns, 25);
    assert.equal(p.maxMinutes, 20);
    assert.equal(p.maxCostUsd, null);
  });

  it("on the API key: a bot follows it onto the Claude Agent engine with its job's model and style", () => {
    const self = fake({
      ai: {
        backend: "api",
        defaults: { bots: { model: "claude-haiku-5-5", style: "brief" } },
      },
    });
    const p = profile(self, { provider: null });
    assert.equal(p.providerId, "anthropic");
    assert.equal(p.engineId, "claude-agent");
    assert.deepEqual(p.credentials, { apiKey: "sk-test" });
    assert.equal(p.model, "claude-haiku-5-5");
    assert.equal(p.effort, "low");
    assert.equal(p.styleLine, "Keep your final answer to a line or two.");
    // Paid per run: the cost cap applies.
    assert.equal(p.maxCostUsd, 1);
  });

  it("a bot's own provider, model and engine still win", () => {
    const self = fake({
      ai: {
        backend: "api",
        defaults: { bots: { model: "claude-haiku-5-5" } },
      },
    });
    const p = profile(self, {
      provider: "anthropic",
      model: "claude-sonnet-5-5",
    });
    assert.equal(p.model, "claude-sonnet-5-5");
    // Chose the API key itself: its engine comes from the provider, as before.
    assert.equal(p.engineId, "tool-loop");
    const own = profile(self, { provider: "claude-code" });
    assert.equal(own.providerId, "claude-code");
    assert.equal(own.maxCostUsd, null);
  });

  it("Create's roles: their job's default, else their tier; the higher step limit and the hour cache", () => {
    const self = fake({
      ai: { defaults: { planner: { model: "claude-sonnet-5-5" } } },
    });
    const planner = profile(self, { system: "dash-team", role: "planner" });
    assert.equal(planner.model, "claude-sonnet-5-5");
    assert.equal(planner.maxTurns, 80);
    assert.equal(planner.longCache, true);
    const scout = profile(self, { system: "dash-team", role: "scout" });
    assert.equal(scout.model, "claude-haiku-5-5");
  });

  it("a weekly bot keeps the 5-minute cache; an every-15-minutes one the hour", () => {
    const self = fake();
    assert.equal(
      profile(self, { schedules: [{ cron: "30 7 * * 0" }] }).longCache,
      false,
    );
    assert.equal(
      profile(self, { schedules: [{ cron: "*/15 * * * *" }] }).longCache,
      true,
    );
  });

  it("no effort for a model that doesn't take it", () => {
    const self = fake({
      ai: {
        defaults: { bots: { model: "claude-haiku-4-5", style: "brief" } },
      },
    });
    const p = profile(self, {});
    assert.equal(p.effort, null);
    // The answer-length line still applies.
    assert.ok(p.styleLine);
  });
});

describe("the run profile — review fixes", () => {
  it("a bot on another AI provider doesn't get a Claude default model", () => {
    const self = fake({
      ai: { defaults: { bots: { model: "claude-haiku-5-5" } } },
    });
    const p = profile(self, { provider: "openai" });
    assert.equal(p.providerId, "openai");
    assert.notEqual(p.model, "claude-haiku-5-5");
  });

  it("on the API key with no key saved: a clear error, never the Claude login", () => {
    const self = fake({ ai: { backend: "api" } });
    self._providers.listProviders = () => ({ providers: [] });
    assert.throws(() => profile(self, { provider: null }), /no key is saved/);
  });

  it("Create's roles get the effort but not the answer-length line", () => {
    const self = fake({
      ai: {
        defaults: { checker: { model: "claude-sonnet-5-5", style: "brief" } },
      },
    });
    const p = profile(self, { system: "dash-team", role: "checker" });
    assert.equal(p.effort, "low");
    assert.equal(p.styleLine, null);
  });
});

describe("followDefaultOnce", () => {
  it("moves bots that saved Claude Code as the default, once", () => {
    const self = fake({
      bots: [
        { id: "a", provider: "claude-code", model: null, engine: null },
        { id: "b", provider: "claude-code", model: "claude-opus-5-5" },
      ],
    });
    const moved = botController.followDefaultOnce.call(self);
    assert.deepEqual(moved, ["a"]);
    assert.equal(self.bot("a").provider, null);
    assert.equal(self.bot("b").provider, "claude-code");
    assert.equal(self.settings().ai.migrated, true);
    // Never again — a bot later set to Claude Code on purpose keeps it.
    self.bot("a").provider = "claude-code";
    assert.deepEqual(botController.followDefaultOnce.call(self), []);
    assert.equal(self.bot("a").provider, "claude-code");
  });
});

describe("which model ran it — one pick for runs and the team list", () => {
  const pick = (self, bot) =>
    botController._modelPick.call(self, { id: "bot_1", ...bot });

  it("the bot's own model: chosen", () => {
    const p = pick(fake(), { model: "claude-sonnet-5-5" });
    assert.equal(p.model, "claude-sonnet-5-5");
    assert.equal(p.chosen, true);
  });

  it("its job's default in Settings › AI: chosen, with its style", () => {
    const self = fake({
      ai: {
        defaults: { builder: { model: "claude-opus-5-5", style: "thorough" } },
      },
    });
    const p = pick(self, { system: "dash-team", role: "builder" });
    assert.equal(p.model, "claude-opus-5-5");
    assert.deepEqual(p.thinking, { style: "thorough" });
    assert.equal(p.chosen, true);
  });

  it("a job default that isn't a model of the provider: built in instead", () => {
    const self = fake({
      ai: { defaults: { builder: { model: "gpt-x" } } },
    });
    const p = pick(self, { system: "dash-team", role: "builder" });
    assert.equal(p.model, "claude-sonnet-5-5");
    assert.equal(p.chosen, false);
  });

  it("a job default of Latest Haiku runs on the newest Haiku", () => {
    const self = fake({
      ai: { defaults: { bots: { model: "latest:haiku" } } },
    });
    const p = pick(self, {});
    assert.equal(p.model, "claude-haiku-5-5");
    assert.equal(p.chosen, true);
    const own = pick(self, { model: "latest:sonnet" });
    assert.equal(own.model, "claude-sonnet-5-5");
  });

  it("a retired job default runs on its replacement instead of being ignored", () => {
    const self = fake({
      ai: { defaults: { bots: { model: "claude-sonnet-4-20250514" } } },
    });
    const p = pick(self, {});
    assert.equal(p.model, "claude-sonnet-5-5");
    assert.equal(p.chosen, true);
  });

  it("a run whose model is gone: its replacement, else its job's default", async () => {
    const self = fake({
      ai: { defaults: { bots: { model: "latest:haiku" } } },
    });
    self._modelList = { checkNow: async () => null };
    const replace = (gone) => botController._replacementModel.call(self, gone);
    assert.deepEqual(
      await replace({
        botId: "x",
        providerId: "claude-code",
        model: "claude-sonnet-4-20250514",
      }),
      { model: "claude-sonnet-5-5", known: true, levels: FIVE },
    );
    const withBot = fake({
      ai: { defaults: { bots: { model: "latest:haiku" } } },
      bots: [{ id: "b1", model: "claude-gone-1" }],
    });
    withBot._modelList = { checkNow: async () => null };
    assert.deepEqual(
      await botController._replacementModel.call(withBot, {
        botId: "b1",
        providerId: "claude-code",
        model: "claude-gone-1",
      }),
      {
        model: "claude-haiku-5-5",
        known: false,
        label: "your Bots default (Latest Haiku, now Haiku 5.5)",
        levels: FIVE,
      },
    );
  });

  it("built in: a role's tier, a lead's fast tier, else the provider's default", () => {
    const self = fake();
    const planner = pick(self, { system: "dash-team", role: "planner" });
    assert.equal(planner.model, "claude-opus-5-5");
    assert.equal(planner.chosen, false);
    assert.equal(planner.thinking, null);
    assert.equal(pick(self, { role: "lead" }).model, "claude-haiku-5-5");
    assert.equal(pick(self, {}).model, "claude-opus-5-5");
  });

  it("the run keeps its style and whether the model was chosen", () => {
    const self = fake({
      ai: {
        defaults: { planner: { model: "claude-opus-5-5", style: "thorough" } },
      },
    });
    const p = profile(self, { system: "dash-team", role: "planner" });
    assert.equal(p.style, "thorough");
    assert.equal(p.modelChosen, true);
    assert.equal(profile(fake(), {}).modelChosen, false);
  });

  it("the team list shows the same model a run would use", () => {
    const self = fake({
      ai: {
        defaults: { planner: { model: "claude-opus-5-5", style: "thorough" } },
      },
      bots: [
        { id: "t1", system: "dash-team", role: "planner", name: "Planner" },
        { id: "t2", system: "dash-team", role: "checker", name: "Checker" },
      ],
    });
    const team = botController.listDashTeam.call(self);
    const planner = team.find((b) => b.role === "planner");
    assert.equal(planner.runsOn, "claude-opus-5-5");
    assert.equal(planner.style, "thorough");
    assert.equal(planner.chosen, true);
    const checker = team.find((b) => b.role === "checker");
    assert.equal(checker.runsOn, "claude-sonnet-5-5");
    assert.equal(checker.chosen, false);
  });

  it("a default that can't run isn't saved", () => {
    const self = fake();
    assert.throws(
      () =>
        botController.setBotSettings.call(self, {
          ai: { defaults: { bots: { provider: "aip_gone" } } },
        }),
      /^Error: Bots: Its AI provider isn't saved in Dash/,
    );
    assert.deepEqual(self.settings(), {});
  });

  it("a Settings › AI change tells the open team lists", () => {
    const self = fake();
    botController.setBotSettings.call(self, {
      ai: { defaults: { builder: { model: "claude-opus-5-5" } } },
    });
    assert.equal(self.notified, 1);
    botController.setBotSettings.call(self, { keepAwake: true });
    assert.equal(self.notified, 1);
  });
});

describe("moving a retired model's saved choices", () => {
  const OLD = "claude-sonnet-4-20250514";
  function moving() {
    const self = fake({
      ai: { defaults: { checker: { model: OLD } } },
      bots: [
        { id: "b1", name: "Recipe Bot", model: OLD },
        { id: "b2", name: "Agenda", model: null },
      ],
    });
    const saved = [];
    const ws = {
      id: 7,
      name: "Kitchen Sink",
      layout: [
        // Its Model is the "model" type: it can follow the newest.
        {
          id: 1,
          component: "Chat",
          userPrefs: { model: OLD },
          widgetConfig: { userConfig: { model: { type: "model" } } },
        },
      ],
    };
    self._modelUsageInput = () => ({
      settings: self.settings(),
      bots: [...self._store.list()],
      workspaces: [ws],
    });
    self._saveWorkspace = (w) => {
      saved.push(w);
      return { ok: true };
    };
    self._broadcast = () => {};
    self.modelListStatus = () => null;
    return { self, saved };
  }

  it("lists where it's saved", () => {
    const { self } = moving();
    const { retired } = botController.modelUsage.call(self);
    assert.equal(retired.length, 1);
    assert.equal(retired[0].to, "latest:sonnet");
    assert.equal(retired[0].count, 3);
    assert.deepEqual(retired[0].bots, [{ id: "b1", name: "Recipe Bot" }]);
    assert.deepEqual(
      retired[0].dashboards.map((d) => d.name),
      ["Kitchen Sink"],
    );
  });

  it("Move all writes the replacement into the saved settings", () => {
    const { self, saved } = moving();
    const res = botController.moveRetiredModel.call(self, OLD);
    assert.deepEqual(res, {
      moved: 3,
      to: "latest:sonnet",
      dashboards: 1,
      failed: 0,
      exact: 0,
    });
    assert.equal(self.settings().ai.defaults.checker.model, "latest:sonnet");
    assert.equal(self.bot("b1").model, "latest:sonnet");
    assert.equal(self.bot("b2").model, null);
    assert.equal(saved[0].layout[0].userPrefs.model, "latest:sonnet");
  });

  it("refuses a model Dash can't run", () => {
    const { self } = moving();
    assert.ok(botController.moveRetiredModel.call(self, OLD, "gpt-x").error);
  });
});

describe("setBotSettings — ai", () => {
  it("merges the Settings › AI patch", () => {
    const self = fake();
    botController.setBotSettings.call(self, {
      ai: { backend: "api", limits: { perBot: 10 } },
    });
    botController.setBotSettings.call(self, {
      ai: { defaults: { bots: { model: "claude-haiku-5-5" } } },
    });
    const ai = self.settings().ai;
    assert.equal(ai.backend, "api");
    assert.equal(ai.limits.perBot, 10);
    assert.equal(ai.defaults.bots.model, "claude-haiku-5-5");
  });
});

describe("the run profile — a bot that runs a program (DASH-221)", () => {
  it("needs no provider, model or credentials, and keeps the time limit", () => {
    const p = profile(fake(), {
      step: { use: "repo-check" },
      provider: "anthropic",
      model: "x",
    });
    assert.equal(p.engineId, "program");
    assert.equal(p.providerId, null);
    assert.equal(p.model, null);
    assert.deepEqual(p.credentials, {});
    assert.equal(p.builtinTools, "none");
    assert.equal(p.workingDir, "/tmp/bots/bot_1/files");
    assert.ok(p.maxMinutes > 0);
  });
});
