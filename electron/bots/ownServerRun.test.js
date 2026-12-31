/**
 * A bot on the user's own server (DASH-360): what the bot controller sets a
 * run up with, then that run in the real engine, against a stand-in server.
 */
"use strict";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { tempDir } = require("../testUtils/tempDir");

const stubDir = tempDir("zz-electron-own-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_own__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_own__"] = {
  id: "__stub_electron_own__",
  filename: "__stub_electron_own__",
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
const engine = require("./engines/toolLoopEngine");
const { findServer } = require("../llm/ownServer");
const { classifyError, nameProvider } = require("./retryPolicy");
const { runCost } = require("./runCost");
const { standInServer } = require("../testUtils/standInServer");

const TOOL = { name: "get_weather", description: "Weather", inputSchema: {} };
let open = [];
afterEach(async () => {
  await Promise.all(open.map((s) => s.close()));
  open = [];
});

/** A stand-in server saved as "Homelab", and a controller that has it. */
async function homelab(kind, { ai, key, answers = [] } = {}) {
  const talk = answers.slice();
  // The one question "any other" server gets when it's connected.
  if (kind === "openai") talk.unshift({ call: { name: "ping", input: {} } });
  const server = await standInServer(kind, { key, answers: talk });
  open.push(server);
  const found = await findServer({ baseURL: server.url, apiKey: key });
  const saved = {
    id: "aip_home",
    type: "own-model",
    name: "Homelab",
    hasKey: !!key,
    config: {
      baseURL: server.url,
      server: found.server,
      models: found.models,
    },
  };
  server.asked.length = 0;
  const self = {
    ...aiMethods,
    _appId: "app",
    _botsRoot: stubDir,
    _getMainWindow: () => null,
    _providers: { listProviders: () => ({ providers: [] }) },
    _aiProviders: { list: () => [saved], keyFor: () => key || null },
    _store: { getSettings: () => ({ ai }), get: () => null },
  };
  const model = found.models[0].value;
  const profile = (bot) =>
    botController._resolveRunProfile.call(self, {
      id: "b",
      provider: "aip_home",
      model,
      ...bot,
    });
  const run = async (bot = {}, ctx = {}) => {
    const p = profile(bot);
    const events = [];
    for await (const ev of engine.run({
      ...p,
      systemPrompt: "Be brief.",
      prompt: "Athens?",
      tools: [TOOL],
      requestPermission: async () => ({ allow: true }),
      executeTool: async () => ({ text: "Sunny" }),
      ...ctx,
    })) {
      events.push(ev);
    }
    return events;
  };
  return { server, self, model, profile, run, saved };
}
const last = (events) => events[events.length - 1];
const words = (events) =>
  events
    .filter((e) => e.type === "text")
    .map((e) => e.text)
    .join("");

describe("a bot on the user's own server", () => {
  for (const kind of ["ollama", "lmstudio", "openai"]) {
    it(`${kind}: uses a tool and answers, with no key sent`, async () => {
      const answers = [
        { call: { name: "get_weather", input: { city: "Athens" } } },
        { text: "It is sunny" },
      ];
      const { server, run, profile } = await homelab(kind, { answers });
      assert.equal(profile().engineId, "tool-loop");
      const inputs = [];
      const events = await run(
        {},
        {
          executeTool: async (_name, input) => {
            inputs.push(input);
            return { text: "Sunny, 31" };
          },
        },
      );
      assert.deepEqual(inputs, [{ city: "Athens" }]);
      assert.equal(words(events), "It is sunny");
      assert.equal(last(events).type, "done");
      assert.equal(last(events).usage.inputTokens, 20);
      const [first, second] = server.chats();
      assert.equal(first.headers.authorization, undefined);
      assert.equal(first.body.stream, true);
      assert.ok(JSON.stringify(second.body).includes("Sunny, 31"));
    });
  }

  it("Ollama is given the model's context length and the tool's name", async () => {
    const { server, run } = await homelab("ollama", {
      answers: [
        { call: { name: "get_weather", input: {} } },
        { text: "Sunny" },
      ],
    });
    await run();
    const [first, second] = server.chats();
    assert.deepEqual(first.body.options, { num_ctx: 32768 });
    const tool = second.body.messages.find((m) => m.role === "tool");
    assert.equal(tool.tool_name, "get_weather");
    const asked = second.body.messages.find((m) => m.tool_calls);
    assert.deepEqual(asked.tool_calls[0].function.arguments, {});
  });

  it("Ollama thinks first only when the bot is set to Deep", async () => {
    const think = async (bot, ai) => {
      const answers = [{ text: "Hi" }];
      const { server, run } = await homelab("ollama", { ai, answers });
      await run(bot);
      return server.chats()[0].body.think;
    };
    assert.equal(await think({}), false);
    assert.equal(await think({ style: "brief" }), false);
    assert.equal(await think({ style: "normal" }), false);
    assert.equal(await think({ style: "thorough" }), undefined);
    // From the default in Settings › AI, and the bot's own wins.
    const ai = { defaults: { bots: { style: "thorough" } } };
    assert.equal(await think({}, ai), undefined);
    assert.equal(await think({ style: "normal" }, ai), false);
    // Off or On (DASH-369); another model's level is the default: off.
    assert.equal(await think({ thinking: "on" }), undefined);
    assert.equal(await think({ thinking: "off" }, ai), false);
    assert.equal(await think({ thinking: "max" }, ai), false);
  });

  it("sends its key when it has one", async () => {
    for (const kind of ["ollama", "lmstudio"]) {
      const key = "sk-home-SECRET-1";
      const { server, run } = await homelab(kind, {
        key,
        answers: [{ text: "Hi" }],
      });
      assert.equal(words(await run()), "Hi");
      assert.equal(server.chats()[0].headers.authorization, `Bearer ${key}`);
    }
  });

  it("a machine that's off fails the run, by name, on every kind", async () => {
    for (const kind of ["ollama", "lmstudio"]) {
      const { server, run } = await homelab(kind);
      await server.close();
      open = [];
      const error = last(await run());
      assert.equal(error.type, "error");
      const { transient, label } = classifyError(error);
      assert.equal(transient, true, "worth another try");
      const said = nameProvider(error, label, "Homelab");
      assert.match(said, /^Homelab: Dash can't reach 127\.0\.0\.1:\d+\./);
    }
  });

  it("two bots take turns on one server", async () => {
    let go;
    const wait = new Promise((ok) => (go = ok));
    const { server, run } = await homelab("ollama", {
      answers: [{ wait, text: "One" }, { text: "Two" }],
    });
    const both = [run(), run()];
    await new Promise((ok) => setTimeout(ok, 100));
    assert.equal(server.chats().length, 1);
    go();
    const said = (await Promise.all(both)).map(words);
    assert.deepEqual(said, ["One", "Two"]);
  });

  it("stopping a run closes its question", async () => {
    const { run } = await homelab("ollama", {
      answers: [{ wait: new Promise(() => {}) }],
    });
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 50);
    const events = await run({}, { signal: stop.signal });
    assert.ok(!words(events));
  });

  it("costs nothing, and has no cost limit", async () => {
    const { profile } = await homelab("ollama", {
      ai: { limits: { costPerRun: 1 } },
    });
    assert.equal(profile().maxCostUsd, null);
    const cost = runCost({
      providerId: "own-model",
      usage: { inputTokens: 1e6, outputTokens: 1e6 },
      pricing: { input: 0, output: 0 },
    });
    assert.deepEqual(
      [cost.usd, cost.estimated, cost.includedInPlan],
      [0, false, false],
    );
  });

  it("never runs on Claude instead", async () => {
    const { self, profile } = await homelab("ollama");
    // Claude's engine would sign in as Claude.
    assert.equal(profile({ engine: "claude-agent" }).engineId, "tool-loop");
    assert.throws(() => profile({ model: null }), /which of Homelab's models/);
    for (const model of ["claude-opus-5-5", "mistral:7b"]) {
      assert.throws(
        () => profile({ model }),
        /Homelab doesn't have the model/,
        model,
      );
    }
    assert.throws(
      () => profile({ provider: "own-model" }),
      /doesn't know the AI provider/,
    );
    const gone = { botId: "b", providerId: "own-model", model: "qwen3:32b" };
    assert.equal(await self._replacementModel(gone), null);
  });

  it("a model without tools fits only a bot that needs none", async () => {
    const { self } = await homelab("ollama");
    const on = (more) =>
      self._aiFit({ provider: "aip_home", model: "gemma3:27b", ...more });
    assert.equal(on({ builtinTools: "none" }).ok, true);
    const no = on({ mcpServers: ["Jira"] });
    assert.equal(no.reason, "Can't use tools");
    assert.match(no.message, /^gemma3:27b can't use tools/);
    const files = on({ model: "qwen3:32b", builtinTools: "read-only" });
    assert.equal(files.reason, "Can't use files or commands");
  });

  it("a picker is told which of its models can't do the work", async () => {
    const { self } = await homelab("ollama");
    const refused = (asked) =>
      Object.fromEntries(
        self.ownModelsRefused(asked).map((r) => [r.model, r.reason]),
      );
    const tools = { "gemma3:27b": "Can't use tools" };
    assert.deepEqual(refused({ job: "leads" }), tools);
    assert.deepEqual(refused({ job: "bots" }), {});
    assert.deepEqual(refused({ bot: { mcpServers: ["Jira"] } }), tools);
    const files = refused({ bot: { builtinTools: "read-only" } });
    assert.equal(files["qwen3:32b"], "Can't use files or commands");
    self._providers.listProviders = () => ({
      providers: [{ name: "Gmail (Claude)", providerClass: "connector" }],
    });
    const claude = refused({ bot: { mcpServers: ["Gmail (Claude)"] } });
    assert.equal(claude["qwen3:32b"], "Needs your Claude subscription");
    assert.deepEqual(refused({ job: "nope" }), {});
  });

  // These tests spread aiMethods alone; the real controller adds its own
  // methods after, and one with the same name would replace it.
  it("the controller keeps every one of these methods", () => {
    for (const [name, method] of Object.entries(aiMethods)) {
      assert.equal(botController[name], method, name);
    }
  });

  it("Setup says when it's off", async () => {
    const { self, server } = await homelab("ollama");
    assert.equal((await self._aiLogin("aip_home")).ok, true);
    await server.close();
    open = [];
    const res = await self._aiLogin("aip_home");
    assert.equal(res.ok, false);
    assert.equal(res.label, "Homelab");
    assert.match(res.problem, /can't be reached/);
  });
});
