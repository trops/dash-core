/**
 * botAiFields.js — the AI a bot runs on, in the bot tools (DASH-369): its
 * provider profile, or a model, how much it thinks and how long it answers.
 * What create_bot and update_bot take, what list_bots shows, and a change's
 * words.
 */
"use strict";

const {
  ANSWER_LENGTHS,
  LEVEL_NAMES,
  hasThinking,
  lengthOf,
  withChoice,
} = require("../../src/utils/thinkingLevels");

const LEVELS = Object.keys(LEVEL_NAMES);
const KEYS = [
  "model",
  "aiProvider",
  "providerProfile",
  "thinking",
  "answerLength",
];

const schemas = {
  model: {
    type: "string",
    description: "A model id. Leave out for the user's default.",
  },
  aiProvider: {
    type: "string",
    description:
      "The AI provider id the model is on (e.g. 'anthropic'). Leave out for the user's default.",
  },
  providerProfile: {
    type: "string",
    description:
      "One of the user's provider profiles, by name or id (list_bots lists them): it sets the model, how much it thinks and how long it answers, so give none of those with it. '' for none.",
  },
  thinking: {
    type: "string",
    enum: [...LEVELS, ""],
    description:
      "How much it thinks before it answers. Claude models: 'low' to 'max' (a model without a level uses its own default); the user's own Ollama models: 'off' or 'on'. '' for the user's default.",
  },
  answerLength: {
    type: "string",
    enum: [...ANSWER_LENGTHS, ""],
    description:
      "'short' keeps its final answer to a line or two. '' for the user's default.",
  },
};

/** What an older bot's style stands for, or what it's set to. */
const thinkingOf = (bot) =>
  !hasThinking(bot) ? null : bot.thinking || bot.style;

/** What a bot has now, as readInto gives it: to see what changes. */
const frags = (bot) => ({
  model: { model: bot.model || null },
  aiProvider: { provider: bot.provider || null },
  providerProfile: { aiProfile: bot.aiProfile || null },
  thinking: { thinking: bot.thinking || null },
  answerLength: { answerLength: bot.answerLength || null },
});

/**
 * Read them into fields, and what's wrong into problems.
 * @param {object[]} profiles  the user's: [{ id, name }]
 */
function readInto(args, { problems, fields, current, profiles = [] }) {
  const has = (k) => args[k] !== undefined && args[k] !== null;
  let using = (current && current.aiProfile) || null;
  if (has("providerProfile")) {
    const want = String(args.providerProfile).trim();
    const found = profiles.find(
      (p) => p.id === want || p.name.toLowerCase() === want.toLowerCase(),
    );
    if (want && !found) {
      const all = profiles.map((p) => p.name).join(", ");
      problems.push(
        `There's no provider profile "${want}". ${all ? `There are: ${all}.` : "The user has none yet."}`,
      );
      return;
    }
    using = found ? found.id : null;
    fields.providerProfile = { aiProfile: using };
  }
  const own = ["model", "aiProvider", "thinking", "answerLength"].filter(has);
  if (using && own.length) {
    problems.push(
      `Its provider profile sets ${own.join(", ")}. Set providerProfile to '' to give it its own.`,
    );
    return;
  }
  if (has("model")) {
    fields.model = { model: String(args.model).trim() || null };
  }
  if (has("aiProvider")) {
    fields.aiProvider = { provider: String(args.aiProvider).trim() || null };
  }
  const change = {};
  for (const [key, allowed] of [
    ["thinking", LEVELS],
    ["answerLength", ANSWER_LENGTHS],
  ]) {
    if (!has(key)) continue;
    const value = String(args[key]).trim();
    if (value && !allowed.includes(value)) {
      problems.push(`${key} must be one of ${allowed.join(", ")}.`);
    } else change[key] = value || null;
  }
  if (!Object.keys(change).length) return;
  const next = withChoice(current || {}, change);
  for (const key of Object.keys(change)) {
    // An older style said both: they're saved in its place.
    const { style, thinking, answerLength } = next;
    fields[key] =
      current && current.style
        ? { style, thinking, answerLength }
        : { [key]: next[key] };
  }
}

const pickInto = (pick) => Object.assign({}, ...KEYS.map((k) => pick(k)));

/** As list_bots shows it. */
const view = (bot, profiles = []) => {
  const p = profiles.find((x) => x.id === bot.aiProfile);
  return {
    model: bot.model || null,
    provider: bot.provider || null,
    providerProfile: bot.aiProfile ? (p && p.name) || bot.aiProfile : null,
    thinking: bot.aiProfile ? null : thinkingOf(bot),
    answerLength: bot.aiProfile ? null : lengthOf(bot),
  };
};

const LABELS = {
  model: "Model",
  aiProvider: "AI provider",
  providerProfile: "Provider profile",
  thinking: "Thinking",
  answerLength: "Answer length",
};

/** A change summary's line: [label, before, after]. */
function change(key, bot, next, profiles) {
  const shown = key === "aiProvider" ? "provider" : key;
  const was = view(bot, profiles)[shown];
  const now = view({ ...bot, aiProfile: null, ...next }, profiles)[shown];
  const none = key === "providerProfile" ? "none" : "the user's default";
  return [LABELS[key], was || none, now || none];
}

/** Lines for a new bot: its provider profile, or its own. */
function newLines(def, profiles) {
  const v = view(def, profiles);
  if (v.providerProfile) return [`Provider profile: ${v.providerProfile}.`];
  const on = v.provider ? ` (${v.provider})` : "";
  return [
    `Model: ${v.model || "the user's default"}${on}.`,
    ...["thinking", "answerLength"]
      .filter((key) => v[key])
      .map((key) => `${LABELS[key]}: ${v[key]}.`),
  ];
}

module.exports = {
  KEYS,
  change,
  frags,
  newLines,
  pickInto,
  readInto,
  schemas,
  view,
};
