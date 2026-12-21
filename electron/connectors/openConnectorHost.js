/**
 * openConnectorHost.js — starts and talks to the OpenConnector sidecar
 * (DASH-351 spike, behind DASH_EXPERIMENTAL_CONNECTORS).
 *
 * The sidecar is a helper program bundled in Dash.app (built by
 * dash-electron `scripts/build-open-connector.mjs`). It runs on its own Bun
 * runtime because Electron 39's Node is older than OpenConnector needs.
 *
 * - Starts on first use, never at app launch (like MCP servers).
 * - Listens on 127.0.0.1 only. The port is a preferred fixed one when free
 *   (OAuth apps register a callback URL with a port), otherwise any free one.
 * - Secrets go in through the child's environment, never argv.
 * - Dash keeps the child's stdin open; when Dash exits the sidecar sees the
 *   pipe close and stops, so it never outlives Dash.
 * - `request()` adds the token itself: callers (IPC, renderer) never see it.
 *
 * Electron-free: spawn, fetch, ps, ports and the clock are injectable.
 */
"use strict";

const nodeChild = require("child_process");
const net = require("net");

const HOST = "127.0.0.1";
const PREFERRED_PORT = 47153;
const READY_TIMEOUT_MS = 20000;
const MAX_RESTARTS = 3;

function portIsFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.listen(port, HOST, () => srv.close(() => resolve(true)));
  });
}

function anyFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, HOST, () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function pickPort(preferred = PREFERRED_PORT) {
  if (preferred && (await portIsFree(preferred))) return preferred;
  return anyFreePort();
}

function rssMB(pid, execFileSync = nodeChild.execFileSync) {
  try {
    const kb = Number(
      execFileSync("ps", ["-o", "rss=", "-p", String(pid)])
        .toString()
        .trim(),
    );
    return Number.isFinite(kb) ? Math.round(kb / 1024) : null;
  } catch (_e) {
    return null;
  }
}

/**
 * @param {{
 *   scriptPath?: string,
 *   nodeBinary?: string,
 *   binaryPath?: string,
 *   dataDir: string,
 *   getKeys: () => { encryptionKey: string, adminToken: string, runtimeToken: string },
 *   spawn?: typeof nodeChild.spawn,
 *   fetch?: typeof fetch,
 *   getPort?: () => Promise<number>,
 *   memory?: (pid: number) => number|null,
 *   now?: () => number,
 *   log?: { info?: Function, warn?: Function },
 * }} deps
 */
function createOpenConnectorHost({
  // The bundled server (Electron 45+): run on Dash's own binary as Node.
  scriptPath = null,
  nodeBinary = process.execPath,
  // A standalone helper program (the Bun build, Electron 39).
  binaryPath = null,
  dataDir,
  getKeys,
  spawn = nodeChild.spawn,
  fetch: fetchImpl = globalThis.fetch,
  getPort = () => pickPort(),
  memory = (pid) => rssMB(pid),
  now = () => Date.now(),
  log = console,
}) {
  let child = null;
  let port = null;
  let keys = null;
  let starting = null;
  let restarts = 0;
  let stopping = false;
  let lastError = null;
  const timings = {};

  async function start() {
    keys = keys || getKeys();
    port = await getPort();
    const t0 = now();
    stopping = false;
    if (!scriptPath && !binaryPath) {
      throw new Error("The connector helper isn't in this build.");
    }
    child = spawn(
      scriptPath ? nodeBinary : binaryPath,
      scriptPath ? [scriptPath] : [],
      {
        env: {
          // Nothing from Dash's own environment leaks in but PATH.
          PATH: process.env.PATH || "",
          // Dash's own binary runs the script as plain Node (no window).
          ...(scriptPath ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
          OC_PORT: String(port),
          OC_DATA_DIR: dataDir,
          OC_ENCRYPTION_KEY: keys.encryptionKey,
          OC_ADMIN_TOKEN: keys.adminToken,
          OC_RUNTIME_TOKEN: keys.runtimeToken,
        },
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      },
    );
    const proc = child;
    proc.stderr.on("data", (d) => {
      if (log.warn) log.warn(`[openConnector] ${String(d).trim()}`);
    });

    await new Promise((resolve, reject) => {
      let buf = "";
      const timer = setTimeout(
        () => reject(new Error("The connector helper didn't start in time.")),
        READY_TIMEOUT_MS,
      );
      proc.stdout.on("data", (d) => {
        buf += d;
        if (buf.includes('"ready":true')) {
          clearTimeout(timer);
          resolve();
        }
      });
      proc.once("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
      proc.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`The connector helper stopped (code ${code}).`));
      });
    });
    timings.spawnToReadyMs = now() - t0;

    proc.on("exit", (code) => {
      if (child === proc) child = null;
      if (!stopping) {
        lastError = `The connector helper stopped (code ${code}).`;
        if (log.warn) log.warn(`[openConnector] ${lastError}`);
      }
    });

    const health = await request("/v1/health");
    if (!health.ok) throw new Error("The connector helper isn't healthy.");
    timings.spawnToHealthMs = now() - t0;
    lastError = null;
    if (log.info) {
      log.info(
        `[openConnector] ready on ${HOST}:${port} in ${timings.spawnToHealthMs} ms`,
      );
    }
  }

  /** Start the sidecar if it isn't running. Safe to call concurrently. */
  async function ensureStarted() {
    if (child) return;
    if (starting) return starting;
    if (restarts >= MAX_RESTARTS) {
      throw new Error(
        lastError || "The connector helper keeps stopping; restart Dash.",
      );
    }
    starting = start()
      .catch((err) => {
        restarts += 1;
        lastError = err.message;
        stopChild();
        throw err;
      })
      .finally(() => {
        starting = null;
      });
    return starting;
  }

  /**
   * Call the sidecar. `admin: true` uses the admin token, `token` a
   * provider's own limited one; otherwise the runtime token. Returns
   * { ok, status, body } — never the token.
   */
  async function request(
    pathname,
    { method = "GET", body, admin, token: limited, headers } = {},
  ) {
    if (!port || !keys) throw new Error("The connector helper isn't running.");
    const token = admin ? keys.adminToken : limited || keys.runtimeToken;
    const res = await fetchImpl(`http://${HOST}:${port}${pathname}`, {
      method,
      headers: {
        ...headers,
        authorization: `Bearer ${token}`,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let parsed = text;
    try {
      parsed = JSON.parse(text);
    } catch (_e) {
      // not JSON: keep the text
    }
    return { ok: res.ok, status: res.status, body: parsed };
  }

  /** Run one action by id, e.g. "hackernews.get_top_stories". */
  async function runAction(actionId, input = {}) {
    await ensureStarted();
    const t0 = now();
    const res = await request(`/v1/actions/${encodeURIComponent(actionId)}`, {
      method: "POST",
      body: { input },
    });
    if (timings.firstActionMs === undefined) {
      timings.firstActionMs = now() - t0;
    }
    return res;
  }

  function stopChild() {
    const proc = child;
    child = null;
    if (!proc) return;
    stopping = true;
    try {
      proc.stdin.end();
    } catch (_e) {
      // already closed
    }
    const kill = setTimeout(() => {
      try {
        proc.kill("SIGTERM");
      } catch (_e) {
        // already gone
      }
    }, 3000);
    if (kill.unref) kill.unref();
  }

  function status() {
    return {
      running: !!child,
      port,
      pid: child ? child.pid : null,
      memoryMB: child ? memory(child.pid) : null,
      timings: { ...timings },
      restarts,
      lastError,
    };
  }

  return { ensureStarted, request, runAction, status, stop: stopChild };
}

module.exports = {
  createOpenConnectorHost,
  pickPort,
  PREFERRED_PORT,
  HOST,
};
