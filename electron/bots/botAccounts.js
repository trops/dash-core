/**
 * botAccounts.js — which account a bot's run uses for each service
 * (DASH-335, app-navigation AC-C6). Pure.
 *
 * A bot's `mcpServers` name the providers it uses; each provider's type is
 * a service ("github"). A run is for one team (DASH-347: a bot can be on
 * several), and that team's dashboard keeps its accounts
 * (src/utils/serviceAccounts.js). On a run, each provider resolves, like a
 * widget's (useMcpProvider):
 *
 *   1. the bot's own pick on that dashboard (`botAccounts[bot.id][type]`,
 *      set in Dashboard settings › Connections; an LLM connector too),
 *   2. the dashboard's account (`serviceAccounts[type]`, "This dashboard
 *      uses"),
 *   3. the app default for the type — only for a bot Connections manages
 *      there (it has an entry); an older bot keeps the provider it names,
 *      which was its own choice,
 *   4. else the provider it names.
 *
 * So a bot added to a team later uses the dashboard's account with nothing
 * to save. A service its package declared (`bot.providers`) with no account
 * named gets one the same way once there is one. An LLM connector a bot names is kept unless Connections manages
 * the bot there (then it is the bot's pick, or the dashboard's). The tools
 * the bot picked for the provider move with it, and so do its fixed steps.
 */
"use strict";

const { LISTS, toolOf } = require("./botSteps");
const { briefPromptFor } = require("../../src/utils/dashboardBrief");
const {
  providerList,
  isConnector,
  serviceOf,
  defaultAccount,
  declaredServices,
} = require("../../src/utils/serviceAccounts");

/**
 * The bot with each provider resolved to the account its run uses.
 * Returns the bot itself when nothing changes.
 *
 * @param {object} bot  the bot as it runs for its team (bot.workspaceId)
 * @param {{ serviceAccounts?: object, botAccounts?: object,
 *           providers?: object[]|object }} ctx  that team's dashboard
 */
function withAccounts(bot, ctx = {}) {
  const names = bot && Array.isArray(bot.mcpServers) ? bot.mcpServers : [];
  const needs = declaredServices(bot);
  if (!names.length && !needs.length) return bot;
  const list = providerList(ctx.providers);
  if (!list.length) return bot;
  const byName = new Map(list.map((p) => [p.name, p]));
  const dashboard = (ctx && ctx.serviceAccounts) || {};
  const all = (ctx && ctx.botAccounts) || {};
  const own =
    bot.id !== undefined && all[bot.id] && typeof all[bot.id] === "object"
      ? all[bot.id]
      : null;
  const managed = !!own;
  const picks = own || {};
  const types = [...Object.keys(dashboard), ...Object.keys(picks)];
  // An account that's still there and is one of this service's.
  const fits = (n, type) =>
    typeof n === "string" &&
    !!n &&
    byName.has(n) &&
    serviceOf(byName.get(n), types) === type;

  const toolSelections = { ...(bot.toolSelections || {}) };
  let changed = false;
  const renamed = new Map();
  const out = [];
  for (const name of names) {
    const p = byName.get(name);
    let next = name;
    const type = serviceOf(p, types);
    // A connector the bot names is its own choice unless Connections
    // manages it here.
    if (p && type && (managed || !isConnector(p))) {
      const def = defaultAccount(list, type);
      if (fits(picks[type], type)) next = picks[type];
      else if (fits(dashboard[type], type)) next = dashboard[type];
      else if (managed && fits(def, type)) next = def;
    }
    if (next !== name) {
      changed = true;
      renamed.set(name, next);
      if (name in toolSelections && !(next in toolSelections))
        toolSelections[next] = toolSelections[name];
      if (name in toolSelections) delete toolSelections[name];
    }
    if (!out.includes(next)) out.push(next);
  }
  // A service its package declared with no account named (DASH-335): the
  // run gets its pick here, the dashboard's account, or the app default.
  for (const type of needs) {
    if (out.some((n) => serviceOf(byName.get(n), types) === type)) continue;
    const next = [
      picks[type],
      dashboard[type],
      defaultAccount(list, type),
    ].find((n) => fits(n, type));
    if (next) {
      out.push(next);
      changed = true;
    }
  }
  if (!changed) return bot;
  return {
    ...bot,
    ...stepsRenamed(bot, renamed),
    mcpServers: out,
    toolSelections,
  };
}

/** Its fixed steps' tools, on the account each connection became. */
function stepsRenamed(bot, renamed) {
  const out = {};
  for (const which of LISTS) {
    if (!Array.isArray(bot[which])) continue;
    out[which] = bot[which].map((s) => {
      const t = s && toolOf(s.tool);
      const next = t && renamed.get(t.provider);
      return next ? { ...s, tool: `${next} › ${t.tool}` } : s;
    });
  }
  return out;
}

/**
 * `(bot) → bot` with its accounts resolved, from the runner's
 * `accountsFor(workspaceId) → { serviceAccounts, providers }`. Without it,
 * or when they can't be read, the bot runs as named.
 */
function accountsResolver(accountsFor) {
  return (bot) => {
    if (typeof accountsFor !== "function" || !bot) return bot;
    try {
      return withAccounts(bot, accountsFor(bot.workspaceId) || {});
    } catch (_e) {
      return bot;
    }
  };
}

/** `(bot) → its dashboard's brief for its prompt (DASH-316)`, or null. */
function briefResolver(briefFor) {
  return (bot) => {
    if (typeof briefFor !== "function" || !bot || bot.workspaceId == null)
      return null;
    try {
      return briefFor(bot.workspaceId) || null;
    } catch (_e) {
      return null;
    }
  };
}

/**
 * What BotRunner reads from a bot's dashboard (botController): its brief
 * (DASH-316) and its accounts per service, its bots' own picks and the
 * providers (DASH-335).
 * @param {{ _loadWorkspace: Function, _providerList: Function }} ctl
 */
function runnerWorkspaceDeps(ctl) {
  const load = (ws) =>
    ws === null || ws === undefined || ws === ""
      ? null
      : ctl._loadWorkspace(ws);
  return {
    briefFor: (ws) => briefPromptFor(load(ws)),
    accountsFor: (ws) => {
      const w = load(ws) || {};
      return {
        serviceAccounts: w.serviceAccounts || {},
        botAccounts: w.botAccounts || {},
        providers: ctl._providerList(),
      };
    },
  };
}

module.exports = {
  withAccounts,
  accountsResolver,
  briefResolver,
  runnerWorkspaceDeps,
};
