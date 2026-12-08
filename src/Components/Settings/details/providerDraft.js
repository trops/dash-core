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
  connector: "Claude connector",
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
 * - Claude connector: none (it signs in with the Claude account).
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

/** What's edited in place: its name, type, credentials and tool limit. */
export function draftOf(name, provider) {
  return {
    name: name || "",
    type: (provider && provider.type) || "",
    credentials: { ...((provider && provider.credentials) || {}) },
    allowedTools: Array.isArray(provider && provider.allowedTools)
      ? [...provider.allowedTools]
      : null,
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
  };
}

export const isDirty = (draft, saved) =>
  Object.values(draftChanges(draft, saved)).some(Boolean);

/**
 * The read-only "How it connects" rows: [{ label, value, mono }], as they
 * apply — what it runs, its transport, env vars, endpoint, headers and
 * subprotocols.
 */
export function connectionRows(provider) {
  if (!provider) return [];
  const cls = classOfProvider(provider);
  const rows = [];
  const add = (label, value, mono = true) => {
    if (value) rows.push({ label, value, mono });
  };
  if (cls === "connector") {
    add("Through", "Claude connectors", false);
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
    if (mc.transport === "streamable_http") {
      add("Runs", "Remote hosted server", false);
      add("Transport", "Streamable HTTP", false);
      add("Endpoint", mc.url);
      add("Headers", Object.keys(mc.headerTemplate || {}).join(", "));
    } else {
      add("Runs", [mc.command, ...(mc.args || [])].filter(Boolean).join(" "));
      add("Transport", "stdio");
      add("Env vars", Object.keys(mc.envMapping || {}).join(", "));
    }
    return rows;
  }
  if (cls === "websocket") {
    const wc = provider.wsConfig || {};
    add("Transport", "WebSocket", false);
    add("Endpoint", wc.url);
    add("Headers", Object.keys(wc.headers || {}).join(", "));
    add("Subprotocols", (wc.subprotocols || []).join(", "));
    return rows;
  }
  add("Type", provider.type);
  add("Stored", "On this Mac, in the keychain", false);
  return rows;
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
