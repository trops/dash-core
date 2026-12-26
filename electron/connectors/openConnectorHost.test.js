/**
 * openConnectorHost.test.js — starting the sidecar on first use, secrets in
 * env only, tokens added by the host, stop on quit, and the restart cap.
 * The child process and fetch are fakes.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("events");
const { PassThrough } = require("stream");
const { createOpenConnectorHost } = require("./openConnectorHost");
const { setupConnectorIpc } = require("./ipc");

const KEYS = {
  encryptionKey: "ENC-KEY",
  adminToken: "ADMIN-TOKEN",
  runtimeToken: "RUNTIME-TOKEN",
};

function fakeSpawn({ ready = true, exitCode = null } = {}) {
  const calls = [];
  const spawn = (bin, args, opts) => {
    const proc = new EventEmitter();
    proc.pid = 4242;
    proc.stdin = new PassThrough();
    proc.stdout = new PassThrough();
    proc.stderr = new PassThrough();
    proc.kill = () => proc.emit("exit", null);
    proc.stdinEnded = false;
    proc.stdin.on("finish", () => {
      proc.stdinEnded = true;
    });
    calls.push({ bin, args, opts, proc });
    setImmediate(() => {
      if (exitCode !== null) proc.emit("exit", exitCode);
      else if (ready) proc.stdout.write('{"ready":true,"port":1,"ms":5}\n');
    });
    return proc;
  };
  return { spawn, calls };
}

function fakeFetch() {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const body = url.endsWith("/v1/health")
      ? { success: true, data: { ok: true } }
      : { success: true, data: { echoed: JSON.parse(init.body || "{}") } };
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  };
  return { fetch, calls };
}

function makeHost(over = {}) {
  const s = fakeSpawn(over.spawnOpts);
  const f = fakeFetch();
  let keyReads = 0;
  const host = createOpenConnectorHost({
    ...(over.host || { binaryPath: "/app/open-connector-sidecar" }),
    dataDir: "/data/connectors/data",
    getKeys: () => {
      keyReads += 1;
      return KEYS;
    },
    spawn: s.spawn,
    fetch: f.fetch,
    getPort: async () => 47153,
    memory: () => 60,
    log: {},
  });
  return { host, s, f, keyReads: () => keyReads };
}

describe("openConnectorHost", () => {
  it("starts nothing until first use", () => {
    const { host, s, keyReads } = makeHost();
    assert.equal(s.calls.length, 0);
    assert.equal(keyReads(), 0);
    assert.equal(host.status().running, false);
  });

  it("starts once for concurrent callers, passes secrets in env only, checks health", async () => {
    const { host, s, f } = makeHost();
    await Promise.all([host.ensureStarted(), host.ensureStarted()]);
    assert.equal(s.calls.length, 1);
    const { bin, args, opts } = s.calls[0];
    assert.equal(bin, "/app/open-connector-sidecar");
    assert.deepEqual(args, []);
    assert.equal(opts.env.OC_PORT, "47153");
    assert.equal(opts.env.OC_ADMIN_TOKEN, "ADMIN-TOKEN");
    assert.equal(opts.env.OC_RUNTIME_TOKEN, "RUNTIME-TOKEN");
    assert.equal(opts.env.OC_ENCRYPTION_KEY, "ENC-KEY");
    assert.equal(
      opts.env.HOME,
      undefined,
      "Dash's env leaked into the sidecar",
    );
    assert.equal(f.calls[0].url, "http://127.0.0.1:47153/v1/health");
    const st = host.status();
    assert.equal(st.running, true);
    assert.equal(typeof st.timings.spawnToHealthMs, "number");
    assert.ok(!JSON.stringify(st).includes("TOKEN"), "status shows a token");
  });

  it("runs the bundled server on Dash's own binary as Node (Electron 45, no Bun)", async () => {
    const { host, s } = makeHost({
      host: {
        scriptPath: "/app/Resources/open-connector-node/server.mjs",
        nodeBinary: "/app/MacOS/Dash",
      },
    });
    await host.ensureStarted();
    const { bin, args, opts } = s.calls[0];
    assert.equal(bin, "/app/MacOS/Dash");
    assert.deepEqual(args, ["/app/Resources/open-connector-node/server.mjs"]);
    assert.equal(opts.env.ELECTRON_RUN_AS_NODE, "1");
    assert.equal(opts.env.OC_RUNTIME_TOKEN, "RUNTIME-TOKEN");
    assert.equal(opts.env.HOME, undefined);
  });

  it("the Bun helper isn't told to run as Node", async () => {
    const { host, s } = makeHost();
    await host.ensureStarted();
    assert.equal(s.calls[0].opts.env.ELECTRON_RUN_AS_NODE, undefined);
  });

  it("says so when the build has no helper", async () => {
    const { host, s } = makeHost({ host: {} });
    await assert.rejects(host.ensureStarted(), /isn't in this build/);
    assert.equal(s.calls.length, 0);
  });

  it("runs an action with the runtime token and records the first action time", async () => {
    const { host, f } = makeHost();
    const res = await host.runAction("hackernews.get_top_stories", {});
    assert.equal(res.ok, true);
    const call = f.calls.find((c) => c.url.includes("/v1/actions/"));
    assert.equal(call.init.method, "POST");
    assert.equal(call.init.headers.authorization, "Bearer RUNTIME-TOKEN");
    assert.deepEqual(JSON.parse(call.init.body), { input: {} });
    assert.equal(typeof host.status().timings.firstActionMs, "number");
  });

  it("uses the admin token only when asked", async () => {
    const { host, f } = makeHost();
    await host.ensureStarted();
    await host.request("/api/oauth/configs", { admin: true });
    const call = f.calls.at(-1);
    assert.equal(call.init.headers.authorization, "Bearer ADMIN-TOKEN");
  });

  it("stops by closing stdin, so the sidecar never outlives Dash", async () => {
    const { host, s } = makeHost();
    await host.ensureStarted();
    host.stop();
    await new Promise((r) => setImmediate(r));
    assert.equal(s.calls[0].proc.stdinEnded, true);
    assert.equal(host.status().running, false);
  });

  it("gives up after repeated failed starts instead of looping", async () => {
    const { host, s } = makeHost({ spawnOpts: { exitCode: 1 } });
    for (let i = 0; i < 3; i += 1) {
      await assert.rejects(host.ensureStarted(), /stopped \(code 1\)/);
    }
    await assert.rejects(host.ensureStarted(), /stopped|keeps stopping/);
    assert.equal(s.calls.length, 3);
  });

  it("starts again after it stops by itself, however often", async () => {
    const { host, s } = makeHost();
    for (let i = 1; i <= 5; i += 1) {
      await host.ensureStarted();
      assert.equal(s.calls.length, i);
      s.calls.at(-1).proc.emit("exit", 1);
      assert.equal(host.status().running, false);
    }
    await host.ensureStarted();
    assert.equal(host.status().running, true);
    assert.equal(host.status().restarts, 0);
  });
});

describe("connectors ipc", () => {
  it("is always there, starting nothing by itself", () => {
    const handled = [];
    const host = setupConnectorIpc({
      ipcMain: { handle: (ch) => handled.push(ch) },
      app: { getPath: () => "/tmp", on: () => {} },
      safeStorage: null,
      binaryPath: "/x",
    });
    assert.equal(host.status().running, false);
    assert.deepEqual(handled.sort(), [
      "connectors:actions",
      "connectors:connect",
      "connectors:run-action",
      "connectors:start",
      "connectors:status",
    ]);
  });
});
