/**
 * dryRun.js — a workflow's dry run (DASH-349, bot-teams TEAM-018 AC14).
 *
 * The Workflow's Dry run window picks the steps to run and gives each what
 * it needs; Start runs the chain as a test job (outward tools and commands
 * blocked, selfTest.js) from the first included bot:
 *
 *   step ids      a bot step is its bot's id; a check or stop is
 *                 "<botId>:<its check id>"
 *   skip          the steps left out. A skipped bot is passed through: its
 *                 handoff goes straight on to the next bot. A skipped check
 *                 or stop is left out of its bot's checks for the job.
 *   input         what the first included bot works on: { kind: "ticket" |
 *                 "link" | "text", text }
 *   values        run-only values: { [setting]: value }, filled in for this
 *                 job only (the saved settings don't change)
 *
 * Pure: no Electron, no I/O.
 */
"use strict";

const { withBotSettings } = require("../../src/utils/botSettings");

const KINDS = ["ticket", "link", "text"];
const MAX_SKIP = 100;
const MAX_VALUES = 30;
const MAX_TEXT = 2000;
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const ID_RE = /^[^\s]{1,200}$/;

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** A run-only value, cleaned: a string, number or boolean; else undefined. */
function cleanValue(v) {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  return s && s.length <= MAX_TEXT ? s : undefined;
}

/**
 * A dry run's options, cleaned: { skip, input, values }. Unknown fields go;
 * an input with no text is { kind, text: "" } (the caller says it's needed).
 */
function cleanDryRun(opts) {
  const o = isObj(opts) ? opts : {};
  const skip = [
    ...new Set(
      (Array.isArray(o.skip) ? o.skip : [])
        .filter((s) => typeof s === "string" && ID_RE.test(s))
        .slice(0, MAX_SKIP),
    ),
  ];
  const inp = isObj(o.input) ? o.input : {};
  const kind = KINDS.includes(inp.kind) ? inp.kind : "text";
  const text =
    typeof inp.text === "string" ? inp.text.trim().slice(0, MAX_TEXT) : "";
  const values = {};
  if (isObj(o.values)) {
    for (const [k, v] of Object.entries(o.values).slice(0, MAX_VALUES)) {
      if (!NAME_RE.test(k)) continue;
      const c = cleanValue(v);
      if (c !== undefined) values[k] = c;
    }
  }
  return { skip, input: { kind, text }, values };
}

/** A check or stop's step id. */
const checkStepId = (botId, checkId) => `${botId}:${checkId}`;

/** A check's id as its bot keeps it (botChecks.cleanCheckStep's). */
const checkIdOf = (s, i) =>
  /^step_[a-z0-9]{1,40}$/.test((s && s.id) || "") ? s.id : `step_c${i + 1}`;

/**
 * The workflow's bots in hand-on order, from `first`: each next bot is the
 * first team bot that a hand-on of the one before starts (`nextOf`).
 * Nobody twice.
 * @param {object} first
 * @param {(bot) => object[]} nextOf  the bots the bot's completed hands on to
 */
function chainOrder(first, nextOf) {
  const out = [];
  const seen = new Set();
  let cur = first;
  while (cur && !seen.has(String(cur.id))) {
    out.push(cur);
    seen.add(String(cur.id));
    const next = (nextOf(cur) || []).filter(
      (b) => b && !seen.has(String(b.id)),
    );
    cur = next[0] || null;
  }
  return out;
}

/** The bot with its skipped checks and stops left out (for one job). */
function withoutSkipped(bot, skip) {
  if (!bot || !isObj(bot.checks) || !Array.isArray(bot.checks.steps))
    return bot;
  const set = skip instanceof Set ? skip : new Set(skip || []);
  if (!set.size) return bot;
  const steps = bot.checks.steps.filter(
    (s, i) => !(s && set.has(checkStepId(bot.id, checkIdOf(s, i)))),
  );
  if (steps.length === bot.checks.steps.length) return bot;
  return { ...bot, checks: { ...bot.checks, steps } };
}

/**
 * A run's settings (withBotSettings' shape: { declared, values }) with its
 * job's run-only values on top. Only declared settings take one.
 */
function withRunValues(team, values) {
  if (!isObj(values) || !Object.keys(values).length || !isObj(team))
    return team;
  const declared = Array.isArray(team.declared) ? team.declared : [];
  const names = new Set(declared.map((d) => d && d.name));
  const extra = {};
  for (const [k, v] of Object.entries(values)) if (names.has(k)) extra[k] = v;
  if (!Object.keys(extra).length) return team;
  return {
    ...team,
    values: { ...(isObj(team.values) ? team.values : {}), ...extra },
  };
}

/**
 * A run's settings: its team's, its own on top (withBotSettings), then its
 * job's run-only values (none outside a dry run).
 */
function settingsForRun(team, bot, values) {
  return withRunValues(withBotSettings(team, bot), values);
}

/** What a dry run's input is called, in a few words: "DASH-12". */
function inputLabel(input) {
  const t = String((input && input.text) || "").trim();
  if (!t) return "";
  const line = t.split("\n")[0];
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
}

/** The test item a ticket names (the job's item), or null. */
function inputItem(input) {
  if (!input || input.kind !== "ticket") return null;
  const id = String(input.text || "").trim();
  return id ? { id: id.slice(0, 200) } : null;
}

/** What the first included bot is asked. */
function dryRunPrompt(input) {
  const t = String((input && input.text) || "").trim();
  const what =
    input && input.kind === "ticket"
      ? `the ticket ${t}`
      : input && input.kind === "link"
        ? `this link: ${t}`
        : `this:\n\n${t}`;
  return [
    `Dry run: work on ${what}`,
    "",
    "This is a dry run of the workflow: anything that would change something outside this computer (comments, transitions, pushes, PRs, merges) is skipped and logged instead, so go ahead as usual.",
  ].join("\n");
}

/**
 * A setup check, scoped to the dry run: problems of the bots it leaves out
 * don't count, and neither does an empty setting it gives a run-only value.
 * @param {{ ok, problems }} setup
 * @param {{ skipped: object[], values: object }} p  skipped: the bots left out
 */
function scopeSetup(setup, { skipped = [], values = {} } = {}) {
  if (!setup || !Array.isArray(setup.problems)) return setup;
  const ids = new Set(skipped.map((b) => String(b.id)));
  const names = new Set(skipped.map((b) => b.name));
  const given = new Set(
    Object.keys(values || {}).filter((k) => {
      const v = values[k];
      return v !== "" && v !== null && v !== undefined;
    }),
  );
  const problems = setup.problems.filter((p) => {
    if (!p) return false;
    if (p.botId != null && ids.has(String(p.botId))) return false;
    if (p.botId == null && p.bot && names.has(p.bot)) return false;
    if (
      Array.isArray(p.bots) &&
      p.bots.length &&
      p.bots.every((n) => names.has(n))
    )
      return false;
    if (p.kind === "setting" && p.setting && given.has(p.setting)) return false;
    return true;
  });
  return { ...setup, problems, ok: setup.ok !== false || !problems.length };
}

module.exports = {
  KINDS,
  cleanDryRun,
  checkStepId,
  checkIdOf,
  chainOrder,
  withoutSkipped,
  withRunValues,
  settingsForRun,
  inputLabel,
  inputItem,
  dryRunPrompt,
  scopeSetup,
};
