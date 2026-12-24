/**
 * ipc.js — spike-only IPC for the connector gateway (DASH-351).
 *
 * Registered only when DASH_EXPERIMENTAL_CONNECTORS=1. Only `actions` has
 * a screen (a connection's Tools it may use); the rest are for the Dash Test DevTools console and the spike's demo
 * script (docs/spikes/connector-gateway/demo.md). Nothing here returns a
 * token or key.
 *
 *   connectors:status      → { running, port, pid, memoryMB, timings, … }
 *   connectors:start       → starts the sidecar, then the status
 *   connectors:run-action  → (actionId, input) runs one action
 *   connectors:connect     → ({ appId, name, service, apiKey, allowedTools })
 *                            checks the key with the service, stores it with
 *                            OpenConnector and saves a Dash provider that
 *                            points at it. Without `allowedTools` the
 *                            provider may only read.
 *   connectors:actions     → (service) { tools } everything the app can do,
 *                            for choosing what a provider may use (its own
 *                            server lists only what it's allowed)
 */
"use strict";

const path = require("path");
const { connectorsEnabled } = require("./flag");
const { loadOrCreateKeys } = require("./openConnectorKeys");
const { createOpenConnectorHost } = require("./openConnectorHost");
const { createOpenConnectorClient } = require("./openConnectorClient");
const {
  TRANSPORT,
  createProviderLinks,
  setProviderLinks,
} = require("./providerLink");
const { readCatalogEntries } = require("./catalogEntries");
const { openAccountId } = require("./connectorTokenPolicy");
const { toolFor } = require("./actionToolsServer");
const { createSecretBox } = require("../bots/secretBox");

const CHANNELS = {
  STATUS: "connectors:status",
  START: "connectors:start",
  RUN_ACTION: "connectors:run-action",
  CONNECT: "connectors:connect",
  ACTIONS: "connectors:actions",
};

/**
 * Connect an account with a key and save the provider that points at it.
 * `entries`: the catalog, which says whether the service needs a key at all.
 */
async function connectAccount(
  { client, providers, entries = [] },
  { appId, name, service, apiKey, extra, allowedTools, isDefaultForType } = {},
) {
  const entry = entries.find((e) => e.mcpConfig.service === service);
  const needsNoKey = !!entry && !entry.credentialSchema.apiKey;
  const needed = { appId, name, service, ...(needsNoKey ? {} : { apiKey }) };
  for (const [k, v] of Object.entries(needed)) {
    if (typeof v !== "string" || !v.trim()) throw new Error(`${k} is missing.`);
  }
  if (!/^[a-z0-9_]+$/.test(service)) throw new Error("Not a service.");
  const { providers: saved = [] } = providers.listProviderSummaries(
    null,
    appId,
  );
  if (saved.some((p) => p.name === name)) {
    throw new Error(`There's already a connection named "${name}".`);
  }
  const actions = await client.listActions(service);
  const allowed = Array.isArray(allowedTools)
    ? allowedTools
    : allowedTools === "all"
      ? actions.map((a) => a.name)
      : actions.filter((a) => a.operationType === "read").map((a) => a.name);
  const account = needsNoKey
    ? { id: openAccountId(service) }
    : await client.connectWithApiKey(service, apiKey, extra);
  const connections = needsNoKey ? [] : await client.listConnections();
  const made = connections.find((c) => c.id === account.id) || account;
  const connectionName = made.connectionName || made.alias || null;
  const res = providers.saveProvider(
    null,
    appId,
    name,
    service,
    {},
    "mcp",
    {
      transport: TRANSPORT,
      service,
      connectionId: made.id,
      connectionName,
    },
    allowed,
    null,
    isDefaultForType,
  );
  if (res && res.error) {
    // Don't leave a key behind that no provider points at.
    if (!needsNoKey) {
      await client.disconnect(service, connectionName).catch(() => {});
    }
    throw new Error(res.message);
  }
  return { provider: { name, service, tools: allowed.length } };
}

/**
 * @param {{ ipcMain: object, app: object, safeStorage: object,
 *           scriptPath?: string, binaryPath?: string,
 *           env?: NodeJS.ProcessEnv, providers?: object }} deps
 *   providers: providerController
 * @returns {object|null} the host, or null when the flag is off
 */
function setupConnectorIpc({
  ipcMain,
  app,
  safeStorage,
  scriptPath,
  binaryPath,
  env,
  providers = null,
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

  const client = createOpenConnectorClient(host);
  const saved = () => providers || require("../controller/providerController");
  const entries = scriptPath
    ? readCatalogEntries(path.dirname(scriptPath))
    : [];
  setProviderLinks({
    entries,
    connect: (input) =>
      connectAccount({ client, providers: saved(), entries }, input),
    ...createProviderLinks({
      client,
      findProvider: (appId, name) => {
        const res = saved().getProvider(null, appId, name);
        return (res && !res.error && res.provider) || null;
      },
    }),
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

  ipcMain.handle(
    CHANNELS.CONNECT,
    safe((input) =>
      connectAccount({ client, providers: saved(), entries }, input),
    ),
  );

  ipcMain.handle(
    CHANNELS.ACTIONS,
    safe(async (service) => {
      if (typeof service !== "string" || !/^[a-z0-9_]+$/.test(service)) {
        throw new Error("Not a service.");
      }
      return { tools: (await client.listActions(service)).map(toolFor) };
    }),
  );

  app.on("before-quit", () => host.stop());
  return host;
}

module.exports = { setupConnectorIpc, connectAccount, CHANNELS };
