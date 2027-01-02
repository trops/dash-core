/**
 * aiProviderIpc.js — how Settings reaches the saved AI providers
 * (DASH-356). No answer has a key in it.
 *
 *   ai-providers:list    (appId)            → { providers } with usedBy
 *   ai-providers:add     (appId, input)     → { provider }
 *   ai-providers:update  (appId, id, input) → { provider }
 *   ai-providers:refresh (appId, id)        → { provider }, its models anew
 *   ai-providers:fits    (appId, { bot } or { job }) → { refused:
 *                        [{ provider, model, reason }] } of the user's own;
 *                        with { change }, a patch to the AI settings →
 *                        { cantFollow } too, the bots it would leave stuck
 *   ai-providers:remove  (appId, id)        → {} or { code: "in-use", usedBy }
 *
 * Each answers { ok: true, … } or { ok: false, code, error }.
 */
"use strict";

const path = require("path");
const { createAiProviderStore, AiProviderError } = require("./aiProviderStore");
const { aiProviderUse } = require("./aiProviderUse");
const { createSecretBox } = require("../bots/secretBox");
const { dataFolder } = require("../utils/dataFolders");

const CHANNELS = {
  LIST: "ai-providers:list",
  ADD: "ai-providers:add",
  UPDATE: "ai-providers:update",
  REFRESH: "ai-providers:refresh",
  FITS: "ai-providers:fits",
  REMOVE: "ai-providers:remove",
};

/** Every bot, in every profile, and the bot settings. */
function readBots() {
  const store = require("../controller/botController")._store;
  return { bots: store.list(), settings: store.getSettings() };
}

/** What the bot controller refuses, as a run and a save would. */
const ownModelsRefused = (asked) =>
  require("../controller/botController").ownModelsRefused(asked);

const cantFollow = (change) =>
  require("../controller/botController").whoCantFollow(change);

/** The app's own folder, next to providers.json; never outside it. */
function folderOf(app, appId) {
  const root = path.join(dataFolder("connections", app), "Dashboard");
  const dir = path.resolve(root, typeof appId === "string" ? appId : "");
  if (!dir.startsWith(root + path.sep)) throw new Error("Not an app id.");
  return dir;
}

/** One app's saved providers. For the main process only: it has the keys. */
function openAiProviders({ app, safeStorage, appId, getBots }) {
  return createAiProviderStore({
    dir: folderOf(app, appId),
    secretBox: createSecretBox(safeStorage),
    usedBy: (id) => aiProviderUse(id, getBots()),
  });
}

/**
 * @param {{ ipcMain: object, app: object, safeStorage: object,
 *   getBots?: () => { bots: object[], settings: object },
 *   refusedFor?: (asked: object) => object[],
 *   stuckBy?: (change: object) => object[] }} deps
 * @returns {{ storeFor: (appId: string) => object }} for the main process
 */
function setupAiProviderIpc({
  ipcMain,
  app,
  safeStorage,
  getBots = readBots,
  refusedFor = ownModelsRefused,
  stuckBy = cantFollow,
}) {
  const storeFor = (appId) =>
    openAiProviders({ app, safeStorage, appId, getBots });

  const handle = (channel, run) =>
    ipcMain.handle(channel, async (_event, appId, ...args) => {
      try {
        return { ok: true, ...(await run(storeFor(appId), ...args)) };
      } catch (e) {
        if (e instanceof AiProviderError) {
          const { code, message, usedBy } = e;
          return { ok: false, code, error: message, ...(usedBy && { usedBy }) };
        }
        // Not the message: it isn't ours, and may repeat what was sent.
        console.error(`[aiProviders] ${channel} failed (${e.code || e.name})`);
        return { ok: false, code: "failed", error: "That didn't work." };
      }
    });

  // Ollama servers saved before Dash asked whether a model can think
  // (DASH-369): asked again, once each.
  const askedAgain = new Set();
  const askThinking = (store, providers) => {
    for (const { id, config = {} } of providers) {
      const { server, models = [] } = config;
      const known = models.every((m) => m.can && "thinks" in m.can);
      if (server !== "ollama" || known || askedAgain.has(id)) continue;
      askedAgain.add(id);
      // It's off, or too old to say: left as it was.
      store.refresh(id).catch(() => {});
    }
  };

  handle(CHANNELS.LIST, (store) => {
    const providers = store.list();
    askThinking(store, providers);
    return {
      providers: providers.map((p) => ({ ...p, usedBy: store.usedBy(p.id) })),
    };
  });
  handle(CHANNELS.ADD, async (store, input) => ({
    provider: await store.add(input || {}),
  }));
  handle(CHANNELS.UPDATE, async (store, id, input) => ({
    provider: await store.update(id, input || {}),
  }));
  handle(CHANNELS.REFRESH, async (store, id) => ({
    provider: await store.refresh(id),
  }));
  handle(CHANNELS.FITS, (_store, asked) => ({
    refused: refusedFor(asked || {}),
    ...(asked && asked.change ? { cantFollow: stuckBy(asked.change) } : {}),
  }));
  handle(CHANNELS.REMOVE, (store, id) => {
    store.remove(id);
    return {};
  });

  return { storeFor };
}

module.exports = { openAiProviders, setupAiProviderIpc, CHANNELS };
