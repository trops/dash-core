/**
 * widgetSwap.js — swap a widget for another and keep its connections
 * (layout-builder-hybrid PRD, US-013).
 *
 * A widget lists the events it sends and the handlers it has (its
 * `.dash.js`); the connections are the dashboard's, saved on each receiver:
 * `listeners: { handler: ["Component[itemId].event"] }`. So a swap has to
 * change the receivers, not only the widget: left alone they still name the
 * old one, and the next save deletes them (pruneDeadListenerReferences).
 *
 * Item ids repeat across pages, so an item is found by its place (a page's
 * id, "sidebar" or "main") and its id.
 *
 * Pure.
 */
import { formatEventString, parseEventString } from "./listenerResolution";
import { layoutItemUuid } from "./layoutItemUuid";
import { RESERVED_WIDGET_EVENTS } from "./widgetEventNames";

export const SIDEBAR = "sidebar";
export const MAIN = "main";

const list = (v) => (Array.isArray(v) ? v : []);
const uniq = (v) => [...new Set(v)];
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

/** Does an event string's itemId name this item (any of its id forms)? */
const names = (item, itemId) =>
  sameId(item.id, itemId) ||
  sameId(item.uuid, itemId) ||
  sameId(item.uuidString, itemId);

/** [{ place, layout }] — a dashboard's pages (or its one layout), sidebar. */
export function placesOf(ws) {
  const pages = list(ws && ws.pages);
  const out = pages.length
    ? pages.map((p) => ({ place: p && p.id, layout: list(p && p.layout) }))
    : [{ place: MAIN, layout: list(ws && ws.layout) }];
  return [...out, { place: SIDEBAR, layout: list(ws && ws.sidebarLayout) }];
}

/**
 * Every item through `fn(item, place)`; the same workspace when nothing
 * changed. With pages, `ws.layout` is the first page's old copy
 * (forEachWidget still reads it): it's kept in step.
 */
function mapItems(ws, fn) {
  if (!ws) return ws;
  const over = (layout, place) => {
    if (!Array.isArray(layout)) return layout;
    let changed = false;
    const next = layout.map((item) => {
      const to = item ? fn(item, place) : item;
      if (to !== item) changed = true;
      return to;
    });
    return changed ? next : layout;
  };
  const next = { ...ws };
  const pages = list(ws.pages);
  if (pages.length) {
    next.pages = pages.map((p) => {
      const layout = p ? over(p.layout, p.id) : null;
      return p && layout !== p.layout ? { ...p, layout } : p;
    });
    if (next.pages.every((p, i) => p === pages[i])) next.pages = ws.pages;
  }
  next.layout = over(ws.layout, pages.length ? pages[0] && pages[0].id : MAIN);
  next.sidebarLayout = over(ws.sidebarLayout, SIDEBAR);
  const same = ["pages", "layout", "sidebarLayout"].every(
    (k) => next[k] === ws[k],
  );
  return same ? ws : next;
}

/** The item with this id (or uuid) in a place, or null. */
export function itemAt(ws, place, id) {
  const at = placesOf(ws).find((p) => sameId(p.place, place));
  return (at && at.layout.find((i) => i && names(i, id))) || null;
}

/** Is there another `component` with this id, somewhere else? */
const alsoElsewhere = (ws, component, item, place) =>
  placesOf(ws).some(
    (p) =>
      !sameId(p.place, place) &&
      p.layout.some(
        (i) => i && i.component === component && sameId(i.id, item.id),
      ),
  );

/** Change a listeners object's strings: `to(raw, handler)` (null: drop). */
function editListeners(item, to) {
  if (!item.listeners || typeof item.listeners !== "object") return item;
  let changed = false;
  const listeners = {};
  for (const [handler, raws] of Object.entries(item.listeners)) {
    if (!Array.isArray(raws)) {
      listeners[handler] = raws;
      continue;
    }
    const next = uniq(raws.map((r) => to(r, handler)).filter((r) => r != null));
    if (next.length !== raws.length || next.some((r, i) => r !== raws[i]))
      changed = true;
    if (next.length || !raws.length) listeners[handler] = next;
  }
  return changed ? { ...item, listeners } : item;
}

const addListener = (item, handler, raw) => {
  const now = list(item.listeners && item.listeners[handler]);
  if (now.includes(raw)) return item;
  return {
    ...item,
    listeners: { ...(item.listeners || {}), [handler]: [...now, raw] },
  };
};

/**
 * A widget at `place` became another: what listened to the old one listens
 * to it. `keep(event)` false drops that one instead. When another page has
 * the same widget with the same id, only this place's listeners change:
 * the others mean that one.
 */
export function followReplaced(ws, { place, item, from, to, keep = null }) {
  if (!ws || !item || !from || !to || from === to) return ws;
  const everywhere = !alsoElsewhere(ws, from, item, place);
  return mapItems(ws, (it, where) => {
    if (!everywhere && !sameId(where, place)) return it;
    return editListeners(it, (raw) => {
      const p = parseEventString(raw);
      if (!p || p.component !== from || !names(item, p.itemId)) return raw;
      if (keep && !keep(p.event)) return null;
      return formatEventString(to, item.id, p.event);
    });
  });
}

/**
 * Widgets replaced in their cell since `before` (Change saved as a new
 * widget, US-013 AC8): their listeners follow, on every page. Run on each
 * edit's before and after.
 */
export function followReplacedSince(before, after) {
  if (!before || !after || before === after) return after;
  let next = after;
  for (const { place, layout } of placesOf(after)) {
    const was = placesOf(before).find((p) => sameId(p.place, place));
    if (!was || was.layout === layout) continue;
    for (const item of layout) {
      if (!item || item.id == null || item.grid || !item.component) continue;
      const old = was.layout.find((i) => i && sameId(i.id, item.id));
      if (!old || !old.component || old.grid) continue;
      if (old.component === item.component) continue;
      next = followReplaced(next, {
        place,
        item,
        from: old.component,
        to: item.component,
      });
    }
  }
  return next;
}

/**
 * A widget's connections. `sends`: one per event something listens to
 * ({ event, to: [{ place, id, handler, component, raw }], bots: [bot] }).
 * `hears`: one per event it listens for, by handler
 * ({ event, handler, raws, from: [{ component, itemId }] }). A listener on a
 * handler the widget doesn't have does nothing, so it isn't one.
 *
 * @param {(item: object) => object|null} configOf
 * @param {object[]} bots  the dashboard's bots (their `subscriptions`)
 */
export function widgetLinks(ws, { place, item, configOf, bots = [] }) {
  const sends = new Map();
  const hears = new Map();
  if (!item) return { sends: [], hears: [], total: 0 };
  const handles = (it, handler) => {
    const cfg = configOf ? configOf(it) : null;
    const has = cfg ? cfg.eventHandlers : it.eventHandlers;
    return !Array.isArray(has) || has.includes(handler);
  };
  const send = (event) => {
    if (!sends.has(event)) sends.set(event, { event, to: [], bots: [] });
    return sends.get(event);
  };
  const mine = (p) => p.component === item.component && names(item, p.itemId);
  const shared = alsoElsewhere(ws, item.component, item, place);
  for (const { place: where, layout } of placesOf(ws)) {
    if (shared && !sameId(where, place)) continue;
    for (const it of layout) {
      for (const [handler, raws] of Object.entries((it && it.listeners) || {}))
        for (const raw of list(raws)) {
          const p = parseEventString(raw);
          if (!p || !mine(p) || !handles(it, handler)) continue;
          send(p.event).to.push({
            place: where,
            id: it.id,
            component: it.component,
            handler,
            raw,
          });
        }
    }
  }
  for (const bot of list(bots))
    for (const s of list(bot && bot.subscriptions)) {
      const p = parseEventString(s && s.eventType);
      if (p && mine(p) && !send(p.event).bots.includes(bot))
        send(p.event).bots.push(bot);
    }
  for (const [handler, raws] of Object.entries(item.listeners || {})) {
    if (!handles(item, handler)) continue;
    for (const raw of list(raws)) {
      const p = parseEventString(raw);
      if (!p) continue;
      const key = `${handler}|${p.event}`;
      if (!hears.has(key))
        hears.set(key, { event: p.event, handler, raws: [], from: [] });
      hears.get(key).raws.push(raw);
      hears.get(key).from.push({ component: p.component, itemId: p.itemId });
    }
  }
  const out = { sends: [...sends.values()], hears: [...hears.values()] };
  return { ...out, total: out.sends.length + out.hears.length };
}

/**
 * What a widget would keep of these connections: { kept, total, known }.
 * `known` false: it doesn't say what it sends and handles.
 */
export function swapFit(links, config) {
  const total = (links && links.total) || 0;
  const cfg = config || {};
  if (!Array.isArray(cfg.events) && !Array.isArray(cfg.eventHandlers))
    return { kept: 0, total, known: false };
  const kept =
    links.sends.filter((s) => sendsEvent(cfg, s.event)).length +
    links.hears.filter((h) => list(cfg.eventHandlers).includes(h.handler))
      .length;
  return { kept, total, known: true };
}

/** Does it send this event (every widget sends the reserved ones)? */
export const sendsEvent = (config, event) =>
  RESERVED_WIDGET_EVENTS.includes(event) ||
  list(config && config.events).includes(event);

/** Best first: the most kept, then known before unknown, then by name. */
export const byFit = (a, b) =>
  b.fit.kept - a.fit.kept ||
  Number(b.fit.known) - Number(a.fit.known) ||
  String(a.name).localeCompare(String(b.name));

/**
 * The item without the settings it only had as the old widget's defaults:
 * what the user set comes along, the old widget's own title doesn't.
 */
function ownSettings(item) {
  const set = list(item.userPrefsSet);
  const defaults = item.userPrefsDefaults || {};
  const kept = ([k, v]) =>
    set.includes(k) ||
    !(k in defaults) ||
    JSON.stringify(defaults[k]) !== JSON.stringify(v);
  return {
    ...item,
    userPrefs: Object.fromEntries(
      Object.entries(item.userPrefs || {}).filter(kept),
    ),
    userPrefsDefaults: {},
    defaultChanges: [],
  };
}

/**
 * Swap the widget at `place` for `component`: the same item, in the same
 * cell. What it can't keep is dropped from the listeners and returned.
 *
 * @param {object} config   the new widget's config
 * @param {(item) => object} [refresh]  its settings as the new widget's
 * @returns {{ workspace, record } | null}  null when it isn't there.
 *   `record` is what Undo needs: { place, id, before, to, links, kept,
 *   total, lost: { sends, hears }, picks }
 */
export function swapWidget(
  ws,
  { place, id, component, config, links, packageId = null, refresh = null },
) {
  const before = itemAt(ws, place, id);
  if (!before || !component || before.component === component) return null;
  const fit = swapFit(links, config || {});
  const handlers = list(config && config.eventHandlers);
  const lost = {
    sends: links.sends.filter((s) => !sendsEvent(config, s.event)),
    hears: links.hears.filter((h) => !handlers.includes(h.handler)),
  };
  // Its own uuid at once, not at the next load: it names the widget's data
  // file, and the new widget would read and write the old one's.
  const uuid = layoutItemUuid(ws.id, component, before.id);
  let next = mapItems(ws, (it, where) => {
    if (!sameId(where, place) || !sameId(it.id, before.id)) return it;
    // `componentName`, `name` and `widgetConfig` name the old widget, and
    // LayoutModel reads componentName over component.
    // eslint-disable-next-line no-unused-vars
    const { componentName, widgetConfig, userConfig, displayName, ...rest } =
      ownSettings(it);
    const item = {
      ...rest,
      component,
      uuid,
      ...(rest.uuidString !== undefined ? { uuidString: uuid } : {}),
      ...(componentName !== undefined ? { componentName: component } : {}),
      ...(widgetConfig !== undefined ? { widgetConfig: config } : {}),
      packageId,
      events: list(config && config.events),
      eventHandlers: handlers,
      listeners: Object.fromEntries(
        Object.entries(it.listeners || {}).filter(([h]) =>
          handlers.includes(h),
        ),
      ),
    };
    return refresh ? refresh(item) : item;
  });
  next = followReplaced(next, {
    place,
    item: before,
    from: before.component,
    to: component,
    keep: (event) => sendsEvent(config, event),
  });
  // The connections picked for the cell are kept by uuid too.
  const bound = ws.selectedProviders || {};
  const binds = !!bound[before.uuid] && bound[uuid] === undefined;
  if (binds)
    next = {
      ...next,
      selectedProviders: { ...bound, [uuid]: bound[before.uuid] },
    };
  return {
    workspace: next,
    record: {
      uuid,
      binds,
      place,
      id: before.id,
      before,
      to: component,
      links,
      kept: fit.kept,
      total: fit.total,
      lost,
      picks: {},
    },
  };
}

// Where the item sits stays as it is now when a swap is undone.
const POSITION = ["parent", "order", "width", "height", "siblingCount"];

/**
 * Put the old widget and its connections back; every other edit stays.
 * Null when the swapped widget isn't there any more.
 */
export function undoSwap(ws, record) {
  const { place, id, before, to, links } = record;
  const now = itemAt(ws, place, id);
  if (!now || now.component !== to) return null;
  let next = ws;
  if (record.binds && ws.selectedProviders) {
    const { [record.uuid]: _own, ...others } = ws.selectedProviders;
    next = { ...ws, selectedProviders: others };
  }
  for (const key of Object.keys(record.picks || {}))
    next = applyPick(next, record.picks[key], null);
  const back = { ...before };
  for (const k of POSITION) if (k in now) back[k] = now[k];
  // Its own listeners to itself come back with it (`before`).
  next = mapItems(next, (it, where) =>
    sameId(where, place) && sameId(it.id, id) ? back : it,
  );
  // What followed it follows it back.
  next = followReplaced(next, {
    place,
    item: back,
    from: to,
    to: before.component,
  });
  // What was dropped listens again.
  const was = links.sends.flatMap((s) =>
    s.to.map((t) => ({ ...t, event: s.event })),
  );
  return mapItems(next, (it, where) => {
    if (sameId(where, place) && sameId(it.id, id)) return it;
    let item = it;
    for (const t of was) {
      if (!sameId(t.place, where) || !sameId(t.id, it.id)) continue;
      if (t.component !== it.component) continue;
      const mine = formatEventString(to, id, t.event);
      item = editListeners(item, (raw, handler) =>
        handler === t.handler && raw === mine ? null : raw,
      );
      item = addListener(item, t.handler, t.raw);
    }
    return item;
  });
}

/** Take one pick's listeners off and put another's on. */
function applyPick(ws, off, on) {
  const has = (adds, where, it) =>
    list(adds).filter((a) => sameId(a.place, where) && sameId(a.id, it.id));
  return mapItems(ws, (it, where) => {
    let item = it;
    for (const a of has(off, where, it))
      item = editListeners(item, (raw, handler) =>
        handler === a.handler && raw === a.raw ? null : raw,
      );
    for (const a of has(on, where, it))
      item = addListener(item, a.handler, a.raw);
    return item;
  });
}

/**
 * What can stand in for a connection that didn't carry over.
 * An event the old widget sent: one the new widget sends, or another widget
 * on the dashboard that sends that same event. One it listened for: any of
 * the new widget's handlers.
 *
 * @returns {{ value, kind, component?, event?, handler?, item?, adds }[]}
 *   `adds`: the listeners picking it makes ([{ place, id, handler, raw }])
 */
export function pickOptions(
  ws,
  record,
  { send = null, hear = null },
  configOf,
) {
  const { place, id, to } = record;
  const now = itemAt(ws, place, id);
  if (!now) return [];
  const eventsOf = (it) => {
    const cfg = configOf ? configOf(it) : null;
    return uniq(list(cfg ? cfg.events : it.events));
  };
  if (hear) {
    const cfg = configOf ? configOf(now) : null;
    return uniq(list(cfg ? cfg.eventHandlers : now.eventHandlers)).map(
      (handler) => ({
        value: `handler:${handler}`,
        kind: "handler",
        handler,
        adds: hear.raws.map((raw) => ({ place, id, handler, raw })),
      }),
    );
  }
  if (!send || !send.to.length) return [];
  const wire = (raw) =>
    send.to.map((t) => ({ place: t.place, id: t.id, handler: t.handler, raw }));
  const mine = eventsOf(now).map((event) => ({
    raw: formatEventString(to, id, event),
    kind: "event",
    item: now,
    event,
  }));
  // Not one they all listen to already (unless it was picked here).
  const picked = Object.values(record.chosen || {});
  const isThere = (a) => {
    const it = itemAt(ws, a.place, a.id);
    return list(it && it.listeners && it.listeners[a.handler]).includes(a.raw);
  };
  const seen = new Set();
  const others = placesOf(ws).flatMap((p) =>
    p.layout
      .filter(
        (it) =>
          it &&
          it.component &&
          !it.grid &&
          !(sameId(p.place, place) && sameId(it.id, id)) &&
          // Not one that would listen to itself.
          !send.to.some((t) => sameId(t.place, p.place) && sameId(t.id, it.id)),
      )
      .filter((it) => eventsOf(it).includes(send.event))
      .map((it) => ({
        raw: formatEventString(it.component, it.id, send.event),
        kind: "widget",
        item: it,
        event: send.event,
      })),
  );
  return [...mine, ...others]
    .filter((o) => !seen.has(o.raw) && seen.add(o.raw))
    .map(({ raw, ...o }) => ({ value: raw, ...o, adds: wire(raw) }))
    .filter((o) => picked.includes(o.value) || !o.adds.every(isThere));
}

/**
 * Pick an option for one of the lost connections (null: Leave off).
 * @returns {{ workspace, record }}
 */
export function pickFor(ws, record, key, option) {
  const had = (record.picks || {})[key] || null;
  // A listener that was there already isn't the pick's to take off.
  const adds = option
    ? option.adds.filter((a) => {
        const it = itemAt(ws, a.place, a.id);
        const now = list(it && it.listeners && it.listeners[a.handler]);
        return (
          !now.includes(a.raw) ||
          list(had).some((h) => h.raw === a.raw && h.handler === a.handler)
        );
      })
    : null;
  const picks = { ...(record.picks || {}) };
  const chosen = { ...(record.chosen || {}) };
  if (option) {
    picks[key] = adds;
    chosen[key] = option.value;
  } else {
    delete picks[key];
    delete chosen[key];
  }
  return {
    workspace: applyPick(ws, had, adds),
    record: { ...record, picks, chosen },
  };
}
