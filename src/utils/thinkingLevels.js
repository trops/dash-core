/**
 * thinkingLevels.js — how much a model may think, and which choices it has
 * (DASH-369). The only place that says so: the screens offer these, and the
 * main process sends these (electron/bots/aiPick.js). Pure, no imports.
 *
 * What a bot is set to is `thinking` (a level, or null: the model's own
 * default) and `answerLength` ("short", "normal" or null). Bots from before
 * have a `style` instead: brief, normal or thorough. It's read, not rewritten.
 */

/** Every level, least first. "off" and "on" are Ollama's. */
export const LEVEL_NAMES = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra",
  max: "Max",
  off: "Off",
  on: "On",
};

export const ANSWER_LENGTHS = ["normal", "short"];

export const isLevel = (v) =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(LEVEL_NAMES, v);

export const isAnswerLength = (v) => ANSWER_LENGTHS.includes(v);

// An older style, in each kind of level.
const STYLES = {
  brief: { levels: ["low", "off"], length: "short" },
  normal: { levels: ["medium", "off"], length: "normal" },
  thorough: { levels: ["high", "on"], length: "normal" },
};

const styleOf = (row) =>
  row && Object.prototype.hasOwnProperty.call(STYLES, row.style)
    ? STYLES[row.style]
    : null;

/**
 * The levels a Claude model takes, by its id: 4.7 and later take all five,
 * 4.6 has no Extra. And the one it uses when none is asked for, in Claude
 * Code, which Dash runs Claude with (code.claude.com/docs, model-config).
 * A date at the end of an id isn't a version.
 */
export function claudeLevels(id) {
  const m = /^claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?!\d)/.exec(
    String(id || ""),
  );
  const version = m ? Number(m[2]) + Number(m[3] || 0) / 100 : 0;
  const levels =
    version >= 4.07
      ? ["low", "medium", "high", "xhigh", "max"]
      : version >= 4.06
        ? ["low", "medium", "high", "max"]
        : ["low", "medium", "high"];
  const mediumFrom = { opus: 5.05, sonnet: 5.05, haiku: 5.05, fable: 5.02 };
  const from = m && mediumFrom[m[1]];
  const recommended =
    from && version >= from
      ? "medium"
      : m && m[1] === "opus" && version === 4.07
        ? "xhigh"
        : "high";
  return { levels, recommended };
}

/**
 * What can be chosen for a model on an engine.
 * @param {{ model?: object|null, engine?: string|null, server?: string|null,
 *   name?: string }} on  model: its entry in a model list; server: which of
 *   the user's own ("ollama"); name: its provider's
 * @returns {{ levels: string[], recommended: string|null, why: string|null }}
 *   why: what to say when there are none
 */
export function levelsFor({ model, engine, server, name } = {}) {
  const none = (why) => ({ levels: [], recommended: null, why });
  const cant = "This model has no thinking levels.";
  if (server === "ollama") {
    const thinks = model && model.can && model.can.thinks;
    if (thinks) return { levels: ["off", "on"], recommended: "off", why: null };
    if (thinks === false) return none(cant);
  } else if (engine === "claude-agent") {
    const r = model && model.reasoning;
    if (!r || !Array.isArray(r.levels)) return none(cant);
    return { levels: r.levels, recommended: r.recommended || null, why: null };
  }
  return none(`Dash can't set this for ${name || "these"} models yet.`);
}

/** Has it a thinking level of its own, new or old? */
export const hasThinking = (row) =>
  !!row && (isLevel(row.thinking) || !!styleOf(row));

/** Has it an answer length of its own, new or old? */
export const hasLength = (row) =>
  !!row && (isAnswerLength(row.answerLength) || !!styleOf(row));

/**
 * The level that is set, of the ones there are; null: the model's default,
 * also when it was set to one this model doesn't have.
 */
export function levelOf(row, levels) {
  if (row && isLevel(row.thinking)) {
    return levels.includes(row.thinking) ? row.thinking : null;
  }
  const style = styleOf(row);
  return (style && style.levels.find((l) => levels.includes(l))) || null;
}

/** The answer length that is set: "normal", "short" or null. */
export function lengthOf(row) {
  if (row && isAnswerLength(row.answerLength)) return row.answerLength;
  const style = styleOf(row);
  return style ? style.length : null;
}

/** What it's set to, as saved: only what is set and makes sense. */
export function choiceOf(row) {
  const out = {};
  if (styleOf(row)) out.style = row.style;
  if (row && isLevel(row.thinking)) out.thinking = row.thinking;
  if (row && isAnswerLength(row.answerLength)) {
    out.answerLength = row.answerLength;
  }
  return out;
}

/**
 * A row with a change to its thinking or answer length; null clears one. An
 * older style is written out as the two it stands for.
 * @param {string[]} [levels]  those of its model, to write the style out in
 */
export function withChoice(row, { thinking, answerLength } = {}, levels) {
  const next = { ...row };
  const style = styleOf(row);
  if (style && (thinking !== undefined || answerLength !== undefined)) {
    next.style = null;
    next.thinking = levels ? levelOf(row, levels) : style.levels[0];
    next.answerLength = lengthOf(row);
  }
  if (thinking !== undefined) {
    next.thinking = isLevel(thinking) ? thinking : null;
  }
  if (answerLength !== undefined) {
    next.answerLength = isAnswerLength(answerLength) ? answerLength : null;
  }
  return next;
}
