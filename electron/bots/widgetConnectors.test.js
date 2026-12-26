/** widgetConnectors — which connector a widget was built with. */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  recordConnectors,
  connectionNeeds,
  ownServers,
  unknownConnections,
  withConnectors,
} = require("./widgetConnectors");

const OC = "@oomol-lab/open-connector/algolia";
const folder = (tools = ["search_rules"], connectors) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wc-"));
  const dash = {
    permissions: {
      mcpByComponent: { Rules: { servers: { algolia: { tools } } } },
    },
    ...(connectors ? { connectors } : {}),
  };
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "@me/rules", dash }),
  );
  return dir;
};
const kept = (dir) =>
  JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).dash
    .connectors;
const conn = (name, id, toolNames, allowedTools = null) => ({
  name,
  type: "algolia",
  providerClass: "mcp",
  connector: { id },
  toolNames,
  allowedTools,
});
const api = conn("API", OC, ["search_rules", "list_indices"], ["list_indices"]);
const mine = conn("Mine", "own", ["algolia_search_rules"]);

describe("recordConnectors", () => {
  it("the only connector whose connections have its tools, on or off", () => {
    const dir = folder();
    recordConnectors(dir, [api, mine]);
    assert.deepEqual(kept(dir), { Rules: { algolia: OC } });
  });

  it("two that could: left out, unless one was picked", () => {
    const other = conn("Other", "algolia-mcp", ["search_rules"]);
    const dir = folder();
    recordConnectors(dir, [api, other]);
    assert.equal(kept(dir), undefined);
    recordConnectors(dir, [api, other], { algolia: "Other" });
    assert.deepEqual(kept(dir), { Rules: { algolia: "algolia-mcp" } });
  });

  it("nothing here has its tools: what it had stays", () => {
    const had = { Rules: { algolia: OC } };
    const dir = folder(["search_rules"], had);
    recordConnectors(dir, [mine]);
    assert.deepEqual(kept(dir), had);
  });

  it("rebuilt for another connector: the new one", () => {
    const dir = folder(["algolia_search_rules"], { Rules: { algolia: OC } });
    recordConnectors(dir, [api, mine]);
    assert.deepEqual(kept(dir), { Rules: { algolia: "own" } });
    assert.deepEqual(ownServers(kept(dir)), ["algolia"]);
  });
});

describe("connectionNeeds", () => {
  it("each widget's tools and connector, by component id", () => {
    const dir = folder(["search_rules"], { Rules: { algolia: OC } });
    assert.deepEqual(
      connectionNeeds([{ name: "@me/rules", path: dir }, { name: "x" }]),
      {
        "me.rules.Rules": {
          algolia: {
            usesTools: true,
            tools: ["search_rules"],
            connector: OC,
          },
        },
      },
    );
  });

  it("nothing for tools it can't name", () => {
    assert.deepEqual(
      connectionNeeds([{ name: "@me/rules", path: folder(["*"]) }]),
      { "me.rules.Rules": { algolia: { usesTools: true } } },
    );
  });
});

describe("a config that names its connections", () => {
  const SLACK = "slack-mcp-server";
  const named = (connections, code = "") => {
    const dir = folder();
    fs.mkdirSync(path.join(dir, "widgets"));
    fs.writeFileSync(
      path.join(dir, "widgets", "Rules.dash.js"),
      `export default { component: Rules, connections: ${JSON.stringify(connections)} };`,
    );
    fs.writeFileSync(path.join(dir, "widgets", "Rules.js"), code);
    return dir;
  };

  it("keeps the ID, and the version it reported, whatever is set up here", () => {
    const dir = named([
      { id: SLACK, name: "Work" },
      { id: SLACK, name: "Me" },
    ]);
    recordConnectors(dir, [{ ...conn("S", SLACK, []), version: "1.2.0" }]);
    assert.deepEqual(kept(dir).Rules, {
      [`${SLACK}#Work`]: SLACK,
      [`${SLACK}#Me`]: SLACK,
    });
    recordConnectors(dir, []);
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json")));
    assert.deepEqual(pkg.dash.connectorVersions, { [SLACK]: "1.2.0" });
  });

  it("says which ones Dash can't set up for others", () => {
    const dir = named([{ id: SLACK }, { id: "slak-mcp" }, { id: "own/home" }]);
    assert.deepEqual(unknownConnections(dir, []), ["slak-mcp"]);
    assert.deepEqual(unknownConnections(dir, [conn("S", "slak-mcp", [])]), []);
    assert.deepEqual(ownServers(recordConnectors(dir, [])), ["home"]);
  });

  it("a widget that reads a key too isn't called a tool one", () => {
    const dir = named([], "useWidgetProviders()");
    const needs = connectionNeeds([{ name: "@me/rules", path: dir }]);
    assert.equal(needs["me.rules.Rules"].algolia.usesTools, undefined);
  });
});

describe("withConnectors", () => {
  it("installs with the connection it was built with", async () => {
    const dir = folder();
    let picks = { algolia: "API" };
    const other = conn("Other", "algolia-mcp", ["search_rules"]);
    const tools = withConnectors(
      {
        build: async () => ({ success: true }),
        installDraft: async () => ({ success: true, widgetName: "@me/rules" }),
      },
      {
        picks: () => picks,
        providers: () => [api, other],
        folderOf: () => dir,
      },
    );
    await tools.build({ name: "Rules" });
    picks = {};
    await tools.installDraft({ name: "Rules" });
    assert.deepEqual(kept(dir), { Rules: { algolia: OC } });
  });
});
