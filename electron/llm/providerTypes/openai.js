/**
 * providerTypes/openai.js — OpenAI, with the user's own API key.
 *
 * Model ids move quickly, so none are listed here: with a key, its own
 * Models API is the source of truth.
 */
"use strict";

const { aiProviderNames } = require("../../../src/utils/aiProviderNames");
const { listModels, signIn } = require("./openAICompatible");

module.exports = {
  id: "openai",
  label: aiProviderNames("openai").label,
  logo: "openai",
  form: { fields: ["apiKey"] },
  // The adapter doesn't stream or send a thinking level yet (DASH-361).
  can: {
    chat: true,
    tools: true,
    images: true,
    streaming: false,
    thinking: false,
    verdict: false,
  },
  engine: "tool-loop",
  adapter: "openai-compatible",
  defaultModel: null,
  curatedModels: [],
  retiredMap: {},
  listModels,
  signIn: signIn("https://api.openai.com/v1"),
};
