/**
 * providerDraft — the Providers detail's plain logic (DASH-298): which
 * sign-in fields a provider has, its draft (what's edited in place until
 * Save), the read-only "How it connects" rows, and its words. Pure.
 */
import {
  deriveFormFields,
  formatFieldName,
  isBuiltinMcpConfig,
  isLikelySecret,
} from "../../../utils/mcpUtils";

/** A provider's kind, as the list's groups name it. */
export const KIND_LABEL = {
  mcp: "Tools (MCP)",
  // An LLM connector (screen map 38, was "Claude connector").
  connector: "LLM connector",
  credential: "API key",
  websocket: "Live data",
};

export const classOfProvider = (provider) =>
  (provider && provider.providerClass) || "credential";

// {{field}} placeholders in a WebSocket URL or header.
const placeholders = (text) =>
  Array.from(String(text || "").matchAll(/\{\{(.+?)\}\}/g), (m) => m[1]);

/**
 * The fields its Sign-in edits, in ProviderSettingField's shape:
 * { key, displayName, secret, type?, instructions?, required? }.
 * - MCP: what its config and catalog entry ask for (deriveFormFields).
 * - Live data: the {{placeholders}} in its URL and headers, and any saved.
 * - API key: its saved credential fields.
 * - LLM connector: none (it signs in with the main LLM's account).
 */
export function signInFields(provider, credentialSchema = {}) {
  if (!provider) return [];
  const cls = classOfProvider(provider);
  if (cls === "connector") return [];
  if (cls === "mcp") {
    if (!provider.mcpConfig) return [];
    return deriveFormFields(provider.mcpConfig, credentialSchema || {});
  }
  const keys = new Set(Object.keys(provider.credentials || {}));
  if (cls === "websocket" && provider.wsConfig) {
    placeholders(provider.wsConfig.url).forEach((k) => keys.add(k));
    Object.values(provider.wsConfig.headers || {}).forEach((v) =>
      placeholders(v).forEach((k) => keys.add(k)),
    );
  }
  // An API key provider's fields are all treated as secrets: whether one
  // was marked secret isn't saved, so none shows until it's asked for.
  return Array.from(keys).map((key) => ({
    key,
    displayName: formatFieldName(key),
    secret: cls === "credential" || isLikelySecret(key),
    type: "text",
  }));
}

/**
 * What's edited in place: its name, type, credentials, tool limit, whether
 * it's its service's default account (screen map 40) and How it connects'
 * editable rows (41; null when it has none).
 */
export function draftOf(name, provider) {
  return {
    name: name || "",
    type: (provider && provider.type) || "",
    credentials: { ...((provider && provider.credentials) || {}) },
    allowedTools: Array.isArray(provider && provider.allowedTools)
      ? [...provider.allowedTools]
      : null,
    isDefault: !!(provider && provider.isDefaultForType),
    connection: connectionDraftOf(provider),
  };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const filled = (v) =>
  !(v === undefined || v === null || String(v).trim() === "");

/** The credentials with empty values dropped (an untouched field is ""). */
const compact = (creds) =>
  Object.fromEntries(Object.entries(creds || {}).filter(([, v]) => filled(v)));

/** Which parts of a draft differ from what's saved. */
export function draftChanges(draft, saved) {
  if (!draft || !saved) return {};
  return {
    name: draft.name.trim() !== saved.name,
    type: draft.type.trim() !== saved.type,
    credentials: !same(compact(draft.credentials), compact(saved.credentials)),
    allowedTools: !same(draft.allowedTools, saved.allowedTools),
    isDefault: !!draft.isDefault !== !!saved.isDefault,
    connection: !same(draft.connection || null, saved.connection || null),
  };
}

export const isDirty = (draft, saved) =>
  Object.values(draftChanges(draft, saved)).some(Boolean);

/**
 * The "How it connects" rows: [{ label, value, mono, field? }], as they
 * apply — what it runs, its transport, env vars, endpoint, headers and
 * subprotocols. A row with a `field` is edited in place by Edit… (screen
 * map 41); `editing` lists those rows even while they're empty, and
 * `connection` (a draft's) gives their values before they're saved.
 */
export function connectionRows(
  provider,
  { editing = false, connection = null } = {},
) {
  if (!provider) return [];
  const cls = classOfProvider(provider);
  const rows = [];
  const add = (label, value, mono = true, field = null) => {
    if (value || (editing && field)) {
      rows.push(field ? { label, value, mono, field } : { label, value, mono });
    }
  };
  // Its rows as edited (Edit…, not saved yet), else as saved.
  const conn = connection || connectionDraftOf(provider) || {};
  if (cls === "connector") {
    add("Through", "Claude's connectors (the main LLM)", false);
    add("Server", provider.mcpConfig && provider.mcpConfig.server);
    return rows;
  }
  if (cls === "mcp") {
    const mc = provider.mcpConfig || {};
    if (isBuiltinMcpConfig(mc)) {
      add("Runs", "Inside Dash — nothing to install", false);
      add("Transport", "Built into Dash", false);
      return rows;
    }
    // Its transport as edited: switching it shows the other kind's rows.
    const transport = conn.transport
      ? transportOf(conn.transport, mc.transport)
      : mc.transport;
    const shown = conn.transport || transportLabel(mc.transport);
    if (transport === "streamable_http") {
      // "Remote hosted server" says what it is; there's nothing to store.
      add("Runs", "Remote hosted server", false);
      add("Transport", shown, false, "transport");
      add("Endpoint", conn.endpoint, true, "endpoint");
      add("Headers", conn.headers, true, "headers");
    } else {
      add("Runs", conn.runs, true, "runs");
      add("Transport", shown, true, "transport");
      add("Env vars", conn.envVars, true, "envVars");
    }
    return rows;
  }
  if (cls === "websocket") {
    add("Transport", "WebSocket", false);
    add("Endpoint", conn.endpoint, true, "endpoint");
    add("Headers", conn.headers, true, "headers");
    add("Subprotocols", conn.subprotocols, true, "subprotocols");
    return rows;
  }
  add("Type", provider.type);
  add("Stored", "On this Mac, in the keychain", false);
  return rows;
}

const names = (text) =>
  String(text || "")
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);

/**
 * How it connects' editable rows as text (screen map 41): what a stdio
 * server runs and its env var names, a hosted server's or a socket's
 * address and header names, a socket's subprotocols. Null when nothing
 * there is editable (an API key, an LLM connector, a server built into
 * Dash).
 */
export function connectionDraftOf(provider) {
  if (!provider) return null;
  const cls = classOfProvider(provider);
  if (cls === "mcp") {
    const mc = provider.mcpConfig || {};
    if (isBuiltinMcpConfig(mc)) return null;
    // Every row of both transports, so switching Transport keeps the
    // other kind's saved values.
    return {
      transport: transportLabel(mc.transport),
      runs: [mc.command, ...(mc.args || [])].filter(Boolean).join(" "),
      envVars: Object.keys(mc.envMapping || {}).join(", "),
      endpoint: mc.url || "",
      headers: Object.keys(mc.headerTemplate || {}).join(", "),
    };
  }
  if (cls === "websocket") {
    const wc = provider.wsConfig || {};
    return {
      endpoint: wc.url || "",
      headers: Object.keys(wc.headers || {}).join(", "),
      subprotocols: (wc.subprotocols || []).join(", "),
    };
  }
  return null;
}

/** An MCP transport as How it connects shows it. */
export const transportLabel = (transport) =>
  transport === "streamable_http" ? "Streamable HTTP" : "stdio";

/**
 * A typed transport → the engine's: "stdio", or "streamable_http" for
 * anything naming HTTP ("Streamable HTTP", "http"). Anything else keeps
 * `fallback` (the saved one).
 */
export function transportOf(text, fallback = "stdio") {
  const t = String(text || "")
    .trim()
    .toLowerCase();
  if (t === "stdio") return "stdio";
  if (/http/.test(t)) return "streamable_http";
  return fallback || "stdio";
}

/** "npx -y 'a b'" → ["npx", "-y", "a b"] (quotes group words). */
export function splitCommandLine(text) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(String(text || "")))) {
    out.push(m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]);
  }
  return out;
}

// Names kept keep what they map to; a new one maps to its own
// {{placeholder}} (a sign-in field of that name) — or, for an env var,
// the credential of that name.
const remap = (was, text, fresh) =>
  Object.fromEntries(
    names(text).map((n) => [
      n,
      was && Object.prototype.hasOwnProperty.call(was, n) ? was[n] : fresh(n),
    ]),
  );

/**
 * A provider's config with How it connects' edited rows applied (screen
 * map 41): { mcpConfig } or { wsConfig }, or {} when nothing's editable.
 * Only rows that changed are applied, so a command line Dash can't
 * re-split exactly (an argument with a space) stays as saved.
 */
export function applyConnection(provider, connection) {
  const before = connectionDraftOf(provider);
  if (!before || !connection) return {};
  const changed = (k) =>
    connection[k] !== undefined && String(connection[k]) !== String(before[k]);
  const cls = classOfProvider(provider);
  if (cls === "mcp") {
    const mc = { ...(provider.mcpConfig || {}) };
    if (changed("transport")) {
      mc.transport = transportOf(connection.transport, mc.transport);
    }
    if (changed("runs")) {
      const [command = "", ...args] = splitCommandLine(connection.runs);
      mc.command = command;
      mc.args = args;
    }
    if (changed("envVars")) {
      mc.envMapping = remap(mc.envMapping, connection.envVars, (n) => n);
    }
    if (changed("endpoint")) mc.url = String(connection.endpoint).trim();
    if (changed("headers")) {
      mc.headerTemplate = remap(
        mc.headerTemplate,
        connection.headers,
        (n) => `{{${n}}}`,
      );
    }
    return { mcpConfig: mc };
  }
  const wc = { ...(provider.wsConfig || {}) };
  if (changed("endpoint")) wc.url = String(connection.endpoint).trim();
  if (changed("headers")) {
    wc.headers = remap(wc.headers, connection.headers, (n) => `{{${n}}}`);
  }
  if (changed("subprotocols")) wc.subprotocols = names(connection.subprotocols);
  return { wsConfig: wc };
}

const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * "Tools it may use": its limit in words. `known`: the tools a test found
 * (null when not tested yet).
 */
export function toolsText(allowedTools, known = null) {
  const total = Array.isArray(known) ? known.length : null;
  if (!Array.isArray(allowedTools)) {
    return total !== null
      ? `All ${plural(total, "tool")} allowed.`
      : "Every tool it has is allowed.";
  }
  if (!allowedTools.length) return "No tools allowed.";
  return total !== null
    ? `${allowedTools.length} of ${plural(total, "tool")} allowed.`
    : `${plural(allowedTools.length, "tool")} allowed.`;
}

/** A status key's badge colour. */
export const badgeState = (key) =>
  ({
    needsSetup: "warning",
    connected: "success",
    problem: "error",
  })[key] || "neutral";

/** "Triage and the Jira tickets widget wait on this." — or "". */
export function waitingText(usage) {
  const names = [
    ...((usage && usage.bots) || []).map((b) => b && b.name),
    ...((usage && usage.dashboards) || []).map((d) => d.workspaceName),
  ].filter(Boolean);
  if (!names.length) return "";
  const list =
    names.length > 2
      ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`
      : names.join(" and ");
  return `${list} ${names.length === 1 ? "waits" : "wait"} on this.`;
}
