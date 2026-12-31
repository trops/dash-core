/**
 * botAiMethods.js — which AI runs a bot, for the bot controller (DASH-358).
 * bots/aiPick.js decides it and bots/providerFits.js says whether it can do
 * the work; here they get the user's saved providers and keys:
 *
 *   _modelPick        the AI and model a bot runs on
 *   _aiCredentials    its key, or an error that names the provider
 *   _levelsOn         the thinking levels it has there (DASH-369)
 *   _aiFit            can that AI do what the bot needs?
 *   ownModelsRefused  which of the user's own models can't, for the pickers
 *   _checkAiSettings  the same, for a default in Settings › AI
 *   _aiLogin          is a provider signed in (Setup)?
 *   _replacementModel a run's model is gone: the next one, same provider
 *
 * Spread into botController; `this` is the controller.
 */
"use strict";

const { engineFor, pickAi, readProvider } = require("../bots/aiPick");
const { placeOf, providerFits } = require("../bots/providerFits");
const { checkAiLogin } = require("../bots/aiLogin");
const { isStrict } = require("../bots/strictMode");
const { builtinToolsFor, isDashTeam } = require("../bots/dashTeam");
const {
  JOBS,
  JOB_NAMES,
  defaultFor,
  jobOf,
  readAi,
} = require("../bots/aiDefaults");
const { providerKind } = require("../llm/providerTypes");
const profileMethods = require("./aiProfileMethods"); // DASH-369
const { levelsFor } = require("../../src/utils/thinkingLevels");
const { isServerUp } = require("../llm/ownServer");
const {
  getCuratedModels,
  getDefaultModel,
  migrateModelId,
  modelText,
} = require("../llm/modelProviders");
const { readClaudeAuthStatus } = require("../bots/claudeConnectors");
const { CONNECTOR_CLASS } = require("../bots/toolSources");

/** A bot that does a job from Settings › AI, to check that job's default. */
const someoneDoing = (job) =>
  job === "bots"
    ? {}
    : job === "leads"
      ? { role: "lead" }
      : { system: "dash-team", role: job === "dashLead" ? "dashlead" : job };

/** A pick as providerFits reads it. */
const asProvider = (bot, pick) => ({
  kindId: pick.providerId,
  name: pick.name,
  engine: engineFor(bot, pick),
  models: pick.saved ? pick.saved.config.models : undefined,
});

const needsKey = (kind) => kind.form.fields.includes("apiKey");

module.exports = {
  ...profileMethods,

  /** A provider the user added, by id; null when it's gone. Never its key. */
  _savedAiProvider(id) {
    return (
      (this._aiProviders &&
        this._aiProviders.list().find((p) => p.id === id)) ||
      null
    );
  },

  /** The AI and model a bot runs on, and why: see pickAi. */
  _modelPick(bot, settings = this._store.getSettings()) {
    return pickAi(bot, settings, {
      savedProvider: (id) => this._savedAiProvider(id),
    });
  },

  /** The thinking levels of the model a pick runs on: see levelsFor. */
  _levelsOn(bot, pick) {
    const own = pick.saved && pick.saved.config.models;
    return levelsFor({
      model: (own || getCuratedModels(pick.providerId)).find(
        (m) => m.value === pick.model,
      ),
      engine: engineFor(bot, pick),
      server: own ? pick.saved.config.server : null,
      name: pick.name,
    });
  },

  /** The key of a kind from before providers were saved: a connection's. */
  _oldAiCredentials(kindId) {
    const win = this._getMainWindow ? this._getMainWindow() : null;
    const { providers = [] } =
      this._providers.listProviders(win, this._appId) || {};
    const match =
      providers.find((p) => p.type === kindId && p.isDefaultForType) ||
      providers.find((p) => p.type === kindId);
    return (match && match.credentials) || {};
  },

  /**
   * What a run signs in with. Throws, naming the provider, when it's
   * missing, has no key or can't do what the bot needs.
   */
  _aiCredentials(bot, pick) {
    if (pick.problem) throw new Error(pick.problem);
    const kind = providerKind(pick.providerId);
    if (pick.saved) {
      // Bots from before keep running as they did; on a saved provider, a
      // default can put one where it can't do its work.
      const fit = this._aiFit(bot);
      if (!fit.ok) throw new Error(fit.message);
      const apiKey = pick.saved.hasKey
        ? this._aiProviders.keyFor(pick.saved.id)
        : null;
      if (!apiKey && needsKey(kind)) {
        throw new Error(`${pick.name} has no API key saved. Add it again.`);
      }
      return apiKey ? { apiKey } : {};
    }
    let credentials = {};
    let unread = false;
    try {
      credentials = this._oldAiCredentials(pick.providerId);
    } catch (_e) {
      unread = true;
    }
    if (needsKey(kind) && !credentials.apiKey) {
      if (unread) {
        throw new Error(`Dash can't read the key saved for ${pick.name}.`);
      }
      // Without this, Claude's engine would use the Claude login instead.
      throw new Error(
        pick.followsDefault
          ? "Settings › AI runs AI with an Anthropic API key, but no key is saved. Add one in Settings › AI, or switch back to your Claude subscription."
          : `It runs on ${pick.name}, but no key is saved for it: ${kind.signIn.addKey}, or choose another provider.`,
      );
    }
    return credentials;
  },

  /**
   * Can a bot's AI do what the bot needs? See providerFits.
   * @param {object} bot  saved, or as it would be saved
   * @param {string[]|null} [connectors]  the user's Claude connectors
   * @param {object} [settings]  the bot settings, when not as saved
   */
  _aiFit(bot, connectors = null, settings = undefined) {
    const pick = this._modelPick(bot, settings);
    if (pick.problem) {
      return { ok: false, reason: "Missing", message: pick.problem };
    }
    const team =
      bot.workspaceId != null && this._store.getTeamSettings
        ? this._store.getTeamSettings(bot.workspaceId)
        : null;
    const place = placeOf(bot, {
      strict: isStrict(bot, team),
      builtinTools: isDashTeam(bot) ? builtinToolsFor(bot) : undefined,
      connectors,
    });
    return providerFits(place, asProvider(bot, pick), pick.model);
  },

  /**
   * Which models of the user's own servers can't run a bot, or a job from
   * Settings › AI, and why in a few words. A picker greys them (DASH-360).
   * @param {{ bot?: object, job?: string }} asked  bot: as it would be saved
   * @returns {{ provider: string, model: string, reason: string }[]}
   */
  ownModelsRefused({ bot, job }) {
    if (!this._aiProviders || (!bot && !JOBS.includes(job))) return [];
    const who = bot || someoneDoing(job);
    const connectors = this._connectorNames();
    return this._aiProviders
      .list()
      .filter((p) => (providerKind(p.type) || {}).ownServer)
      .flatMap((p) =>
        p.config.models.map(({ value: model }) => ({
          provider: p.id,
          model,
          reason: this._aiFit({ ...who, provider: p.id, model }, connectors)
            .reason,
        })),
      )
      .filter((r) => r.reason);
  },

  /** The names of the user's Claude connectors; null when it can't tell. */
  _connectorNames() {
    try {
      const { providers } = this._providers.listProviders(
        this._getMainWindow(),
        this._appId,
      );
      return providers
        .filter((p) => p && p.name && p.providerClass === CONNECTOR_CLASS)
        .map((p) => p.name);
    } catch (_e) {
      return null;
    }
  },

  /** Refuse a default in Settings › AI that its job can't run on. */
  _checkAiSettings(next, patch) {
    const jobs = JOBS.filter(
      (job) =>
        patch.provider ||
        (patch.defaults &&
          patch.defaults[job] &&
          (patch.defaults[job].provider || patch.defaults[job].aiProfile)) ||
        // A changed provider profile that's this job's default.
        (patch.saveProfile &&
          readAi({ ai: next }).defaults[job].aiProfile ===
            patch.saveProfile.id),
    );
    for (const job of jobs) {
      const bot = someoneDoing(job);
      const pick = this._modelPick(bot, { ai: next });
      const place = placeOf(bot, {
        builtinTools: isDashTeam(bot) ? builtinToolsFor(bot) : undefined,
      });
      const why =
        pick.problem ||
        providerFits(place, asProvider(bot, pick), pick.model).message;
      if (why) throw new Error(`${JOB_NAMES[job]}: ${why}`);
    }
  },

  /**
   * One cheap check that an AI provider is signed in (DASH-114): Claude
   * Code's `claude auth status`, or a free models call with its key.
   * Cached with the rest of the setup check (_setupBeforeJob).
   * @param {string} id  a saved provider's id, or a kind
   */
  async _aiLogin(id) {
    const { kind, name, saved, problem } = readProvider(id, (p) =>
      this._savedAiProvider(p),
    );
    if (problem) {
      return {
        ok: false,
        missing: true,
        label: name,
        problem: "can't be found",
        fix: "choose another provider for it",
      };
    }
    let apiKey = null;
    try {
      apiKey = saved
        ? this._aiProviders.keyFor(id)
        : needsKey(kind)
          ? this._oldAiCredentials(kind.id).apiKey || null
          : null;
    } catch (_e) {
      apiKey = null;
    }
    if (kind.ownServer) {
      return { ...(await isServerUp(saved.config, apiKey)), label: name };
    }
    const res = await checkAiLogin(kind.id, {
      resolveCli: () => require("./cliController").resolveCliBinary() || null,
      readAuthStatus: (cli) => readClaudeAuthStatus(cli),
      apiKey,
      baseURL: (saved && saved.config.baseURL) || kind.baseURL || null,
      fetch:
        this._preflightFetch || (typeof fetch === "function" ? fetch : null),
    });
    return { ...res, label: name };
  },

  /**
   * A run found its model gone: check the list again, then run on what
   * replaces it — else on the bot's job default, else the provider's.
   * `label` says which default, for the issue the run records.
   * @returns {Promise<{ model: string, known: boolean, label?: string }|null>}
   */
  async _replacementModel(gone) {
    const pick = await this._replacementPick(gone);
    if (!pick) return null;
    const { reasoning } =
      getCuratedModels(gone.providerId).find((m) => m.value === pick.model) ||
      {};
    // It may not have the level the run was on.
    return { ...pick, levels: (reasoning && reasoning.levels) || [] };
  },

  async _replacementPick({ botId, providerId, model }) {
    if (this._modelList) await this._modelList.checkNow();
    const next = migrateModelId(providerId, model);
    if (next && next !== model) return { model: next, known: true };
    const testing = this._testBots && this._testBots.get(botId);
    const bot = testing ? testing.bot : this._store.get(botId);
    if (bot) {
      const settings = this._store.getSettings();
      // The provider it's on now, so its job's default can't move it.
      const same = {
        ...bot,
        aiProfile: null,
        model: null,
        provider: this._modelPick(bot, settings).aiProvider,
      };
      const fallback = this._modelPick(same, settings);
      if (fallback.model && fallback.model !== model) {
        const job = jobOf(bot);
        const saved = defaultFor(bot, readAi(settings)).model;
        return {
          model: fallback.model,
          known: false,
          label: fallback.chosen
            ? `your ${JOB_NAMES[job] || "job's"} default (${modelText(providerId, saved || fallback.model)})`
            : modelText(providerId, fallback.model),
        };
      }
    }
    const def = getDefaultModel(providerId);
    return def && def !== model
      ? { model: def, known: false, label: modelText(providerId, def) }
      : null;
  },
};
