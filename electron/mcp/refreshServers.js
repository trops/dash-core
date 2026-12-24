/**
 * refreshServers.js — a connection was changed or deleted: every running
 * copy of its server follows. A server runs once per dashboard (and once
 * shared), each started with the token of that moment, so all of them are
 * replaced, not only the shared one.
 */
"use strict";

const { parseServerKey } = require("../utils/mcpServerKey");
const { onProviderChanged } = require("../utils/providerChanges");

// A call still going when its server is replaced gets this long to finish.
const FINISH_CALLS_MS = 60 * 1000;

/** Close a replaced server once its calls are done (or took too long). */
function closeWhenIdle(server, { wait = FINISH_CALLS_MS } = {}) {
  if (!server || !server.client) return Promise.resolve();
  const close = async () => {
    try {
      await server.client.close();
    } catch (err) {
      console.warn("[mcp] Error closing a replaced server:", err.message);
    }
  };
  if (!server.calls) return close();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      server.onIdle = null;
      close().then(resolve);
    };
    const timer = setTimeout(done, wait);
    if (timer && timer.unref) timer.unref();
    server.onIdle = done;
  });
}

/** Run one call on a server, counted so it isn't closed under it. */
async function countCall(server, call) {
  server.calls = (server.calls || 0) + 1;
  try {
    return await call();
  } finally {
    server.calls -= 1;
    if (!server.calls && server.onIdle) server.onIdle();
  }
}

/**
 * @param {{ appId, name, was?: string, removed?: boolean }} change
 * @param {{ activeServers: Map, pendingStarts: Map,
 *   parseKey: (key) => { serverName, workspaceId },
 *   getProvider: (win, appId, name) => object|null,
 *   startServer: Function, forgetCached: (key) => void }} deps
 */
async function refreshServers(change, deps) {
  const { activeServers, pendingStarts } = deps;
  const running = change.was || change.name;
  const isIt = (key) => deps.parseKey(key).serverName === running;

  // One starting right now may have the old token: let it finish first.
  await Promise.all(
    [...pendingStarts]
      .filter(([key]) => isIt(key))
      .map(([, start]) => Promise.resolve(start).catch(() => {})),
  );

  // Taken off the list at once, so whoever asks next gets a new one.
  const replaced = [];
  for (const [key, server] of [...activeServers]) {
    if (!isIt(key)) continue;
    const appId = server.start && server.start.appId;
    if (appId && change.appId && appId !== change.appId) continue;
    const wasConnected = server.status === "connected";
    activeServers.delete(key);
    server.status = "disconnected";
    deps.forgetCached(key);
    closeWhenIdle(server);
    if (wasConnected) replaced.push(server);
  }
  if (change.removed) return;

  const start = async (server) => {
    const { win = null, pathScope = null } = server.start || {};
    const appId = (server.start && server.start.appId) || change.appId;
    const provider = deps.getProvider(win, appId, change.name);
    if (!provider || !provider.mcpConfig) return;
    await deps.startServer(
      win,
      change.name,
      provider.mcpConfig,
      provider.credentials || {},
      server.workspaceId || null,
      pathScope,
      appId,
    );
  };
  // Ones that sign in go one after another: the first may open the browser,
  // the rest then use its sign-in.
  const signsIn = replaced.filter((s) => s.usesOAuth);
  await Promise.all([
    ...replaced.filter((s) => !s.usesOAuth).map(start),
    (async () => {
      for (const s of signsIn) await start(s);
    })(),
  ]);
}

/** For mcpController: refresh its servers whenever a connection changes. */
function followChanges({
  activeServers,
  pendingStarts,
  mcpController,
  responseCache,
}) {
  return onProviderChanged((change) =>
    refreshServers(change, {
      activeServers,
      pendingStarts,
      parseKey: parseServerKey,
      startServer: mcpController.startServer,
      getProvider: (win, appId, name) => {
        const { providers = [] } =
          require("../controller/providerController").listProviders(
            win,
            appId,
          ) || {};
        return providers.find((p) => p && p.name === name) || null;
      },
      forgetCached: (key) => responseCache.invalidatePrefix(`mcp:${key}:`),
    }).catch((err) =>
      console.warn("[mcp] Couldn't restart a connection:", err.message),
    ),
  );
}

module.exports = { refreshServers, followChanges, closeWhenIdle, countCall };
