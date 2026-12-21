/**
 * ipc.js — spike-only IPC for the connector gateway (DASH-351).
 *
 * Registered only when DASH_EXPERIMENTAL_CONNECTORS=1. No screen calls
 * these: they're for the Dash Test DevTools console and the spike's demo
 * script (docs/spikes/connector-gateway/demo.md). Nothing here returns a
 * token or key.
 *
 *   connectors:status      → { running, port, pid, memoryMB, timings, … }
 *   connectors:start       → starts the sidecar, then the status
 *   connectors:run-action  → (actionId, input) runs one action
 */
"use strict";

const path = require("path");
const { connectorsEnabled } = require("./flag");
const { loadOrCreateKeys } = require("./openConnectorKeys");
const { createOpenConnectorHost } = require("./openConnectorHost");
const { createSecretBox } = require("../bots/secretBox");

const CHANNELS = {
  STATUS: "connectors:status",
  START: "connectors:start",
  RUN_ACTION: "connectors:run-action",
};

/**
 * @param {{ ipcMain: object, app: object, safeStorage: object,
 *           scriptPath?: string, binaryPath?: string,
 *           env?: NodeJS.ProcessEnv }} deps
 * @returns {object|null} the host, or null when the flag is off
 */
function setupConnectorIpc({
  ipcMain,
  app,
  safeStorage,
  scriptPath,
  binaryPath,
  env,
}) {
  if (!connectorsEnabled(env)) return null;
  const dir = path.join(app.getPath("userData"), "connectors");
  const host = createOpenConnectorHost({
    scriptPath,
    binaryPath,
    dataDir: path.join(dir, "data"),
    getKeys: () =>
      loadOrCreateKeys({ dir, secretBox: createSecretBox(safeStorage) }),
  });

  const safe =
    (fn) =>
    async (_event, ...args) => {
      try {
        return { ok: true, ...(await fn(...args)) };
      } catch (err) {
        return { ok: false, error: err.message, status: host.status() };
      }
    };

  ipcMain.handle(
    CHANNELS.STATUS,
    safe(async () => ({ status: host.status() })),
  );
  ipcMain.handle(
    CHANNELS.START,
    safe(async () => {
      await host.ensureStarted();
      return { status: host.status() };
    }),
  );
  ipcMain.handle(
    CHANNELS.RUN_ACTION,
    safe(async (actionId, input) => {
      if (
        typeof actionId !== "string" ||
        !/^[a-z0-9_]+\.[a-z0-9_]+$/.test(actionId)
      ) {
        throw new Error("Not an action id.");
      }
      const result = await host.runAction(actionId, input || {});
      return { result, status: host.status() };
    }),
  );

  app.on("before-quit", () => host.stop());
  return host;
}

module.exports = { setupConnectorIpc, CHANNELS };
