/**
 * onePerType.test.js — a bot uses one provider of each type (DASH-353): the
 * rule, and that every run holds to it however a second provider got onto
 * the bot. The real botController with Electron stubbed, like
 * connectorRun.test.js.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-one-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_one__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_one__"] = {
  id: "__stub_electron_one__",
  filename: "__stub_electron_one__",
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
const { onePerType } = require("../../src/utils/serviceAccounts");
const { buildBotMcpServer } = require("./engines/agentToolBridge");
const programEngine = require("./engines/programEngine");
const {
  defineProgram,
  registerProgram,
} = require("@trops/dash-check/programs");

const mcp = (name, type) => ({ name, type, providerClass: "mcp" });
const PROVIDERS = [
  mcp("Home", "github"),
  mcp("Work", "github"),
  mcp("Notes", "notion"),
  mcp("Mine", "custom"),
  mcp("Other", "custom"),
];

describe("onePerType", () => {
  const names = (list, providers = PROVIDERS) => onePerType(list, providers);

  it("keeps the first of a type in the bot's order", () => {
    assert.deepEqual(names(["Work", "Notes", "Home"]), {
      used: ["Work", "Notes"],
      skipped: [{ name: "Home", type: "github", using: "Work" }],
    });
  });

  it("the general type, a Claude connector and one not set up never count", () => {
    const list = [
      ...PROVIDERS,
      { name: "C1", type: "claude-connector", providerClass: "connector" },
      { name: "C2", type: "claude-connector", providerClass: "connector" },
      // As the form's list has it.
      { name: "C3", type: "claude-connector", connector: true },
    ];
    const all = ["Mine", "Other", "C1", "C2", "C3", "Gone", "Home"];
    assert.deepEqual(names(all, list), { used: all, skipped: [] });
  });

  it("one that was deleted doesn't hold its type", () => {
    assert.deepEqual(names(["Deleted", "Home"]).used, ["Deleted", "Home"]);
  });
});

const tool = (name) => ({
  name,
  inputSchema: { type: "object", properties: {} },
});

function fake({ tools = {}, providers = PROVIDERS } = {}) {
  const connected = [];
  const self = {
    started: [],
    tokensAsked: [],
    called: [],
    warnings: [],
    _appId: "app",
    _allowedByBot: new Map(),
    _getMainWindow: () => null,
    _store: { get: () => ({ id: "b1" }) },
    _testing: () => true,
    _providers: {
      listProviders: () => ({ providers }),
      getProvider: (_w, _a, name) => ({
        provider: {
          ...providers.find((p) => p.name === name),
          mcpConfig: {},
          credentials: { token: `token-${name}` },
        },
      }),
    },
    _mcp: {
      startServer: async (_w, serverName) => {
        self.started.push(serverName);
        connected.push({
          serverName,
          workspaceId: null,
          tools: (tools[serverName] || ["create_issue"]).map(tool),
        });
        return {};
      },
      callTool: async (_w, serverName, name) => {
        self.called.push([serverName, name]);
        return { result: { content: [{ type: "text", text: "{}" }] } };
      },
    },
    _connectedServers: () => connected,
    _resolveConnectors: async () => ({
      connectors: [],
      connectorServers: [],
      toolServer: {},
      readOnly: [],
      allowedFor: {},
    }),
  };
  Object.setPrototypeOf(self, botController);
  self.resolve = (bot) =>
    self._resolveToolsBase(bot, { emit: (e) => self.warnings.push(e) });
  return self;
}

const two = { id: "b1", mcpServers: ["Work", "Home"] };

async function bridge(tools) {
  const sdk = await import("@anthropic-ai/claude-agent-sdk");
  const { z } = await import("zod");
  return buildBotMcpServer(
    { tools, executeTool: async () => ({ text: "" }) },
    sdk,
    z,
  );
}

describe("a bot saved with two of one type, by any way in", () => {
  it("uses the first; the second isn't started, has no tools, and the run says so", async () => {
    const self = fake();
    const r = await self.resolve(two);
    assert.deepEqual(self.started, ["Work"]);
    assert.equal(r.tools.filter((t) => t.name === "create_issue").length, 1);
    assert.equal(r.resolveServer("create_issue"), "Work");
    assert.equal(self.warnings.length, 1);
    assert.match(self.warnings[0].message, /^Home isn't used this run/);
    assert.match(self.warnings[0].message, /already uses Work/);
  });

  it("git and gh sign in with the one it uses", async () => {
    assert.equal((await fake().resolve(two)).gitToken, "token-Work");
  });

  it("a call straight to the second one is refused", async () => {
    const self = fake();
    await self.resolve(two);
    const res = await self._callToolBase(
      "Home",
      "create_issue",
      {},
      {
        botId: "b1",
      },
    );
    assert.equal(res.isError, true);
    assert.deepEqual(self.called, []);
  });

  it("the Claude engine takes its tools", async () => {
    const r = await fake().resolve(two);
    assert.ok(await bridge(r.tools));
  });
});

describe("providers of different types with a tool of the same name", () => {
  const tools = {
    Home: ["search", "create_issue"],
    Notes: ["search", "memory_get", "add_page"],
  };
  const bot = { id: "b1", mcpServers: ["Home", "Notes"] };

  it("the first keeps it, Dash's own always do, and the run says what's left out", async () => {
    const self = fake({ tools });
    const r = await self.resolve(bot);
    assert.equal(r.resolveServer("search"), "Home");
    assert.notEqual(r.resolveServer("memory_get"), "Notes");
    assert.equal(r.resolveServer("add_page"), "Notes");
    const names = r.tools.map((t) => t.name);
    assert.equal(new Set(names).size, names.length);
    assert.deepEqual(self.warnings.map((w) => w.message).sort(), [
      "Left out of Notes this run: memory_get. Dash itself has a tool with the same name.",
      "Left out of Notes this run: search. Home has a tool with the same name.",
    ]);
    assert.ok(await bridge(r.tools));
  });

  it("the bot's order decides, not which one connected first", async () => {
    const self = fake({ tools });
    await self.resolve(bot);
    const r = await self.resolve({ ...bot, mcpServers: ["Notes", "Home"] });
    assert.equal(r.resolveServer("search"), "Notes");
  });

  it("nothing in common: nothing left out, no warning", async () => {
    const self = fake({ tools: { Home: ["a"], Notes: ["b"] } });
    const r = await self.resolve(bot);
    assert.deepEqual(r.leftOut, []);
    assert.deepEqual(self.warnings, []);
  });
});

describe("a program that names the provider it calls", () => {
  const does = "Calls one tool, for tests.";
  registerProgram(
    defineProgram({
      id: "test-call",
      label: "Call",
      summary: does,
      does,
      needs: "A provider.",
      handsOn: "Nothing.",
      stopsWhen: "The call fails.",
      params: {
        provider: { type: "text", label: "Provider", description: "Which" },
        tool: { type: "text", label: "Tool", description: "Which" },
      },
      async run(ctx, { provider, tool: name }) {
        await ctx.tool(provider, name, {});
        return { summary: "Called", handoff: {} };
      },
    }),
  );
  const call = async (leftOut, provider, name) => {
    const sent = [];
    const events = [];
    for await (const e of programEngine.run({
      step: { use: "test-call", with: { provider, tool: name } },
      leftOut,
      requestPermission: async () => ({ allow: true }),
      executeTool: async (n) => {
        sent.push(n);
        return { text: "{}" };
      },
    })) {
      events.push(e);
    }
    return { sent, last: events[events.length - 1] };
  };

  it("a call to the one left out is refused, never sent to the other", async () => {
    const { leftOut } = await fake().resolve(two);
    const r = await call(leftOut, "Home", "create_issue");
    assert.deepEqual(r.sent, []);
    assert.equal(r.last.type, "error");
    assert.match(r.last.message, /uses Work instead/);
    // The one it uses, by name or by type, still works.
    for (const p of ["Work", "github"]) {
      assert.equal((await call(leftOut, p, "create_issue")).sent.length, 1);
    }
  });

  it("the same for one tool left out, by the provider's name or type", async () => {
    const { leftOut } = await fake({
      tools: { Home: ["search"], Notes: ["search", "add_page"] },
    }).resolve({ id: "b1", mcpServers: ["Home", "Notes"] });
    for (const p of ["Notes", "notion"]) {
      assert.deepEqual((await call(leftOut, p, "search")).sent, []);
      assert.equal((await call(leftOut, p, "add_page")).sent.length, 1);
    }
  });
});

describe("a team lead the user gave a connection (TEAM-002 AC4)", () => {
  const lead = { id: "l1", role: "lead", mcpServers: ["Work"] };
  const names = (r) => r.tools.map((t) => t.name);

  it("starts it and uses its tools beside its team tools, and is told so", async () => {
    const self = fake();
    const r = await self.resolve(lead);
    assert.deepEqual(self.started, ["Work"]);
    assert.equal(r.resolveServer("create_issue"), "Work");
    assert.equal(r.resolveServer("team_list_bots"), "bot-team");
    assert.ok(names(r).includes("team_ask_bot"));
    assert.ok(!names(r).some((n) => /^memory_/.test(n)));
    assert.match(r.notes.join(), /gave you Work to use yourself/);
  });

  it("none given: only its team tools, nothing started", async () => {
    const self = fake();
    const r = await self.resolve({ ...lead, mcpServers: [] });
    assert.deepEqual(self.started, []);
    assert.ok(names(r).every((n) => /^team_|^find_/.test(n)));
  });

  it("asked from outside Dash, it can't use them", async () => {
    const self = fake();
    self._runVia = new Map([["l1", { via: "mcp" }]]);
    const r = await self.resolve(lead);
    assert.deepEqual(self.started, []);
    assert.equal(r.resolveServer("create_issue"), null);
  });
});
