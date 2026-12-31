/**
 * providerTypes/ownModel.js — a model on a machine of the user's, by its URL
 * (DASH-360): Ollama, LM Studio, or a server with an OpenAI-style address.
 *
 * It lists no models here: each saved one keeps what its own server has
 * (llm/ownServer.js), in config.models.
 */
"use strict";

const { aiProviderNames } = require("../../../src/utils/aiProviderNames");

module.exports = {
  id: "own-model",
  label: aiProviderNames("own-model").label,
  logo: null,
  form: { fields: ["baseURL"], optional: ["apiKey"] },
  // Its models say what each can do, thinking too (thinkingLevels.js).
  can: {
    chat: true,
    tools: true,
    images: true,
    streaming: true,
    thinking: false,
    verdict: false,
  },
  engine: "tool-loop",
  adapter: "openai-compatible",
  // Asked what it is and has before it's saved, and runs cost nothing.
  ownServer: true,
  free: true,
  defaultModel: null,
  curatedModels: [],
  retiredMap: {},
  signIn: { kind: "ownServer" },
};
