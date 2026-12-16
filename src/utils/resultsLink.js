import {
  applyWiringChanges,
  isBotSource,
  parseEventString,
} from "./listenerResolution";

/**
 * Which bot's result a widget shows (DASH-332, call 3 A): one listener on
 * its `showResult` handler, `bot:<ref>[<botId>].completed` — the wiring
 * Dashboard settings › Wiring lists. The widget's Settings › Shows reads
 * and writes exactly that (staged, like every widget edit, until Save);
 * the main process's writers (electron/utils/resultsLink.js) write the
 * same string. A Bot results widget saved before kept its bot in
 * `userPrefs.botId`: read only when it has no listener (the main process
 * turns it into the listener on launch).
 */

export const SHOW_RESULT = "showResult";
export const RESULT_EVENT = "completed";

/** "Mail summarizer" → "local/mail-summarizer" (electron botRef). */
const slugify = (name) =>
  String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "bot";
export const botRefOf = (bot) =>
  (bot && bot.ref) || `local/${slugify(bot && bot.name)}`;

/** Whether the widget (its item or config) takes a bot's result. */
export function showsResults(item, config) {
  const handlers = [
    ...((config && config.eventHandlers) || []),
    ...((item && item.eventHandlers) || []),
  ];
  return handlers.includes(SHOW_RESULT);
}

// The bot results on the item's showResult handler, as wiring entries (its
// own listeners, so a copy without a dashboardId is read the same).
const ownEntries = (item) => {
  const list =
    item.listeners && Array.isArray(item.listeners[SHOW_RESULT])
      ? item.listeners[SHOW_RESULT]
      : [];
  return list
    .map((raw) => ({ raw, p: parseEventString(raw) }))
    .filter(({ p }) => p && isBotSource(p.component))
    .map(({ raw }) => ({
      receiverItemId: item.id,
      receiverComponent: item.component,
      handlerName: SHOW_RESULT,
      raw,
    }));
};

/** The bot id `item` shows: its listener's, else the old botId setting. */
export function resultsBotOf(item) {
  if (!item) return null;
  const list =
    item.listeners && Array.isArray(item.listeners[SHOW_RESULT])
      ? item.listeners[SHOW_RESULT]
      : [];
  for (const raw of list) {
    const m = /^bot:.+\[([^\]]+)\]\.(.+)$/.exec(String(raw));
    if (m && m[2] === RESULT_EVENT) return m[1];
  }
  const prefs = item.userPrefs || {};
  return prefs.botId ? String(prefs.botId) : null;
}

/**
 * Shows' choices: each of the dashboard's bots ("Mail summarizer's
 * result"), then "Nothing yet". Leads aren't listed: they don't make a
 * result for a widget.
 */
export function showsOptions(bots = []) {
  return [
    ...(bots || [])
      .filter((b) => b && b.id && b.role !== "lead")
      .map((b) => ({ value: String(b.id), label: `${b.name}'s result` })),
    { value: "", label: "Nothing yet" },
  ];
}

/**
 * Show `bot`'s result in `item` (or nothing, `bot` null): the listener
 * Wiring lists, through applyWiringChanges. The old botId setting goes, so
 * it can't come back as the fallback.
 * @returns {{ item, workspace }} the changed copy and its workspace
 */
export function linkResults(workspace, item, bot) {
  const removes = ownEntries(item);
  const adds = bot
    ? [
        {
          receiverItemId: item.id,
          receiverComponent: item.component,
          handlerName: SHOW_RESULT,
          sourceComponent: `bot:${botRefOf(bot)}`,
          sourceItemId: String(bot.id),
          eventName: RESULT_EVENT,
        },
      ]
    : [];
  // A copy, so dropping the old setting never touches what's saved.
  const next = applyWiringChanges(JSON.parse(JSON.stringify(workspace)), {
    adds,
    removes,
  });
  let nextItem = null;
  const visit = (li) => {
    if (!li || typeof li !== "object") return;
    if (String(li.id) === String(item.id) && li.component === item.component) {
      if (li.userPrefs && "botId" in li.userPrefs) {
        const { botId: _old, ...rest } = li.userPrefs;
        li.userPrefs = rest;
      }
      if (!nextItem) nextItem = li;
    }
    for (const k of ["items", "layout"])
      if (Array.isArray(li[k])) li[k].forEach(visit);
  };
  (next.layout || []).forEach(visit);
  (next.pages || []).forEach((p) => (p.layout || []).forEach(visit));
  return { item: nextItem || item, workspace: next };
}
