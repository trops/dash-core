/**
 * connectorProviders.test.js — a connected account as a Dash provider
 * (DASH-351 E2): the limited token, one tool per allowed action, and the
 * rules that keep one account apart from another. OpenConnector is a fake.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { tokenPolicyFor, MAX_RULES } = require("./connectorTokenPolicy");
const { createOpenConnectorClient } = require("./openConnectorClient");
const {
  createProviderLinks,
  createConnectorTransport,
} = require("./providerLink");
const { connectAccount } = require("./ipc");

const action = (name, operationType = "read") => ({
  id: `github.${name}`,
  name,
  operationType,
  description: name,
  inputSchema: { type: "object", properties: {} },
});
const ACTIONS = [
  action("get_me"),
  action("create_issue", "write"),
  action("delete_repo", "destructive"),
];
const many = (n) => Array.from({ length: n }, (_, i) => action(`get_${i}`));

describe("tokenPolicyFor", () => {
  const base = { service: "github", connectionId: "c1", actions: ACTIONS };

  it("allows only the provider's actions, on its one account", () => {
    const p = tokenPolicyFor({ ...base, allowedTools: ["get_me", "gone"] });
    assert.deepEqual(p.allowedActions, ["github.get_me"]);
    assert.deepEqual(p.allowedConnections, ["c1"]);
    assert.deepEqual(p.allowedProxies, []);
  });

  it("never sends an empty list, which would allow everything", () => {
    for (const allowedTools of [[], ["gone"]]) {
      assert.throws(
        () => tokenPolicyFor({ ...base, allowedTools }),
        /no allowed actions/,
      );
    }
    assert.throws(
      () => tokenPolicyFor({ ...base, connectionId: null }),
      /no connected account/,
    );
  });

  it("past the list's size it blocks the rest, or refuses", () => {
    const actions = many(MAX_RULES + 20);
    const names = actions.map((a) => a.name);
    const p = tokenPolicyFor({
      ...base,
      actions,
      allowedTools: names.slice(0, MAX_RULES + 5),
    });
    assert.deepEqual(p.allowedActions, ["github.*"]);
    assert.equal(p.blockedActions.length, 15);
    assert.ok(p.blockedActions.includes(`github.get_${MAX_RULES + 5}`));

    const huge = many(MAX_RULES * 2 + 2);
    assert.throws(
      () =>
        tokenPolicyFor({
          ...base,
          actions: huge,
          allowedTools: huge.slice(0, MAX_RULES + 1).map((a) => a.name),
        }),
      /Too many actions/,
    );
  });
});

function setup(over = {}) {
  const calls = [];
  const connections = [
    { id: "c-work", service: "github" },
    { id: "c-home", service: "github" },
  ];
  const saved = {
    Work: {
      mcpConfig: {
        transport: "openconnector",
        service: "github",
        connectionId: "c-work",
        connectionName: "n-work",
      },
      allowedTools: ["get_me", "create_issue"],
    },
    Plain: { mcpConfig: { command: "npx" } },
  };
  const log =
    (name, answer) =>
    async (...args) => {
      calls.push([name, ...args]);
      return typeof answer === "function" ? answer(...args) : answer;
    };
  let n = 0;
  const client = {
    listActions: log("listActions", ACTIONS),
    listConnections: log("listConnections", connections),
    revokeLeftovers: log("revokeLeftovers", 0),
    createToken: log("createToken", () => ({
      id: `t${++n}`,
      token: `SECRET${n}`,
    })),
    updateToken: log("updateToken"),
    revokeToken: log("revokeToken"),
    disconnect: log("disconnect"),
    runAs: log("runAs", (token, account) => ({
      ok: true,
      status: 200,
      body: { success: true, data: { account } },
    })),
    ...over,
  };
  const links = createProviderLinks({
    client,
    findProvider: (_appId, name) => saved[name] || null,
  });
  const link = async (serverName = "Work", appId = "app") => {
    const mcp = new Client({ name: "t", version: "1" });
    await mcp.connect(await links.createTransport({ serverName, appId }));
    return mcp;
  };
  const named = (name) => calls.filter((c) => c[0] === name);
  return { links, link, saved, connections, named, calls };
}

describe("provider links", () => {
  it("lists one labelled tool per allowed action", async () => {
    const { link } = setup();
    const { tools } = await (await link()).listTools();
    assert.deepEqual(
      tools.map((t) => [t.name, t.annotations.readOnlyHint]),
      [
        ["get_me", true],
        ["create_issue", false],
      ],
    );
  });

  it("runs an action as its own account with its own token", async () => {
    const { link, named } = setup();
    const res = await (await link()).callTool({ name: "get_me" });
    assert.equal(res.content[0].text, '{"account":"c-work"}');
    assert.deepEqual(named("runAs")[0].slice(1), [
      "SECRET1",
      "c-work",
      "github.get_me",
      {},
    ]);
  });

  it("refuses an action outside the list without sending it", async () => {
    const { link, named } = setup();
    const res = await (await link()).callTool({ name: "delete_repo" });
    assert.equal(res.isError, true);
    assert.equal(named("runAs").length, 0);
  });

  it("a changed limit counts on the next call, on the token too", async () => {
    const { link, saved, named } = setup();
    const mcp = await link();
    saved.Work.allowedTools = ["get_me"];
    const res = await mcp.callTool({ name: "create_issue" });
    assert.equal(res.isError, true);
    assert.equal(named("runAs").length, 0);
    assert.deepEqual(named("updateToken")[0][2].allowedActions, [
      "github.get_me",
    ]);
  });

  it("stops when the provider is deleted or points elsewhere", async () => {
    const { link, saved, named } = setup();
    const mcp = await link();
    const was = saved.Work;
    saved.Work = {
      ...was,
      mcpConfig: { ...was.mcpConfig, connectionId: "c-home" },
    };
    assert.equal((await mcp.callTool({ name: "get_me" })).isError, true);
    delete saved.Work;
    assert.equal((await mcp.callTool({ name: "get_me" })).isError, true);
    assert.equal(named("runAs").length, 0);
  });

  it("only links a saved connector provider, with its app known", async () => {
    const { link, named } = setup();
    await assert.rejects(link("Nobody"), /isn't a connected account/);
    await assert.rejects(link("Plain"), /isn't a connected account/);
    await assert.rejects(link("Work", null), /isn't a connected account/);
    assert.equal(named("createToken").length, 0);
  });

  it("says a key is needed when this Mac has no such account", async () => {
    const { link, connections, named } = setup();
    connections.length = 0;
    await assert.rejects(link(), /needs its key or sign-in/);
    assert.equal(named("createToken").length, 0);
  });

  it("clears leftover tokens once, and its own on close", async () => {
    const { link, named, calls } = setup();
    const mcp = await link();
    await link();
    assert.equal(named("revokeLeftovers").length, 1);
    const order = calls.map((c) => c[0]);
    assert.ok(order.indexOf("revokeLeftovers") < order.indexOf("createToken"));
    await mcp.close();
    assert.deepEqual(named("revokeToken"), [["revokeToken", "t1"]]);
  });

  it("deletes the stored key with its provider, not on a rename", async () => {
    const { links, saved, named } = setup();
    const { mcpConfig } = saved.Work;
    assert.equal(await links.forget(mcpConfig, [{ mcpConfig }]), false);
    assert.equal(named("disconnect").length, 0);
    assert.equal(await links.forget(mcpConfig, [saved.Plain]), true);
    assert.deepEqual(named("disconnect")[0].slice(1), ["github", "n-work"]);
  });

  it("is refused in an app that never set connectors up", async () => {
    await assert.rejects(
      createConnectorTransport({ serverName: "Work", appId: "app" }),
      /can't connect apps this way/,
    );
  });
});

describe("createOpenConnectorClient", () => {
  it("tries a key OpenConnector saves unchecked, and drops a refused one", async () => {
    const seen = [];
    const host = {
      ensureStarted: async () => {},
      request: async (path, opts = {}) => {
        seen.push(`${opts.method} ${path}`);
        if (path.endsWith("/connect/api-key"))
          return { ok: true, body: { id: "c1", alias: "n1" } };
        if (path === "/api/runtime-tokens")
          return { ok: true, body: { record: { id: "t1" }, token: "T" } };
        if (path.startsWith("/v1/actions/"))
          return { ok: false, status: 401, body: { message: "Unauthorized" } };
        return { ok: true, body: {} };
      },
    };
    await assert.rejects(
      createOpenConnectorClient(host).connectWithApiKey("home_assistant", "x"),
      /Unauthorized/,
    );
    assert.ok(seen.includes("DELETE /api/runtime-tokens/t1"));
    assert.ok(seen.includes("DELETE /api/connections/home_assistant"));
  });

  it("names each action for its app, so two apps' tools never clash", async () => {
    const host = {
      ensureStarted: async () => {},
      request: async () => ({
        ok: true,
        status: 200,
        body: [{ id: "todoist.create_task", name: "create_task" }],
      }),
    };
    const list = await createOpenConnectorClient(host).listActions("todoist");
    assert.deepEqual(list, [
      { id: "todoist.create_task", name: "create_task_todoist" },
    ]);
    // The catalog names them the same, for the connection pickers.
    const { toolNames } = require("./catalogEntries").entryFor({
      service: "todoist",
      auth: [{ type: "no_auth" }],
      actions: [{ name: "create_task" }],
    });
    assert.deepEqual(toolNames, ["create_task_todoist"]);
  });

  it("only cleans up Dash's own tokens", async () => {
    const calls = [];
    const client = createOpenConnectorClient({
      ensureStarted: async () => {},
      request: async (url, opts = {}) => {
        calls.push([opts.method || "GET", url, !!opts.admin]);
        const list = [
          { id: "a", name: "dash:Work" },
          { id: "b", name: "dash:Live" },
          { id: "c", name: "someone else" },
        ];
        return { ok: true, status: 200, body: opts.method ? {} : list };
      },
    });
    assert.equal(await client.revokeLeftovers(new Set(["b"])), 1);
    assert.deepEqual(calls[1], ["DELETE", "/api/runtime-tokens/a", true]);
    assert.equal(calls.length, 2);
  });
});

describe("changing a connected account's key", () => {
  const { isKeyChange } = require("./providerLink");
  const cfg = {
    transport: "openconnector",
    service: "github",
    connectionId: "c1",
    connectionName: "n1",
  };

  it("is only what's typed on a saved API connection", () => {
    assert.equal(isKeyChange(cfg, { apiKey: "NEW" }), true);
    assert.equal(isKeyChange(cfg, {}), false);
    assert.equal(isKeyChange({ command: "npx" }, { apiKey: "NEW" }), false);
    const { connectionId: _id, ...fresh } = cfg;
    assert.equal(isKeyChange(fresh, { apiKey: "NEW" }), false);
  });

  it("replaces the key in its place, and passes a refusal on", async () => {
    const sent = [];
    let ok = true;
    const client = createOpenConnectorClient({
      ensureStarted: async () => {},
      request: async (pathname, opts) => {
        sent.push([pathname, opts.method, opts.body]);
        return ok
          ? { ok, status: 200, body: { success: true, data: {} } }
          : { ok, status: 400, body: { message: "Invalid key" } };
      },
    });
    const links = createProviderLinks({ client, findProvider: () => null });
    await links.replaceKey(cfg, { apiKey: "NEW", site: "x" });
    assert.deepEqual(sent, [
      [
        "/v1/connections/by-id/c1/connect/api-key",
        "POST",
        { apiKey: "NEW", extra: { site: "x" } },
      ],
    ]);
    await assert.rejects(links.replaceKey(cfg, { site: "x" }), /key too/);
    ok = false;
    await assert.rejects(
      links.replaceKey(cfg, { apiKey: "BAD" }),
      /Invalid key/,
    );
  });
});

describe("connectAccount", () => {
  const input = {
    appId: "app",
    name: "Work",
    service: "github",
    apiKey: "PAT",
  };
  function deps({ existing = [], saveError } = {}) {
    const saved = [];
    const dropped = [];
    return {
      saved,
      dropped,
      client: {
        listActions: async () => ACTIONS,
        connectWithApiKey: async () => ({ id: "c1", alias: "n1" }),
        listConnections: async () => [{ id: "c1", alias: "n1" }],
        disconnect: async (...a) => dropped.push(a),
      },
      providers: {
        listProviderSummaries: () => ({ providers: existing }),
        saveProvider: (...a) => {
          saved.push(a);
          return saveError ? { error: true, message: saveError } : {};
        },
      },
    };
  }

  it("saves a read-only provider with no key in it", async () => {
    const d = deps();
    await connectAccount(d, input);
    assert.ok(!JSON.stringify(d.saved).includes("PAT"));
    assert.deepEqual(d.saved[0][7], ["get_me"]);
    assert.equal(d.saved[0][6].connectionName, "n1");
  });

  it("never replaces a provider of that name", async () => {
    const d = deps({ existing: [{ name: "Work" }] });
    await assert.rejects(connectAccount(d, input), /already a connection/);
    assert.equal(d.saved.length, 0);
  });

  it("gives its key to one a loaded profile brought, and only to that app", async () => {
    const d = deps({
      existing: [{ name: "Work", type: "github", waitingForKey: true }],
    });
    await connectAccount(d, input);
    assert.equal(d.saved[0][6].connectionId, "c1");
    const other = deps({
      existing: [{ name: "Work", type: "slack", waitingForKey: true }],
    });
    await assert.rejects(connectAccount(other, input), /already a connection/);
  });

  it("drops the key again when the provider can't be saved", async () => {
    const d = deps({ saveError: "disk full" });
    await assert.rejects(connectAccount(d, input), /disk full/);
    assert.deepEqual(d.dropped, [["github", "n1"]]);
  });

  it("connects a service that needs no key without asking for one", async () => {
    const d = deps();
    d.client.connectWithApiKey = async () => assert.fail("no key to send");
    d.entries = [
      { mcpConfig: { service: "hackernews" }, credentialSchema: {} },
    ];
    const { apiKey: _none, ...noKey } = input;
    await connectAccount(d, { ...noKey, service: "hackernews" });
    assert.equal(d.saved[0][6].connectionId, "hackernews:default");
    await assert.rejects(connectAccount(d, noKey), /apiKey is missing/);
  });
});
