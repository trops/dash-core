/**
 * serviceAccounts.js — which account an item on a dashboard uses for a
 * service (DASH-335, app-navigation AC-C). Pure, no imports: Dashboard
 * settings › Connections (the renderer) and BotRunner (the main process)
 * both use it.
 *
 * A service is a provider type ("github"). A dashboard keeps:
 *
 *   workspace.serviceAccounts  { [type]: providerName }  "This dashboard
 *                              uses": the account for everything on it;
 *   workspace.botAccounts      { [botId]: { [type]: providerName } }  each
 *                              team bot's own picks on this dashboard. A bot
 *                              can be on several teams (DASH-347) and a team
 *                              only adds context, so its picks are the
 *                              dashboard's, not the bot's. A bot with an
 *                              entry (even {}) is managed by Connections.
 *
 * LLM connectors (`providerClass: "connector"`, Claude's today) belong to
 * the service of their connector's name ("Gmail (Claude)" → gmail; the
 * Atlassian one → jira, or confluence when only that is used).
 */

export const CONNECTOR_CLASS = "connector";
export const CONNECTOR_PREFIX = "c:";

// A connector that covers more than one service.
const CONNECTOR_SERVICES = { atlassian: ["jira", "confluence"] };

const isObj = (v) => !!v && typeof v === "object";

export const isConnector = (p) => !!p && p.providerClass === CONNECTOR_CLASS;

/** A connector provider by its connector's name ("Gmail"). */
export function connectorLabel(name, p) {
  const server = p && p.mcpConfig && p.mcpConfig.server;
  return server ? String(server).replace(/^claude\.ai\s+/i, "") : name;
}

/** appProviders (a map by name, or an array) as [{ name, ...data }]. */
export function providerList(appProviders) {
  if (Array.isArray(appProviders))
    return appProviders.filter((p) => isObj(p) && p.name);
  if (!isObj(appProviders)) return [];
  return Object.entries(appProviders)
    .filter(([, d]) => isObj(d))
    .map(([name, d]) => ({ ...d, name }));
}

/**
 * A connector's service: its name as a type ("Google Calendar" →
 * "google-calendar"); one that covers several goes under the first of
 * `types` it covers, else its first.
 */
export function connectorService(p, types = []) {
  const key = String(connectorLabel(p && p.name, p) || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
  const alias = CONNECTOR_SERVICES[key];
  if (alias) return alias.find((t) => types.includes(t)) || alias[0];
  return key || null;
}

/** A provider's service: its type, or a connector's. */
export function serviceOf(p, types = []) {
  if (!p) return null;
  return isConnector(p) ? connectorService(p, types) : p.type || null;
}

// The general type an added MCP server is saved with: two of them can be
// entirely different things.
const GENERAL_TYPE = "custom";

/**
 * A bot uses one provider of each type (DASH-353): two GitHub accounts offer
 * the same tools, and a tool call names only the tool. The first named is
 * used; the others are left out. A provider that isn't set up, a Claude
 * connector (its tools carry its own name) and one of the general type
 * never count.
 *
 * @param {string[]} names  the bot's `mcpServers`, in order
 * @param {object[]|object} providers  the user's providers ({ name, type })
 * @returns {{ used: string[],
 *   skipped: { name: string, type: string, using: string }[] }}
 */
export function onePerType(names, providers) {
  const byName = new Map(providerList(providers).map((p) => [p.name, p]));
  const first = new Map();
  const used = [];
  const skipped = [];
  for (const name of new Set(Array.isArray(names) ? names : [])) {
    const p = byName.get(name);
    const counts =
      p &&
      p.type &&
      p.type !== GENERAL_TYPE &&
      !p.connector &&
      (p.providerClass || "mcp") === "mcp";
    if (counts && first.has(p.type)) {
      skipped.push({ name, type: p.type, using: first.get(p.type) });
      continue;
    }
    if (counts) first.set(p.type, name);
    used.push(name);
  }
  return { used, skipped };
}

/** A bot's own picks on a dashboard, or null when Connections hasn't managed it. */
export function botPicksOn(workspace, botId) {
  const all = workspace && workspace.botAccounts;
  if (!isObj(all) || botId === undefined || botId === null) return null;
  const own = all[botId];
  return isObj(own) ? own : null;
}

/** The app's default account for a service (never a connector), or null. */
export function defaultAccount(providers, type) {
  const d = providerList(providers).find(
    (p) => p.type === type && !isConnector(p) && p.isDefaultForType === true,
  );
  return d ? d.name : null;
}

/** A dashboard's saved accounts as kept: only names. */
export function cleanServiceAccounts(raw) {
  if (!isObj(raw)) return null;
  const out = Object.fromEntries(
    Object.entries(raw).filter(([k, v]) => k && typeof v === "string" && v),
  );
  return Object.keys(out).length ? out : null;
}

/** Each bot's picks as kept: { [botId]: { [type]: name } } (an empty pick list stays). */
export function cleanBotAccounts(raw) {
  if (!isObj(raw)) return null;
  const out = {};
  for (const [id, picks] of Object.entries(raw)) {
    if (!id || !isObj(picks)) continue;
    out[id] = cleanServiceAccounts(picks) || {};
  }
  return Object.keys(out).length ? out : null;
}

/**
 * The services a bot needs by its package or definition (`bot.providers`,
 * [{ type }], like a widget's providers): a bot installed from the
 * registry keeps them even before it has an account for each.
 */
export function declaredServices(bot) {
  const out = [];
  for (const p of Array.isArray(bot && bot.providers) ? bot.providers : []) {
    const t = p && typeof p.type === "string" ? p.type.trim() : "";
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

/** A package's providers plus each declared service with no account here. */
export function withDeclared(providers, bot) {
  const out = [...(providers || [])];
  for (const type of declaredServices(bot))
    if (!out.some((p) => p.type === type)) {
      const { connection } = bot.providers.find((p) => p?.type === type);
      out.push({ type, tools: null, ...(connection ? { connection } : {}) });
    }
  return out;
}
