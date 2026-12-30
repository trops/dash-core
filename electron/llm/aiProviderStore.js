/**
 * aiProviderStore.js — the AI providers the user has saved (DASH-356).
 *
 * A provider is an LLM bots run on. It is not a connection (a service bots
 * use): those are in providers.json, which nothing here reads or writes.
 *
 * ai-providers.json:
 *   { version: 1, providers: [{ id: "aip_…", type, name, key: sealed|null,
 *     config: { baseURL?, server?, models? }, dateCreated, dateUpdated }] }
 *   server, models: what a server of the user's own said (ownServer.js).
 *
 * `type` is a kind from providerTypes. Bots point at `id`, so renaming is
 * safe. A key leaves only through keyFor(), for the main process; every
 * other answer says just whether there is one.
 *
 * No Electron: the folder and the secretBox are passed in.
 */
"use strict";

const nodeFs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const { providerKind } = require("./providerTypes");
const { checkAddress } = require("./addressRule");
const { findServer } = require("./ownServer");

const FILE = "ai-providers.json";
const NAME_MAX = 100;

/** Always there, with no key of its own: Claude Code signs in. */
const CLAUDE_SUBSCRIPTION = Object.freeze({
  id: "claude-code",
  type: "claude-code",
  name: "Claude subscription",
  builtIn: true,
  hasKey: false,
  config: Object.freeze({}),
});

/** An error whose message is for the user. */
class AiProviderError extends Error {
  constructor(code, message, more = {}) {
    super(message);
    this.name = "AiProviderError";
    this.code = code;
    Object.assign(this, more);
  }
}

const fail = (code, message, more) => {
  throw new AiProviderError(code, message, more);
};

/**
 * @param {{ dir: string,
 *   secretBox: { seal: Function, open: Function, status: Function },
 *   usedBy: (id: string) => object[],
 *   kindOf?: (type: string) => object|null,
 *   lookup?: Function, find?: typeof findServer, fs?: typeof import("fs"), now?: () => Date }} deps
 *   usedBy: what runs on a provider; if it throws, nothing is removed.
 */
function createAiProviderStore({
  dir,
  secretBox,
  usedBy,
  kindOf = providerKind,
  lookup,
  find = findServer,
  fs = nodeFs,
  now = () => new Date(),
}) {
  const file = path.join(dir, FILE);

  // A file that can't be read is an error, never an empty list: the next
  // save would write over the user's keys.
  function read() {
    let text;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch (e) {
      if (e.code === "ENOENT") return [];
      return fail("unreadable", "Dash can't read your saved AI providers.");
    }
    try {
      const data = JSON.parse(text);
      if (data.version === 1 && Array.isArray(data.providers)) {
        return data.providers;
      }
    } catch (_e) {
      // Said below.
    }
    return fail("unreadable", "Dash can't read your saved AI providers.");
  }

  function write(providers) {
    fs.mkdirSync(dir, { recursive: true });
    const next = `${file}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(
        next,
        JSON.stringify({ version: 1, providers }, null, 2),
        {
          mode: 0o600,
        },
      );
      fs.renameSync(next, file);
    } catch (e) {
      fs.rmSync(next, { force: true });
      throw e;
    }
  }

  function seal(key) {
    const sealed = secretBox.status().encrypted ? secretBox.seal(key) : key;
    // seal() hands the text back when it couldn't encrypt it.
    if (sealed === key) {
      fail(
        "no-keychain",
        "Dash can't save a key without your computer's keychain.",
      );
    }
    return sealed;
  }

  /** What a screen may see. */
  const shown = (p) => ({
    id: p.id,
    type: p.type,
    name: p.name,
    builtIn: false,
    hasKey: !!p.key,
    config: { ...p.config },
    dateCreated: p.dateCreated,
    dateUpdated: p.dateUpdated,
  });

  const mine = (providers, id) =>
    providers.find((p) => p.id === id) ||
    fail("not-found", "That AI provider isn't there anymore.");

  /** The name to save: said, and not another provider's. */
  function goodName(value, providers, id = null) {
    const name = typeof value === "string" ? value.trim() : "";
    if (!name) fail("name-missing", "Give the provider a name.");
    if (name.length > NAME_MAX) fail("name-too-long", "That name is too long.");
    const same = (p) =>
      p.id !== id && p.name.toLowerCase() === name.toLowerCase();
    if ([CLAUDE_SUBSCRIPTION, ...providers].some(same)) {
      fail("name-taken", `You already have a provider named "${name}".`);
    }
    return name;
  }

  function goodKey(value) {
    const key = typeof value === "string" ? value.trim() : "";
    if (!key) fail("key-missing", "Enter the API key.");
    // Sent in a header: a line break in it could add another one.
    if (/[^\x21-\x7e]/.test(key)) {
      fail(
        "key-invalid",
        "That key has a space or a character keys don't use.",
      );
    }
    return key;
  }

  async function goodAddress(value) {
    const res = await checkAddress(value, lookup ? { lookup } : {});
    if (!res.ok) fail(res.code, res.message);
    return res.baseURL;
  }

  /** What a server of the user's own has; saved only when it answers. */
  async function whatItHas(kind, baseURL, apiKey) {
    if (!kind.ownServer) return {};
    const res = await find({ baseURL, apiKey });
    if (!res.ok) fail(res.code, res.message);
    return { server: res.server, models: res.models };
  }

  // form.fields: what a kind needs; form.optional: what it may have.
  const needs = (kind, field) => kind.form.fields.includes(field);
  const takes = (kind, field) =>
    needs(kind, field) || (kind.form.optional || []).includes(field);

  const store = {
    /** Every provider, the Claude subscription first. Never a key. */
    list() {
      return [CLAUDE_SUBSCRIPTION, ...read().map(shown)];
    },

    async add({ type, name, apiKey, baseURL } = {}) {
      const kind = kindOf(type);
      if (!kind || !(takes(kind, "apiKey") || takes(kind, "baseURL"))) {
        fail("kind-unknown", "Dash can't add that kind of AI provider.");
      }
      if (baseURL !== undefined && !takes(kind, "baseURL")) {
        fail("address-not-taken", `${kind.label} doesn't take an address.`);
      }
      const config = takes(kind, "baseURL")
        ? { baseURL: await goodAddress(baseURL) }
        : {};
      const wantsKey =
        needs(kind, "apiKey") || (apiKey && takes(kind, "apiKey"));
      const plain = wantsKey ? goodKey(apiKey) : null;
      const key = plain ? seal(plain) : null;
      goodName(name, read()); // before a wait for its server
      Object.assign(config, await whatItHas(kind, config.baseURL, plain));
      // Read after the last wait, so two saves at once both land.
      const providers = read();
      const at = now().toISOString();
      const made = {
        id: `aip_${randomUUID()}`,
        type,
        name: goodName(name, providers),
        key,
        config,
        dateCreated: at,
        dateUpdated: at,
      };
      write([...providers, made]);
      return shown(made);
    },

    /**
     * Change its name, key or address. What's left out stays; apiKey "" or
     * null removes a key that's optional. A new address never gets the old
     * key: give the key again, or remove it.
     */
    async update(id, { name, apiKey, baseURL } = {}) {
      if (id === CLAUDE_SUBSCRIPTION.id) {
        fail("built-in", "The Claude subscription can't be changed.");
      }
      const { type } = mine(read(), id);
      const kind = kindOf(type);
      if (!kind) fail("kind-unknown", "Dash doesn't know this kind anymore.");
      if (baseURL !== undefined && !takes(kind, "baseURL")) {
        fail("address-not-taken", `${kind.label} doesn't take an address.`);
      }
      const address =
        baseURL === undefined ? undefined : await goodAddress(baseURL);

      const before = mine(read(), id);
      const removesKey =
        apiKey !== undefined && !apiKey && !needs(kind, "apiKey");
      const plain = apiKey === undefined || removesKey ? null : goodKey(apiKey);
      const moves = address !== undefined && address !== before.config.baseURL;
      if (moves && before.key && apiKey === undefined) {
        fail("key-needed", "Enter the key again to use a new address.");
      }
      if (name !== undefined) goodName(name, read(), id);
      const has =
        moves || apiKey !== undefined
          ? await whatItHas(kind, address || before.config.baseURL, plain)
          : {};

      // Read after the last wait, as in add.
      const providers = read();
      const now0 = mine(providers, id);
      const next = { ...now0, config: { ...now0.config, ...has } };
      if (name !== undefined) next.name = goodName(name, providers, id);
      if (address !== undefined) next.config.baseURL = address;
      const moved = next.config.baseURL !== now0.config.baseURL;
      if (apiKey !== undefined) {
        next.key = removesKey ? null : seal(plain);
      } else if (moved && now0.key) {
        fail("key-needed", "Enter the key again to use a new address.");
      }
      next.dateUpdated = now().toISOString();
      write(providers.map((p) => (p.id === id ? next : p)));
      return shown(next);
    },

    /** Ask a server of the user's own again what it has. */
    async refresh(id) {
      const { type, config } = mine(read(), id);
      const has = await whatItHas(
        kindOf(type) || {},
        config.baseURL,
        store.keyFor(id),
      );
      const providers = read();
      const now0 = mine(providers, id);
      // Its address changed meanwhile: that answer isn't this server's.
      if (now0.config.baseURL !== config.baseURL) return shown(now0);
      const next = { ...now0, config: { ...now0.config, ...has } };
      write(providers.map((p) => (p.id === id ? next : p)));
      return shown(next);
    },

    /** Remove one nothing runs on; else says what does. */
    remove(id) {
      if (id === CLAUDE_SUBSCRIPTION.id) {
        fail("built-in", "The Claude subscription can't be removed.");
      }
      const providers = read();
      const it = mine(providers, id);
      const uses = usedBy(id);
      if (uses.length) {
        fail("in-use", `"${it.name}" is still in use.`, { usedBy: uses });
      }
      write(providers.filter((p) => p.id !== id));
    },

    usedBy,

    /**
     * Its key, for the main process only: never send it to a screen, MCP or
     * a log. Null when it has none; throws when it has one that can't open.
     */
    keyFor(id) {
      if (id === CLAUDE_SUBSCRIPTION.id) return null;
      const { key, name } = mine(read(), id);
      if (!key) return null;
      const opened = secretBox.open(key);
      if (!opened) {
        fail("key-unreadable", `Enter the key for "${name}" again.`);
      }
      return opened;
    },
  };
  return store;
}

module.exports = {
  createAiProviderStore,
  AiProviderError,
  CLAUDE_SUBSCRIPTION,
  FILE,
};
