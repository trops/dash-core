/**
 * swappedTriggers.js — bots that start on a widget's event keep starting
 * when the widget is swapped for another (layout-builder-hybrid US-013 AC9).
 *
 * A bot's subscription names the widget: "Component[itemId].event". A swap
 * keeps the item's id and changes its component, so once the dashboard is
 * saved the bots on its team are told the new name. An event the new widget
 * doesn't send stays on the bot, to be seen there; it's put right again if
 * the old widget comes back.
 *
 * Pure: no Electron; the bot store is passed in.
 */
"use strict";

const { teamIdsOf, normalizeWorkspaceId } = require("./teams");

const list = (v) => (Array.isArray(v) ? v : []);
const EVENT_RE = /^([^[]+)\[([^\]]+)\]\.(.+)$/;

/** [{ place, layout }] — a dashboard's pages (or its one layout), sidebar. */
function placesOf(ws) {
  const pages = list(ws && ws.pages);
  return [
    ...(pages.length
      ? pages.map((p) => ({ place: String(p && p.id), layout: p && p.layout }))
      : [{ place: "main", layout: ws && ws.layout }]),
    { place: "sidebar", layout: ws && ws.sidebarLayout },
  ];
}

const componentOf = (item) => item.componentName || item.component;

/**
 * The widgets that became another in their cell between two saves of a
 * dashboard: [{ id, from, to }]. Not one whose old name still is a widget
 * on the dashboard (the same widget, same id, on another page).
 */
function swappedWidgets(before, after) {
  if (!before || !after) return [];
  const live = new Set(
    placesOf(after).flatMap(({ layout }) =>
      list(layout)
        .filter((i) => i && i.component)
        .map((i) => `${componentOf(i)}|${i.id}`),
    ),
  );
  const was = placesOf(before);
  const out = [];
  for (const { place, layout } of placesOf(after)) {
    const old = was.find((p) => p.place === place);
    if (!old) continue;
    for (const item of list(layout)) {
      if (!item || !item.component || item.grid || item.id == null) continue;
      const prev = list(old.layout).find(
        (i) => i && String(i.id) === String(item.id),
      );
      if (!prev || !prev.component || prev.grid) continue;
      const from = componentOf(prev);
      const to = componentOf(item);
      if (from === to || live.has(`${from}|${item.id}`)) continue;
      out.push({ id: String(item.id), from, to });
    }
  }
  return out;
}

/** A bot's subscriptions after the swaps; the same list when none apply. */
function followSwaps(bot, workspaceId, swaps) {
  const ws = normalizeWorkspaceId(workspaceId);
  const subs = list(bot && bot.subscriptions);
  const teams = teamIdsOf(bot);
  let changed = false;
  const next = subs.flatMap((sub) => {
    const m = EVENT_RE.exec((sub && sub.eventType) || "");
    if (!m) return [sub];
    const swap = swaps.find((s) => s.from === m[1] && s.id === m[2]);
    if (!swap) return [sub];
    const from = normalizeWorkspaceId(sub.source && sub.source.workspaceId);
    // Another dashboard's widget with the same name and id.
    if (from !== null ? from !== ws : !teams.includes(ws)) return [sub];
    changed = true;
    const label = `${swap.to.split(".").pop()} › ${m[3]}`;
    const auto = `${swap.from.split(".").pop()} › ${m[3]}`;
    const moved = {
      ...sub,
      eventType: `${swap.to}[${swap.id}].${m[3]}`,
      ...(sub.source ? { source: { ...sub.source, ref: swap.to } } : {}),
      ...(sub.label === auto ? { label } : {}),
    };
    // It doesn't say which dashboard, and the bot is on several: it may
    // mean another one's widget too, so that one stays.
    return from === null && teams.length > 1 ? [sub, moved] : [moved];
  });
  return changed ? next : subs;
}

/** Tell a dashboard's bots about its swapped widgets. @returns {string[]} */
function followSwappedTriggers(store, workspaceId, swaps) {
  if (!list(swaps).length) return [];
  const told = [];
  for (const bot of store.list()) {
    try {
      const next = followSwaps(bot, workspaceId, swaps);
      if (next === bot.subscriptions || !list(bot.subscriptions).length)
        continue;
      store.update(bot.id, { subscriptions: next });
      told.push(bot.id);
    } catch (_e) {
      // One bad record mustn't stop the others.
    }
  }
  return told;
}

module.exports = { swappedWidgets, followSwaps, followSwappedTriggers };
