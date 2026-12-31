/**
 * aiProfiles.js — the user's provider profiles (DASH-369): a model, how much
 * it thinks and how long it answers, saved under a name. A bot or a job's
 * default can use one instead of settings of its own. Not account profiles
 * (electron/profile): on screen it's always "provider profile".
 *
 * Kept in the AI settings as ai.profiles: [{ id, name, provider, model,
 * thinking, answerLength }]. provider is null for a model of "Run AI with".
 *
 * Pure: these make the new settings, the controller saves them.
 */
"use strict";

const { randomUUID } = require("node:crypto");
const { isAnswerLength, isLevel } = require("../../src/utils/thinkingLevels");

const MAX_NAME = 60;
const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** A bot's own AI settings, unset: what its provider profile says instead. */
const NO_AI = {
  provider: null,
  model: null,
  style: null,
  thinking: null,
  answerLength: null,
};

/** The saved profiles, checked; one that isn't one is left out. */
function readProfiles(ai) {
  const list = ai && Array.isArray(ai.profiles) ? ai.profiles : [];
  return list
    .filter((p) => p && text(p.id) && text(p.name) && text(p.model))
    .map((p) => ({
      id: p.id,
      name: text(p.name),
      provider: text(p.provider),
      model: text(p.model),
      thinking: isLevel(p.thinking) ? p.thinking : null,
      answerLength: isAnswerLength(p.answerLength) ? p.answerLength : null,
    }));
}

const profileById = (ai, id) =>
  readProfiles(ai).find((p) => p.id === id) || null;

/** By id, or by name whatever its case; null when there is none. */
function findProfile(ai, idOrName) {
  const want = String(idOrName || "").trim();
  return (
    profileById(ai, want) ||
    readProfiles(ai).find((p) => p.name.toLowerCase() === want.toLowerCase()) ||
    null
  );
}

/**
 * The settings with a profile added (no id) or changed.
 * @returns {{ ai: object, id: string }}
 */
function putProfile(ai, input) {
  const profiles = readProfiles(ai);
  const old = input.id ? profiles.find((p) => p.id === input.id) : null;
  if (input.id && !old) {
    throw new Error("That provider profile isn't there anymore.");
  }
  const next = { ...old, ...input, id: old ? old.id : `apr_${randomUUID()}` };
  next.name = text(next.name);
  if (!next.name) throw new Error("Give the provider profile a name.");
  if (next.name.length > MAX_NAME) {
    throw new Error(`Keep the name under ${MAX_NAME} characters.`);
  }
  if (!text(next.model)) throw new Error("Choose a model for it.");
  const same = next.name.toLowerCase();
  if (profiles.some((p) => p.id !== next.id && p.name.toLowerCase() === same)) {
    throw new Error(`You already have a provider profile named ${next.name}.`);
  }
  const all = old
    ? profiles.map((p) => (p.id === old.id ? next : p))
    : [...profiles, next];
  return {
    ai: { ...ai, profiles: readProfiles({ profiles: all }) },
    id: next.id,
  };
}

/** The settings without it. What used it is the caller's to move first. */
const dropProfile = (ai, id) => ({
  ...ai,
  profiles: readProfiles(ai).filter((p) => p.id !== id),
});

/**
 * A bot, or a job's default, as its provider profile sets it: the profile's
 * AI in place of its own. One that names a profile that's gone gets
 * `missingProfile`, so its run stops and says so.
 */
function withProfile(row, ai) {
  if (!row || !row.aiProfile) return row;
  const p = profileById(ai, row.aiProfile);
  if (!p) return { ...row, ...NO_AI, missingProfile: true };
  const { provider, model, thinking, answerLength } = p;
  return { ...row, ...NO_AI, provider, model, thinking, answerLength };
}

/**
 * A bot as it's saved: with a provider profile it has no AI settings of its
 * own, and picking a model for it takes the profile's place. One from
 * another computer, whose profile isn't here, has its settings along.
 * @param {() => object} getAi  the saved AI settings
 */
function savedAi(definition, existing, getAi) {
  const d = definition || {};
  if (d.aiProfile) {
    if (profileById(getAi(), d.aiProfile)) return { ...d, ...NO_AI };
    return d.model ? { ...d, aiProfile: null } : d;
  }
  const picked = d.aiProfile === undefined && (d.model || d.provider);
  return picked && existing && existing.aiProfile
    ? { ...d, aiProfile: null }
    : definition;
}

module.exports = {
  NO_AI,
  dropProfile,
  findProfile,
  profileById,
  putProfile,
  readProfiles,
  savedAi,
  withProfile,
};
