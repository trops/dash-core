/**
 * eventCatalog.js
 *
 * The events a bot can subscribe to, built for the bot form's picker so users
 * pick events instead of typing them (Bot Factory PRD US-011 AC9).
 *
 * Widget events come from each dashboard's widgets and the events their
 * `.dash.js` declares — the same source as Dashboard Config → Listeners
 * (`getEmitters`). A subscription keeps the exact runtime `eventType`
 * (`Component[itemId].event`, what the matcher compares) plus a structured
 * `source` so a bot template can later export it portably (ref + event, no
 * local ids) and re-resolve it on install.
 *
 * Pure: no React, no IPC.
 */
import {
  getEmitters,
  formatEventString,
} from "../../../utils/listenerResolution";

import { isOnTeam } from "../../Bots/teamUtils";
/**
 * @param {Array<object>} workspaces  dashboards (each with id, name, layout/pages)
 * @param {(component: string) => object|null} getWidgetConfig
 * @returns {Array<{ workspaceId: string, name: string,
 *   widgets: Array<{ ref: string, instanceId: string, label: string, events: string[] }> }>}
 *   dashboards with at least one event-emitting widget
 */
export function buildWidgetEventCatalog(workspaces, getWidgetConfig) {
  if (!Array.isArray(workspaces)) return [];
  const out = [];
  for (const ws of workspaces) {
    if (!ws || ws.id === undefined || ws.id === null) continue;
    const widgets = getEmitters(ws, getWidgetConfig)
      .filter((e) => e.itemId != null && e.events.length)
      .map((e) => ({
        ref: e.component,
        instanceId: String(e.itemId),
        label: e.label || e.component,
        events: e.events,
      }));
    if (!widgets.length) continue;
    out.push({
      workspaceId: String(ws.id),
      name: ws.name || `Dashboard ${ws.id}`,
      widgets,
    });
  }
  // Dashboards can share a name (e.g. copies of "Kitchen Sink"); number the
  // duplicates so each picker entry is distinguishable.
  const totals = {};
  for (const w of out) totals[w.name] = (totals[w.name] || 0) + 1;
  const seen = {};
  for (const w of out) {
    if (totals[w.name] > 1) {
      seen[w.name] = (seen[w.name] || 0) + 1;
      w.name = `${w.name} (${seen[w.name]})`;
    }
  }
  return out;
}

/** A subscription to one widget event, picked from the catalog. */
export function widgetSubscription(workspace, widget, event) {
  return {
    eventType: formatEventString(widget.ref, widget.instanceId, event),
    source: {
      kind: "widget",
      ref: widget.ref,
      instanceId: widget.instanceId,
      event,
      workspaceId: workspace.workspaceId,
    },
    label: `${workspace.name} › ${widget.label} › ${event}`,
  };
}

/**
 * How to show a saved subscription: its label from the live catalog, and
 * whether its widget/event is gone (`missing`). Subscriptions saved before
 * the picker (bare eventType) get a friendly label when they still resolve;
 * otherwise they show as typed.
 */
export function describeSubscription(sub, catalog, botCatalog = []) {
  const eventType = sub && sub.eventType;
  // Bot subscriptions resolve against the bot catalog; `kind` lets the form
  // say "bot missing" instead of "widget missing".
  if (sub && sub.source && sub.source.kind === "bot") {
    for (const b of botCatalog || []) {
      for (const ev of b.events) {
        const s = botSubscription(b, ev);
        if (s.eventType === eventType) {
          return { label: s.label, missing: false, kind: "bot" };
        }
      }
    }
    return { label: sub.label || eventType, missing: true, kind: "bot" };
  }
  for (const ws of catalog || []) {
    for (const w of ws.widgets) {
      for (const ev of w.events) {
        if (formatEventString(w.ref, w.instanceId, ev) === eventType) {
          return {
            label: widgetSubscription(ws, w, ev).label,
            missing: false,
          };
        }
      }
    }
  }
  if (sub && sub.source) {
    return { label: sub.label || eventType, missing: true };
  }
  return { label: eventType || "", missing: false };
}

/**
 * Events other bots publish (bot:<ref>[<botId>].<event>, PRD US-010), for the
 * "Another bot" side of the picker. Derived from each bot's settings — never
 * hand-declared: Completed, Failed, one `result.<name>` per result the bot
 * declares (team-dashboards TD-001), and one `tool.<providerType>.<tool>` per
 * tool the bot may use (the provider's tools, narrowed by the bot's
 * selection). Providers with no known type or tool list are skipped.
 *
 * @param {Array<object>} bots
 * @param {Array<{name, type, tools}>} toolSources  bots.listToolSources()
 * @param {string} [excludeBotId]  the bot being edited — can't trigger itself
 */
// A declared result name — mirrors electron/bots/botSchema.js RESULT_NAME_RE.
const RESULT_NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;

export function buildBotEventCatalog(bots, toolSources, excludeBotId = null) {
  if (!Array.isArray(bots)) return [];
  const sources = Array.isArray(toolSources) ? toolSources : [];
  const out = [];
  for (const bot of bots) {
    if (!bot || !bot.id || !bot.ref || bot.id === excludeBotId) continue;
    // A team lead's answers never go on the event bus (botController._run),
    // so it has no events to offer.
    if (bot.role === "lead") continue;
    const events = [
      { event: "completed", label: "Completed" },
      { event: "failed", label: "Failed" },
    ];
    for (const p of bot.publishes || []) {
      if (!p || !RESULT_NAME_RE.test(p.name || "")) continue;
      events.push({ event: `result.${p.name}`, label: p.label || p.name });
    }
    for (const provider of bot.mcpServers || []) {
      const src = sources.find((s) => s && s.name === provider);
      if (!src || !src.type || !Array.isArray(src.tools)) continue;
      const sel = bot.toolSelections && bot.toolSelections[provider];
      const tools = Array.isArray(sel)
        ? src.tools.filter((t) => sel.includes(t))
        : src.tools;
      for (const tool of tools) {
        events.push({
          event: `tool.${src.type}.${tool}`,
          label: `${provider} › ${tool}`,
        });
      }
    }
    out.push({ botId: bot.id, ref: bot.ref, name: bot.name || bot.id, events });
  }
  return out;
}

/** A subscription to one bot event, picked from the bot catalog. */
export function botSubscription(botEntry, ev) {
  return {
    eventType: `bot:${botEntry.ref}[${botEntry.botId}].${ev.event}`,
    source: {
      kind: "bot",
      ref: botEntry.ref,
      instanceId: botEntry.botId,
      event: ev.event,
    },
    label: `${botEntry.name} › ${ev.label}`,
  };
}

function botEventLabel(ev) {
  // A result is a list the bot reports to its dashboard — never a message
  // it sends anywhere, so the label avoids "sends".
  if (ev.event.startsWith("result.")) return `${ev.label} (result)`;
  if (!ev.event.startsWith("tool.")) return ev.label;
  // Tool events are labelled "<provider> › <tool>" in the catalog.
  const [provider, tool] = String(ev.label).split(" › ");
  return tool ? `uses ${tool} (${provider})` : ev.label;
}

/**
 * Everything that can trigger a bot, flattened for one "Runs when…" picker
 * (bot-teams TEAM-012): `{ value, label, group, subscription }`, value = the
 * subscription's eventType.
 *
 * A team bot only runs on its own dashboard's events, so it's offered that
 * dashboard's widgets ("Widgets on <dashboard>") and its teammates ("Bots on
 * this team"). An unassigned bot is offered every dashboard's widgets and
 * every bot ("Bots", labelled with their dashboard). The bot itself and
 * triggers it already has are left out; two copies of one widget are
 * numbered.
 *
 * @param {{ team: string|null, workspaces: object[], getWidgetConfig: Function,
 *           bots: object[], toolSources: object[], botId?: string,
 *           existing?: string[] }} input
 */
export function buildTriggerOptions({
  team = null,
  workspaces = [],
  getWidgetConfig = null,
  bots = [],
  toolSources = [],
  botId = null,
  existing = [],
}) {
  const teamKey =
    team === null || team === undefined || team === "" ? null : String(team);
  const taken = new Set(existing || []);
  const out = [];

  // Widgets.
  const wsList = (Array.isArray(workspaces) ? workspaces : []).filter(
    (ws) => ws && (teamKey === null || String(ws.id) === teamKey),
  );
  for (const ws of buildWidgetEventCatalog(wsList, getWidgetConfig)) {
    const group = `Widgets on ${ws.name}`;
    const seen = {};
    for (const widget of ws.widgets) {
      seen[widget.label] = (seen[widget.label] || 0) + 1;
      const name =
        seen[widget.label] > 1
          ? `${widget.label} (${seen[widget.label]})`
          : widget.label;
      for (const event of widget.events) {
        const subscription = widgetSubscription(ws, widget, event);
        if (taken.has(subscription.eventType)) continue;
        out.push({
          value: subscription.eventType,
          label: `${name} › ${event}`,
          group,
          subscription,
        });
      }
    }
  }

  // Bots.
  const nameOfWs = new Map(
    (Array.isArray(workspaces) ? workspaces : [])
      .filter(Boolean)
      .map((ws) => [String(ws.id), ws.name || `Dashboard ${ws.id}`]),
  );
  const candidates = (Array.isArray(bots) ? bots : []).filter(
    (b) =>
      b &&
      (teamKey === null ||
        (b.workspaceId !== null &&
          b.workspaceId !== undefined &&
          isOnTeam(b, teamKey))),
  );
  const wsOf = new Map(candidates.map((b) => [b.id, b.workspaceId]));
  for (const entry of buildBotEventCatalog(candidates, toolSources, botId)) {
    const where =
      teamKey === null &&
      wsOf.get(entry.botId) !== null &&
      wsOf.get(entry.botId) !== undefined
        ? ` (${nameOfWs.get(String(wsOf.get(entry.botId))) || "another dashboard"})`
        : "";
    for (const ev of entry.events) {
      const subscription = botSubscription(entry, ev);
      if (taken.has(subscription.eventType)) continue;
      out.push({
        value: subscription.eventType,
        label: `${entry.name}${where} › ${botEventLabel(ev)}`,
        group: teamKey === null ? "Bots" : "Bots on this team",
        subscription,
      });
    }
  }
  return out;
}

/**
 * A bot's events grouped for Listeners: how its runs go (Completed, Failed),
 * the results it reports (team-dashboards TD-001), and the tools it uses.
 * Empty groups are left out.
 * @param {string[]} events  bare event names (completed, result.x, tool.y.z)
 */
export function groupBotEvents(events) {
  const groups = [
    { key: "run", title: "When it runs", events: [] },
    { key: "results", title: "Its results", events: [] },
    { key: "tools", title: "Tools it uses", events: [] },
  ];
  for (const ev of Array.isArray(events) ? events : []) {
    const key = ev.startsWith("result.")
      ? "results"
      : ev.startsWith("tool.")
        ? "tools"
        : "run";
    groups.find((g) => g.key === key).events.push(ev);
  }
  return groups.filter((g) => g.events.length);
}

/**
 * A dashboard's bots as Dashboard Config › Listeners sources (bot-teams
 * TEAM-012), shaped like getEmitters() entries: component `bot:<ref>`,
 * itemId = bot id, so a wired handler stores `bot:<ref>[<botId>].<event>` —
 * exactly what bots publish on the bus.
 *
 * @param {object[]} bots
 * @param {object[]} toolSources  bots.listToolSources()
 * @param {string|number} workspaceId
 */
export function getBotEmitters(bots, toolSources, workspaceId) {
  if (workspaceId === null || workspaceId === undefined || workspaceId === "") {
    return [];
  }
  const team = (Array.isArray(bots) ? bots : []).filter(
    (b) =>
      b &&
      b.workspaceId !== null &&
      b.workspaceId !== undefined &&
      isOnTeam(b, workspaceId),
  );
  return buildBotEventCatalog(team, toolSources).map((entry) => ({
    key: `bot:${entry.ref}|${entry.botId}`,
    component: `bot:${entry.ref}`,
    itemId: entry.botId,
    label: `${entry.name} (bot)`,
    name: entry.name,
    events: entry.events.map((e) => e.event),
    // event → "Completed" / "Failed" / "uses <tool> (<provider>)"
    eventLabels: Object.fromEntries(
      entry.events.map((e) => [e.event, botEventLabel(e)]),
    ),
  }));
}

/**
 * The dashboard's lead(s), named like getBotEmitters' entries. A lead's
 * answers never go on the event bus, so it isn't a source to pick, but it
 * is there: Wiring must not call it removed, and a Bot results widget shows
 * its last answer (it reads it from the lead's runs, not the event).
 */
export function getLeadSources(bots, workspaceId) {
  return (Array.isArray(bots) ? bots : [])
    .filter(
      (b) =>
        b &&
        b.role === "lead" &&
        b.workspaceId !== null &&
        b.workspaceId !== undefined &&
        isOnTeam(b, workspaceId),
    )
    .map((b) => ({
      component: `bot:${b.ref}`,
      itemId: b.id,
      label: `${b.name} (bot)`,
      events: [],
      lead: true,
    }));
}
