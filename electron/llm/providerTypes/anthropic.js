/**
 * providerTypes/anthropic.js — Claude with the user's own API key.
 *
 * Its models are the built-in copy of Claude's list: used on the Claude
 * subscription too (claudeCode.js), and whenever a fresh list
 * (modelList.js) or a live one can't be had.
 */
"use strict";

const { claudeLevels } = require("../../../src/utils/thinkingLevels");
const { aiProviderNames } = require("../../../src/utils/aiProviderNames");

// Advisor metadata (Bot Factory). `tier` maps a model to a provider-neutral
// capability class (fast | balanced | deep) so the model advisor can recommend
// by tier across providers. `reasoning` describes the normalized reasoning
// control an engine translates into the provider's native setting (Anthropic:
// output_config.effort), with the levels that model has. `pricing` is USD
// per million tokens, used for per-run cost estimates. Values verified against
// the Claude API model reference.
const effort = (id) => ({ control: "effort", ...claudeLevels(id) });

module.exports = {
  id: "anthropic",
  label: aiProviderNames("anthropic").label,
  logo: "anthropic",
  form: { fields: ["apiKey"] },
  can: {
    chat: true,
    tools: true,
    images: true,
    streaming: true,
    thinking: true,
    verdict: false,
  },
  // The tool-loop engine drives it through the "anthropic" adapter
  // (Anthropic SDK streaming + tool use).
  engine: "tool-loop",
  adapter: "anthropic",
  defaultModel: "claude-opus-5-5",
  curatedModels: [
    {
      value: "claude-opus-5-5",
      label: "Claude Opus 5.5",
      family: "opus",
      status: "current",
      tier: "deep",
      reasoning: effort("claude-opus-5-5"),
      pricing: { input: 4, output: 20 },
    },
    {
      value: "claude-sonnet-5-5",
      label: "Claude Sonnet 5.5",
      family: "sonnet",
      status: "current",
      tier: "balanced",
      reasoning: effort("claude-sonnet-5-5"),
      pricing: { input: 2, output: 10 },
    },
    {
      value: "claude-haiku-5-5",
      label: "Claude Haiku 5.5",
      family: "haiku",
      status: "current",
      tier: "fast",
      reasoning: effort("claude-haiku-5-5"),
      // Up to 100K-token prompts ($0.50 / $2.50 beyond).
      pricing: { input: 0.1, output: 0.5 },
    },
    {
      value: "claude-fable-5-2",
      label: "Claude Fable 5.2",
      family: "fable",
      status: "current",
      tier: "deep",
      reasoning: effort("claude-fable-5-2"),
      pricing: { input: 10, output: 50 },
    },
    {
      value: "claude-fable-5-1",
      label: "Claude Fable 5.1",
      family: "fable",
      status: "older",
      tier: "deep",
      reasoning: effort("claude-fable-5-1"),
      pricing: { input: 10, output: 50 },
    },
    // Older models, still served.
    {
      value: "claude-opus-4-8",
      label: "Claude Opus 4.8",
      family: "opus",
      status: "older",
      tier: "deep",
      reasoning: effort("claude-opus-4-8"),
      pricing: { input: 5, output: 25 },
    },
    {
      value: "claude-opus-4-7",
      label: "Claude Opus 4.7",
      family: "opus",
      status: "older",
      tier: "deep",
      reasoning: effort("claude-opus-4-7"),
      pricing: { input: 5, output: 25 },
    },
    {
      value: "claude-sonnet-4-6",
      label: "Claude Sonnet 4.6",
      family: "sonnet",
      status: "older",
      tier: "balanced",
      reasoning: effort("claude-sonnet-4-6"),
      pricing: { input: 3, output: 15 },
    },
    {
      value: "claude-haiku-4-5",
      label: "Claude Haiku 4.5",
      family: "haiku",
      status: "older",
      tier: "fast",
      // Haiku does not accept the effort parameter.
      reasoning: null,
      pricing: { input: 1, output: 5 },
    },
  ],
  // Retired/deprecated IDs → what replaces them: the newest of the same
  // family, so a stale saved selection self-heals onto a current model
  // instead of 404-ing at call time.
  retiredMap: {
    "claude-sonnet-4-20250514": "latest:sonnet",
    "claude-opus-4-20250514": "latest:opus",
    "claude-opus-4-1-20250805": "latest:opus",
    "claude-3-7-sonnet-20250219": "latest:sonnet",
    "claude-3-5-sonnet-20241022": "latest:sonnet",
    "claude-3-5-sonnet-20240620": "latest:sonnet",
    "claude-3-5-haiku-20241022": "latest:haiku",
    "claude-3-opus-20240229": "latest:opus",
    // Superseded by Fable 5.1, then 5.2, at the same price.
    "claude-fable-5": "latest:fable",
  },
  async listModels({ apiKey } = {}) {
    const Anthropic = require("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey });
    const res = await client.models.list();
    return (res.data || []).map((m) => ({
      value: m.id,
      label: m.display_name || m.id,
    }));
  },
  // GET /v1/models?limit=1: free.
  signIn: {
    kind: "apiKey",
    url: () => "https://api.anthropic.com/v1/models?limit=1",
    headers: (apiKey) => ({
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    }),
    addKey:
      "add one in Settings › AI, or switch back to your Claude subscription",
    replaceKey: "replace the key in Settings › AI",
  },
};
