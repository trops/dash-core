/**
 * providerTypes/claudeCode.js — the Claude subscription: the user's signed-in
 * Claude Code, no API key. The claude-agent engine runs it through the CLI.
 *
 * Same models as Anthropic. The CLI has no Models API, so there is no
 * listModels: the list is the built-in or the fresh one.
 */
"use strict";

const { aiProviderNames } = require("../../../src/utils/aiProviderNames");
const anthropic = require("./anthropic");

module.exports = {
  id: "claude-code",
  label: aiProviderNames("claude-code").label,
  logo: "anthropic",
  form: { fields: [] },
  can: {
    chat: true,
    tools: true,
    images: true,
    streaming: true,
    thinking: true,
    verdict: false,
  },
  engine: "claude-agent",
  adapter: null,
  defaultModel: anthropic.defaultModel,
  curatedModels: anthropic.curatedModels,
  retiredMap: anthropic.retiredMap,
  // The fresh list of Anthropic's models covers this kind too.
  listKey: "anthropic",
  // `claude auth status`: no tokens spent.
  signIn: { kind: "claudeCode" },
};
