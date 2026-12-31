/**
 * providerProfiles.js — provider profiles and thinking levels in words
 * (DASH-369): for the pickers and lists. The rules are the main process's
 * (electron/bots/aiProfiles.js) and utils/thinkingLevels.js. Pure.
 */
import {
  LEVEL_NAMES,
  lengthOf,
  levelOf,
  levelsFor,
} from "../../../utils/thinkingLevels";
import { resolveModel } from "../modelChoices";
import { choiceName, choiceOf, readChoice } from "./ownModels";

const PICK = "profile:";
const NO_FILES = "Can't use files or commands"; // providerFits.js

/** A provider profile as a value in a list that has models too. */
export const profileChoice = (id) => (id ? PICK + id : "");

/** The profile's id, or null for a model. */
export const readProfileChoice = (value) =>
  String(value || "").startsWith(PICK) ? value.slice(PICK.length) : null;

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** A server's own model entry, or the model list's. */
function entryOf(value, models, servers) {
  const { provider, model } = readChoice(value);
  if (!provider) return { model: resolveModel(models, model) };
  const server = (servers || []).find((s) => s.id === provider);
  const { models: own = [], server: kind = null } =
    (server && server.config) || {};
  return {
    model: own.find((m) => m.value === model) || null,
    server: kind,
    name: server && server.name,
  };
}

/**
 * The thinking levels of a picked model: see levelsFor.
 * @param {string} value  a choiceOf()
 * @param {{ engine?: string, name?: string }} [on]  what a model that isn't
 *   on the user's own server runs on: Claude's engine unless it's said
 */
export function levelsOf(value, models, servers, on = {}) {
  const own = readChoice(value).provider;
  const at = entryOf(value, models, servers);
  return levelsFor(
    own
      ? { ...at, engine: "tool-loop" }
      : { model: at.model, engine: on.engine || "claude-agent", name: on.name },
  );
}

/** What a level is like, for its line in the list. */
const NOTES = {
  low: "Fastest, uses the least",
  medium: "For most work",
  high: "Slower, for harder work",
  xhigh: "For long, hard jobs",
  max: "Slowest, uses the most",
  off: "Answers sooner",
  on: "Thinks first. Slower, for harder questions",
};

/** The levels as options; the recommended one says so. */
export const levelOptions = ({ levels, recommended }) =>
  levels.map((value) => ({
    value,
    label: LEVEL_NAMES[value],
    // Dash's own choice for a model with only Off and On: not advice.
    description:
      value === recommended && value !== "off" ? "Recommended" : NOTES[value],
  }));

export const LENGTH_OPTIONS = [
  { value: "normal", label: "Normal" },
  {
    value: "short",
    label: "Short",
    description: "A line or two. Finishes sooner",
  },
];

/** "Homelab · qwen3:8b · thinking off · short answers" */
export function profileLine(p, models, servers) {
  const value = choiceOf(p.provider, p.model);
  const on = levelsOf(value, models, servers);
  const level = levelOf(p, on.levels) || on.recommended;
  return [
    choiceName(value, models, servers),
    level
      ? on.levels.includes("on")
        ? `thinking ${level}`
        : LEVEL_NAMES[level].toLowerCase()
      : null,
    `${lengthOf(p) || "normal"} answers`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The profiles as options.
 * @param {{ models, servers, why?: object, asPick?: boolean }} on
 *   why: a model's reason it can't be used, by choice (useOwnModelFits);
 *   asPick: values as profileChoice(), for a list with models too
 */
export function profileOptions(
  profiles,
  { models, servers, why = {}, asPick = false },
) {
  return (profiles || []).map((p) => {
    const no = why[choiceOf(p.provider, p.model)];
    return {
      value: asPick ? profileChoice(p.id) : p.id,
      label: p.name,
      description: no
        ? `${no}${no === NO_FILES ? ", and this bot needs them" : ""}`
        : profileLine(p, models, servers),
      ...(asPick ? { group: "Provider profiles" } : {}),
      ...(no ? { muted: true, disabled: true } : {}),
    };
  });
}

/**
 * What a picked value is called: a provider profile's name, or the model's.
 * @param {string} value  a profileChoice() or a choiceOf()
 */
export function defaultName(value, { ai, models, servers }) {
  const id = readProfileChoice(value);
  if (!id) return choiceName(value, models, servers, { follows: true });
  const p = ((ai && ai.profiles) || []).find((x) => x.id === id);
  return p ? p.name : "A deleted provider profile";
}

/** "3 bots" · "12 bots and 5 leads" · "Create and 1 bot" */
export function usersText(usedBy) {
  const of = (kind) => (usedBy || []).filter((u) => u.kind === kind).length;
  const n = (k, one) => (k ? `${k} ${one}${k === 1 ? "" : "s"}` : null);
  const said = [
    n(of("bot"), "bot"),
    n(of("lead"), "lead"),
    of("job") ? "Create" : null,
  ].filter(Boolean);
  if (!said.length) return n(of("default"), "default") || "";
  return said.length < 2
    ? said[0]
    : `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]}`;
}

/** "Coder", "Coder and Reviewer", "Coder, Reviewer and 4 more". */
export function namesText(names, most = 4) {
  const shown =
    names.length > most
      ? [...names.slice(0, most - 1), `${names.length - most + 1} more`]
      : names;
  return shown.length < 2
    ? shown.join("")
    : `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

/**
 * The question before a change some bots can't follow (drawing 9).
 * @param {{ name, reason, now }[]} stuck  from ai-providers:fits
 * @param {{ what: string, model?: string, others?: number }} to  what they'd
 *   change to (a profile or a model), its model, and how many bots do change
 */
export function keepText(stuck, { what, model, others = 0 }) {
  const one = stuck.length === 1;
  const now = [...new Set(stuck.map((b) => b.now))];
  const on = now.length === 1 && now[0];
  const reasons = [...new Set(stuck.map((b) => b.reason))];
  return {
    title: `${stuck.length} ${one ? "bot" : "bots"} can't use ${what}`,
    why: reasons.map((r) => {
      const names = stuck.filter((b) => b.reason === r).map((b) => b.name);
      return r === NO_FILES
        ? `${namesText(names)} ${names.length === 1 ? "uses" : "use"} files or commands, which ${model || "that model"} can't do in Dash yet.`
        : `${namesText(names)}: ${r.charAt(0).toLowerCase()}${r.slice(1)}.`;
    }),
    ask: `Keep ${one ? "it" : "them"} on ${on ? `${on}, which` : "the settings"} ${one ? "it uses" : "they use"} now?${others > 0 ? ` The other ${others} ${others === 1 ? "bot changes" : "bots change"}.` : ""}`,
    confirm: on
      ? `Keep ${one ? "it" : `those ${stuck.length}`} on ${on}`
      : `Keep ${one ? "it as it is" : `those ${stuck.length} as they are`}`,
  };
}

/** How a bot answers, for a card: "Low thinking, short answers". */
export function answersText(row) {
  const claude = ["low", "medium", "high", "xhigh", "max"];
  const level =
    levelOf(row, claude) || (row && LEVEL_NAMES[row.thinking] && row.thinking);
  const length = lengthOf(row);
  const said = [
    level
      ? level === "off" || level === "on"
        ? `thinking ${level}`
        : `${LEVEL_NAMES[level].toLowerCase()} thinking`
      : null,
    length ? `${length} answers` : null,
  ].filter(Boolean);
  return said.length ? cap(said.join(", ")) : "";
}
