/** aiProfiles.test.js — provider profiles, and what uses them (DASH-369). */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { tempDir } = require("../testUtils/tempDir");

const stubDir = tempDir("zz-electron-profiles-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_profiles__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_profiles__"] = {
  id: "__stub_electron_profiles__",
  filename: "__stub_electron_profiles__",
  loaded: true,
  exports: {
    app: { getPath: () => stubDir, getAppPath: () => stubDir },
    ipcMain: { handle() {}, on() {} },
    BrowserWindow: { getAllWindows: () => [] },
    shell: {},
    dialog: {},
  },
};

const botController = require("../controller/botController");
const aiMethods = require("../controller/botAiMethods");
const { mergeAiSettings } = require("./aiDefaults");
const { putProfile, readProfiles, savedAi } = require("./aiProfiles");

const HOME = {
  id: "aip_home",
  type: "own-model",
  name: "Homelab",
  config: {
    baseURL: "http://127.0.0.1:1",
    server: "ollama",
    models: [
      {
        value: "qwen3:8b",
        label: "qwen3:8b",
        can: { tools: true, images: false, thinks: true },
      },
    ],
  },
};
const DEEP = {
  id: "apr_deep",
  name: "Deep work",
  provider: null,
  model: "claude-opus-5-5",
  thinking: "xhigh",
  answerLength: "normal",
};
const FREE = {
  id: "apr_free",
  name: "Lightweight Free",
  provider: "aip_home",
  model: "qwen3:8b",
  thinking: null,
  answerLength: "short",
};

function controller({ bots = [], connectors = [], ...ai } = {}) {
  let settings = { ai: { profiles: [DEEP, FREE], ...ai } };
  const byId = new Map(
    bots.map((b) => [b.id, { name: b.id, builtinTools: "none", ...b }]),
  );
  return {
    ...aiMethods,
    _appId: "app",
    _botsRoot: stubDir,
    _getMainWindow: () => null,
    _notifyListChanged() {},
    _providers: { listProviders: () => ({ providers: connectors }) },
    _aiProviders: { list: () => [HOME], keyFor: () => null },
    _store: {
      getSettings: () => settings,
      setSettings: (patch) => (settings = { ...settings, ...patch }),
      getTeamSettings: () => null,
      get: (id) => byId.get(id) || null,
      list: () => [...byId.values()],
      update: (id, patch) => byId.set(id, { ...byId.get(id), ...patch }),
    },
    bot: (id) => byId.get(id),
    ai: () => settings.ai,
  };
}
const save = (self, ai) => botController.setBotSettings.call(self, { ai });
const run = (self, bot) =>
  botController._resolveRunProfile.call(self, { id: "x", ...bot });
/** The AI a bot runs on: model, level, short-answer line. */
const on = (self, bot) => {
  const p = run(self, bot);
  return [
    p.model,
    p.effort || (p.ownServer ? p.ownServer.thinks : null),
    !!p.styleLine,
  ];
};

describe("saving a provider profile", () => {
  it("there are none at first; each has its own name", () => {
    assert.deepEqual(readProfiles(undefined), []);
    const { ai, id } = putProfile({}, { name: " Deep image ", model: "m" });
    assert.match(id, /^apr_/);
    assert.equal(ai.profiles[0].name, "Deep image");
    const same = { name: "deep IMAGE", model: "m" };
    assert.throws(() => putProfile(ai, same), /already have/);
    assert.throws(() => putProfile(ai, { name: " ", model: "m" }), /a name/);
    assert.throws(() => putProfile(ai, { name: "B" }), /Choose a model/);
    // Renamed to itself, in another case.
    assert.equal(putProfile(ai, { ...same, id }).ai.profiles.length, 1);
    assert.throws(() => putProfile(ai, { ...same, id: "apr_x" }), /anymore/);
  });

  it("a change to the other AI settings leaves them", () => {
    const ai = mergeAiSettings({ profiles: [DEEP] }, { backend: "api" });
    assert.deepEqual(ai.profiles, [DEEP]);
  });
});

describe("a bot with a provider profile", () => {
  it("runs as the profile says, also in place of older settings", () => {
    const self = controller();
    assert.deepEqual(on(self, { aiProfile: "apr_deep", style: "brief" }), [
      "claude-opus-5-5",
      "xhigh",
      false,
    ]);
    assert.deepEqual(
      on(self, { aiProfile: "apr_free", builtinTools: "none" }),
      ["qwen3:8b", false, true],
    );
  });

  it("changing the profile changes every bot that uses it", () => {
    const self = controller({ bots: [{ id: "a", aiProfile: "apr_deep" }] });
    save(self, { saveProfile: { ...DEEP, thinking: "low" } });
    assert.equal(run(self, self.bot("a")).effort, "low");
    assert.equal(run(self, self.bot("a")).style, "low");
  });

  it("a default can be a profile; a bot's own model still wins", () => {
    const self = controller({
      bots: [{ id: "a" }, { id: "b", model: "claude-haiku-5-5" }],
    });
    save(self, { defaults: { bots: { aiProfile: "apr_deep" } } });
    assert.deepEqual(on(self, self.bot("a")).slice(0, 2), [
      "claude-opus-5-5",
      "xhigh",
    ]);
    assert.equal(run(self, self.bot("b")).model, "claude-haiku-5-5");
    const { profiles } = botController.getBotSettings.call(self).aiResolved;
    assert.deepEqual(
      profiles[0].usedBy.map((u) => u.name),
      ["Bots default", "a"],
    );
  });

  it("one whose profile is gone stops, and says so", () => {
    const self = controller();
    assert.throws(
      () => run(self, { aiProfile: "apr_gone" }),
      /provider profile isn't saved in Dash anymore/,
    );
  });
});

describe("a change some bots can't follow", () => {
  const bots = [
    { id: "chat", aiProfile: "apr_deep" },
    { id: "coder", aiProfile: "apr_deep", builtinTools: "all" },
  ];
  const toFree = { ...FREE, id: "apr_deep", name: "Deep work" };

  it("says who, and changes nothing until they're to be kept", () => {
    const self = controller({ bots });
    const change = { saveProfile: toFree };
    const [stuck, ...more] = self.whoCantFollow(change);
    assert.deepEqual([stuck.name, stuck.now, more.length], ["coder", null, 0]);
    assert.throws(() => save(self, change), /coder can't use it/);
    assert.equal(run(self, self.bot("chat")).model, "claude-opus-5-5");

    save(self, { ...change, keep: true });
    assert.equal(run(self, self.bot("chat")).model, "qwen3:8b");
    assert.equal(self.bot("coder").aiProfile, null);
    assert.deepEqual(on(self, self.bot("coder")), [
      "claude-opus-5-5",
      "xhigh",
      false,
    ]);
  });

  it("a new default: they keep the profile the old one was", () => {
    const self = controller({
      bots: [{ id: "chat" }, { id: "coder", builtinTools: "all" }],
      defaults: { bots: { aiProfile: "apr_deep" } },
    });
    const change = { defaults: { bots: { aiProfile: "apr_free" } } };
    assert.throws(() => save(self, change), /coder can't use it/);
    save(self, { ...change, keep: true });
    assert.equal(self.bot("chat").aiProfile, undefined);
    assert.equal(self.bot("coder").aiProfile, "apr_deep");
  });

  it("one that only the switch to an API key stops isn't the defaults' fault", () => {
    const self = controller({
      connectors: [{ name: "Gmail (Claude)", providerClass: "connector" }],
      bots: [{ id: "mail", mcpServers: ["Gmail (Claude)"] }],
    });
    const defaults = { bots: { model: "latest:haiku", thinking: "low" } };
    const change = { backend: "api", defaults };
    assert.equal(self.whoCantFollow({ defaults }).length, 0);
    assert.equal(self.whoCantFollow(change).length, 0);
    save(self, change);
    assert.equal(self.ai().backend, "api");
    // It is stopped by the switch, so this isn't a bot that never needed it.
    assert.equal(
      self._aiFit(self.bot("mail"), self._connectorNames()).ok,
      false,
    );
  });
});

describe("deleting a provider profile", () => {
  const bots = [{ id: "a", aiProfile: "apr_deep" }];

  it("what used it keeps the same settings as its own", () => {
    const self = controller({
      bots,
      defaults: { leads: { aiProfile: "apr_deep" } },
    });
    const before = on(self, self.bot("a"));
    save(self, { removeProfile: { id: "apr_deep" } });
    assert.deepEqual(on(self, self.bot("a")), before);
    assert.equal(self.bot("a").aiProfile, null);
    assert.deepEqual(self.ai().defaults.leads, {
      model: "claude-opus-5-5",
      thinking: "xhigh",
      answerLength: "normal",
    });
    assert.equal(self.ai().profiles.length, 1);
  });

  it("or takes another profile", () => {
    const self = controller({ bots });
    const remove = (to) =>
      save(self, { removeProfile: { id: "apr_deep", to } });
    assert.throws(() => remove("apr_gone"), /use instead/);
    remove("apr_free");
    assert.equal(self.bot("a").aiProfile, "apr_free");
  });

  it("asks nobody whose settings go along; asks who can't use the other", () => {
    const self = controller({
      bots: [...bots, { ...bots[0], id: "coder", builtinTools: "all" }],
    });
    const own = { removeProfile: { id: "apr_deep", to: "own" } };
    const other = { removeProfile: { id: "apr_deep", to: "apr_free" } };
    assert.deepEqual(self.whoCantFollow(own), []);
    // The one it uses goes, so there's none to stay on by name.
    assert.deepEqual(
      self.whoCantFollow(other).map((b) => [b.name, b.now]),
      [["coder", null]],
    );
    assert.throws(() => save(self, other), /coder can't use it/);
    save(self, { ...other, keep: true });
    assert.equal(self.bot("a").aiProfile, "apr_free");
    assert.deepEqual(on(self, self.bot("coder")), [
      "claude-opus-5-5",
      "xhigh",
      false,
    ]);
  });
});

describe("a bot as it's saved", () => {
  const ai = () => ({ profiles: [DEEP] });

  it("has a profile or its own AI, never both", () => {
    const profile = savedAi({ aiProfile: "apr_deep", model: "m" }, null, ai);
    assert.deepEqual([profile.aiProfile, profile.model], ["apr_deep", null]);
    const had = { aiProfile: "apr_deep" };
    assert.equal(savedAi({ model: "m" }, had, ai).aiProfile, null);
    assert.equal("aiProfile" in savedAi({ name: "B" }, had, ai), false);
  });

  it("from another computer, without the profile here: its settings", () => {
    const from = { aiProfile: "apr_other", model: "m", thinking: "max" };
    assert.deepEqual(savedAi(from, null, ai), { ...from, aiProfile: null });
  });
});
