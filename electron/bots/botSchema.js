/**
 * botSchema.js
 *
 * Bot Schema v1 — the portable, persisted shape of a bot definition (PRD
 * bot-factory.md → Architecture → Bot Schema). Pure: no Electron, no
 * electron-store, no fs. Provides id generation, default-filling, and
 * validation used by BotStore.
 *
 * A bot is keyed by a generated `id`; duplicate names are allowed (shown with
 * disambiguation in the UI). `provider: null` means "use the user's designated
 * default provider at run time".
 */
"use strict";

const {
  ANSWER_LENGTHS,
  LEVEL_NAMES,
  isAnswerLength,
  isLevel,
} = require("../../src/utils/thinkingLevels");

const { isSkillName } = require("../skills/skillFormat");

const { checksError } = require("./botChecks");
const { runsProgram, stepError } = require("./programBot");
const { isHelper, isJobStep, jobsError, doesJobError } = require("./botJobs");
const { botStepsError } = require("./botSteps");
const { normalizeBotSettings } = require("./teamValues");
const { subscriptionActionError } = require("./triggerActions");

const SCHEMA_VERSION = 1;

// "ask": ask before tools that aren't read-only; "ask-every": ask before
// every tool; "allow": never ask; "unattended" (DASH-54): never asks, never
// re-asks on a run its lead started — inside its folders everything runs,
// outside them is refused. It needs folders.
const APPROVAL_POLICIES = new Set(["ask", "ask-every", "allow", "unattended"]);
// What a bot may do on the computer itself (DASH-27). Left out → "all".
const BUILTIN_TOOLS = new Set(["none", "read-only", "all"]);
const WHILE_PAUSED = new Set(["queue", "drop"]);
// A trigger's "Then ask it to" note (TEAM-014).
const MAX_NOTE = 2000;
// A declared result's name (team-dashboards TD-001): a short identifier, no
// dots, so `result.<name>` can never collide with other bot events.
const RESULT_NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const MAX_RESULTS = 20;
const MAX_RESULT_TEXT = 200;

// A bot id is used as a filesystem path segment (its working directory), so it
// must be a single safe segment — no separators, no traversal.
const BOT_ID_RE = /^bot_[A-Za-z0-9_-]+$/;

let _counter = 0;

/**
 * Generate a unique bot id. Combines a timestamp, a monotonic counter, and
 * randomness so ids minted in the same millisecond don't collide.
 * @returns {string} e.g. "bot_lqf3k9_7f3a1b_0"
 */
function newBotId() {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  const seq = _counter++;
  return `bot_${ts}_${rand}_${seq}`;
}

/** @param {string} id */
function isValidBotId(id) {
  return typeof id === "string" && BOT_ID_RE.test(id);
}

/**
 * Fill a partial bot definition with schema defaults. Does not mutate the
 * input. Leaves `id`/timestamps to the caller (BotStore stamps those).
 * @param {object} def
 * @returns {object}
 */
function withDefaults(def = {}) {
  return {
    schemaVersion: SCHEMA_VERSION,
    name: "",
    instructions: "",
    // null → resolve the user's default provider at run time.
    provider: null,
    model: null,
    // A provider profile's id: its AI in place of the bot's own (DASH-369).
    aiProfile: null,
    // null → the job's default, then the model's own (thinkingLevels.js).
    thinking: null,
    answerLength: null,
    modelSelection: { mode: "recommended" },
    // null → derive the engine from the provider (tool-loop). A bot may pin a
    // specific engine id here (e.g. "claude-agent").
    engine: null,
    mcpServers: [],
    // Per-provider narrowing within each provider's declared tools:
    // { [providerName]: string[] }. No entry → every tool the provider allows.
    toolSelections: {},
    // Tools that skip the approval prompt (NOT the tools the bot may use).
    allowedTools: [],
    approvalPolicy: "ask",
    schedules: [],
    subscriptions: [],
    publishes: [],
    projects: [],
    // Its own checks (bot-checks PRD): null → its work goes straight on.
    checks: null,
    // A program it runs instead of an AI (DASH-221): { use, with }; null →
    // it runs on a model.
    step: null,
    // One plain sentence for its step on the workflow (AC37); "" → none.
    says: "",
    // A helper's named jobs, and a step that does one (botJobs.js).
    jobs: null,
    icon: null, // a helper's icon on the line ("ticket")
    doesJob: null,
    // Fixed steps around its AI work (DASH-221, botSteps.js): before it,
    // after its checks pass, and at every end of its job. null → none.
    setup: null,
    teardown: null,
    always: null,
    // What its step does once it passed or failed (TEAM-018 AC30):
    // { pass: [{ do: "message"|"lead", ways? }], fail: [] }.
    after: null,
    whilePaused: "queue",
    workspaceId: null,
    session: null,
    ...def,
  };
}

/** aiProfile, thinking and answerLength, each only when it's set. */
function answerErrors({ aiProfile, thinking, answerLength }) {
  const errors = [];
  if (aiProfile != null && (typeof aiProfile !== "string" || !aiProfile)) {
    errors.push("aiProfile must be null or a provider profile's id");
  }
  if (thinking != null && !isLevel(thinking)) {
    errors.push(
      `thinking must be one of ${Object.keys(LEVEL_NAMES).join(", ")}`,
    );
  }
  if (answerLength != null && !isAnswerLength(answerLength)) {
    errors.push(`answerLength must be one of ${ANSWER_LENGTHS.join(", ")}`);
  }
  return errors;
}

/**
 * Validate a bot definition. Returns { valid, errors } — never throws — so the
 * store and (later) the IPC layer can surface field errors.
 * @param {object} def
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateBotDefinition(def) {
  const errors = [];
  if (!def || typeof def !== "object") {
    return { valid: false, errors: ["definition must be an object"] };
  }
  if (typeof def.name !== "string" || !def.name.trim()) {
    errors.push("name is required");
  }
  // Leads and Dash team bots have built-in instructions
  // (builtinInstructions.js): the user's own may be empty.
  const builtIn = def.role === "lead" || def.system === "dash-team";
  // A bot that runs a program (DASH-221) has no instructions: no AI reads
  // them.
  const program = runsProgram(def) || isHelper(def) || isJobStep(def);
  if (
    typeof def.instructions !== "string" ||
    (!builtIn && !program && !def.instructions.trim())
  ) {
    errors.push("instructions are required");
  }
  const stepErr = stepError(def.step);
  if (stepErr) errors.push(stepErr);
  for (const e of [jobsError(def.jobs), doesJobError(def.doesJob)]) {
    if (e) errors.push(e);
  }
  if (typeof (def.says ?? "") !== "string") errors.push("says must be text");
  if (program && def.role === "lead") {
    errors.push("A team lead talks with you, so it can't run a program");
  }
  // provider may be null (use default) or a non-empty string.
  if (def.provider !== null && def.provider !== undefined) {
    if (typeof def.provider !== "string" || !def.provider) {
      errors.push("provider must be null or a non-empty string");
    }
  }
  // How it answers (DASH-369): its provider profile, or its own settings.
  errors.push(...answerErrors(def));
  // engine may be null (derive from provider) or a non-empty string (an engine
  // id). The runner surfaces an unknown id at run time.
  if (def.engine !== null && def.engine !== undefined) {
    if (typeof def.engine !== "string" || !def.engine) {
      errors.push("engine must be null or a non-empty string");
    }
  }
  if (
    def.approvalPolicy === "unattended" &&
    !(
      Array.isArray(def.projects) &&
      def.projects.some((p) => String(p || "").trim())
    )
  ) {
    errors.push(
      "an unattended bot needs at least one folder it works in: that's where it may do everything, and outside them it's refused",
    );
  }
  if (!APPROVAL_POLICIES.has(def.approvalPolicy)) {
    errors.push(
      `approvalPolicy must be one of ${[...APPROVAL_POLICIES].join(", ")}`,
    );
  }
  if (
    def.builtinTools !== undefined &&
    def.builtinTools !== null &&
    !BUILTIN_TOOLS.has(def.builtinTools)
  ) {
    errors.push(`builtinTools must be one of ${[...BUILTIN_TOOLS].join(", ")}`);
  }
  // Strict (DASH-116): true or false; left out → its team's default.
  if (
    def.strict !== undefined &&
    def.strict !== null &&
    typeof def.strict !== "boolean"
  ) {
    errors.push("strict must be true or false");
  }
  if (!WHILE_PAUSED.has(def.whilePaused)) {
    errors.push(`whilePaused must be one of ${[...WHILE_PAUSED].join(", ")}`);
  }
  for (const field of [
    "mcpServers",
    "allowedTools",
    "schedules",
    "subscriptions",
    "publishes",
  ]) {
    if (def[field] !== undefined && !Array.isArray(def[field])) {
      errors.push(`${field} must be an array`);
    }
  }
  // alwaysSkills (DASH-274): which of its skills go in its prompt every run.
  if (def.alwaysSkills !== undefined && def.alwaysSkills !== null) {
    if (
      !Array.isArray(def.alwaysSkills) ||
      def.alwaysSkills.some((n) => !isSkillName(n))
    ) {
      errors.push("alwaysSkills must be a list of skill names");
    }
  }
  // skills (DASH-268): skill names, loaded only when the bot needs one.
  // Left out → none.
  if (def.skills !== undefined && def.skills !== null) {
    if (!Array.isArray(def.skills) || def.skills.some((n) => !isSkillName(n))) {
      errors.push(
        "skills must be a list of skill names (lowercase letters, digits and hyphens)",
      );
    }
  }
  // toolSelections: { [providerName]: string[] } — per-bot tool narrowing.
  if (def.toolSelections !== undefined) {
    const ts = def.toolSelections;
    const ok =
      ts &&
      typeof ts === "object" &&
      !Array.isArray(ts) &&
      Object.values(ts).every(
        (v) => Array.isArray(v) && v.every((t) => typeof t === "string"),
      );
    if (!ok) {
      errors.push(
        "toolSelections must map provider names to arrays of tool names",
      );
    }
  }
  // Each subscription must name an eventType (PRD FR-009).
  if (Array.isArray(def.subscriptions)) {
    for (const sub of def.subscriptions) {
      if (!sub || typeof sub.eventType !== "string" || !sub.eventType.trim()) {
        errors.push("each subscription must have a non-empty eventType");
        break;
      }
      // The owner's "Then ask it to" note (TEAM-014): optional, short text.
      if (
        sub.note != null &&
        (typeof sub.note !== "string" || sub.note.length > MAX_NOTE)
      ) {
        errors.push(
          `a subscription note must be text of at most ${MAX_NOTE} characters`,
        );
        break;
      }
      // What it does when the event fires (DASH-187): hand on, run fresh,
      // pause, turn on or notify; an optional "only when".
      const actionErr = subscriptionActionError(sub);
      if (actionErr) {
        errors.push(actionErr);
        break;
      }
    }
  }
  // Declared results (TD-001): { name, label?, description? }, unique names.
  if (Array.isArray(def.publishes)) {
    const err = publishesError(def.publishes);
    if (err) errors.push(err);
  }
  // Its own settings (DASH-136): declared like a team's, values kept here.
  if (def.settings != null || def.settingValues != null) {
    if (def.settings != null && !Array.isArray(def.settings)) {
      errors.push("settings must be a list");
    } else if (
      def.settingValues != null &&
      (typeof def.settingValues !== "object" ||
        Array.isArray(def.settingValues))
    ) {
      errors.push("settingValues must be an object");
    } else {
      errors.push(...normalizeBotSettings(def).errors);
    }
  }
  // Its own checks (bot-checks PRD): { steps, onFail, maxTries, handsOn }.
  const checksErr = checksError(def.checks, def.id || null);
  if (checksErr) errors.push(checksErr);
  // Its setup, teardown and always (DASH-221).
  const stepsErr = botStepsError(def);
  if (stepsErr) errors.push(stepsErr);
  return { valid: errors.length === 0, errors };
}

function publishesError(publishes) {
  if (publishes.length > MAX_RESULTS) {
    return `a bot can declare at most ${MAX_RESULTS} results`;
  }
  const seen = new Set();
  for (const p of publishes) {
    if (!p || typeof p.name !== "string" || !RESULT_NAME_RE.test(p.name)) {
      return "each result needs a name made of letters, digits and underscores, starting with a letter (at most 40 characters)";
    }
    if (seen.has(p.name)) return `result "${p.name}" is declared twice`;
    seen.add(p.name);
    for (const field of ["label", "description"]) {
      if (
        p[field] != null &&
        (typeof p[field] !== "string" || p[field].length > MAX_RESULT_TEXT)
      ) {
        return `a result's ${field} must be text of at most ${MAX_RESULT_TEXT} characters`;
      }
    }
  }
  return null;
}

module.exports = {
  SCHEMA_VERSION,
  RESULT_NAME_RE,
  newBotId,
  isValidBotId,
  withDefaults,
  validateBotDefinition,
};
