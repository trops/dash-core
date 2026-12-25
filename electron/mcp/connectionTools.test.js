/** connectionTools — the tools a connection had when it last started. */
"use strict";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const Module = require("module");

const userData = fs.mkdtempSync(path.join(os.tmpdir(), "ct-"));
const dir = path.join(userData, "Dashboard", "app");
const load = Module._load;
let mod;
before(() => {
  Module._load = function (id, ...rest) {
    if (id === "electron") return { app: { getPath: () => userData } };
    return load.call(this, id, ...rest);
  };
  fs.mkdirSync(dir, { recursive: true });
  mod = require("./connectionTools");
});
after(() => {
  Module._load = load;
});

const entry = { credentials: "x", dateCreated: "1", mcpConfig: { url: "u" } };
const save = (all) =>
  fs.writeFileSync(path.join(dir, "providers.json"), JSON.stringify(all));
const seen = (more) => ({
  appId: "app",
  name: "Algolia",
  mcpConfig: entry.mcpConfig,
  credentials: { k: "1" },
  tools: [{ name: "b" }, { name: "a" }],
  ...more,
});

describe("connection tools", () => {
  it("kept by name only, until the key or settings change", () => {
    save({ Algolia: entry });
    mod.noteConnectionTools(seen());
    const file = fs.readFileSync(
      path.join(dir, "connection-tools.json"),
      "utf8",
    );
    assert.deepEqual(JSON.parse(file).Algolia.names, ["a", "b"]);
    const of = mod.connectionToolsReader(dir);
    assert.deepEqual(of("Algolia", entry, {}), ["a", "b"]);
    const changed = { ...entry, setupChangedAt: "2" };
    assert.equal(of("Algolia", changed, {}), null);
  });

  it("listed by the add window before it was saved", () => {
    save({});
    mod.noteConnectionTools(seen({ name: "test-1", credentials: { k: "9" } }));
    const of = mod.connectionToolsReader(dir);
    assert.deepEqual(of("New", { ...entry, dateCreated: "7" }, { k: "9" }), [
      "a",
      "b",
    ]);
    assert.equal(of("New", { ...entry, dateCreated: "7" }, { k: "8" }), null);
  });
});
