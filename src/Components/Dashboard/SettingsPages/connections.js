/**
 * connections.js — Dashboard settings › Connections (DASH-335; screen map
 * marks 33–37; app-navigation AC-C). Pure: what the page lists and what
 * its Save changes, so it's tested on its own.
 *
 * A service is a provider type ("github"). On one dashboard:
 *
 *   - the dashboard's account for it (`workspace.serviceAccounts[type]`,
 *     "Default for this dashboard"), else the app's default for the type;
 *   - each widget that needs it, with its own pick (layout item, then
 *     `workspace.selectedProviders`) or none ("Dashboard default");
 *   - each of the team's bots that uses it (a provider of that type in its
 *     `mcpServers`), with its own pick on this dashboard
 *     (`workspace.botAccounts[botId][type]`; a bot can be on several teams,
 *     DASH-347, so its picks are the dashboard's) or none ("Same as
 *     dashboard"). An older bot Connections hasn't managed yet picked the
 *     account it names, unless that's the dashboard's. Save writes every
 *     listed bot's picks to the dashboard; its runs resolve them
 *     (electron/bots/botAccounts.js), so tools, git and gh use them.
 *
 * LLM connectors (`providerClass: "connector"`, Claude's today) are listed
 * for bots only, under the service they belong to ("Gmail (Claude)"). An
 * API key loads none: a bot that runs on one can't pick them, and a bot set
 * to one says Won't run.
 */
import { prettyServer } from "../../Settings/details/botDetailOptions";
import { botsOnTeam } from "../../Bots/teamUtils";
import { connectionOption, whatItIs } from "../../../utils/connectionFit";
import { canUseProvider } from "../../../utils/providerUtils";
import { sharedConnection } from "../../../utils/providerResolution";
import {
  CONNECTOR_PREFIX,
  botPicksOn,
  connectorLabel,
  connectorService,
  declaredServices,
  isConnector,
  providerList,
} from "../../../utils/serviceAccounts";

export { CONNECTOR_PREFIX, connectorService, providerList };

// The LLM the connectors come from (mcp-providers Phase 7: Claude's).
const LLM_NAME = "Claude";

/** The bot runs on an API key (or another AI provider): no LLM connectors. */
export function runsOnKey(bot, ai) {
  if (!bot) return false;
  const own = bot.provider && bot.provider !== "default" ? bot.provider : null;
  const backend = ai && ai.backend === "api" ? "anthropic" : "claude-code";
  return (own || backend) !== "claude-code";
}

// Leads and Dash team bots aren't listed (teamChecklist's teamTools).
const listedBot = (b) => !!b && b.role !== "lead" && b.system !== "dash-team";

/** The services a bot uses: [{ type, name, value }] (value "c:<name>" for a connector). */
function botServices(bot, byName, types) {
  const out = [];
  for (const name of Array.isArray(bot.mcpServers) ? bot.mcpServers : []) {
    const p = byName[name];
    if (!p) continue;
    const type = isConnector(p) ? connectorService(p, types) : p.type;
    if (!type || out.some((s) => s.type === type)) continue;
    out.push({
      type,
      name,
      value: isConnector(p) ? `${CONNECTOR_PREFIX}${name}` : name,
    });
  }
  // A service its package says it needs with no account named yet: it
  // follows the dashboard's account, and is Required while there's none.
  for (const type of declaredServices(bot)) {
    if (!out.some((s) => s.type === type))
      out.push({ type, name: null, value: "" });
  }
  return out;
}

/**
 * A bot's saved own pick for a service on this dashboard. One Connections
 * manages here (an entry in `workspace.botAccounts`) has it there; an
 * older bot picked the account it names unless that's the dashboard's.
 */
function ownPickOf(bot, workspace, type, s, saved, byName) {
  const picks = botPicksOn(workspace, bot.id);
  if (picks) {
    const name = picks[type];
    const p = name ? byName[name] : null;
    if (!p) return "";
    return isConnector(p) ? `${CONNECTOR_PREFIX}${name}` : name;
  }
  return s.value === saved ? "" : s.value;
}

/** What a bot came with to set up a service Dash doesn't list. */
const setupFor = (rows, type) =>
  rows
    .flatMap((r) => r.bot.providers || [])
    .find((p) => p && p.type === type && p.setup)?.setup || null;

/** The dashboard's saved account for a type: its own, else the app default. */
export function savedDashboardAccount(workspace, type, providers) {
  const own = workspace && workspace.serviceAccounts?.[type];
  const accounts = providers.filter((p) => !isConnector(p) && p.type === type);
  if (own && accounts.some((p) => p.name === own)) return own;
  const def = accounts.find((p) => p.isDefaultForType);
  return def ? def.name : "";
}

/**
 * Every service the dashboard's widgets and bots use, by name.
 *
 * @param {object} args
 * @param {object} args.workspace
 * @param {Array} args.bindings  getAllProviderBindings rows, staged picks
 *   applied (`ownProviderName` is the widget's own pick or null)
 * @param {object[]} args.bots  every bot (the team is picked here)
 * @param {object|Array} args.appProviders
 * @param {object} [args.ai]  Settings › AI (aiResolved): the main LLM
 * @param {object} [args.accounts]  staged { [type]: name }
 * @param {object} [args.botPicks]  staged { [botId]: { [type]: value } }
 * @returns {Array<{ type, label, providerClass, accounts, connectors,
 *   dashboard, saved, widgets, bots, missing }>}
 */
export function buildConnections({
  workspace,
  bindings = [],
  bots = [],
  appProviders,
  ai = null,
  accounts = {},
  botPicks = {},
}) {
  const providers = providerList(appProviders);
  const byName = Object.fromEntries(providers.map((p) => [p.name, p]));
  const exists = (name) => !!byName[name];
  const types = [];
  const add = (t) => {
    if (t && !types.includes(t)) types.push(t);
  };
  for (const b of bindings) add(b.service || b.providerType);
  // Every bot on this dashboard's team, its first or another (DASH-347).
  const team = workspace
    ? botsOnTeam(bots || [], workspace.id).filter(listedBot)
    : [];
  const botTypes = team.map((b) => ({
    bot: b,
    services: botServices(b, byName, [...types]),
  }));
  for (const { services } of botTypes) services.forEach((s) => add(s.type));

  const list = types.map((type) => {
    const list = providers.filter((p) => !isConnector(p) && p.type === type);
    const connectors = providers
      .filter((p) => isConnector(p) && connectorService(p, types) === type)
      .map((p) => ({
        name: p.name,
        value: `${CONNECTOR_PREFIX}${p.name}`,
        label: `${connectorLabel(p.name, p)} (${LLM_NAME})`,
      }));
    const saved = savedDashboardAccount(workspace, type, providers);
    const dashboard =
      accounts[type] !== undefined ? accounts[type] || "" : saved;
    const rows = bindings.filter((b) => (b.service || b.providerType) === type);
    const widgets = rows.map((b) => {
      const value = b.ownProviderName || "";
      // A widget is offered only connections it can work with.
      const need = {
        type,
        providerClass: b.providerClass,
        ...b.need,
        required: b.required,
      };
      const shared =
        sharedConnection({
          providerType: b.providerType,
          need,
          dashboard,
          appProviders,
        }) || "";
      const resolved = value ? (exists(value) ? value : "") : shared;
      const usable = (name) =>
        !byName[name] || canUseProvider(need, byName[name]);
      return {
        ...b,
        need,
        value,
        shared,
        cantUse: !!value && !usable(value),
        options: providers
          .filter((p) => !isConnector(p) && usable(p.name))
          .map((p) => connectionOption(need, p, accountLabel(p))),
        resolved,
        needs: !!b.required && (!resolved || !usable(resolved)),
      };
    });
    const botRows = [];
    for (const { bot, services } of botTypes) {
      const s = services.find((x) => x.type === type);
      if (!s) continue;
      const savedOwn = ownPickOf(bot, workspace, type, s, saved, byName);
      const picked = botPicks[bot.id] && botPicks[bot.id][type];
      const value = picked !== undefined ? picked : savedOwn;
      const resolved = value || dashboard;
      const onKey = runsOnKey(bot, ai);
      const wontRun = String(resolved).startsWith(CONNECTOR_PREFIX) && onKey;
      botRows.push({
        bot,
        id: bot.id,
        name: bot.name || bot.id,
        current: s.name,
        currentValue: s.value,
        savedOwn,
        value,
        resolved,
        onKey,
        wontRun,
        needs: !resolved,
      });
    }
    const providerClass =
      (rows.find((r) => r.providerClass) || {}).providerClass ||
      (list.find((p) => p.providerClass) || {}).providerClass ||
      "mcp";
    return {
      type,
      label: prettyServer(type),
      providerClass,
      // It came with a bot here: how its maker's connection is set up.
      setup: setupFor(botRows, type),
      accounts: list.map((p) => ({
        name: p.name,
        isDefaultForType: !!p.isDefaultForType,
        is: whatItIs(p),
      })),
      connectors,
      saved,
      dashboard,
      widgets,
      bots: botRows,
      missing:
        widgets.some((w) => w.needs) ||
        botRows.some((b) => b.needs || b.wontRun),
    };
  });
  // By name, as the board lists them (GitHub, Jira, Slack).
  return list.sort((x, y) => x.label.localeCompare(y.label));
}

const accountLabel = (a) =>
  a.isDefaultForType ? `${a.name} (default)` : a.name;

/** The account options: "trops (default)" for the app default. */
export function accountOptions(svc) {
  return svc.accounts.map((a) => ({
    value: a.name,
    label: accountLabel(a),
    ...(a.is ? { description: a.is } : {}),
  }));
}

/** A widget's picker: Dashboard default, then the accounts it can use. */
export function widgetOptions(svc, row) {
  return [
    row.shared === undefined || row.shared === svc.dashboard
      ? sameAsDashboard(svc)
      : { value: "", label: row.shared || "Choose a connection" },
    ...(row.options || accountOptions(svc)),
    ...(row.cantUse
      ? [
          {
            value: row.value,
            label: row.value,
            description: "Doesn't work with this widget",
          },
        ]
      : []),
  ];
}

/**
 * "Dashboard default (trops)"; "(none)" when the dashboard hasn't picked one
 * of the accounts there are; "No account yet" when there are none to pick.
 */
export function sameAsDashboard(svc) {
  return {
    value: "",
    label: svc.dashboard
      ? `Dashboard default (${svc.dashboard})`
      : svc.accounts.length
        ? "Dashboard default (none)"
        : "No account yet",
  };
}

/**
 * A bot's picker: Dashboard default, the accounts, then its LLM's
 * connectors under "LLM connectors" (muted, with the reason, on a key).
 */
export function botOptions(svc, row) {
  return [
    sameAsDashboard(svc),
    ...accountOptions(svc),
    ...svc.connectors.map((c) => ({
      value: c.value,
      label: c.label,
      group: "LLM connectors",
      description: row.onKey
        ? `${row.name} runs on an API key, which has no connectors`
        : `From your ${LLM_NAME} account`,
      muted: row.onKey,
    })),
  ];
}

/** A picked option a bot can take (not a muted connector). */
export function canPick(svc, row, value) {
  const opt = botOptions(svc, row).find((o) => o.value === value);
  return !!opt && !opt.muted;
}

/** Staged dashboard accounts that differ from what's saved. */
export function accountChanges(services, accounts = {}) {
  const out = {};
  for (const s of services) {
    if (accounts[s.type] === undefined) continue;
    if ((accounts[s.type] || "") !== s.saved) out[s.type] = accounts[s.type];
  }
  return out;
}

/** Staged bot picks that differ from what's saved: [{ id, type }]. */
export function botPickChanges(services, botPicks = {}) {
  const out = [];
  for (const s of services) {
    for (const r of s.bots) {
      const picked = botPicks[r.id] && botPicks[r.id][s.type];
      if (picked !== undefined && picked !== r.savedOwn)
        out.push({ id: r.id, type: s.type });
    }
  }
  return out;
}

/**
 * What Save writes for the team's bots (DASH-335): every listed bot's own
 * picks on this dashboard, { [botId]: { [type]: providerName } } (a bot on
 * "Dashboard default" has none for the service, and its run follows the
 * dashboard, electron/bots/botAccounts.js). Saved with the dashboard
 * (`workspace.botAccounts`), so a bot on several teams keeps each team's.
 */
export function botAccountsToSave(services) {
  const out = {};
  for (const s of services) {
    for (const r of s.bots) {
      const picks = out[r.id] || (out[r.id] = {});
      if (!r.value) continue;
      picks[s.type] = String(r.value).startsWith(CONNECTOR_PREFIX)
        ? r.value.slice(CONNECTOR_PREFIX.length)
        : r.value;
    }
  }
  return out;
}
