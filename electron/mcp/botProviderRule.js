/**
 * botProviderRule.js — a bot set up over MCP uses one provider of each type
 * (DASH-353, src/utils/serviceAccounts.js onePerType), like in bot settings.
 */
"use strict";

const { onePerType } = require("../../src/utils/serviceAccounts");

/**
 * What's wrong with these provider names, in plain words ([] when fine, or
 * when the user's providers can't be read: a run checks again).
 * @param {string[]} names  the bot's providers, in order
 * @param {(() => object[])|null} sources  the user's providers
 */
function oneTypeProblems(names, sources) {
  let list = [];
  try {
    list = (sources && sources()) || [];
  } catch (_e) {
    list = [];
  }
  return onePerType(names, list).skipped.map(
    (s) =>
      `A bot uses one ${s.type} connection: pick ${s.using} or ${s.name}, not both.`,
  );
}

module.exports = { oneTypeProblems };
