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
import { buildMcpConfig } from "../../../utils/buildMcpConfig";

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

/** An app connected through its API by OpenConnector (DASH-351). */
export const isApiApp = (provider) =>
  !!provider &&
  !!provider.mcpConfig &&
  provider.mcpConfig.transport === "openconnector";

/** That app's row in the catalog: what connecting it asked for. */
export const apiEntryFor = (catalog, provider) =>
  (isApiApp(provider) &&
    (catalog || []).find(
      (e) =>
        e &&
        e.mcpConfig?.transport === "openconnector" &&
        e.mcpConfig.service === provider.mcpConfig.service,
    )) ||
  null;

/** Whether that app was connected with a key (some need none). */
export const apiAppHasKey = (provider) =>
  isApiApp(provider) &&
  provider.mcpConfig.connectionId !== `${provider.mcpConfig.service}:default`;

/** What the page calls a connection's kind, above its name. */
export const kindLabelOf = (provider) =>
  isApiApp(provider) ? "API" : KIND_LABEL[classOfProvider(provider)];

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
    if (isApiApp(provider) && !apiAppHasKey(provider)) return [];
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
 * The "How it connects" rows, read-only: [{ label, value, mono }] — what
 * it runs, its transport, env vars (each with the sign-in field it takes),
 * endpoint, sign-in, headers and subprotocols. `connection` (a draft's,
 * from Edit…, screen map 41) gives them before they're saved.
 */
export function connectionRows(provider, { connection = null } = {}) {
  if (!provider) return [];
  const cls = classOfProvider(provider);
  const rows = [];
  const add = (label, value, mono = true) => {
    if (value) rows.push({ label, value, mono });
  };
  const conn = connection || connectionDraftOf(provider) || {};
  const pairs = (list, sep) =>
    (list || [])
      .filter(([k]) => String(k || "").trim())
      .map(([k, v]) => (v ? `${k}${sep}${v}` : k))
      .join(", ");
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
    if (isApiApp(provider)) {
      add("Through", "The app's API, with OpenConnector", false);
      if (apiAppHasKey(provider) && provider.mcpConfig.connectionId)
        add("Key", "Kept on this Mac", false);
      return rows;
    }
    const transport = conn.transport
      ? transportOf(conn.transport, mc.transport)
      : mc.transport;
    if (transport === "streamable_http") {
      add("Runs", "Remote hosted server", false);
      add("Transport", transportLabel(transport), false);
      add("Endpoint", conn.endpoint);
      add("Sign-in", AUTH_LABEL[conn.auth] || "", false);
      if (conn.auth === "apiKey") add("Headers", pairs(conn.headers, ": "));
    } else {
      add("Runs", conn.runs);
      add("Transport", "stdio");
      add("Env vars", pairs(conn.env, " → "));
    }
    return rows;
  }
  if (cls === "websocket") {
    add("Transport", "WebSocket", false);
    add("Endpoint", conn.endpoint);
    add("Headers", pairs(conn.headers, ": "));
    add("Subprotocols", conn.subprotocols);
    return rows;
  }
  add("Type", provider.type);
  add("Stored", "On this Mac, in the keychain", false);
  return rows;
}

/** A remote server's sign-in, as Edit… names it (the old form's words). */
export const AUTH_LABEL = {
  none: "None",
  apiKey: "API key (headers)",
  oauth: "OAuth 2.0 (browser sign-in)",
};

const names = (text) =>
  String(text || "")
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);

/**
 * How it connects as Edit… edits it (screen map 41, every field the old
 * Edit connection form had: CustomMcpServerForm / WebSocketProviderForm).
 * - MCP: { transport ("stdio" | "Streamable HTTP"), runs (command and
 *   args), env: [[ENV_VAR, sign-in field]], endpoint, auth ("none" |
 *   "apiKey" | "oauth"), headers: [[Header, value template]], scopes,
 *   clientId, clientSecret }
 * - WebSocket: { endpoint, headers: [[Header, value]], subprotocols }
 * Null when nothing there is editable (an API key, an LLM connector, a
 * server built into Dash).
 */
export function connectionDraftOf(provider) {
  if (!provider) return null;
  const cls = classOfProvider(provider);
  if (cls === "mcp") {
    const mc = provider.mcpConfig || {};
    if (isBuiltinMcpConfig(mc) || isApiApp(provider)) return null;
    const headers = Object.entries(mc.headerTemplate || {});
    const oauth = mc.oauth || {};
    return {
      transport: transportLabel(mc.transport),
      runs: [mc.command, ...(mc.args || [])].filter(Boolean).join(" "),
      env: Object.entries(mc.envMapping || {}),
      endpoint: mc.url || "",
      auth:
        mc.auth === "oauth" || mc.oauth
          ? "oauth"
          : headers.length
            ? "apiKey"
            : "none",
      headers,
      scopes: oauth.scopes || "",
      clientId: oauth.clientId || "",
      clientSecret: oauth.clientSecret || "",
    };
  }
  if (cls === "websocket") {
    const wc = provider.wsConfig || {};
    return {
      endpoint: wc.url || "",
      headers: Object.entries(wc.headers || {}),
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

/**
 * A provider's config with Edit…'s connection applied (screen map 41):
 * { mcpConfig } or { wsConfig }, or {} when nothing's editable or nothing
 * changed. It saves what the old Edit connection form saved: an MCP
 * server through that form's buildMcpConfig (fields it doesn't show are
 * kept; switching away from OAuth clears it), a socket as the WebSocket
 * form builds { url, headers, subprotocols }. A command line that wasn't
 * changed stays exactly as saved (an argument with a space).
 */
export function applyConnection(provider, connection) {
  const before = connectionDraftOf(provider);
  if (!before || !connection) return {};
  const now = { ...before, ...connection };
  if (same(now, before)) return {};
  const cls = classOfProvider(provider);
  if (cls === "mcp") {
    const mc = provider.mcpConfig || {};
    const transport = transportOf(now.transport, mc.transport);
    const runsChanged = String(now.runs) !== String(before.runs);
    const [command = "", ...args] = runsChanged
      ? splitCommandLine(now.runs)
      : [mc.command || "", ...(mc.args || [])];
    const built = buildMcpConfig(
      transport,
      {
        command,
        args: args.join(" "),
        envMappingRows: (now.env || []).map(([envVar, credField]) => ({
          envVar: String(envVar || ""),
          credField: String(credField || ""),
        })),
        url: String(now.endpoint || ""),
        headerRows: (now.headers || []).map(([headerName, headerValue]) => ({
          headerName: String(headerName || ""),
          headerValue: String(headerValue || ""),
        })),
        authType: now.auth || "none",
        oauthScopes: String(now.scopes || ""),
        oauthClientId: String(now.clientId || ""),
        oauthClientSecret: String(now.clientSecret || ""),
      },
      mc,
    );
    // The form splits its args on spaces; Dash keeps quoted words whole.
    if (built.transport === "stdio") built.args = args;
    return { mcpConfig: built };
  }
  const headers = {};
  for (const [k, v] of now.headers || []) {
    if (String(k || "").trim()) headers[String(k).trim()] = v;
  }
  const sub = names(now.subprotocols);
  return {
    wsConfig: {
      url: String(now.endpoint || "").trim(),
      headers: Object.keys(headers).length ? headers : null,
      subprotocols: sub.length ? sub : null,
    },
  };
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
