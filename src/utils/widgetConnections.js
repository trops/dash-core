/**
 * widgetConnections.js — a widget's `connections` (mcp-providers PRD,
 * 2026-12-26): the exact connections it was built with, by connector ID.
 *
 *   connections: [{ id: "slack-mcp-server", required: true }]
 *
 * Read into the `providers` form the rest of Dash uses. Pure; the renderer
 * and the main process both use it.
 */
const OWN_PREFIX = "own/";
const OPEN_CONNECTOR = "@oomol-lab/open-connector/";
const BUILT_IN = "@trops/dash-core/";

// Packages whose name doesn't give the service Dash saves them under.
const SERVICES = {
  "@gongrzhe/server-gmail-autoauth-mcp": "gmail",
  "gongio-mcp": "gong",
};

/** The service a connection is for ("slack-mcp-server" → "slack"). */
export function serviceOfConnection(connectionId) {
  const id = String(connectionId || "")
    .trim()
    .toLowerCase();
  if (SERVICES[id]) return SERVICES[id];
  for (const prefix of [OWN_PREFIX, OPEN_CONNECTOR, BUILT_IN]) {
    if (id.startsWith(prefix)) return id.slice(prefix.length);
  }
  const name = id.split("/").pop();
  // A company's hosted server: mcp.linear.app → linear.
  if (!id.includes("/") && /^[\w-]+(\.[\w-]+)+$/.test(name)) {
    return name.split(".").slice(-2)[0];
  }
  const words = name.split("-").filter((w) => !["mcp", "server"].includes(w));
  return words.join("-") || name;
}

/** The `providers` entry for one named connection, or null. */
export function namedNeed(entry) {
  const given = typeof entry === "string" ? { id: entry } : entry;
  const id = given && typeof given.id === "string" ? given.id.trim() : "";
  if (!id) return null;
  const service = serviceOfConnection(id);
  return {
    type: service,
    service,
    providerClass: "mcp",
    named: id,
    connector: id.startsWith(OWN_PREFIX) ? "own" : id.toLowerCase(),
    required: given.required !== false,
    ...(given.name ? { slot: String(given.name).trim() } : {}),
    ...(given.description ? { description: given.description } : {}),
  };
}

/** What a kept-by-ID entry is, from its key; null for a plain service. */
export function partsOfKey(key) {
  const at = String(key || "").indexOf("#");
  if (at < 1) return null;
  const named = key.slice(0, at);
  return {
    service: serviceOfConnection(named),
    named,
    slot: key.slice(at + 1) || null,
  };
}

/** A `type` as words: one of several of a service as "slack · Work". */
export function connectionName(type) {
  const p = partsOfKey(type);
  return p ? `${p.service} · ${p.slot || p.named}` : type;
}

/** The entry a widget's code means: useConnection(id) or (id, "Work"). */
export const needFor = (providers, id, slot = null) => {
  const mine = (Array.isArray(providers) ? providers : []).filter(
    (p) => p && p.named === id,
  );
  return (slot ? mine.find((p) => p.slot === slot) : mine[0]) || null;
};

/**
 * A config's `providers`, its `connections` among them. A connection takes
 * the place of a `providers` entry for the same service.
 *
 * Several of one service (two accounts, or two different connections) can't
 * share its name, so each is kept by its ID and name. The same connection
 * more than once is the user's to set each time (`ask`): a default would
 * give them all the same account.
 */
export function declaredProviders(config) {
  const older = Array.isArray(config && config.providers)
    ? config.providers
    : [];
  const list = Array.isArray(config && config.connections)
    ? config.connections
    : [];
  const named = [];
  for (const entry of list) {
    const need = namedNeed(entry);
    if (!need) continue;
    const same = named.filter((n) => n.named === need.named);
    // No name on a second one: "2", "3", …
    if (same.length && !need.slot) need.slot = String(same.length + 1);
    if (!same.some((n) => n.slot === need.slot)) named.push(need);
  }
  if (!named.length) return older;
  // Read already (a config is modelled more than once): what's since known
  // about each stays.
  if (named.every((n) => needFor(older, n.named, n.slot))) return older;
  const count = (key, n) => named.filter((x) => x[key] === n[key]).length;
  const services = named.map((n) => n.service);
  return [
    ...older.filter((p) => !(p && services.includes(p.type))),
    ...named.map((n) =>
      count("service", n) < 2
        ? n
        : {
            ...n,
            type: `${n.named}#${n.slot || ""}`,
            ...(count("named", n) > 1 ? { ask: true } : {}),
          },
    ),
  ];
}
