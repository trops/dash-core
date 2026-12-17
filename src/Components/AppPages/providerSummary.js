/**
 * providerSummary — the Providers page's view of a provider (app-navigation
 * PRD NAV-007): its class, whether it still needs setup (a credential its
 * config uses is empty), its status, and which dashboards and bots use it.
 * Pure.
 */
import { deriveFormFields, formatFieldName } from "../../utils/mcpUtils";
import { isSignInIssue, withoutProvidersPageTip } from "../Issues/issueText";

export function classOf(provider) {
  return (provider && provider.providerClass) || "credential";
}

const isEmpty = (v) => v === undefined || v === null || String(v).trim() === "";

/**
 * What still has to be filled in, as display names.
 * - MCP: every field the server config uses (env mapping / {{placeholders}})
 *   plus catalog fields marked required — when empty.
 * - Credentials: nothing saved at all.
 * - WebSocket: no URL.
 */
export function missingFields(
  provider,
  credentialSchema = {},
  credentialOptions = null,
) {
  if (!provider) return [];
  const cls = classOf(provider);
  // A Claude connector has nothing to fill in: its sign-in is the user's
  // Claude account.
  if (cls === "connector") return [];
  if (cls === "websocket") {
    return provider.wsConfig && provider.wsConfig.url ? [] : ["URL"];
  }
  const creds = provider.credentials || {};
  if (cls === "mcp") {
    if (!provider.mcpConfig) return [];
    // Fields the config itself references are needed; schema-only fields
    // only when the catalog marks them required.
    const used = new Set(
      deriveFormFields(provider.mcpConfig, {}).map((f) => f.key),
    );
    const fields = deriveFormFields(provider.mcpConfig, credentialSchema || {});
    const nameOf = (key) => {
      const f = fields.find((x) => x.key === key);
      return (f && f.displayName) || formatFieldName(key);
    };
    // "One of these" credentials (catalog `credentialOptions`, e.g. Slack:
    // bot token OR user token OR browser token + cookie): their fields are
    // satisfied when any one option is fully filled in.
    const options = (
      Array.isArray(credentialOptions) ? credentialOptions : []
    ).filter((o) => Array.isArray(o) && o.length);
    const inOptions = new Set(options.flat());
    // Catalog fields the server works without (e.g. Algolia's API key on an
    // endpoint that doesn't ask for one) aren't missing when empty. The
    // catalog's `required: false` can't be used for this: it's set on fields
    // servers do need (GitHub's token).
    const worksWithout = (key) =>
      !!(
        credentialSchema &&
        credentialSchema[key] &&
        credentialSchema[key].worksWithout
      );
    const missing = fields
      .filter(
        (f) =>
          !inOptions.has(f.key) &&
          !worksWithout(f.key) &&
          (used.has(f.key) || f.required) &&
          isEmpty(creds[f.key]),
      )
      .map((f) => f.displayName || formatFieldName(f.key));
    if (
      options.length &&
      !options.some((o) => o.every((key) => !isEmpty(creds[key])))
    ) {
      const choices = options.map((o) => o.map(nameOf).join(" + "));
      const listed =
        choices.length > 1
          ? `${choices.slice(0, -1).join(", ")}, or ${choices[choices.length - 1]}`
          : choices[0];
      missing.unshift(`One of: ${listed}`);
    }
    return missing;
  }
  return Object.values(creds).some((v) => !isEmpty(v)) ? [] : ["Credentials"];
}

/**
 * A provider's health from its open issue (issues PRD): "Couldn't start"
 * or "Sign-in expired", the error line, and what to do — or null. Sign-in
 * comes from the issue's cause, never from guessing at the error text.
 * The error's "Check its settings on the Providers page." is dropped: this
 * is shown on that page.
 */
export function providerHealth(issue) {
  if (!issue || issue.status === "resolved") return null;
  const signIn = isSignInIssue(issue);
  return {
    key: "problem",
    label: signIn ? "Sign-in expired" : "Couldn't start",
    detail: withoutProvidersPageTip(
      issue.message || (issue.call && issue.call.error) || "",
    ),
    action: signIn ? "Sign in" : "Reconnect",
    signIn,
    issue,
  };
}

/**
 * @returns {{ key: "needsSetup"|"connected"|"ready"|"problem", label, missing }}
 */
export function providerStatus(
  provider,
  {
    running = false,
    credentialSchema,
    credentialOptions = null,
    signIn = false,
    // A Claude connector: its status in the user's Claude account
    // ("connected", "needs-auth", …), or null when not read yet.
    connectorStatus = null,
    // Its open issue (issues PRD): it couldn't start, or its sign-in expired.
    issue = null,
  } = {},
) {
  if (classOf(provider) === "connector") {
    if (connectorStatus === "connected") {
      return { key: "connected", label: "Connected", missing: [] };
    }
    const label = {
      "needs-auth": "Sign in on claude.ai",
      failed: "Couldn't connect",
      disabled: "Turned off in Claude Code",
      // Listed before, not in the account now.
      absent: "Not in your Claude account",
    }[connectorStatus];
    if (label)
      return { key: "needsSetup", label, missing: [], connector: true };
    return { key: "ready", label: "LLM connector", missing: [] };
  }
  const missing = missingFields(provider, credentialSchema, credentialOptions);
  // From a loaded profile (dash-profiles): a program waits for the user's
  // OK before it first runs; one with no key yet says which it needs.
  if (provider && provider.needsRunApproval) {
    return {
      key: "needsSetup",
      label:
        provider.mcpConfig &&
        !provider.mcpConfig.command &&
        provider.mcpConfig.url
          ? "Needs your OK to connect"
          : "Needs your OK to run",
      missing,
      runApproval: true,
    };
  }
  if (provider && provider.needsSetup && !provider.signedIn) {
    return {
      key: "needsSetup",
      label:
        signIn || provider.needsSignIn
          ? "Sign in on this Mac"
          : "Needs your key",
      missing,
      fromProfile: provider.fromProfile || null,
    };
  }
  if (missing.length)
    return { key: "needsSetup", label: "Needs setup", missing };
  const health = providerHealth(issue);
  if (health) return { ...health, missing };
  const cls = classOf(provider);
  if (cls === "mcp") {
    return running
      ? { key: "connected", label: "Connected", missing }
      : { key: "ready", label: "Starts when used", missing };
  }
  return {
    key: "ready",
    label: cls === "websocket" ? "Ready" : "Saved",
    missing,
  };
}

/**
 * Dashboards whose widgets resolve to this provider (with how many widgets),
 * and the bots granted it (leads use team tools, not providers).
 * @param bindingsFor  (workspace) => [{ resolvedProviderName }]
 */
export function providerUsage(
  name,
  { workspaces = [], bots = [], bindingsFor },
) {
  const dashboards = [];
  for (const ws of workspaces || []) {
    const all = (bindingsFor ? bindingsFor(ws) : []).filter(Boolean);
    const mine = all.filter((b) => b.resolvedProviderName === name);
    const widgets = mine.length;
    if (widgets) {
      // Its widgets of the same service: when every one uses this
      // provider, it's the dashboard's account (Used by, screen map 39).
      const types = new Set(mine.map((b) => b.providerType));
      dashboards.push({
        workspaceId: ws.id,
        workspaceName: ws.name || String(ws.id),
        widgets,
        ofType: all.filter((b) => types.has(b.providerType)).length,
      });
    }
  }
  const usedBy = (bots || []).filter(
    (b) => b && b.role !== "lead" && (b.mcpServers || []).includes(name),
  );
  return { dashboards, bots: usedBy, count: dashboards.length + usedBy.length };
}

const a = (word) => (/^[aeiou]/i.test(String(word || "")) ? "an" : "a");

/**
 * A provider's service as the user knows it: its catalog entry's name
 * ("GitHub"), else its type ("algolia"). An LLM connector's is its
 * connector's ("Gmail").
 */
export function providerServiceName(provider, catalogEntry = null) {
  if (!provider) return "";
  if (provider.providerClass === "connector") {
    const server = provider.mcpConfig && provider.mcpConfig.server;
    return server ? String(server).replace(/^claude\.ai\s+/i, "") : "";
  }
  if (catalogEntry && catalogEntry.name) return catalogEntry.name;
  if (provider.providerClass === "websocket") return "WebSocket";
  return provider.type || "";
}

/** "Use for every dashboard that hasn't picked a GitHub account" (40). */
export const defaultAccountLabel = (service) =>
  `Use for every dashboard that hasn't picked ${a(service)} ${service} account`;

/**
 * Used by's rows (screen map 39, following Dashboard settings' Connections):
 * - a dashboard it's the account of (every widget of its service there
 *   uses it): "Its GitHub account · 1 widget, 3 bots" — that dashboard's
 *   bots that use it are counted in its row;
 * - a dashboard where only some widgets picked it: "2 widgets picked it";
 * - the default account (`isDefault`): a dashboard whose bots use it and
 *   whose widgets haven't picked another is its account too: "Its GitHub
 *   account · 1 bot" (the dashboard hasn't picked one, so it's the
 *   default);
 * - any other bot: "Picked on Code Factory", or "Not on a dashboard" (on
 *   the default: "Not on a dashboard · uses the default").
 * → [{ key, kind: "Dashboard" | "Bot", name, meta, workspaceId?, botId? }]
 */
export function providerUsedByRows(
  usage,
  { service = "", workspaces = [], isDefault = false } = {},
) {
  if (!usage) return [];
  const dashboards = usage.dashboards || [];
  const bots = (usage.bots || []).filter(Boolean);
  const wsName = (id) => {
    const ws = (workspaces || []).find((w) => String(w.id) === String(id));
    return ws ? ws.name || String(ws.id) : null;
  };
  const accountOf = new Set();
  const rows = dashboards.map((d) => {
    const its = d.ofType === undefined || d.widgets >= d.ofType;
    if (!its) {
      return {
        key: `d-${d.workspaceId}`,
        kind: "Dashboard",
        name: d.workspaceName,
        meta: `${plural(d.widgets, "widget")} picked it`,
        workspaceId: d.workspaceId,
      };
    }
    accountOf.add(String(d.workspaceId));
    const following = bots.filter(
      (b) =>
        b.workspaceId != null &&
        String(b.workspaceId) === String(d.workspaceId),
    ).length;
    const who = [
      plural(d.widgets, "widget"),
      following ? plural(following, "bot") : null,
    ]
      .filter(Boolean)
      .join(", ");
    return {
      key: `d-${d.workspaceId}`,
      kind: "Dashboard",
      name: d.workspaceName,
      meta: `Its ${service ? `${service} ` : ""}account · ${who}`,
      workspaceId: d.workspaceId,
    };
  });
  // The default account: a dashboard with no widget row whose bots use it.
  if (isDefault) {
    const seen = new Set(dashboards.map((d) => String(d.workspaceId)));
    for (const b of bots) {
      const id = b.workspaceId != null ? String(b.workspaceId) : null;
      if (!id || seen.has(id) || !wsName(id)) continue;
      seen.add(id);
      accountOf.add(id);
      const n = bots.filter(
        (x) => x.workspaceId != null && String(x.workspaceId) === id,
      ).length;
      rows.push({
        key: `d-${id}`,
        kind: "Dashboard",
        name: wsName(id),
        meta: `Its ${service ? `${service} ` : ""}account · ${plural(n, "bot")}`,
        workspaceId: b.workspaceId,
      });
    }
  }
  for (const b of bots) {
    if (b.workspaceId != null && accountOf.has(String(b.workspaceId))) continue;
    const on = b.workspaceId != null ? wsName(b.workspaceId) : null;
    rows.push({
      key: `b-${b.id}`,
      kind: "Bot",
      name: b.name,
      meta: on
        ? `Picked on ${on}`
        : isDefault
          ? "Not on a dashboard · uses the default"
          : "Not on a dashboard",
      workspaceId: b.workspaceId != null ? b.workspaceId : null,
      botId: b.id,
    });
  }
  return rows;
}

const MAX_NAMES = 3;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const nameList = (names) =>
  names.length > MAX_NAMES
    ? `${names.slice(0, MAX_NAMES).join(", ")} and ${names.length - MAX_NAMES} more`
    : names.join(", ");

/**
 * A list row's short "used by": what uses it by name — "used by Shopping
 * List", "used by Shopping List and 1 more" — or "" when unused.
 */
export function providerUsedByShort(usage) {
  const names = [
    ...((usage && usage.dashboards) || []).map((d) => d.workspaceName),
    ...((usage && usage.bots) || []).map((b) => b && b.name),
  ].filter(Boolean);
  if (!names.length) return "";
  const more = names.length - 1;
  return more ? `used by ${names[0]} and ${more} more` : `used by ${names[0]}`;
}

/** "1 dashboard (Sales) and 2 bots (Digest, Loose)", or "" when unused. */
export function providerUsedByText(usage) {
  const parts = [];
  const dashboards = (usage && usage.dashboards) || [];
  const bots = (usage && usage.bots) || [];
  if (dashboards.length) {
    parts.push(
      `${plural(dashboards.length, "dashboard")} (${nameList(
        dashboards.map((d) => d.workspaceName),
      )})`,
    );
  }
  if (bots.length) {
    parts.push(
      `${plural(bots.length, "bot")} (${nameList(bots.map((b) => b.name))})`,
    );
  }
  return parts.join(" and ");
}

/**
 * What uses it, named as Used by lists it: "Code Factory and Probe",
 * "Code Factory, Probe and 1 more" — or "" when nothing does.
 */
export function providerUsedByNames(usage) {
  const names = providerUsedByRows(usage).map((r) => r.name);
  return names.length > 2
    ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`
    : names.join(" and ");
}

/**
 * The Delete (or an LLM connector's Remove from Dash) confirm, in the
 * board's words (DASH-342). Null usage = not known yet (bots still
 * loading, or no dashboards given).
 */
export function providerDeleteMessage(name, usage, { connector = false } = {}) {
  const end = connector
    ? " It stays in your Claude account."
    : " This can't be undone.";
  if (!usage) {
    return `Widgets and bots that use ${name} will need another provider picked before they work again.${end}`;
  }
  const usedBy = providerUsedByNames(usage);
  if (!usedBy) return `Nothing uses ${name}.${end}`;
  return `${name} is used by ${usedBy}. Once it's ${
    connector ? "removed" : "deleted"
  }, they need another provider picked before they work again.${end}`;
}

/**
 * The Rename confirm, in the board's words (DASH-342): widgets and bots
 * find a provider by name, so a rename leaves them without it. Null when
 * nothing uses it (no confirm); null usage = not known yet, so it asks.
 */
export function providerRenameMessage(from, to, usage) {
  if (!usage) {
    return `Widgets and bots find ${from} by name, so any that use it won't find it after it's renamed to ${to} until you pick ${to} for them.`;
  }
  const usedBy = providerUsedByNames(usage);
  if (!usedBy) return null;
  return `${from} is used by ${usedBy}. They find providers by name, so after the rename to ${to} they won't work until you pick ${to} for them.`;
}

const GROUPS = [
  { cls: "mcp", label: "Tools (MCP)" },
  { cls: "connector", label: "LLM connectors" },
  { cls: "credential", label: "API keys" },
  { cls: "websocket", label: "Live data" },
];

/**
 * Providers grouped by class, A-Z, after the class chip, search (name or
 * type) and the Needs setup chip.
 * @param statusOf  (name) => status key
 */
export function groupProviders(
  providers,
  {
    cls = "all",
    query = "",
    needsSetupOnly = false,
    // The list's filter (DASH-298): "all" | "needs" (Needs setup, or it
    // couldn't start) | "connected" (set up: connected or ready).
    show = "all",
    statusOf,
  } = {},
) {
  const shows = (name) => {
    if (show === "all" || !statusOf) return true;
    const key = statusOf(name);
    return show === "needs"
      ? key === "needsSetup" || key === "problem"
      : key === "connected" || key === "ready";
  };
  const q = query.trim().toLowerCase();
  const entries = Object.entries(providers || {})
    .map(([name, provider]) => ({ name, provider, cls: classOf(provider) }))
    .filter(
      (e) =>
        (cls === "all" || e.cls === cls) &&
        (!q ||
          e.name.toLowerCase().includes(q) ||
          (e.provider.type || "").toLowerCase().includes(q)) &&
        (!needsSetupOnly || (statusOf && statusOf(e.name) === "needsSetup")) &&
        shows(e.name),
    )
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  return GROUPS.map((g) => ({
    ...g,
    items: entries.filter((e) => e.cls === g.cls),
  })).filter((g) => g.items.length);
}

/**
 * A list row's short status (DASH-298, the mockup): "Needs key", "Sign in",
 * "Connected", "Starts when used"… and its tone: "warning" | "success" |
 * "error" | "muted".
 */
export function providerShort(status) {
  if (!status) return { text: "", tone: "muted" };
  if (status.key === "problem") return { text: status.label, tone: "error" };
  if (status.key === "needsSetup") {
    const text = status.runApproval
      ? "Needs OK"
      : /sign in/i.test(status.label)
        ? "Sign in"
        : status.label === "Needs your key" ||
            (status.missing || []).some((m) => /key|token/i.test(m))
          ? "Needs key"
          : "Needs setup";
    return { text, tone: "warning" };
  }
  if (status.key === "connected")
    return { text: status.label, tone: "success" };
  // A saved key or address is ready; a server that starts when used isn't
  // running yet.
  return {
    text: status.label,
    tone:
      status.label === "Saved" || status.label === "Ready"
        ? "success"
        : "muted",
  };
}
