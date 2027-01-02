"use strict";

/** Each kind of a profile's data, and the folder it's in (US-6 step 3). */
const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { KINDS, dataFolder, sharedFolder, appFile } = require("./dataFolders");
const { claudeLoginCommand } = require("./claudeLogin");

const app = { getPath: () => "/own" };
const Module = require("module");
const load = Module._load;
Module._load = (id, ...rest) =>
  id === "electron" ? { app } : load(id, ...rest);

afterEach(() => delete globalThis.__dashDataFolders);

describe("dataFolders", () => {
  it("everything is the open profile's own unless the app says otherwise", () => {
    for (const k of KINDS) {
      assert.equal(dataFolder(k), "/own");
      assert.equal(sharedFolder(k), undefined);
    }
  });

  it("a shared kind is in the other folder, and only that kind", () => {
    globalThis.__dashDataFolders = { connections: "/theirs" };
    const at = (root, f) => path.join(root, "Dashboard", "a", f);
    for (const f of [
      "providers.json",
      "provider-holds.json",
      "connection-tools.json",
    ]) {
      assert.equal(appFile("a", f), at("/theirs", f));
    }
    for (const f of ["themes.json", "workspaces.json", "menuItems.json"]) {
      assert.equal(appFile("a", f), at("/own", f));
    }
    globalThis.__dashDataFolders = { themes: "/theirs" };
    assert.equal(appFile("a", "themes.json"), at("/theirs", "themes.json"));
    assert.equal(appFile("a", "providers.json"), at("/own", "providers.json"));
  });

  it("a kind nobody knows is refused", () => {
    assert.throws(() => dataFolder("history"), /Unknown kind/);
  });
});

describe("claudeLoginCommand", () => {
  it("signs in the folder this profile's Claude uses", () => {
    const at = (dir, platform) =>
      claudeLoginCommand({ env: { CLAUDE_CONFIG_DIR: dir }, platform });
    assert.equal(
      claudeLoginCommand({ env: {}, platform: "darwin" }),
      "claude auth login",
    );
    assert.equal(
      at("/A B/it's", "darwin"),
      "CLAUDE_CONFIG_DIR='/A B/it'\\''s' claude auth login",
    );
    assert.equal(
      at("C:\\it's", "win32"),
      "$env:CLAUDE_CONFIG_DIR='C:\\it''s'; claude auth login",
    );
  });
});
