/**
 * dryRunView.js — what the Workflow's Dry run window shows (DASH-349,
 * bot-teams TEAM-018 AC14). Pure: the workflow's steps (workflowModel
 * .lineSteps), the setup groups (setupPanelView.setupGroups), the team's
 * settings and the window's answers go in; rows and words come out.
 *
 *   stepIdOf     a step's id: a bot step is its bot's id; a check or stop
 *                is "<botId>:<its check id>" (electron/bots/dryRun.js)
 *   needsSetup   a bot whose setup fails on something a run-only value
 *                can't give (a connection, a sign-in, a table)
 *   dryRunRows   every step in order, with whether it runs and, for an
 *                included bot step, what it needs this run
 *   initialAnswers  the window's answers, from the team's kept `dryRun`
 *   startWhy     why Start dry run is off, or ""
 *   dryRunArgs   the answers as bots.dryRun takes them
 */

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
// The settings a run-only value can fill in (not a table or a tracker).
const FILLABLE = new Set(["text", "url", "folder", "command", "number"]);
const WHEN_RE = /\{([A-Za-z][A-Za-z0-9_]{0,39})\}/g;

export const KIND_LABELS = { ticket: "Ticket", link: "Link", text: "Text" };

/** A check's id as its bot keeps it (botChecks.cleanCheckStep's). */
function checkIdOf(step, index) {
  const id = step && step.id;
  return /^step_[a-z0-9]{1,40}$/.test(id || "") ? id : `step_c${index + 1}`;
}

/** A workflow step's id (lineSteps' `{ k, botId, bot, index }`). */
export function stepIdOf(step) {
  if (!step) return "";
  if (step.k === "bot") return String(step.botId);
  const own =
    step.bot && step.bot.checks && Array.isArray(step.bot.checks.steps)
      ? step.bot.checks.steps[step.index]
      : null;
  return `${step.botId}:${checkIdOf(own, step.index)}`;
}

/** Can a run-only value fill in this setup item? */
const fillable = (it) =>
  !!it && it.kind === "setting" && FILLABLE.has(it.type || "text");

/** A bot's setup fails on something a run-only value can't give. */
export function needsSetup(group) {
  return !!(
    group &&
    (group.items || []).some((it) => it && it.ok === false && !fillable(it))
  );
}

/** The yes/no settings a bot's checks are left out by ("{approvePlans}"). */
function optionsOf(bot, teamSettings) {
  const steps =
    bot && bot.checks && Array.isArray(bot.checks.steps)
      ? bot.checks.steps
      : [];
  const names = [];
  const stops = new Set(); // the ones a "you" step (a stop) is left out by
  for (const s of steps) {
    if (!s || typeof s.when !== "string") continue;
    for (const m of s.when.matchAll(WHEN_RE)) {
      if (!names.includes(m[1])) names.push(m[1]);
      if (s.kind === "you") stops.add(m[1]);
    }
  }
  if (!names.length) return [];
  const t = isObj(teamSettings) ? teamSettings : {};
  const own = Array.isArray(bot.settings) ? bot.settings : [];
  const ownValues = isObj(bot.settingValues) ? bot.settingValues : {};
  const teamDeclared = Array.isArray(t.declared) ? t.declared : [];
  const teamValues = isObj(t.values) ? t.values : {};
  const out = [];
  for (const name of names) {
    const mine = own.find((d) => d && d.name === name);
    const d = mine || teamDeclared.find((x) => x && x.name === name);
    if (!d || d.type !== "boolean") continue;
    const values = mine ? ownValues : teamValues;
    const v = has(values, name) ? values[name] : d.default;
    out.push({
      name,
      label: d.label || name,
      value: v === true,
      stop: stops.has(name),
    });
  }
  return out;
}

/**
 * Every step in order: `{ id, step, n, kind, name, included, locked,
 * needsSetup, first, from, hasTicket, settings, options }`.
 *   n          a bot's number on the line; null for a check or a stop
 *   included   it runs (its box is on and it can)
 *   locked     its box can't be changed (needs setup, or its bot is out)
 *   first      the first included bot step: "What should it work on?"
 *   from       a later included bot step: the bot before it's name
 *   settings   [{ name, label, value, empty }] the values it reads
 *   options    [{ name, label, value, stop }] its "Approve plans"-style
 *              options (stop: it turns a "you" step on: Ask me /
 *              Auto-approve)
 * @param {object} p
 * @param {object[]} p.steps   workflowModel.lineSteps
 * @param {object[]} p.groups  setupPanelView.setupGroups
 * @param {Set<string>|string[]} p.skip  the steps left out
 * @param {object} [p.teamSettings]
 */
export function dryRunRows({
  steps = [],
  groups = [],
  skip = [],
  teamSettings = null,
} = {}) {
  const off = skip instanceof Set ? skip : new Set(skip || []);
  const byBot = new Map(
    (groups || []).filter(Boolean).map((g) => [String(g.botId), g]),
  );
  const botIn = new Map();
  let firstDone = false;
  let lastBot = null;
  let bots = 0;
  return (steps || []).map((s) => {
    const id = stepIdOf(s);
    const g = byBot.get(String(s.botId)) || null;
    if (s.k === "bot") {
      const blocked = needsSetup(g);
      const included = !blocked && !off.has(id);
      botIn.set(String(s.botId), included);
      // Its ticket source is the "What should it work on?" pick, not a
      // value (the Dry run board, mark 86).
      const items = ((g && g.items) || []).filter(
        (it) =>
          it &&
          it.kind === "setting" &&
          it.type !== "boolean" &&
          !String(it.key || "").startsWith("tracker-value:"),
      );
      const row = {
        id,
        step: s,
        n: (bots += 1),
        kind: "bot",
        name: s.name,
        included,
        locked: blocked,
        needsSetup: blocked,
        first: included && !firstDone,
        from: included && firstDone ? lastBot : null,
        hasTicket: ((g && g.items) || []).some(
          (it) => it && it.kind === "tracker",
        ),
        settings: items
          .filter((it) => it.ok !== false || fillable(it))
          .map((it) => ({
            name: it.setting,
            label: it.label || it.setting,
            value: it.ok === false ? "" : it.text || "",
            empty: it.ok === false,
          })),
        options: optionsOf(s.bot, teamSettings),
      };
      if (included) {
        firstDone = true;
        lastBot = s.name;
      }
      return row;
    }
    // A check or stop: it runs only with its bot.
    const botOn = botIn.get(String(s.botId)) !== false;
    return {
      id,
      step: s,
      n: null,
      kind: s.k,
      name: s.name,
      included: botOn && !off.has(id),
      locked: !botOn,
      needsSetup: false,
      first: false,
      from: null,
      hasTicket: false,
      settings: [],
      options: [],
    };
  });
}

/** An option's choices: a stop's "Ask me" / "Auto-approve", else On / Off. */
export function optionChoices(option) {
  return option && option.stop
    ? [
        { value: "on", label: "Ask me" },
        { value: "off", label: "Auto-approve" },
      ]
    : [
        { value: "on", label: "On" },
        { value: "off", label: "Off" },
      ];
}

/** The kinds the first step's input offers. */
export function kindOptions(hasTicket) {
  return [...(hasTicket ? ["ticket"] : []), "link", "text"].map((k) => ({
    value: k,
    label: KIND_LABELS[k],
  }));
}

/** The window's answers, from the team's kept `dryRun` (or empty). */
export function initialAnswers(teamSettings) {
  const d =
    isObj(teamSettings) && isObj(teamSettings.dryRun)
      ? teamSettings.dryRun
      : {};
  const input = isObj(d.input) ? d.input : {};
  return {
    skip: Array.isArray(d.skip)
      ? d.skip.filter((x) => typeof x === "string")
      : [],
    input: {
      kind: ["ticket", "link", "text"].includes(input.kind) ? input.kind : null,
      text: typeof input.text === "string" ? input.text : "",
    },
    values: isObj(d.values) ? { ...d.values } : {},
  };
}

/** The input's kind for the first step: the kept one when offered. */
export function kindFor(kept, hasTicket) {
  const offered = kindOptions(hasTicket).map((o) => o.value);
  if (kept && offered.includes(kept)) return kept;
  return hasTicket ? "ticket" : "text";
}

/** Why Start dry run is off, or "". */
export function startWhy(rows, input) {
  if (!(rows || []).some((r) => r.kind === "bot" && r.included))
    return "Include a bot step";
  if (!String((input && input.text) || "").trim())
    return "Say what the first step works on";
  return "";
}

/**
 * The answers as bots.dryRun takes them: every step that doesn't run in
 * `skip`; the run-only values of the included bots (only the empty ones
 * and their options).
 */
export function dryRunArgs(rows, { input, values = {} } = {}) {
  const skip = (rows || []).filter((r) => !r.included).map((r) => r.id);
  const out = {};
  for (const r of rows || []) {
    if (r.kind !== "bot" || !r.included) continue;
    for (const s of r.settings) {
      if (!s.empty) continue;
      const v = values[s.name];
      if (typeof v === "string" && v.trim()) out[s.name] = v.trim();
    }
    for (const o of r.options) {
      out[o.name] = has(values, o.name) ? values[o.name] === true : o.value;
    }
  }
  return {
    skip,
    input: {
      kind: (input && input.kind) || "text",
      text: String((input && input.text) || "").trim(),
    },
    values: out,
  };
}
