/** aiPick, providerFits and the controller's use of them (DASH-358). */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { aiProviderOf, engineFor, pickAi } = require("./aiPick");
const { placeOf, providerFits } = require("./providerFits");
const { mergeAiSettings, readAi } = require("./aiDefaults");
const { checkBot } = require("./checkBot");
const { nameProvider } = require("./retryPolicy");
const { aiProviderUse } = require("../llm/aiProviderUse");
const { PROVIDERS } = require("../llm/providerTypes");
const aiMethods = require("../controller/botAiMethods");

const saved = (id, type, name, more = {}) => ({
  id,
  type,
  name,
  hasKey: true,
  config: {},
  ...more,
});
const WORK = saved("aip_work", "openai", "Work OpenAI");
const HOME = saved("aip_home", "anthropic", "Home key");
const BARE = saved("aip_bare", "openai", "No key", { hasKey: false });

function controller({ ai, oldKeys = [], list = [WORK, HOME, BARE] } = {}) {
  let bots = [];
  return {
    ...aiMethods,
    setBots: (b) => (bots = b),
    _getMainWindow: () => null,
    _providers: { listProviders: () => ({ providers: oldKeys }) },
    _aiProviders: {
      list: () => (typeof list === "function" ? list() : list),
      keyFor: (id) => (id === "aip_bare" ? null : `key-of-${id}`),
    },
    _store: {
      getSettings: () => ({ ai }),
      getTeamSettings: (ws) => (ws === "strict" ? { strictBots: true } : null),
      get: (id) => bots.find((b) => b.id === id) || null,
    },
  };
}
const signIn = (self, bot) => self._aiCredentials(bot, self._modelPick(bot));

describe("which AI runs", () => {
  const all = {
    provider: "aip_work",
    defaults: { bots: { provider: "aip_home", model: "claude-haiku-5-5" } },
  };

  it("its own, then its job's, then Run AI with, then the subscription", () => {
    assert.equal(aiProviderOf({ provider: "xai" }, readAi({ ai: all })), "xai");
    assert.equal(aiProviderOf({}, readAi({ ai: all })), "aip_home");
    assert.equal(
      aiProviderOf({ role: "lead" }, readAi({ ai: all })),
      "aip_work",
    );
    assert.equal(
      aiProviderOf({}, readAi({ ai: { backend: "api" } })),
      "anthropic",
    );
    assert.equal(aiProviderOf({}, readAi({})), "claude-code");
  });

  it("a job's model goes only with the provider it was saved with", () => {
    const self = controller({ ai: all });
    assert.equal(self._modelPick({}).model, "claude-haiku-5-5");
    assert.equal(self._modelPick({}).name, "Home key");
    // Same kind of provider, another one: not that job's model.
    const own = self._modelPick({ provider: "claude-code" });
    assert.notEqual(own.model, "claude-haiku-5-5");
    assert.equal(own.chosen, false);
  });

  it("a bot's own model isn't moved to its job's provider", () => {
    const self = controller({ ai: all });
    assert.equal(self._modelPick({ model: "gpt-5" }).aiProvider, "aip_work");
  });

  it("a saved Anthropic key runs on Claude's engine; others on their own", () => {
    const pick = (provider) =>
      pickAi(
        { provider },
        {},
        { savedProvider: (id) => ({ aip_work: WORK, aip_home: HOME })[id] },
      );
    assert.equal(engineFor({}, pick("aip_home")), "claude-agent");
    assert.equal(engineFor({}, pick("aip_work")), "tool-loop");
    assert.equal(engineFor({}, pick("anthropic")), "tool-loop");
  });

  it("changing a default's provider drops the other one's model", () => {
    const next = mergeAiSettings(all, {
      defaults: { bots: { provider: "aip_work" } },
    });
    assert.deepEqual(next.defaults.bots, { provider: "aip_work" });
    assert.equal(mergeAiSettings(all, { backend: "api" }).provider, undefined);
  });
});

describe("a run signs in to its own provider or stops", () => {
  it("uses the key of the one it's on", () => {
    const self = controller();
    assert.deepEqual(signIn(self, { provider: "aip_work" }), {
      apiKey: "key-of-aip_work",
    });
  });

  it("stops when it's gone, has no key, or can't be read", () => {
    const self = controller();
    assert.throws(
      () => signIn(self, { provider: "aip_gone" }),
      /isn't saved in Dash/,
    );
    assert.throws(
      () => signIn(self, { provider: "aip_bare" }),
      /No key has no API key/,
    );
    assert.throws(() => signIn(self, { provider: "gemini" }), /"gemini"/);
    const broken = controller({
      list: () => {
        throw new Error("Dash can't read your saved AI providers.");
      },
    });
    assert.throws(() => signIn(broken, { provider: "aip_work" }), /can't read/);
  });

  it("an old choice with no key stops instead of using the Claude login", () => {
    const self = controller();
    for (const provider of ["anthropic", "openai", "xai"]) {
      assert.throws(
        () => signIn(self, { provider, engine: "claude-agent" }),
        /no key is saved/,
      );
    }
  });

  it("a default it can't work on stops it, with the reason", () => {
    const self = controller({ ai: { provider: "aip_work" } });
    assert.throws(
      () => signIn(self, { builtinTools: "all" }),
      /files or commands/,
    );
    assert.throws(
      () => signIn(self, { model: "claude-sonnet-5-5" }),
      /Work OpenAI doesn't have the model/,
    );
    assert.ok(signIn(self, {}).apiKey);
  });

  it("a gone model is replaced on the same provider only", async () => {
    const self = controller({
      ai: {
        defaults: { bots: { provider: "aip_home", model: "claude-haiku-5-5" } },
      },
    });
    self.setBots([{ id: "b1", model: "gone-1" }]);
    const next = await self._replacementModel({
      botId: "b1",
      providerId: "claude-code",
      model: "gone-1",
    });
    assert.equal(next.model, PROVIDERS["claude-code"].defaultModel);
  });

  it("a failure to reach it says its name", () => {
    const f = { message: "fetch failed" };
    assert.match(
      nameProvider(f, "Connection dropped", "Home LLM"),
      /^Dash couldn't reach Home LLM: /,
    );
    assert.match(
      nameProvider({ ...f, status: 401 }, null, "Home LLM"),
      /^Home LLM refused/,
    );
    assert.equal(nameProvider(f, "Rate limited", "Home LLM"), "fetch failed");
    assert.equal(
      nameProvider(f, "Connection dropped", undefined),
      "fetch failed",
    );
  });
});

describe("does it fit", () => {
  const openai = { kindId: "openai", name: "Work", engine: "tool-loop" };
  const claude = {
    kindId: "claude-code",
    name: "Claude",
    engine: "claude-agent",
  };
  const reason = (bot, more, provider = openai, model = null) =>
    providerFits(placeOf(bot, more), provider, model).reason;

  it("files, commands and strict need Claude for now", () => {
    assert.equal(
      reason({ builtinTools: "read-only" }),
      "Can't use files or commands",
    );
    assert.equal(
      reason({ builtinTools: "all" }),
      "Can't use files or commands",
    );
    assert.equal(reason({}, { strict: true }), "Can't use files or commands");
    assert.equal(reason({ builtinTools: "none" }), null);
    assert.equal(reason({ builtinTools: "all" }, {}, claude), null);
    // "All" is saved as nothing: its commands say it runs them.
    const commands = { allowed: ["git status"], blocked: [] };
    assert.equal(reason({ commands }), "Can't use files or commands");
    assert.equal(reason({ commands, builtinTools: "none" }), null);
    // Its own Anthropic key, from before: still Claude, so told, not refused.
    const key = { kindId: "anthropic", name: "Key", engine: "tool-loop" };
    const fit = providerFits(placeOf({ builtinTools: "read-only" }), key, null);
    assert.equal(fit.ok, true);
    assert.match(fit.note, /won't have files/);
    // Create's Builder reads files.
    const builder = { system: "dash-team", role: "builder" };
    assert.equal(
      reason(builder, { builtinTools: "read-only" }),
      "Can't use files or commands",
    );
    assert.equal(reason({ role: "lead" }), null);
  });

  it("never set: allowed, and says what it goes without", () => {
    const fit = providerFits(placeOf({}), openai, null);
    assert.equal(fit.ok, true);
    assert.match(fit.note, /won't have files or commands/);
    assert.equal(providerFits(placeOf({}), claude, null).note, null);
  });

  it("a Claude connector needs the subscription", () => {
    const bot = { mcpServers: ["Mail"], builtinTools: "none" };
    const more = { connectors: ["Mail"] };
    assert.equal(reason(bot, more), "Needs your Claude subscription");
    assert.equal(reason(bot, more, claude), null);
    assert.equal(reason(bot, { connectors: [] }), null);
  });

  it("verdicts only, no tools, another provider's model, no AI at all", () => {
    const kind = PROVIDERS.openai;
    const was = kind.can;
    try {
      kind.can = { ...was, chat: false, verdict: true };
      assert.equal(reason({}), "Verdicts only");
      assert.equal(reason({ step: { use: "x" } }), null);
      kind.can = { ...was, tools: false };
      assert.equal(reason({ role: "lead" }), "Can't use tools");
      assert.equal(reason({ mcpServers: ["GitHub"] }), "Can't use tools");
      assert.equal(reason({ skills: ["a"] }), "Can't use tools");
      assert.equal(reason({ builtinTools: "none" }), null);
    } finally {
      kind.can = was;
    }
    assert.equal(
      reason({}, {}, openai, "claude-sonnet-5-5"),
      "Doesn't have this model",
    );
    // One no list has: the user's to know.
    assert.equal(reason({}, {}, openai, "gpt-new"), null);
  });
});

describe("saving", () => {
  const save = (def, existing, more) => {
    const self = controller(more);
    const bot = { name: "A", instructions: "x", ...def };
    const was = existing && { name: "A", instructions: "x", ...existing };
    return checkBot(bot, { existing: was, aiFit: (b) => self._aiFit(b) });
  };

  it("a misfit is refused, with the reason", () => {
    const { errors } = save({ provider: "aip_work", builtinTools: "all" });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /Work OpenAI yet/);
    assert.match(save({ provider: "nope" }).errors[0], /"nope"/);
    assert.match(
      save({ provider: "aip_work", workspaceId: "strict" }).errors[0],
      /strict/,
    );
  });

  it("one that was already a misfit can be edited, with a warning", () => {
    const old = { provider: "aip_work", builtinTools: "all" };
    const same = save({ ...old, instructions: "y" }, old);
    assert.deepEqual(same.errors, []);
    assert.equal(same.warnings.length, 1);
    // Moved to another it doesn't fit: refused.
    assert.equal(save({ ...old, provider: "openai" }, old).errors.length, 1);
  });

  it("says once that it goes without files", () => {
    const bot = { provider: "aip_work" };
    assert.match(save(bot, {}).warnings[0], /won't have files/);
    assert.deepEqual(save({ ...bot, instructions: "y" }, bot).warnings, []);
  });

  it("a default its job can't run on is refused", () => {
    const self = controller();
    const check = (ai) => () =>
      self._checkAiSettings(mergeAiSettings({}, ai), ai);
    assert.throws(
      check({ defaults: { builder: { provider: "aip_work" } } }),
      /^Error: Create · Builder: .*files or commands/,
    );
    assert.throws(check({ provider: "aip_gone" }), /isn't saved/);
    check({ defaults: { bots: { provider: "aip_work" } } })();
    check({ backend: "api" })();
  });
});

describe("Setup and in use", () => {
  it("checks the exact provider, by its name", async () => {
    const self = controller();
    self._preflightFetch = async (_u, { headers }) => ({
      status: JSON.stringify(headers).includes("key-of-aip_work") ? 401 : 200,
    });
    const work = await self._aiLogin("aip_work");
    assert.equal(work.ok, false);
    assert.equal(work.label, "Work OpenAI");
    assert.equal((await self._aiLogin("aip_home")).ok, true);
    assert.equal((await self._aiLogin("aip_bare")).missing, true);
    assert.equal((await self._aiLogin("aip_gone")).missing, true);
  });

  it("a default counts as in use", () => {
    const settings = {
      ai: { defaults: { bots: { provider: "aip_work", model: "gpt-5" } } },
    };
    const use = aiProviderUse("aip_work", {
      bots: [{ id: "b1", name: "Recipe" }],
      settings,
    });
    assert.deepEqual(
      use.map((u) => u.name),
      ["Bots default", "Recipe"],
    );
  });
});
