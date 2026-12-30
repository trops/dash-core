/**
 * providerTypes/index.js — every kind of AI provider Dash knows (DASH-355).
 *
 * One file per kind says all of it:
 *
 *   id, label, logo   its id, its name, its logo in logos.json (or null)
 *   form.fields       what the user must give ("apiKey", "baseURL"); none =
 *                     no key. form.optional: what they may give
 *   can               what bots can do on it in Dash today: chat, tools,
 *                     images (reads pictures), streaming, thinking (takes a
 *                     level), verdict (yes/no with a probability). A model's
 *                     own `can` narrows it: whatItCanDo().
 *   engine, adapter   what runs it (bots/engines)
 *   baseURL           its address, when the adapter needs one
 *   defaultModel, curatedModels, retiredMap, listKey, listModels
 *                     its models and prices (modelProviders.js)
 *   ownServer         a server of the user's: asked what it has when saved
 *                     (llm/ownServer.js)
 *   free              its runs cost nothing
 *   signIn            how to test that it's signed in (bots/aiLogin.js)
 *
 * To add one: its name in src/utils/aiProviderNames.js, its file here, a
 * line below. It needs an adapter only if it speaks a new protocol.
 *
 * Imports no Electron, and no vendor SDK until a call needs one (NFR-006).
 */
"use strict";

const KINDS = [
  require("./anthropic"),
  require("./openai"),
  require("./xai"),
  require("./claudeCode"),
  require("./ownModel"),
];

/** Every kind by id. */
const PROVIDERS = Object.fromEntries(KINDS.map((k) => [k.id, k]));

/** The kind with this id, else null: never another one. */
function providerKind(id) {
  return Object.prototype.hasOwnProperty.call(PROVIDERS, id)
    ? PROVIDERS[id]
    : null;
}

/** The kinds the user adds with an API key. */
const API_KEY_KINDS = KINDS.filter((k) => k.form.fields.includes("apiKey")).map(
  (k) => k.id,
);

/**
 * What a kind can do, narrowed by one of its models: a model can lack
 * something its provider has, never add to it.
 */
function whatItCanDo(id, model) {
  const kind = providerKind(id);
  if (!kind) return {};
  const own = (model && model.can) || {};
  return Object.fromEntries(
    Object.entries(kind.can).map(([what, yes]) => [
      what,
      yes && own[what] !== false,
    ]),
  );
}

module.exports = { PROVIDERS, API_KEY_KINDS, providerKind, whatItCanDo };
