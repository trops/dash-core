/**
 * checkBot.js — the one check every bot save runs before anything is
 * written (consolidation Phase 1d; botController.save):
 *
 *   - its shape (validateBotDefinition, as the store checks it);
 *   - each schedule is a valid cron (a bad one used to be saved, then fail
 *     to schedule);
 *   - each connection it uses is one the user has (one that exists but isn't
 *     running is fine — it starts when the bot runs);
 *   - its AI is there, and can do what the bot needs (providerFits);
 *   - no check that calls a provider's tools names a Claude connector
 *     (DASH-202): only a bot's AI run can reach one;
 *   - what starts it: a widget event names a widget on that dashboard (and
 *     one that sends that event, when the caller can tell — botController
 *     can't read a widget's events synchronously, so that's checked where
 *     triggers are made: plan builds and the trigger picker); a bot trigger
 *     names a bot that exists.
 *
 * Only what's new or changed is held to it: editing a bot that already has
 * a dead trigger or a removed connection warns instead, so it can still be
 * fixed. A check the caller can't make (no context) is skipped, not failed.
 *
 * @param {object} def  the whole bot as it would be saved
 * @param {{
 *   existing?: object|null,
 *   connections?: string[]|null,
 *   aiFit?: (bot: object) => { ok, message, note? },
 *   cronValid?: (expr: string) => boolean,
 *   widgetOnDashboard?: (workspaceId, widgetId, component) => boolean|null,
 *   widgetSends?: (component) => string[]|null,
 *   botExists?: (id) => boolean,
 *   connectors?: string[]|null,
 * }} ctx
 * @returns {{ errors: string[], warnings: string[] }}
 */
const { validateBotDefinition, withDefaults } = require("./botSchema");
const {
  connectorCheckErrors,
  connectorStepErrors,
} = require("../checks/providerReach");

const list = (v) => (Array.isArray(v) ? v : []);

function checkBot(def, ctx = {}) {
  const errors = [];
  const warnings = [];
  const existing = ctx.existing || null;

  // As the store checks it: with the defaults filled in.
  const shape = validateBotDefinition(
    def && typeof def === "object" ? withDefaults(def) : def,
  );
  if (!shape.valid) errors.push(...shape.errors);
  if (!def || typeof def !== "object") return { errors, warnings };

  // A problem with something it already had only warns.
  const report = (isNew, message) => (isNew ? errors : warnings).push(message);

  if (typeof ctx.cronValid === "function") {
    for (const s of list(def.schedules)) {
      if (!s || typeof s.cron !== "string" || !s.cron.trim()) continue;
      if (!ctx.cronValid(s.cron)) {
        errors.push(
          `"${s.cron}" isn't a valid schedule — use a cron expression like "0 8 * * *" (every day at 8:00).`,
        );
      }
    }
  }

  if (Array.isArray(ctx.connections)) {
    const have = new Set(ctx.connections.map((n) => String(n)));
    const had = new Set(list(existing && existing.mcpServers).map(String));
    for (const name of list(def.mcpServers)) {
      if (!have.has(String(name))) {
        report(
          !had.has(String(name)),
          `It uses the connection "${name}", which you don't have — add it in Settings › Connections, or take it off the bot.`,
        );
      }
    }
  }

  // The tools it picks must be ones its provider has (as the provider runs
  // now): a made-up or misspelled name only fails when the bot runs.
  if (typeof ctx.toolsOf === "function") {
    const sel =
      def.toolSelections && typeof def.toolSelections === "object"
        ? def.toolSelections
        : {};
    const hadSel = (existing && existing.toolSelections) || {};
    for (const [server, picked] of Object.entries(sel)) {
      const have = ctx.toolsOf(server);
      if (!Array.isArray(have) || !have.length) continue; // not known now
      const had = new Set(list(hadSel[server]).map(String));
      for (const tool of list(picked)) {
        if (have.includes(String(tool))) continue;
        report(
          !had.has(String(tool)),
          `It uses the tool "${tool}" on ${server}, which ${server} doesn't have. Its tools: ${have.slice(0, 12).join(", ")}${have.length > 12 ? ", …" : ""}.`,
        );
      }
    }
  }

  // A check that calls a provider's tools can't reach a Claude connector
  // (DASH-202): only a bot's AI run can. Refused, so it's fixed before it
  // runs (a bot that already has one can only be saved without it).
  if (Array.isArray(ctx.connectors)) {
    errors.push(
      ...connectorCheckErrors(def.checks, ctx.connectors, ctx.connections),
      // Its setup, teardown and always too (DASH-244).
      ...connectorStepErrors(def, ctx.connectors, ctx.connections),
    );
  }

  if (typeof ctx.aiFit === "function") {
    const now = ctx.aiFit(def);
    const was = (!now.ok || now.note) && existing ? ctx.aiFit(existing) : {};
    if (!now.ok) report(now.message !== was.message, now.message);
    else if (now.note && now.note !== was.note) warnings.push(now.note);
  }

  const hadTrigger = new Set(
    list(existing && existing.subscriptions).map((s) => s && s.eventType),
  );
  for (const sub of list(def.subscriptions)) {
    const src = (sub && sub.source) || {};
    const isNew = !hadTrigger.has(sub && sub.eventType);
    const label = (sub && sub.label) || (sub && sub.eventType) || "a trigger";
    if (src.kind === "widget") {
      if (typeof ctx.widgetOnDashboard === "function") {
        const on = ctx.widgetOnDashboard(
          src.workspaceId,
          src.instanceId,
          src.ref,
        );
        if (on === false) {
          report(
            isNew,
            `It starts on ${label}, but that widget isn't on that dashboard.`,
          );
          continue;
        }
      }
      if (typeof ctx.widgetSends === "function" && src.event) {
        const sends = ctx.widgetSends(src.ref);
        if (Array.isArray(sends) && !sends.includes(src.event)) {
          report(
            isNew,
            `It starts on ${label}, but that widget doesn't send "${src.event}".`,
          );
        }
      }
    } else if (src.kind === "bot" && typeof ctx.botExists === "function") {
      if (src.instanceId && !ctx.botExists(src.instanceId)) {
        report(
          isNew,
          `It starts on ${label}, from a bot that isn't there any more.`,
        );
      }
    }
  }

  return { errors, warnings };
}

module.exports = { checkBot };
