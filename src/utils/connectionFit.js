/**
 * connectionFit.js — whether a connection can do what a widget needs
 * (mcp-providers PRD, 2026-12-24): the connector it was built with, and
 * every tool it calls, by exact name. What isn't known never rules a
 * connection out.
 *
 * need: { type, providerClass?, connector?, tools?, usesTools?, named? }
 * connection: { connector: { id }, toolNames, allowedTools, … }
 */
export const OWN = "own";
const OPEN_CONNECTOR = "@oomol-lab/open-connector/";

const listOf = (v) => (Array.isArray(v) ? v : null);

/** The tools it has that are turned off here. */
export function toolsOff(need, connection) {
  const on = listOf(connection && connection.allowedTools);
  return on ? (need.tools || []).filter((t) => !on.includes(t)) : [];
}

/** "yes", "off" (it has the tools, but some are turned off) or "no". */
export function fitOf(need, connection) {
  const id = connection.connector && connection.connector.id;
  const also = connection.connector && connection.connector.published;
  if (need.connector && id && ![id, also].includes(need.connector)) return "no";
  // Named by the widget: only that one will do.
  if (need.named && !id) return "no";
  const off = toolsOff(need, connection);
  const known = listOf(connection.toolNames);
  if (known) {
    const on = listOf(connection.allowedTools) || [];
    const has = (t) => known.includes(t) || on.includes(t);
    if (!(need.tools || []).every(has)) return "no";
  }
  return off.length ? "off" : "yes";
}

export const TOOL_OFF = "A tool this widget needs is turned off";

/**
 * What a connection is, whatever the user named it: its connector's ID, or
 * "Custom" and what it runs ("Official · Algolia" at an address the company
 * gave them). Null for a key on its own.
 */
export function whatItIs(connection) {
  const c = connection && connection.connector;
  if (!c || !c.id) return null;
  if (c.id !== OWN) return c.id;
  if (c.maker) return `${c.label} · ${c.maker}`;
  return c.runs ? `Custom · ${c.runs}` : "Custom";
}

/** A connection as a picker's option: what it is, under its name. */
export function connectionOption(need, connection, label = connection.name) {
  const off = fitOf(need, connection) === "off";
  const under = off ? TOOL_OFF : whatItIs(connection);
  return {
    value: connection.name,
    label,
    ...(under ? { description: under } : {}),
    ...(off ? { muted: true } : {}),
  };
}

/** The app whose connect window sets up a connector, and by which way. */
export function appFor(connector, apps, { packageOf, hostOf, needsSetup }) {
  const id = String(connector || "");
  if (!id || id === OWN) return null;
  if (id.startsWith(OPEN_CONNECTOR)) {
    const service = id.slice(OPEN_CONNECTOR.length);
    const app = apps.find((a) => a.api && a.service === service);
    return app ? { app, via: "api" } : null;
  }
  const app = apps.find((a) => {
    const c = a.mcp && a.mcp.mcpConfig;
    return c && !needsSetup(a) && [packageOf(c), hostOf(c)].includes(id);
  });
  return app ? { app, via: "mcp" } : null;
}
