/**
 * providerTypes/openAICompatible.js — what kinds that speak OpenAI's
 * protocol share: listing models and testing a key. Not a kind itself.
 */
"use strict";

/** Called as a kind's method: `this.baseURL` is the kind's address. */
async function listModels({ apiKey } = {}) {
  const OpenAI = require("openai");
  const client = new OpenAI({ apiKey, baseURL: this.baseURL });
  const res = await client.models.list();
  return (res.data || []).map((m) => ({ value: m.id, label: m.id }));
}

/** GET <address>/models: free. */
const signIn = (defaultURL) => ({
  kind: "apiKey",
  url: (baseURL) =>
    `${String(baseURL || defaultURL).replace(/\/+$/, "")}/models`,
  headers: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
  addKey: "add one on the Connections page",
  replaceKey: "replace the key on the Connections page",
});

module.exports = { listModels, signIn };
