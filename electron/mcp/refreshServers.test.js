const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { refreshServers, countCall } = require("./refreshServers");
const { serverKey, parseServerKey } = require("../utils/mcpServerKey");

function world(token = "new") {
  const activeServers = new Map();
  const pendingStarts = new Map();
  const started = [];
  const run = (workspaceId, serverName, over = {}) => {
    const s = {
      status: "connected",
      serverName,
      workspaceId,
      token: "old",
      closed: false,
      start: { win: "w", pathScope: null, appId: "app" },
      ...over,
    };
    s.client = { close: async () => (s.closed = true) };
    activeServers.set(serverKey(workspaceId, serverName), s);
    return s;
  };
  const deps = {
    activeServers,
    pendingStarts,
    parseKey: parseServerKey,
    getProvider: (win, appId, name) => ({
      name,
      mcpConfig: { command: "x" },
      credentials: { token },
    }),
    startServer: async (win, name, cfg, credentials, ws) => {
      started.push(serverKey(ws, name));
      run(ws, name, { token: credentials.token });
    },
    forgetCached: () => {},
  };
  return { deps, run, started, activeServers, pendingStarts };
}

const slack = { appId: "app", name: "Slack" };

describe("a changed connection", () => {
  it("restarts every dashboard's copy with the new token, and only its own", async () => {
    const w = world();
    const shared = w.run(null, "Slack");
    const onA = w.run("A", "Slack");
    const jira = w.run("A", "Jira");
    await refreshServers(slack, w.deps);
    assert.ok(shared.closed && onA.closed);
    for (const ws of [null, "A"]) {
      assert.equal(w.activeServers.get(serverKey(ws, "Slack")).token, "new");
    }
    assert.equal(w.activeServers.get(serverKey("A", "Jira")), jira);
    assert.equal(jira.closed, false);
  });

  it("lets a call that's going finish before its server closes", async () => {
    const w = world();
    const old = w.run("A", "Slack");
    let finish;
    const call = countCall(old, () => new Promise((r) => (finish = r)));
    await refreshServers(slack, w.deps);
    assert.equal(old.closed, false);
    assert.equal(w.activeServers.get(serverKey("A", "Slack")).token, "new");
    finish("ok");
    assert.equal(await call, "ok");
    await new Promise((r) => setImmediate(r));
    assert.equal(old.closed, true);
  });

  it("replaces one that was still starting with the old token", async () => {
    const w = world();
    const key = serverKey("A", "Slack");
    w.pendingStarts.set(
      key,
      Promise.resolve().then(() => w.run("A", "Slack")),
    );
    await refreshServers(slack, w.deps);
    assert.equal(w.activeServers.get(key).token, "new");
  });

  it("one that had failed isn't started, only forgotten", async () => {
    const w = world();
    w.run("A", "Slack", { status: "error" });
    await refreshServers(slack, w.deps);
    assert.equal(w.activeServers.size, 0);
    assert.deepEqual(w.started, []);
  });

  it("renamed: runs under the new name; deleted: stops", async () => {
    const w = world();
    w.run("A", "Slack");
    await refreshServers(
      { appId: "app", name: "Slack Work", was: "Slack" },
      w.deps,
    );
    assert.deepEqual(
      [...w.activeServers.keys()],
      [serverKey("A", "Slack Work")],
    );
    await refreshServers(
      { appId: "app", name: "Slack Work", removed: true },
      w.deps,
    );
    assert.equal(w.activeServers.size, 0);
  });

  it("mcpController listens, and counts its calls", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "../controller/mcpController.js"),
      "utf8",
    );
    assert.match(src, /^followChanges\(\{ activeServers, pendingStarts/m);
    assert.match(src, /countCall\(server, \(\) =>\s*server\.client\.callTool/);
    assert.match(src, /start: \{ win, pathScope, appId \}/);
    // A call made while it restarts waits for it.
    assert.match(
      src,
      /pendingStarts\.has\(key\)\) \{\s*await pendingStarts\.get\(key\);\s*server = /,
    );
  });
});
