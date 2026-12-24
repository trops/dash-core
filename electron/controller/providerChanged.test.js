/**
 * A saved connection says so when its key or settings changed, so its running
 * copies restart — not for its tools or default flag, read on every call.
 */
const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");
const { tempDir } = require("../testUtils/tempDir");
const { onProviderChanged } = require("../utils/providerChanges");

const dir = tempDir("provider-changed-");
const electron = {
  app: { getPath: () => dir },
  safeStorage: {
    encryptString: (s) => Buffer.from(`enc:${s}`),
    decryptString: (b) => b.toString().slice(4),
  },
};
const load = Module._load;
let providers;
let stop;
const heard = [];
before(() => {
  Module._load = (name, ...rest) =>
    name === "electron" ? electron : load(name, ...rest);
  providers = require("./providerController");
  stop = onProviderChanged((c) => heard.push(c));
});
after(() => {
  stop();
  Module._load = load;
});

const cfg = { transport: "stdio", command: "slack-mcp" };
function save(name, token, { tools = null, was = null } = {}) {
  heard.length = 0;
  const res = providers.saveProvider(
    null,
    "app",
    name,
    "slack",
    { token },
    "mcp",
    cfg,
    tools,
    null,
    undefined,
    was,
  );
  assert.equal(res.success, true, res.message);
  const saved = providers
    .listProviders(null, "app")
    .providers.find((p) => p.name === name);
  return { heard: [...heard], at: saved.setupChangedAt || null };
}

describe("a saved connection", () => {
  it("is announced for a new token, a rename and a delete only", () => {
    assert.deepEqual(save("Slack", "one"), { heard: [], at: null });
    assert.deepEqual(save("Slack", "one", { tools: ["read"] }).heard, []);
    const changed = save("Slack", "two");
    assert.deepEqual(changed.heard, [{ appId: "app", name: "Slack" }]);
    assert.ok(changed.at);
    // Kept by a save that changes only its tools.
    assert.equal(save("Slack", "two", { tools: ["read"] }).at, changed.at);
    const renamed = save("Slack Work", "two", { was: "Slack" });
    assert.deepEqual(renamed.heard, [
      { appId: "app", name: "Slack Work", was: "Slack" },
    ]);
    assert.equal(renamed.at, changed.at);
    heard.length = 0;
    providers.deleteProvider(null, "app", "Slack Work");
    assert.deepEqual(heard, [
      { appId: "app", name: "Slack Work", removed: true },
    ]);
  });
});
