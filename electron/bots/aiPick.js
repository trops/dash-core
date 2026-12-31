/**
 * aiPick.js — which AI runs a bot, a lead or a Create job (DASH-358). The
 * only place that decides it:
 *
 *   1. its own: a provider profile's (DASH-369), else its provider and model
 *   2. its job's default (Settings › AI)
 *   3. "Run AI with"
 *   4. the Claude subscription
 *
 * A provider is saved as the id of one the user added ("aip_…") or, for bots from before those, as a kind
 * ("claude-code", "anthropic"). One that can't be found is a `problem` that
 * stops the run: never another provider instead.
 *
 * Pure: the saved providers are looked up through `savedProvider`.
 */
"use strict";

const { isDashTeam, modelForRole, tierModel } = require("./dashTeam");
const { isLead } = require("./teamLeads");
const { aiLabel } = require("./aiLogin");
const {
  answersFor,
  backendProvider,
  defaultFor,
  readAi,
} = require("./aiDefaults");
const { withProfile } = require("./aiProfiles");
const { providerKind } = require("../llm/providerTypes");
const {
  getDefaultModel,
  isKnownModel,
  migrateModelId,
} = require("../llm/modelProviders");

const SAVED = /^aip_/;

/** Is this the id of a provider the user added, not a kind? */
const isSavedProvider = (id) => typeof id === "string" && SAVED.test(id);

/**
 * The provider a bot is on, by the order above: a saved id or a kind.
 * A bot with its own model and no provider skips its job's: that model was
 * picked for "Run AI with".
 */
function aiProviderOf(saved, ai) {
  const bot = withProfile(saved, ai);
  if (bot && bot.provider) return bot.provider;
  const job = bot && !bot.model ? defaultFor(bot, ai) : null;
  return (job && job.provider) || backendProvider(ai);
}

/**
 * What a provider id stands for.
 * @param {string} id
 * @param {(id: string) => object|null} savedProvider  may throw, with a
 *   message for the user
 * @returns {{ kind: object|null, name: string, saved: object|null,
 *   problem: string|null }}
 */
function readProvider(id, savedProvider) {
  if (!isSavedProvider(id)) {
    const kind = providerKind(id);
    const name = aiLabel(id);
    return {
      kind,
      name,
      saved: null,
      // One of the user's own servers is always a saved one.
      problem:
        kind && !kind.ownServer
          ? null
          : `Dash doesn't know the AI provider "${id}".`,
    };
  }
  const missing = (problem) => ({
    kind: null,
    name: "Its AI provider",
    saved: null,
    problem,
  });
  let saved;
  try {
    saved = savedProvider ? savedProvider(id) : null;
  } catch (e) {
    return missing((e && e.message) || "Dash can't read your AI providers.");
  }
  if (!saved) {
    return missing(
      "Its AI provider isn't saved in Dash anymore. Choose another one for it.",
    );
  }
  const kind = providerKind(saved.type);
  return {
    kind,
    name: saved.name,
    saved,
    problem: kind
      ? null
      : `Dash doesn't know what kind of AI ${saved.name} is.`,
  };
}

/**
 * The AI a bot runs on, and why.
 * @param {object} bot
 * @param {object} settings  the bot settings
 * @param {{ savedProvider?: (id: string) => object|null }} [deps]
 * @returns {{
 *   aiProvider: string,       what is saved: an "aip_…" id or a kind
 *   providerId: string,       its kind (runs, models and prices go by it)
 *   name: string,             its name, for the user
 *   saved: object|null,       the saved provider, when it is one
 *   followsDefault: boolean,  the bot has no provider of its own
 *   model: string|null,
 *   thinking: object|null,    how much it thinks, for levelOf()
 *   answerLength: string|null,
 *   chosen: boolean,          the user picked the model; not built in
 *   problem: string|null,     why it can't run
 * }}
 */
function pickAi(savedBot, settings, { savedProvider } = {}) {
  const ai = readAi(settings);
  const bot = withProfile(savedBot, ai);
  const job = defaultFor(bot, ai);
  const aiProvider = aiProviderOf(bot, ai);
  const read = readProvider(aiProvider, savedProvider);
  const { kind, name, saved } = read;
  const missing =
    bot.missingProfile || (!bot.model && !bot.provider && job.missingProfile);
  const problem = missing
    ? "Its provider profile isn't saved in Dash anymore. Choose another one for it."
    : read.problem;
  const base = {
    aiProvider,
    providerId: kind ? kind.id : aiProvider,
    name,
    saved,
    followsDefault: !bot.provider,
    ...answersFor(bot, ai),
    problem,
  };
  if (!kind) {
    return { ...base, model: bot.model || null, chosen: !!bot.model };
  }

  // A job's default saved with a provider is that provider's model. One
  // without (from before) counts when this kind has it.
  const fits = job.provider
    ? job.provider === aiProvider
    : isKnownModel(kind.id, job.model);
  const jobModel = job.model && fits ? job.model : null;

  if (kind.ownServer) {
    // Its models are its server's own: none built in, none to fall back on.
    const model = bot.model || jobModel;
    return {
      ...base,
      model,
      chosen: !!model,
      problem:
        problem ||
        (model ? null : `Choose which of ${name}'s models it runs on.`),
    };
  }

  let model;
  if (bot.model || jobModel) {
    model = migrateModelId(kind.id, bot.model || jobModel);
  } else if (isDashTeam(bot)) {
    model = migrateModelId(kind.id, modelForRole(bot, kind.id, settings));
  } else if (isLead(bot)) {
    // Leads only read team data: the fast tier.
    model = tierModel(kind.id, "fast") || getDefaultModel(kind.id);
  } else {
    model = getDefaultModel(kind.id);
  }
  return { ...base, model, chosen: !!(bot.model || jobModel) };
}

/**
 * What runs a pick: the bot's own engine, else the kind's. An Anthropic key
 * runs on Claude's engine (tools, files, cache, effort), except for a bot
 * that chose the key itself before providers were saved.
 */
function engineFor(bot, pick) {
  // Claude's engine would sign in as Claude, not on the user's own server.
  if (bot.engine && !providerKind(pick.providerId).ownServer) {
    return bot.engine;
  }
  if (pick.providerId === "anthropic" && (pick.saved || pick.followsDefault)) {
    return "claude-agent";
  }
  return providerKind(pick.providerId).engine;
}

module.exports = {
  aiProviderOf,
  engineFor,
  isSavedProvider,
  pickAi,
  readProvider,
};
