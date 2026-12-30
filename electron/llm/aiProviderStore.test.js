/**
 * aiProviderStore.test.js — saved AI providers and the channels to them, in
 * a throwaway folder: keys go in and never come out, connections aren't
 * touched, and one in use stays.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createAiProviderStore, FILE } = require("./aiProviderStore");
const { setupAiProviderIpc, CHANNELS } = require("./aiProviderIpc");
const { createSecretBox } = require("../bots/secretBox");

const KEY = "sk-test-SECRET-1";
const KEY2 = "sk-test-SECRET-2";

function fakeSafeStorage({ available = true, backend = "keychain" } = {}) {
  return {
    isEncryptionAvailable: () => available,
    getSelectedStorageBackend: () => backend,
    encryptString: (s) => Buffer.from([...s].reverse().join(""), "utf8"),
    decryptString: (b) => [...b.toString("utf8")].reverse().join(""),
  };
}

const MODELS = [
  {
    value: "qwen3:32b",
    label: "qwen3:32b",
    can: { tools: true, images: false },
    contextLength: 32768,
  },
];

const code = (c) => (e) => e.code === c;

let userData;
let dir;
let uses;
beforeEach(() => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), "ai-providers-"));
  dir = path.join(userData, "Dashboard", "@x", "app");
  uses = {};
});
afterEach(() => fs.rmSync(userData, { recursive: true, force: true }));

const make = (more = {}) =>
  createAiProviderStore({
    dir,
    secretBox: createSecretBox(fakeSafeStorage(more.keychain)),
    usedBy: (id) => uses[id] || [],
    find: async () => ({ ok: true, server: "ollama", models: MODELS }),
    lookup: async () => [{ address: "93.184.216.34" }],
    ...more,
  });
const saved = () => fs.readFileSync(path.join(dir, FILE), "utf8");
const work = { type: "openai", name: "Work", apiKey: KEY };
const home = { type: "own-model", name: "Homelab", baseURL: "10.0.0.5:11434" };

describe("aiProviderStore", () => {
  it("starts with the Claude subscription, which can't change or go", async () => {
    const store = make();
    assert.deepEqual(
      store.list().map((p) => p.name),
      ["Claude subscription"],
    );
    assert.throws(() => store.remove("claude-code"), code("built-in"));
    await assert.rejects(
      store.update("claude-code", { name: "Mine" }),
      code("built-in"),
    );
    assert.equal(fs.existsSync(dir), false);
  });

  it("saves several of one kind, sealed, and shows only that there's a key", async () => {
    const store = make();
    const one = await store.add(work);
    const two = await store.add({ ...work, name: "Personal", apiKey: KEY2 });
    assert.notEqual(one.id, two.id);
    assert.equal(one.hasKey, true);
    // Exactly these fields: not the key, and not its encrypted form.
    for (const shown of [one, store.list()[1]]) {
      assert.deepEqual(Object.keys(shown).sort(), [
        "builtIn",
        "config",
        "dateCreated",
        "dateUpdated",
        "hasKey",
        "id",
        "name",
        "type",
      ]);
    }
    assert.ok(!saved().includes("SECRET"));
    assert.equal(make().keyFor(one.id), KEY);
    assert.equal(make().keyFor(two.id), KEY2);
    const mode = fs.statSync(path.join(dir, FILE)).mode & 0o777;
    assert.equal(mode, 0o600);
    assert.deepEqual(fs.readdirSync(dir), [FILE]);
  });

  it("keeps both of two saves made at once", async () => {
    const store = make();
    await Promise.all([
      store.add(home),
      store.add({ ...home, name: "Garage" }),
      store.add(work),
    ]);
    assert.equal(store.list().length, 4);
  });

  it("replaces a key and renames without changing the id", async () => {
    const store = make();
    const { id } = await store.add(work);
    const next = await store.update(id, { name: "Team", apiKey: KEY2 });
    assert.deepEqual([next.id, next.name], [id, "Team"]);
    assert.equal(store.keyFor(id), KEY2);
    await store.update(id, { name: "team" });
    assert.equal(store.keyFor(id), KEY2);
  });

  it("refuses a bad name, key or kind and saves nothing", async () => {
    const store = make();
    const cases = [
      [{ ...work, name: " " }, "name-missing"],
      [{ ...work, name: "claude Subscription" }, "name-taken"],
      [{ ...work, name: "x".repeat(101) }, "name-too-long"],
      [{ ...work, apiKey: "" }, "key-missing"],
      [{ ...work, apiKey: "sk\r\nX-Evil: 1" }, "key-invalid"],
      [{ ...work, type: "claude-code" }, "kind-unknown"],
      [{ ...work, type: "__proto__" }, "kind-unknown"],
      [{ ...work, baseURL: "https://evil.test" }, "address-not-taken"],
      [{ ...home, baseURL: "http://evil.test" }, "address-needs-https"],
      [{ ...home, baseURL: undefined }, "address-missing"],
    ];
    for (const [input, want] of cases) {
      await assert.rejects(store.add(input), code(want), want);
    }
    assert.equal(fs.existsSync(dir), false);
    const { id } = await store.add(work);
    await assert.rejects(
      store.add({ ...work, name: "WORK" }),
      code("name-taken"),
    );
    await assert.rejects(store.update(id, { apiKey: "" }), code("key-missing"));
  });

  it("asks for the key again when the address changes", async () => {
    const store = make();
    const { id } = await store.add({ ...home, apiKey: KEY });
    const to = (more) => store.update(id, { baseURL: "10.0.0.6", ...more });
    await assert.rejects(to(), code("key-needed"));
    assert.equal(store.list()[1].config.baseURL, "http://10.0.0.5:11434");
    // The same address, written another way, isn't a change.
    await store.update(id, { baseURL: "http://10.0.0.5:11434/" });
    assert.equal(store.keyFor(id), KEY);
    await to({ apiKey: KEY2 });
    assert.equal(store.keyFor(id), KEY2);
    // Moving on without a key is a choice, said out loud.
    await store.update(id, { baseURL: "10.0.0.7", apiKey: null });
    assert.equal(store.keyFor(id), null);
    assert.equal(store.list()[1].hasKey, false);
  });

  it("asks the user's own server what it has before saving", async () => {
    const asked = [];
    let answer = { ok: false, code: "unreachable", message: "Not there." };
    const store = make({
      find: async (at) => {
        asked.push(at);
        return answer;
      },
    });
    await assert.rejects(store.add(home), code("unreachable"));
    assert.equal(fs.existsSync(dir), false);
    answer = { ok: true, server: "ollama", models: MODELS };
    const { id, config } = await store.add({ ...home, apiKey: KEY });
    const baseURL = "http://10.0.0.5:11434";
    assert.deepEqual(asked.pop(), { baseURL, apiKey: KEY });
    assert.deepEqual(config, { baseURL, server: "ollama", models: MODELS });

    // A new name asks nothing; a new address or key does.
    asked.length = 0;
    await store.update(id, { name: "Garage" });
    assert.equal(asked.length, 0);
    await store.update(id, { apiKey: KEY2 });
    assert.deepEqual(asked, [{ baseURL, apiKey: KEY2 }]);

    // Its models again, with the key it has. Off: nothing is lost.
    answer = { ok: true, server: "ollama", models: [] };
    assert.deepEqual((await store.refresh(id)).config.models, []);
    assert.equal(asked.pop().apiKey, KEY2);
    answer = { ok: false, code: "unreachable", message: "Not there." };
    await assert.rejects(store.refresh(id), code("unreachable"));
    await assert.rejects(
      store.update(id, { baseURL: "10.0.0.9", apiKey: KEY }),
      code("unreachable"),
    );
    assert.equal(store.list()[1].config.baseURL, baseURL);
    assert.equal(store.keyFor(id), KEY2);
  });

  it("won't remove one in use, or when it can't tell", async () => {
    const store = make();
    const { id } = await store.add(work);
    uses[id] = [{ kind: "bot", id: "b", name: "Triage" }];
    assert.throws(
      () => store.remove(id),
      (e) => e.code === "in-use" && e.usedBy[0].name === "Triage",
    );
    const unsure = make({
      usedBy: () => {
        throw new Error("no bots yet");
      },
    });
    assert.throws(() => unsure.remove(id), /no bots yet/);
    uses = {};
    store.remove(id);
    assert.equal(store.list().length, 1);
    assert.throws(() => store.keyFor(id), code("not-found"));
  });

  it("refuses a key without a real keychain", async () => {
    for (const keychain of [{ available: false }, { backend: "basic_text" }]) {
      const store = make({ keychain });
      await assert.rejects(store.add(work), code("no-keychain"));
      assert.equal(fs.existsSync(dir), false);
    }
  });

  it("never writes over a file it can't read", async () => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, FILE), "{ broken");
    const store = make();
    assert.throws(() => store.list(), code("unreadable"));
    await assert.rejects(store.add(work), code("unreadable"));
    assert.equal(saved(), "{ broken");
    fs.rmSync(path.join(dir, FILE));
    fs.mkdirSync(path.join(dir, FILE)); // there, but can't be read
    assert.throws(() => store.list(), code("unreadable"));
  });
});

describe("aiProviderIpc", () => {
  function app(more = {}) {
    const handlers = {};
    const { storeFor } = setupAiProviderIpc({
      ipcMain: { handle: (c, fn) => (handlers[c] = fn) },
      app: { getPath: () => userData },
      safeStorage: fakeSafeStorage(),
      getBots: () => ({ bots: [], settings: {} }),
      ...more,
    });
    const call = (channel, ...args) => handlers[channel]({}, ...args);
    return { call, storeFor };
  }

  it("adds, lists, updates and removes without ever answering with a key", async () => {
    const connections = path.join(dir, "providers.json");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(connections, '{ "Work": { "type": "gmail" } }');
    const before = fs.readFileSync(connections, "utf8");

    const { call, storeFor } = app();
    const answers = [];
    const say = async (...args) => {
      const res = await call(...args);
      answers.push(res);
      return res;
    };
    const { provider } = await say(CHANNELS.ADD, "@x/app", work);
    await say(CHANNELS.UPDATE, "@x/app", provider.id, { apiKey: KEY2 });
    const { providers } = await say(CHANNELS.LIST, "@x/app");
    assert.deepEqual(
      providers.map((p) => [p.name, p.hasKey, p.usedBy.length]),
      [
        ["Claude subscription", false, 1],
        ["Work", true, 0],
      ],
    );
    assert.equal(storeFor("@x/app").keyFor(provider.id), KEY2);
    await say(CHANNELS.REMOVE, "@x/app", provider.id);
    assert.ok(answers.every((a) => a.ok));
    assert.ok(!JSON.stringify(answers).includes("SECRET"));
    assert.equal(fs.readFileSync(connections, "utf8"), before);
  });

  it("says why, with what uses it", async () => {
    let bots = [];
    const { call } = app({ getBots: () => ({ bots, settings: {} }) });
    const { provider } = await call(CHANNELS.ADD, "@x/app", work);
    bots = [{ id: "b", name: "Triage", provider: provider.id }];
    assert.deepEqual(await call(CHANNELS.REMOVE, "@x/app", provider.id), {
      ok: false,
      code: "in-use",
      error: '"Work" is still in use.',
      usedBy: [{ kind: "bot", id: "b", name: "Triage" }],
    });
  });

  it("stays inside the app's folder, and hides an unexpected error", async (t) => {
    const logged = [];
    t.mock.method(console, "error", (...a) => logged.push(a.join(" ")));
    const { call } = app({
      getBots: () => {
        throw new Error(KEY);
      },
    });
    for (const appId of ["../../x", "", undefined, "/etc"]) {
      const res = await app().call(CHANNELS.LIST, appId);
      assert.equal(res.code, "failed", String(appId));
    }
    const res = await call(CHANNELS.LIST, "@x/app");
    assert.equal(res.code, "failed");
    assert.ok(!JSON.stringify([res, logged]).includes("SECRET"));
  });

  it("has no way in for MCP, profiles, packages or exports", () => {
    const root = path.join(__dirname, "..");
    const files = fs
      .readdirSync(root, { recursive: true })
      .filter((f) => f.endsWith(".js") && !f.endsWith(".test.js"))
      .filter((f) =>
        /aiProvider(Store|Ipc)|ai-providers|setupAiProviderIpc/.test(
          fs.readFileSync(path.join(root, f), "utf8"),
        ),
      )
      .map((f) => f.split(path.sep).join("/"))
      .sort();
    // Something new here can reach the keys or the addresses: check it can't
    // be driven by a chat, a package or a profile before adding it.
    assert.deepEqual(files, [
      "api/aiProvidersApi.js",
      "bots/host.js",
      "index.js",
      "llm/aiProviderIpc.js",
      "llm/aiProviderStore.js",
    ]);
  });
});
