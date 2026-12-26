/** ownConnections — a widget going out with a connection only its maker has. */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { tempDir } = require("../testUtils/tempDir");
const { connectorOf } = require("../mcp/connectorIdentity");
const {
  planConnections,
  publishConnections,
  renameInCode,
  renameInCopy,
  summaryOf,
} = require("./ownConnections");

const provider = (name, type, mcpConfig, more = {}) => {
  const p = { name, type, providerClass: "mcp", mcpConfig, ...more };
  return { ...p, connector: connectorOf(p), toolNames: ["list_orders"] };
};
const server = (url) => ({ transport: "streamable_http", url });
const mine = provider("Orders", "orders", server("https://mcp.acme.com/mcp"));

const widget = (id, code = "", dash = {}) => {
  const dir = tempDir("own-");
  fs.mkdirSync(path.join(dir, "widgets"));
  const at = (f) => path.join(dir, f);
  fs.writeFileSync(
    at("widgets/List.dash.js"),
    `export default { component: List, connections: [{ id: "${id}" }] };`,
  );
  fs.writeFileSync(at("widgets/List.js"), code);
  fs.writeFileSync(
    at("package.json"),
    JSON.stringify({ name: "@me/list", dash }),
  );
  return { dir, read: (f) => fs.readFileSync(at(f), "utf8") };
};
const plan = (dir, providers, packages = {}) =>
  planConnections(dir, {
    providers,
    username: "trops",
    lookup: async (id) => packages[id] || null,
  });

describe("planConnections", () => {
  it("a connection of the user's own goes out under their name", async () => {
    const { dir } = widget("own/orders");
    const { connections, problems } = await plan(dir, [mine]);
    assert.deepEqual(problems, []);
    assert.deepEqual(summaryOf(connections[0]), {
      id: "@trops/orders",
      name: "Orders",
      runs: "https://mcp.acme.com/mcp",
      asks: [],
      tools: 1,
    });
    assert.equal(connections[0].changed, true);
  });

  it("nothing for one every Dash can set up, or already published", async () => {
    const slack = await plan(widget("slack-mcp-server").dir, []);
    assert.deepEqual(slack, { connections: [], problems: [] });
    const theirs = provider("Orders", "orders", {
      ...server("https://mcp.acme.com/mcp"),
      registryId: "@bob/orders",
    });
    const { dir } = widget("@bob/orders");
    const info = { "@bob/orders": { type: "connection" } };
    assert.deepEqual(await plan(dir, [theirs], info), slack);
    // One that came in a file, never published: others couldn't get it.
    const [stopped] = (await plan(dir, [theirs])).problems;
    assert.match(stopped.text, /isn't in the registry as @bob\/orders/);
    assert.deepEqual((await plan(dir, [], info)).problems, []);
  });

  it("the same package again, a new version only when it changed", async () => {
    const { dir } = widget("own/orders");
    const { recipe } = (await plan(dir, [mine])).connections[0];
    const there = { type: "connection", connection: recipe };
    const again = await plan(dir, [mine], { "@trops/orders": there });
    assert.equal(again.connections[0].changed, false);
    // A widget has that name: the connection gets another.
    const taken = await plan(dir, [mine], {
      "@trops/orders": { type: "widget" },
    });
    assert.equal(taken.connections[0].id, "@trops/orders-connection");
  });

  it("says why one can't go out", async () => {
    const { dir } = widget("own/orders");
    const local = provider("Orders", "orders", server("http://localhost:3000"));
    const { problems } = await plan(dir, [local]);
    assert.match(problems[0].text, /only your Mac can reach/);
    assert.match(
      (await plan(dir, [])).problems[0].text,
      /no connection called/,
    );
  });

  it("the registry can't be reached: nothing goes out", async () => {
    const res = await planConnections(widget("own/orders").dir, {
      providers: [mine],
      username: "trops",
      lookup: async () => "unreachable",
    });
    assert.match(res.error, /reach the registry/);
  });
});

describe("renameInCopy", () => {
  it("config, code and package.json name what others know", async () => {
    const code = `import x from "own/orders";\nuseConnection("own/orders"); useConnection('own/orders-2');`;
    const { dir, read } = widget("own/orders", code);
    const { connections } = await plan(dir, [mine]);
    renameInCopy(dir, connections);
    assert.match(read("widgets/List.dash.js"), /id: "@trops\/orders"/);
    assert.equal(
      read("widgets/List.js"),
      `import x from "own/orders";\nuseConnection("@trops/orders"); useConnection('own/orders-2');`,
    );
    const { dash } = JSON.parse(read("package.json"));
    assert.deepEqual(dash.connectors, { List: { orders: "@trops/orders" } });
    assert.equal(
      dash.connectionRecipes["@trops/orders"].server.url,
      "https://mcp.acme.com/mcp",
    );
  });

  it("its permissions follow when the service reads differently", async () => {
    const servers = { "orders-mcp": { tools: ["list_orders"] } };
    const { dir, read } = widget("own/orders-mcp", "", {
      permissions: { mcp: { servers }, mcpByComponent: { List: { servers } } },
    });
    const p = provider("O", "orders-mcp", server("https://mcp.acme.com/mcp"));
    const { connections } = await plan(dir, [p]);
    assert.equal(connections[0].id, "@trops/orders");
    renameInCopy(dir, connections);
    const { permissions, connectors } = JSON.parse(read("package.json")).dash;
    assert.deepEqual(Object.keys(permissions.mcp.servers), ["orders"]);
    assert.deepEqual(Object.keys(permissions.mcpByComponent.List.servers), [
      "orders",
    ]);
    assert.deepEqual(connectors, { List: { orders: "@trops/orders" } });
  });

  it("template and single quotes too", () => {
    const c = [{ from: "own/a.b", id: "@t/a" }];
    assert.equal(renameInCode("`own/a.b` 'own/aXb'", c), "`@t/a` 'own/aXb'");
  });
});

describe("publishConnections", () => {
  const publish = async (info, visibility, answer = { success: true }) => {
    const { connections } = await plan(widget("own/orders").dir, [mine]);
    const out = [];
    const res = await publishConnections(
      [{ ...connections[0], info, changed: !info || !!info.old }],
      {
        username: "trops",
        visibility,
        appId: "app",
        publish: async (manifest) => {
          out.push(manifest);
          return answer;
        },
      },
    );
    return { res, sent: out };
  };

  it("a new one, as seen by the same people as the widget", async () => {
    const { sent } = await publish(null, "private");
    assert.equal(sent.length, 1);
    const { type, scope, name, version, visibility } = sent[0];
    assert.deepEqual(
      { type, scope, name, version, visibility },
      {
        type: "connection",
        scope: "trops",
        name: "orders",
        version: "1.0.0",
        visibility: "private",
      },
    );
  });

  it("a changed one is a new version; an unchanged one isn't sent", async () => {
    const was = { versions: ["1.0.0"], visibility: "public" };
    assert.deepEqual((await publish(was, "public")).sent, []);
    const { sent } = await publish({ ...was, old: true }, "private");
    assert.equal(sent[0].version, "1.0.1");
    assert.equal(sent[0].visibility, undefined);
    // A public widget needs a connection people can get.
    const open = await publish({ ...was, visibility: "private" }, "public");
    assert.equal(open.sent[0].visibility, "public");
  });

  it("one that's refused stops there", async () => {
    const { res } = await publish(null, "public", { error: "Nope" });
    assert.match(res.error, /Orders wasn't published: Nope/);
  });
});
