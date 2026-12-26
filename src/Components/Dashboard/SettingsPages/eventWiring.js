import { isBotSource } from "../../../utils/listenerResolution";
import { RESERVED_WIDGET_EVENTS } from "../../../utils/widgetEventNames";
import { humanizeName } from "../widgetPanelText";

/**
 * Dashboard settings › Listeners by event (DASH-289): the events widgets
 * and bots send, each with its sender, and for the one picked, the widgets
 * that listen to it. Same data as before (getEmitters / getReceivers /
 * getCurrentWiring / getOrphanedListeners, wiring entries
 * `{ receiverComponent, receiverItemId, handlerName, sourceComponent,
 * sourceItemId, eventName }`), turned around. Pure, so it's tested on its
 * own.
 */

export const eventKeyOf = (component, itemId, eventName) =>
  `${component}|${itemId}|${eventName}`;
const sourceKeyOf = (w) =>
  eventKeyOf(w.sourceComponent, w.sourceItemId, w.eventName);
const listenerKeyOf = (component, itemId, handlerName) =>
  `${component}|${itemId}|${handlerName}`;

/** The same listener binding (receiver + handler + source + event). */
export function sameWiringEntry(a, b) {
  if (!a || !b) return false;
  return (
    String(a.receiverItemId) === String(b.receiverItemId) &&
    a.handlerName === b.handlerName &&
    a.sourceComponent === b.sourceComponent &&
    String(a.sourceItemId) === String(b.sourceItemId) &&
    a.eventName === b.eventName
  );
}

/** A sender that's gone, named from what the wiring kept of it. */
export function removedSenderName(component) {
  const c = String(component || "");
  if (isBotSource(c)) {
    const ref = humanizeName(c.slice(4).split("/").pop()) || "a bot";
    return `${ref.charAt(0).toUpperCase() + ref.slice(1)} (bot)`;
  }
  const name = humanizeName(c.split(".").pop()) || "a widget";
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const SENDER_GONE = [
  "source-missing",
  "bot-missing",
  "source-component-mismatch",
];

/**
 * Every event on the dashboard: one row per sender and event. Events that
 * were wired come first, then the ones widgets and bots declare, then the
 * events every widget sends (read complete…). The order follows what was
 * saved, not what's staged, so ticking a box doesn't move rows.
 *
 * A wired event whose sender was removed (or no longer sends it) is listed
 * too, with `removed` set to why.
 *
 * @param {Array} emitters  getEmitters() + the dashboard's bots
 * @param {Array} wiring    the wiring after staged changes
 * @param {Array} persisted the saved wiring
 * @param {Array} orphans   getOrphanedListeners()
 * @returns {Array<{ key, component, itemId, eventName, sender, removed,
 *   reserved, count, staleListeners }>}
 */
export function listEvents({
  emitters = [],
  wiring = [],
  persisted = [],
  orphans = [],
}) {
  const savedCount = new Map();
  for (const w of persisted) {
    const k = sourceKeyOf(w);
    savedCount.set(k, (savedCount.get(k) || 0) + 1);
  }
  const count = new Map();
  for (const w of wiring) {
    const k = sourceKeyOf(w);
    count.set(k, (count.get(k) || 0) + 1);
  }
  const why = new Map();
  // Listeners still wired to a handler their widget dropped, per event: the
  // event keeps its sender, but its row needs a look too.
  const stale = new Map();
  for (const o of orphans) {
    const k = sourceKeyOf(o);
    if (o.reason === "handler-not-declared") {
      if (wiring.some((w) => sameWiringEntry(w, o))) {
        stale.set(k, (stale.get(k) || 0) + 1);
      }
      continue;
    }
    why.set(k, o.reason);
  }

  const rows = [];
  const seen = new Set();
  const push = (row) => {
    if (seen.has(row.key)) return;
    seen.add(row.key);
    rows.push(row);
  };
  for (const e of emitters) {
    for (const eventName of e.events || []) {
      const key = eventKeyOf(e.component, e.itemId, eventName);
      push({
        key,
        component: e.component,
        itemId: e.itemId,
        eventName,
        sender: e.label,
        label: (e.eventLabels || {})[eventName] || null,
        removed: why.get(key) || null,
        reserved:
          !isBotSource(e.component) &&
          RESERVED_WIDGET_EVENTS.includes(eventName),
      });
    }
  }
  // Wired to something the dashboard no longer has (or bots still loading).
  for (const w of [...persisted, ...wiring]) {
    const key = sourceKeyOf(w);
    if (seen.has(key)) continue;
    const reason = why.get(key) || null;
    const emitter = emitters.find(
      (e) =>
        e.component === w.sourceComponent &&
        String(e.itemId) === String(w.sourceItemId),
    );
    push({
      key,
      component: w.sourceComponent,
      itemId: w.sourceItemId,
      eventName: w.eventName,
      sender:
        emitter && !SENDER_GONE.includes(reason)
          ? emitter.label
          : removedSenderName(w.sourceComponent),
      removed: reason,
      reserved: false,
    });
  }
  const rank = (r) => (savedCount.get(r.key) ? 0 : r.reserved ? 2 : 1);
  return rows
    .map((r, i) => ({
      ...r,
      count: count.get(r.key) || 0,
      staleListeners: stale.get(r.key) || 0,
      i,
    }))
    .sort((a, b) => rank(a) - rank(b) || a.i - b.i)
    .map(({ i, ...r }) => r);
}

/** "Open tickets was removed, so nothing sends this." */
export function removedText(event) {
  if (!event || !event.removed) return null;
  if (event.removed === "lead-silent")
    return `${event.sender} is the lead. It answers you in its panel and doesn't send results to this widget. Pick another bot's event.`;
  if (event.removed === "event-not-emitted")
    return `${event.sender} no longer sends this.`;
  if (event.removed === "source-component-mismatch")
    return `${event.sender} was replaced, so nothing sends this.`;
  return `${event.sender} was removed, so nothing sends this.`;
}

/**
 * The widgets that can listen to `event`: one row per widget and handler
 * (not the sender itself), wired ones first (as saved), with the wiring
 * entry when it's wired. A saved listener whose widget or handler is gone
 * stays listed, ticked, with `stale` set, so it can be unwired (named from
 * `emitters` when the widget is still there).
 *
 * @returns {Array<{ key, receiverComponent, receiverItemId, label,
 *   handlerName, entry, stale }>}
 */
export function listenersFor(
  event,
  { receivers = [], wiring = [], persisted = [], emitters = [] } = {},
) {
  if (!event) return [];
  const forEvent = (list) => list.filter((w) => sourceKeyOf(w) === event.key);
  const wired = forEvent(wiring);
  const saved = new Set(
    forEvent(persisted).map((w) =>
      listenerKeyOf(w.receiverComponent, w.receiverItemId, w.handlerName),
    ),
  );
  const rows = [];
  const seen = new Set();
  for (const r of receivers) {
    if (
      r.component === event.component &&
      String(r.itemId) === String(event.itemId)
    )
      continue;
    for (const handlerName of r.eventHandlers || []) {
      const key = listenerKeyOf(r.component, r.itemId, handlerName);
      if (seen.has(key)) continue;
      // Nothing sends a removed event any more: only what's wired to it (to
      // unwire) is listed, not new listeners.
      if (
        event.removed &&
        !saved.has(key) &&
        !wired.some(
          (w) =>
            listenerKeyOf(
              w.receiverComponent,
              w.receiverItemId,
              w.handlerName,
            ) === key,
        )
      )
        continue;
      seen.add(key);
      rows.push({
        key,
        receiverComponent: r.component,
        receiverItemId: r.itemId,
        label: r.label,
        handlerName,
        entry:
          wired.find(
            (w) =>
              w.receiverComponent === r.component &&
              String(w.receiverItemId) === String(r.itemId) &&
              w.handlerName === handlerName,
          ) || null,
        saved: saved.has(key),
        stale: null,
      });
    }
  }
  // Wired to a widget or handler that's gone: listed while wired or saved,
  // so unticking it can be undone.
  for (const w of [...wired, ...forEvent(persisted)]) {
    const key = listenerKeyOf(
      w.receiverComponent,
      w.receiverItemId,
      w.handlerName,
    );
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = wired.includes(w)
      ? w
      : wired.find(
          (x) =>
            listenerKeyOf(
              x.receiverComponent,
              x.receiverItemId,
              x.handlerName,
            ) === key,
        ) || null;
    const receiver = receivers.find(
      (r) =>
        r.component === w.receiverComponent &&
        String(r.itemId) === String(w.receiverItemId),
    );
    rows.push({
      key,
      receiverComponent: w.receiverComponent,
      receiverItemId: w.receiverItemId,
      // A widget that no longer handles anything is still on the dashboard
      // (every widget sends its own events), so it keeps its name.
      label: receiver
        ? receiver.label
        : (
            emitters.find(
              (e) =>
                e.component === w.receiverComponent &&
                String(e.itemId) === String(w.receiverItemId),
            ) || {}
          ).label || removedSenderName(w.receiverComponent),
      handlerName: w.handlerName,
      entry,
      saved: saved.has(key),
      stale: receiver ? "handler-not-declared" : "receiver-missing",
    });
  }
  return rows
    .map((r, i) => ({ r, i }))
    .sort(
      (a, b) =>
        (saved.has(a.r.key) ? 0 : 1) - (saved.has(b.r.key) ? 0 : 1) ||
        a.i - b.i,
    )
    .map(({ r }) => r);
}

/** The senders, counted apart: "1 widget and 2 bots" (or ""). */
export function sendersText(emitters = []) {
  const bots = emitters.filter((e) => isBotSource(e.component)).length;
  const widgets = emitters.length - bots;
  return [
    widgets > 0 && `${widgets} widget${widgets === 1 ? "" : "s"}`,
    bots > 0 && `${bots} bot${bots === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(" and ");
}

/** An event row that needs a look: wired but nothing sends it, or a
 * listener on it whose widget dropped the handler. */
export const needsLook = (e) =>
  !!e && ((!!e.removed && e.count > 0) || e.staleListeners > 0);

const sentence = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

/** An event as the list says it: "Completed", "Index selected". */
export const eventTitle = (e) =>
  sentence(e.label || humanizeName(e.eventName)) || e.eventName;

/** A widget's handler as it reads: "showResult" → "Show result". */
export const handlerTitle = (name) =>
  sentence(humanizeName(name, { handler: true })) || name;

/** A sender without its " (bot)": its group says that. */
export const senderName = (e) => String(e.sender || "").replace(" (bot)", "");

const NOT_SENT = ["event-not-emitted", "lead-silent"];
/** What's wrong with an event that nothing sends, beside its name. */
export const goneText = (e) =>
  !e.removed ? "" : NOT_SENT.includes(e.removed) ? "no longer sent" : "removed";

/** "When Merchandiser completes" / "When Index Search sends Hit clicked". */
export function whenText(e) {
  if (!e) return "";
  const who = senderName(e);
  if (isBotSource(e.component) && e.eventName === "completed")
    return `When ${who} completes`;
  if (isBotSource(e.component) && e.eventName === "failed")
    return `When ${who} fails`;
  return `When ${who} sends "${eventTitle(e)}"`;
}

/** Does an event match what's typed: its name (either way) or its sender? */
export function matchesQuery(e, q) {
  return [e.eventName, eventTitle(e), e.sender].some((v) =>
    String(v || "")
      .toLowerCase()
      .includes(q),
  );
}

/**
 * The events by who sends them (John, 2026-12-25: "organize/group by
 * widget/bot"): bots, then widgets, each by name, each with its events in
 * listEvents' order.
 *
 * @returns {Array<{ kind: "bots"|"widgets", title, senders: Array<{ key,
 *   name, events, wired, look, gone }> }>}
 */
export function groupBySender(events) {
  const senders = new Map();
  for (const e of events) {
    const key = `${e.component}|${e.itemId}`;
    if (!senders.has(key))
      senders.set(key, {
        key,
        name: senderName(e),
        bot: isBotSource(e.component),
        events: [],
      });
    senders.get(key).events.push(e);
  }
  const all = [...senders.values()]
    .map((s) => ({
      ...s,
      wired: s.events.reduce((n, e) => n + e.count, 0),
      look: s.events.some(needsLook),
      gone: s.events.every((e) => goneText(e) === "removed"),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return [
    { kind: "bots", title: "Bots", senders: all.filter((s) => s.bot) },
    { kind: "widgets", title: "Widgets", senders: all.filter((s) => !s.bot) },
  ].filter((g) => g.senders.length);
}
