/**
 * resultsLink.js
 *
 * Which bot a Bot results widget shows (DASH-332, call 3 A). It's one
 * listener: `listeners.showResult = ["bot:<ref>[<botId>].completed"]`, the
 * same wiring Dashboard settings › Wiring lists and the widget's own
 * Settings › Shows edits. Every writer in the main process goes through
 * `linkResultsWidget`: the widget's own bot picker (bindBotWidget), Show on
 * dashboard (addBotWidget), a plan build placing a results widget and a
 * downloaded team's results widgets.
 *
 * Dashboards saved before kept the bot in the widget's settings
 * (`userPrefs.botId`); `migrateResultsLinks` turns that into the listener
 * once, and the widget reads `botId` only when it has no listener.
 *
 * Pure — returns a new workspace; the caller saves it. Mirrors
 * src/utils/resultsLink.js (the renderer's side).
 */
"use strict";

const { botEventType } = require("../bots/botEvents");

const BOT_RESULTS = "dash.bots.BotResults";
const SHOW_RESULT = "showResult";
const BOT_EVENT_RE = /^bot:.+\[([^\]]+)\]\.(.+)$/;

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function layoutsOf(ws) {
  return [
    ws.layout,
    ...(Array.isArray(ws.pages) ? ws.pages.map((p) => p && p.layout) : []),
  ].filter(Array.isArray);
}

/** The bot a results widget item shows: its listener, else old botId. */
function resultsBotOf(item) {
  if (!item) return null;
  const list =
    item.listeners && Array.isArray(item.listeners[SHOW_RESULT])
      ? item.listeners[SHOW_RESULT]
      : [];
  for (const ev of list) {
    const m = BOT_EVENT_RE.exec(String(ev));
    if (m && m[2] === "completed") return m[1];
  }
  const prefs = item.userPrefs || {};
  return prefs.botId ? String(prefs.botId) : null;
}

/** Set one item's link in place: `bot` or null for none. */
function linkItem(item, bot) {
  const listeners =
    item.listeners && typeof item.listeners === "object"
      ? { ...item.listeners }
      : {};
  // Other bots' results on this handler go: it shows one bot.
  const kept = (
    Array.isArray(listeners[SHOW_RESULT]) ? listeners[SHOW_RESULT] : []
  ).filter((ev) => !BOT_EVENT_RE.test(String(ev)));
  if (bot) kept.push(botEventType(bot, "completed"));
  if (kept.length) listeners[SHOW_RESULT] = kept;
  else delete listeners[SHOW_RESULT];
  item.listeners = listeners;
  // The old setting goes, so it can't come back as the fallback.
  if (item.userPrefs && "botId" in item.userPrefs) {
    const { botId: _old, ...rest } = item.userPrefs;
    item.userPrefs = rest;
  }
}

/**
 * Link the results widget `widgetId` to `bot` ({ id, ref?, name }), or to
 * nothing (null) — in every layout (pages and the top-level mirror).
 * @returns {object|null} the new workspace, or null when the widget isn't there
 */
function linkResultsWidget(workspace, widgetId, bot) {
  const ws = clone(workspace || {});
  let found = false;
  for (const layout of layoutsOf(ws)) {
    for (const item of layout) {
      if (
        !item ||
        String(item.id) !== String(widgetId) ||
        item.component !== BOT_RESULTS
      )
        continue;
      linkItem(item, bot);
      found = true;
    }
  }
  return found ? ws : null;
}

/**
 * Turn every results widget's old `userPrefs.botId` into its listener.
 * A widget already wired keeps its listener (the old setting just goes); a
 * bot `botOf(id)` doesn't know is left as it was (the widget says the bot
 * isn't on the dashboard any more, as before).
 * @returns {{ workspace: object, changed: number }}
 */
function migrateResultsLinks(workspace, botOf) {
  const ws = clone(workspace || {});
  let changed = 0;
  for (const layout of layoutsOf(ws)) {
    for (const item of layout) {
      if (!item || item.component !== BOT_RESULTS) continue;
      const old = item.userPrefs && item.userPrefs.botId;
      if (!old) continue;
      const wired =
        item.listeners &&
        Array.isArray(item.listeners[SHOW_RESULT]) &&
        item.listeners[SHOW_RESULT].some((ev) => BOT_EVENT_RE.test(String(ev)));
      if (wired) {
        const { botId: _old, ...rest } = item.userPrefs;
        item.userPrefs = rest;
        changed += 1;
        continue;
      }
      const bot = typeof botOf === "function" ? botOf(String(old)) : null;
      if (!bot) continue;
      linkItem(item, bot);
      changed += 1;
    }
  }
  return { workspace: ws, changed };
}

/**
 * On launch (`ctrl` the bot controller: its _workspaces / _saveWorkspace):
 * every dashboard's results widgets with an old botId get their
 * listener, saved once (the old setting goes with it). A failure is tried
 * again on the next launch.
 * @returns {number} how many widgets changed
 */
function migrateAllResultsLinks(ctrl, botOf) {
  let changed = 0;
  try {
    for (const ws of ctrl._workspaces() || []) {
      const r = migrateResultsLinks(ws, botOf);
      if (!r.changed) continue;
      const saved = ctrl._saveWorkspace(r.workspace);
      if (!saved || !saved.error) changed += r.changed;
    }
  } catch (_e) {
    // Tried again on the next launch.
  }
  return changed;
}

module.exports = {
  migrateAllResultsLinks,
  BOT_RESULTS,
  SHOW_RESULT,
  resultsBotOf,
  linkResultsWidget,
  migrateResultsLinks,
};
