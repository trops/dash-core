/** carriedConnections — a bot going out with a connection only its maker has. */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

let user = "trops";
const load = Module._load;
Module._load = (request, ...rest) =>
  request === "../controller/registryAuthController"
    ? { getStoredToken: () => user && {}, getStoredUsername: () => user }
    : load(request, ...rest);

const {
  buildTeamManifest,
  planTeamInstall,
  validateTeamManifest,
} = require("../bots/teamManifest");
const { connectorOf } = require("../mcp/connectorIdentity");
const {
  problemsOf,
  readCarried,
  withCarried,
} = require("./carriedConnections");

const connection = (name, type, mcpConfig, credentials = {}) => {
  const p = { name, type, providerClass: "mcp", mcpConfig, credentials };
  return { ...p, connector: connectorOf(p), toolNames: ["list_orders"] };
};

const mine = connection(
  "My orders",
  "orders",
  {
    transport: "streamable_http",
    url: "https://mcp.acme.dev/mcp",
    headerTemplate: { Authorization: "Bearer {{apiKey}}" },
  },
  { apiKey: "my-own-key-123" },
);
const bot = (name) => ({
  id: "b1",
  name: "Clerk",
  instructions: "Count the orders",
  mcpServers: [name],
  toolSelections: { [name]: ["list_orders"] },
});
const team = (providers) =>
  buildTeamManifest({
    name: "Shop",
    bots: [bot("My orders")],
    providers: withCarried(providers),
  }).manifest;
const read = (m) => validateTeamManifest(JSON.parse(JSON.stringify(m)));
const plan = (manifest, providers = []) =>
  planTeamInstall(manifest, { workspaceId: 1, providers }).members[0];

describe("a team with a connection of the user's own", () => {
  it("goes out under their name, without what they filled in", () => {
    const m = team([mine]);
    const [p] = m.members[0].embedded.providers;
    assert.equal(p.type, "orders");
    assert.equal(p.connection.id, "@trops/orders");
    assert.doesNotMatch(JSON.stringify(m), /my-own-key/);
  });

  it("is set up from the file, whoever's it is left unsaid", () => {
    const { valid, manifest } = read(team([mine]));
    assert.equal(valid, true);
    const { needs, definition } = plan(manifest);
    assert.equal(needs[0].setup.id, "@trops/orders");
    assert.equal(needs[0].setup.maker, null);
    assert.equal(needs[0].setup.mcpConfig.registryId, "@trops/orders");
    // Kept on the bot, for a dashboard's file, which has no review.
    assert.equal(definition.providers[0].setup.id, "@trops/orders");
    // Sent on before it was set up: it still says how.
    const again = buildTeamManifest({
      name: "Shop",
      bots: [{ id: "b2", ...definition, mcpServers: [] }],
      providers: [],
    }).manifest;
    assert.equal(
      again.members[0].embedded.providers[0].connection.id,
      "@trops/orders",
    );
  });

  it("uses the one they have", () => {
    const { manifest } = read(team([mine]));
    const { needs } = plan(manifest, [{ name: "Shop", type: "orders" }]);
    assert.equal(needs[0].chosen, "Shop");
    assert.equal(needs[0].setup, undefined);
  });

  it("nothing goes along for one every Dash knows, or signed out", () => {
    const slack = connection("My orders", "slack", {
      transport: "stdio",
      command: "npx",
      args: ["-y", "slack-mcp-server"],
    });
    const of = (p) => team([p]).members[0].embedded.providers[0].connection;
    assert.equal(of(slack), undefined);
    user = null;
    assert.equal(of(mine), undefined);
    user = "trops";
  });

  it("one only this Mac can run stops it", () => {
    const local = connection("My orders", "orders", {
      transport: "stdio",
      command: "node",
      args: ["/Users/me/orders.js"],
    });
    const [p] = problemsOf([bot("My orders")], [local]);
    assert.match(p.text, /runs a file on your Mac/);
    assert.deepEqual(problemsOf([bot("Other")], [local]), []);
    assert.deepEqual(problemsOf([bot("My orders")], [mine]), []);
  });

  it("a file can't pass anything else off as one", () => {
    const { connection: c } = team([mine]).members[0].embedded.providers[0];
    assert.ok(readCarried(c));
    for (const bad of [
      { ...c, id: "slack-mcp-server" },
      { ...c, recipe: { ...c.recipe, server: { kind: "package" } } },
      "x",
      undefined,
    ]) {
      assert.equal(readCarried(bad), null);
    }
  });
});
