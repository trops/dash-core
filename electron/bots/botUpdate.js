/**
 * botUpdate.js
 *
 * Updating a bot already on this computer from a newer copy of its registry
 * package (dash-profiles v2): what the bot does comes from the package —
 * name, instructions, answer style, engine, schedules, what it publishes —
 * while how it runs here stays: its model, providers and tool choices,
 * approval policy, subscriptions (its wiring), dashboard, session and run
 * state. A package carries no model (DASH-348).
 *
 * A provider type the new version uses that the bot isn't connected to is
 * reported, never added: adding one would give the bot new tools without
 * the user choosing to.
 */
"use strict";

const { choiceOf } = require("../../src/utils/thinkingLevels");

/**
 * @param {object} existing  the stored bot
 * @param {{definition: object, needs?: Array<{type: string, chosen: string|null}>}} member
 *   one member of planTeamInstall(...) for the new version
 * @param {object} [extra]  fields to set as well (installedFrom, registryRef)
 * @returns {{patch: object, missingProviders: string[]}}
 */
function botUpdatePatch(existing, member, extra = {}) {
  const planned = (member && member.definition) || {};
  const patch = {
    name: planned.name,
    instructions: planned.instructions,
    engine: planned.engine === undefined ? existing.engine : planned.engine,
    schedules: Array.isArray(planned.schedules)
      ? planned.schedules
      : existing.schedules,
    publishes: Array.isArray(planned.publishes)
      ? planned.publishes
      : existing.publishes,
    // Its own settings as the new version declares them (DASH-136); the
    // values filled in here stay (one taken away goes with it).
    ...(Array.isArray(planned.settings)
      ? {
          settings: planned.settings,
          settingValues: keptValues(planned.settings, existing.settingValues),
        }
      : {}),
    ...extra,
  };
  // How much it thinks and how long it answers, when the new version says
  // (DASH-348); the model or provider profile it runs on here stays.
  const answers = choiceOf(planned);
  if (Object.keys(answers).length) {
    const none = { style: null, thinking: null, answerLength: null };
    Object.assign(patch, none, answers);
  }
  for (const key of Object.keys(patch)) {
    if (patch[key] === undefined) delete patch[key];
  }
  const connected = new Set(existing.mcpServers || []);
  const missingProviders = (member.needs || [])
    .filter((n) => !(n.chosen && connected.has(n.chosen)))
    .filter((n) => !(n.options || []).some((name) => connected.has(name)))
    .map((n) => n.type);
  return { patch, missingProviders };
}

/** The values kept for the settings still declared. */
function keptValues(settings, values) {
  const names = new Set((settings || []).map((d) => d && d.name));
  const out = {};
  for (const [k, v] of Object.entries(values || {})) {
    if (names.has(k)) out[k] = v;
  }
  return out;
}

module.exports = { botUpdatePatch };
