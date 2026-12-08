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
    return { key: "ready", label: "Claude connector", missing: [] };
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
    const widgets = (bindingsFor ? bindingsFor(ws) : []).filter(
      (b) => b && b.resolvedProviderName === name,
    ).length;
    if (widgets) {
      dashboards.push({
        workspaceId: ws.id,
        workspaceName: ws.name || String(ws.id),
        widgets,
      });
    }
  }
  const usedBy = (bots || []).filter(
    (b) => b && b.role !== "lead" && (b.mcpServers || []).includes(name),
  );
  return { dashboards, bots: usedBy, count: dashboards.length + usedBy.length };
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

// Who's affected, worded for one bot, one dashboard, or several.
function affected(usage) {
  const dashboards = (usage && usage.dashboards) || [];
  const bots = (usage && usage.bots) || [];
  if (bots.length === 1 && !dashboards.length) {
    return { subject: "that bot", s: "s", them: "it" };
  }
  if (dashboards.length === 1 && !bots.length) {
    return { subject: "that dashboard's widgets", s: "", them: "them" };
  }
  return { subject: "they", s: "", them: "them" };
}

/**
 * The Delete confirm (QA 2026-10-22: it never said what uses it). Null
 * usage = not known yet (bots still loading, or no dashboards given).
 */
export function providerDeleteMessage(name, usage) {
  if (!usage) {
    return `Widgets and bots that use ${name} will need another provider picked before they work again. This can't be undone.`;
  }
  const usedBy = providerUsedByText(usage);
  if (!usedBy) return `Nothing uses ${name}. This can't be undone.`;
  const { subject, s } = affected(usage);
  const it = s ? "it" : "they";
  return `${name} is used by ${usedBy}. Once it's deleted, ${subject} need${s} another provider picked before ${it} work${s} again. This can't be undone.`;
}

/**
 * The Rename confirm: widgets and bots find a provider by its name, so a
 * rename leaves them without it. Null when nothing uses it (no confirm);
 * null usage = not known yet, so it still asks.
 */
export function providerRenameMessage(from, to, usage) {
  if (!usage) {
    return `Widgets and bots find ${from} by name, so any that use it won't find it after it's renamed to ${to} until you pick ${to} for them.`;
  }
  const usedBy = providerUsedByText(usage);
  if (!usedBy) return null;
  const { subject, s, them } = affected(usage);
  const Subject = subject[0].toUpperCase() + subject.slice(1);
  const it = s ? "it" : "they";
  return `${from} is used by ${usedBy}. ${Subject} find${s} providers by name, so after the rename to ${to} ${it} won't work until you pick ${to} for ${them}.`;
}

const GROUPS = [
  { cls: "mcp", label: "Tools (MCP)" },
  { cls: "connector", label: "Claude connectors" },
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
