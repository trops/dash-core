/** connectionRecipe — a connection of the user's own, as others set it up. */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  toRecipe,
  fromRecipe,
  isRecipe,
  runsOf,
} = require("./connectionRecipe");
const { connectorOf } = require("./connectorIdentity");

const mcp = (mcpConfig, credentials = {}, toolNames = ["list_orders"]) => ({
  name: "Orders",
  type: "orders",
  providerClass: "mcp",
  mcpConfig,
  credentials,
  toolNames,
});
const stdio = (args, more = {}, credentials) =>
  mcp({ transport: "stdio", command: "npx", args, ...more }, credentials);
const http = (url, more = {}, credentials) =>
  mcp({ transport: "streamable_http", url, ...more }, credentials);
const why = (p) => toRecipe(p).problem;

const orders = stdio(
  ["-y", "@trops/orders-mcp@1.2.0", "--store", "{{store}}"],
  { envMapping: { ORDERS_API_KEY: "apiKey" } },
  { apiKey: "secret-value-1", store: "acme-shop" },
);

describe("toRecipe", () => {
  it("a package: what it runs, its fields and tools, no values", () => {
    const { recipe } = toRecipe(orders);
    assert.deepEqual(recipe, {
      server: {
        kind: "package",
        runner: "npx",
        package: "@trops/orders-mcp@1.2.0",
        args: ["--store", "{{store}}"],
        env: { ORDERS_API_KEY: "apiKey" },
      },
      fields: [
        { key: "store", label: "Store", required: true },
        { key: "apiKey", label: "API Key", secret: true, required: true },
      ],
      tools: ["list_orders"],
    });
    assert.doesNotMatch(JSON.stringify(recipe), /secret-value|acme-shop/);
    assert.equal(
      runsOf(recipe),
      "npx @trops/orders-mcp@1.2.0 --store {{store}}",
    );
  });

  it("a company's address, with a key or a sign-in", () => {
    const { recipe } = toRecipe(
      http(
        "https://mcp.acme.com/mcp",
        { headerTemplate: { Authorization: "Bearer {{api-key}}" } },
        { "api-key": "abcd1234" },
      ),
    );
    assert.equal(recipe.server.headers.Authorization, "Bearer {{api_key}}");
    assert.equal(recipe.fields[0].key, "api_key");
    const signIn = toRecipe(
      http("https://mcp.acme.com/mcp", {
        auth: "oauth",
        oauth: { scopes: "read", clientId: "my-app", clientSecret: "shh-1" },
      }),
    ).recipe;
    assert.deepEqual(signIn.server.oauth, {
      scopes: "read",
      clientId: "{{clientId}}",
      clientSecret: "{{clientSecret}}",
    });
    assert.equal(signIn.fields.length, 2);
  });

  it("stops what only this computer has", () => {
    const local = { transport: "stdio", command: "node", args: ["x.js"] };
    assert.equal(why(mcp(local)), "file");
    assert.equal(why(stdio(["-y", "./orders"])), "file");
    assert.equal(why(stdio(["orders-mcp", "/Users/me/orders.db"])), "file");
    assert.equal(why(stdio(["orders-mcp", "--db=~/orders.db"])), "file");
    for (const h of ["localhost:3000", "127.0.0.1", "[::1]:80", "nas.local"]) {
      assert.equal(why(http(`http://${h}/mcp`)), "localhost", h);
    }
    const bridge = ["mcp-remote", "http://localhost:3000/mcp"];
    assert.equal(why(stdio(bridge)), "localhost");
  });

  it("stops a value written into the command or address", () => {
    const value = (...args) => why(stdio(["orders-mcp", ...args]));
    assert.equal(value("--api-key", "hello"), "value");
    assert.equal(value("--token=hello"), "value");
    assert.equal(value("--header", "Authorization:", "Bearer", "x1"), "value");
    assert.equal(value("ghp_abc123"), "value");
    assert.equal(why(http("https://a.com/mcp?api_key=1")), "value");
    assert.equal(
      why(http("https://a.com/s/a1b2c3d4e5f6a7b8c9d0e1/x")),
      "value",
    );
    assert.equal(why(http("https://me:pw@a.com/mcp")), "value");
    // Whatever it looks like: it's what the user filled in.
    assert.equal(
      why(stdio(["orders-mcp", "--store", "acme"], {}, { store: "acme" })),
      "value",
    );
    // A plain setting is fine.
    assert.equal(value("--region", "eu"), undefined);
  });

  it("stops headers with a value, plain http and unsafe variables", () => {
    const h = { headerTemplate: { "X-Key": "abc" } };
    assert.deepEqual(toRecipe(http("https://a.com", h)), {
      problem: "header",
      detail: "X-Key",
    });
    assert.equal(why(http("http://mcp.acme.com")), "http");
    const env = { envMapping: { NODE_OPTIONS: "opts" } };
    assert.equal(why(stdio(["orders-mcp"], env)), "variable");
  });
});

describe("fromRecipe", () => {
  it("sets up the same connection under its published ID", () => {
    const { recipe } = toRecipe(orders);
    const { mcpConfig, credentialSchema } = fromRecipe("@trops/orders", recipe);
    assert.equal(mcpConfig.command, "npx");
    assert.deepEqual(mcpConfig.args, orders.mcpConfig.args);
    assert.deepEqual(mcpConfig.argsMapping, {
      store: { type: "interpolate", placeholder: "{{store}}" },
    });
    assert.equal(credentialSchema.apiKey.secret, true);
    const saved = { ...orders, mcpConfig };
    assert.equal(connectorOf(saved).id, "@trops/orders");
    // Published again from there, it's the same.
    assert.deepEqual(toRecipe(saved).recipe, recipe);
  });

  it("a program not named after its package", () => {
    const { recipe } = toRecipe(
      mcp({
        transport: "stdio",
        command: "uvx",
        args: ["--from", "orders==1.0", "orders-mcp", "--fast"],
      }),
    );
    assert.equal(recipe.server.command, "orders-mcp");
    assert.deepEqual(fromRecipe("@a/b", recipe).mcpConfig.args, [
      "--from",
      "orders==1.0",
      "orders-mcp",
      "--fast",
    ]);
  });

  it("refuses a recipe that isn't one", () => {
    const { recipe } = toRecipe(orders);
    const but = (server) => ({
      ...recipe,
      server: { ...recipe.server, ...server },
    });
    assert.equal(isRecipe(recipe), true);
    for (const bad of [
      null,
      {},
      but({ runner: "sh" }),
      but({ package: "../x" }),
      but({ command: "sh -c" }),
      but({ args: "--x" }),
      but({ env: { NODE_OPTIONS: "apiKey" } }),
      { ...recipe, fields: [] },
      { server: { kind: "url", url: "http://localhost" }, fields: [] },
      { server: { kind: "url", url: "https://a.com", headers: { a: "b" } } },
    ]) {
      assert.equal(fromRecipe("@a/b", bad), null, JSON.stringify(bad));
    }
  });
});
