/**
 * modelProviders.js
 *
 * Which models each AI provider has, and which one a saved choice runs on.
 * What a provider is lives in providerTypes/, one file per kind.
 *
 * Each kind knows how to:
 *   - list its currently-available models (live, when credentials allow)
 *   - fall back to a curated list (offline / no key / no live API)
 *   - migrate retired model IDs to a current replacement
 *   - name its default model
 *
 * Adding a kind is a new file there: the dispatchers below and the
 * LLM_LIST_MODELS IPC need no changes.
 *
 * The renderer asks for models over IPC (LLM_LIST_MODELS); this is the only
 * copy of the list. modelList.js keeps it fresh without an app update.
 */
const { PROVIDERS } = require("./providerTypes");
const { withoutKey } = require("../bots/engines/adapters/hideKey");

const DEFAULT_PROVIDER = "anthropic";

// A saved model that follows the newest of a family: "latest:opus".
const LATEST_PREFIX = "latest:";

// The fresh list (modelList.js) by list key: { models, retiredMap }. Empty
// until one is fetched or loaded from its saved copy.
const freshLists = {};

function getProvider(providerId) {
  return PROVIDERS[providerId] || PROVIDERS[DEFAULT_PROVIDER];
}

function listKeyOf(provider) {
  return provider.listKey || provider.id;
}

/** The provider's models: the fresh list when there is one, else built-in. */
function modelsOf(provider) {
  const fresh = freshLists[listKeyOf(provider)];
  return fresh ? fresh.models : provider.curatedModels;
}

function retiredMapOf(provider) {
  const fresh = freshLists[listKeyOf(provider)];
  return {
    ...(provider.retiredMap || {}),
    ...((fresh && fresh.retiredMap) || {}),
  };
}

/**
 * Use a fresh list for a provider's models; null (or an empty list) goes
 * back to the built-in one. `list` is { models, retiredMap }, already
 * checked by modelList.js.
 */
function setFreshList(listKey, list) {
  if (list && Array.isArray(list.models) && list.models.length) {
    freshLists[listKey] = {
      models: list.models.slice(),
      retiredMap: { ...(list.retiredMap || {}) },
    };
  } else {
    delete freshLists[listKey];
  }
}

function getCuratedModels(providerId) {
  return modelsOf(getProvider(providerId)).slice();
}

function getDefaultModel(providerId) {
  return getProvider(providerId).defaultModel;
}

function isLatestAlias(id) {
  return typeof id === "string" && id.startsWith(LATEST_PREFIX);
}

/** The saved id that follows the newest of a family ("latest:opus"). */
function latestAlias(family) {
  return `${LATEST_PREFIX}${family}`;
}

function aliasFamily(id) {
  return isLatestAlias(id) ? id.slice(LATEST_PREFIX.length) : null;
}

/** The newest model of a family that still runs, or null. */
function newestOfFamily(providerId, family) {
  const hit = modelsOf(getProvider(providerId)).find(
    (m) => m.family === family && m.status !== "retired",
  );
  return hit ? hit.value : null;
}

/**
 * The model a saved id runs on: "latest:<family>" → the newest of that
 * family; a retired id → its replacement, followed until one that runs; a
 * falsy id → the provider default; anything else unchanged.
 */
function migrateModelId(providerId, id) {
  if (!id) return getDefaultModel(providerId);
  const provider = getProvider(providerId);
  const map = retiredMapOf(provider);
  const models = modelsOf(provider);
  const seen = new Set();
  let current = id;
  while (!seen.has(current)) {
    seen.add(current);
    const family = aliasFamily(current);
    if (family) {
      return newestOfFamily(providerId, family) || getDefaultModel(providerId);
    }
    if (map[current]) {
      current = map[current];
      continue;
    }
    const listed = models.find((m) => m.value === current);
    if (listed && listed.status === "retired" && listed.replacedBy) {
      current = listed.replacedBy;
      continue;
    }
    return current;
  }
  return current;
}

function isKnownRetired(providerId, id) {
  const provider = getProvider(providerId);
  if (retiredMapOf(provider)[id]) return true;
  const listed = modelsOf(provider).find((m) => m.value === id);
  return !!(listed && listed.status === "retired");
}

/**
 * A saved choice in words: "Latest Haiku, now Haiku 5.5" for a family,
 * "Haiku 5.5" for one model, else the id itself.
 */
function modelText(providerId, id) {
  const short = (m) => String(m.label || m.value).replace(/^Claude /, "");
  const family = aliasFamily(id);
  if (family) {
    const name = family.charAt(0).toUpperCase() + family.slice(1);
    const newest = modelsOf(getProvider(providerId)).find(
      (m) => m.value === newestOfFamily(providerId, family),
    );
    return newest ? `Latest ${name}, now ${short(newest)}` : `Latest ${name}`;
  }
  const m = modelsOf(getProvider(providerId)).find((x) => x.value === id);
  return m ? short(m) : String(id || "");
}

/**
 * Whether a saved id is one this provider can run: a family it has, a model
 * in its list, or a retired one it knows the replacement of.
 */
function isKnownModel(providerId, id) {
  if (!id) return false;
  const family = aliasFamily(id);
  if (family) return !!newestOfFamily(providerId, family);
  if (modelsOf(getProvider(providerId)).some((m) => m.value === id)) {
    return true;
  }
  return migrateModelId(providerId, id) !== id;
}

/**
 * Narrow a list to what the provider's own Models API offers: a listed
 * model it doesn't offer is left out. One it offers that the list doesn't
 * know is added at the end as "older" (its place in its family unknown, so
 * never "Latest" or new) — unless it's a retired one. When the two share
 * nothing, the list is kept as it is.
 */
function mergeLive(listed, live, retiredMap = {}) {
  const liveIds = new Set((live || []).map((m) => m && m.value));
  const kept = listed.filter((m) => liveIds.has(m.value));
  if (!kept.length) return listed.slice();
  const known = new Set(listed.map((m) => m.value));
  const added = (live || [])
    .filter((m) => m && m.value && !known.has(m.value) && !retiredMap[m.value])
    .map((m) => {
      const fam = /^claude-([a-z]+)(?:-|$)/.exec(m.value);
      return {
        value: m.value,
        label: m.label || m.value,
        family: fam ? fam[1] : null,
        status: "older",
      };
    });
  return [...kept, ...added];
}

/**
 * List models for a provider: the fresh list (else the built-in one), each
 * with its family and status. With an API key the provider's Models API
 * narrows it to what that key can use. Never throws — always resolves to a
 * usable list.
 *
 * @returns {Promise<{ models: Array<{value,label,family,status}>, source: "live"|"curated" }>}
 */
async function listModels(providerId, creds = {}) {
  const provider = getProvider(providerId);
  const listed = modelsOf(provider).slice();
  if (provider.listModels && creds && creds.apiKey) {
    try {
      const live = await provider.listModels(creds);
      if (Array.isArray(live) && live.length > 0) {
        return {
          models: listed.length
            ? mergeLive(listed, live, retiredMapOf(provider))
            : live,
          source: "live",
        };
      }
    } catch (e) {
      console.warn(
        `[modelProviders] live model fetch failed for ${provider.id}: ${withoutKey(e && e.message, creds.apiKey)}`,
      );
    }
  }
  return { models: listed, source: "curated" };
}

module.exports = {
  PROVIDERS,
  DEFAULT_PROVIDER,
  LATEST_PREFIX,
  getProvider,
  getCuratedModels,
  getDefaultModel,
  migrateModelId,
  isKnownRetired,
  isKnownModel,
  isLatestAlias,
  latestAlias,
  aliasFamily,
  newestOfFamily,
  modelText,
  setFreshList,
  mergeLive,
  listModels,
};
