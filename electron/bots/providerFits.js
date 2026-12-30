/**
 * providerFits.js — can this AI do what a bot, a lead or a Create job needs
 * (DASH-358)? The one check for the picker, saving, Setup and MCP, so they
 * all refuse for the same reason. Pure.
 */
"use strict";

const { isDashTeam } = require("./dashTeam");
const { isLead } = require("./teamLeads");
const { isHelper, isJobStep } = require("./botJobs");
const { runsProgram } = require("./programBot");
const { PROVIDERS, whatItCanDo } = require("../llm/providerTypes");
const { getCuratedModels, isKnownModel } = require("../llm/modelProviders");

/** Runs a program, not an AI. */
const usesNoAi = (bot) => runsProgram(bot) || isHelper(bot) || isJobStep(bot);

const some = (v) => Array.isArray(v) && v.length > 0;

/**
 * What a bot needs from its AI.
 * @param {object} bot
 * @param {{ strict?: boolean, builtinTools?: string|null,
 *   connectors?: string[]|null }} [more]  strict: its own or its team's
 *   setting; builtinTools: what a Create job is given; connectors: the names
 *   of the user's Claude connectors
 * @returns {{ ai: boolean, tools: string|null, files: "needs"|"may"|null,
 *   subscription: boolean }}
 */
function placeOf(bot, { strict = false, builtinTools, connectors } = {}) {
  if (usesNoAi(bot)) {
    return { ai: false, tools: null, files: null, subscription: false };
  }
  const uses = Array.isArray(bot.mcpServers) ? bot.mcpServers : [];
  const tools = isLead(bot)
    ? "it leads a team"
    : isDashTeam(bot)
      ? "Create needs them"
      : uses.length
        ? "it uses connections"
        : some(bot.skills) || some(bot.alwaysSkills)
          ? "it uses skills"
          : null;
  // Left alone, a bot may use files but was never told to. "All" is saved as
  // nothing, so its own list of commands is what says it was.
  const set = isDashTeam(bot) ? builtinTools : bot.builtinTools;
  const runs = set !== "none" && some(bot.commands && bot.commands.allowed);
  const files = isLead(bot)
    ? null
    : strict || runs || set === "read-only" || set === "all"
      ? "needs"
      : set === "none" || isDashTeam(bot)
        ? null
        : "may";
  return {
    ai: true,
    tools,
    files,
    subscription: uses.some((n) => (connectors || []).includes(n)),
  };
}

/** A model of another kind of provider, and not of this one. */
const isAnothers = (kindId, model) =>
  !isKnownModel(kindId, model) &&
  Object.keys(PROVIDERS).some((id) => id !== kindId && isKnownModel(id, model));

/**
 * @param {ReturnType<typeof placeOf>} place
 * @param {{ kindId: string, name: string, engine: string,
 *   models?: object[] }} provider  models: what a saved one has itself
 * @param {string|null} model
 * @returns {{ ok: boolean, reason: string|null, message: string|null,
 *   note: string|null }}  reason: a few words for a greyed choice; message:
 *   why a save is refused and what to change; note: what it goes without
 */
function providerFits(place, provider, model) {
  const yes = { ok: true, reason: null, message: null, note: null };
  if (!place.ai) return yes;
  const { kindId, name, engine, models } = provider;
  const no = (reason, message) => ({ ...yes, ok: false, reason, message });

  const listed = (models || getCuratedModels(kindId)).find(
    (m) => m.value === model,
  );
  const can = whatItCanDo(kindId, listed);

  if (!can.chat) {
    return can.verdict
      ? no(
          "Verdicts only",
          `${name} only gives yes or no verdicts, so it can't run a bot. Choose another provider.`,
        )
      : no("Can't chat", `${name} can't run a bot. Choose another provider.`);
  }
  if (model && (models ? !listed : isAnothers(kindId, model))) {
    return no(
      "Doesn't have this model",
      `${name} doesn't have the model ${model}. Choose one of its models.`,
    );
  }
  if (place.subscription && kindId !== "claude-code") {
    return no(
      "Needs your Claude subscription",
      `It uses a Claude connector, which only works on your Claude subscription, not on ${name}. Choose the subscription, or take the connector off.`,
    );
  }
  if (place.tools && !can.tools) {
    return no(
      "Can't use tools",
      `${models ? model : name} can't use tools, and ${place.tools}. Choose a model that can.`,
    );
  }
  // Only Claude's engine has file and command tools, until DASH-363. A bot
  // that chose its own Anthropic key before providers were saved is on
  // Claude, on the other engine: told, not refused.
  if (place.files && engine !== "claude-agent") {
    if (place.files === "needs" && kindId !== "anthropic") {
      return no(
        "Can't use files or commands",
        `It's set to use files or commands, or to be strict, and Dash can't do that on ${name} yet. Choose your Claude subscription, or change that setting.`,
      );
    }
    return {
      ...yes,
      note: `On ${name} it won't have files or commands.`,
    };
  }
  return yes;
}

module.exports = { placeOf, providerFits, usesNoAi };
