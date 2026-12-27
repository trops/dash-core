import { applyBulkProviderBindings } from "./applyBulkProviderBindings";
import { applyWiringChanges } from "./listenerResolution";
import { applyBulkUserPrefs } from "./applyBulkUserPrefs";

/**
 * Everything one Save in Dashboard settings changes (DASH-289), applied to
 * one workspace in turn — provider choices, then listener adds and
 * removes, then widget settings — so no kind overwrites another. Pure:
 * returns the workspace unchanged (same object) when there's nothing to do.
 *
 * @param {object} workspace
 * General (DASH-333) goes last: name, folder (`menuId`, null for none),
 * theme, Pinned sidebar, Space between widgets, and Scrollable on one page's root layout item
 * (`pageId`, else the first page; a dashboard without pages, its own
 * layout).
 *
 * @param {{ bindings?: Array<{widgetId, providerType, providerName}>,
 *           listeners?: { adds?: Array, removes?: Array },
 *           prefs?: Array<{widgetId, key, value}>,
 *           general?: { name?, menuId?, themeKey?, sidebarEnabled?,
 *                       widgetSpacing?, scrollable?, pageId? },
 *           accounts?: Record<string, string>,
 *           botAccounts?: Record<string, Record<string, string>> }} changes
 * @returns {object}
 */
export function applyDashboardSettings(workspace, changes = {}) {
  if (!workspace) return workspace;
  const {
    bindings = [],
    listeners = {},
    prefs = [],
    general = null,
    accounts = {},
    botAccounts = {},
  } = changes || {};
  let next = workspace;
  // The dashboard's account per service (Connections' "This dashboard
  // uses", DASH-335); an empty name clears it.
  if (accounts && Object.keys(accounts).length > 0) {
    const merged = { ...(workspace.serviceAccounts || {}) };
    for (const [type, name] of Object.entries(accounts)) {
      if (name) merged[type] = name;
      else delete merged[type];
    }
    next = { ...next, serviceAccounts: merged };
  }
  // Each team bot's own picks on this dashboard (DASH-335): a bot's entry
  // is replaced whole; an empty one follows the dashboard for everything.
  if (botAccounts && Object.keys(botAccounts).length > 0) {
    const all = { ...(workspace.botAccounts || {}) };
    for (const [botId, picks] of Object.entries(botAccounts)) {
      all[botId] = Object.fromEntries(
        Object.entries(picks || {}).filter(([, name]) => !!name),
      );
    }
    next = { ...next, botAccounts: all };
  }
  if (Array.isArray(bindings) && bindings.length > 0) {
    next = applyBulkProviderBindings(next, bindings);
  }
  const adds = (listeners && listeners.adds) || [];
  const removes = (listeners && listeners.removes) || [];
  if (adds.length > 0 || removes.length > 0) {
    next = applyWiringChanges(next, { adds, removes });
  }
  if (Array.isArray(prefs) && prefs.length > 0) {
    next = applyBulkUserPrefs(next, prefs);
  }
  if (hasGeneral(general)) next = applyGeneral(next, general);
  return next;
}

const GENERAL_FIELDS = [
  "name",
  "menuId",
  "themeKey",
  "sidebarEnabled",
  "widgetSpacing",
  "scrollable",
];

function hasGeneral(general) {
  return !!general && GENERAL_FIELDS.some((k) => k in general);
}

const withScrollable = (layout, on) =>
  (layout || []).map((item) =>
    item && item.parent === 0 ? { ...item, scrollable: on } : item,
  );

function applyGeneral(workspace, general) {
  const next = { ...workspace };
  if ("name" in general && general.name) next.name = general.name;
  if ("menuId" in general) next.menuId = general.menuId ?? null;
  if ("themeKey" in general) next.themeKey = general.themeKey || null;
  if ("sidebarEnabled" in general)
    next.sidebarEnabled = !!general.sidebarEnabled;
  if ("widgetSpacing" in general) next.widgetSpacing = !!general.widgetSpacing;
  if ("scrollable" in general) {
    const on = !!general.scrollable;
    if (Array.isArray(next.pages) && next.pages.length > 0) {
      const target =
        next.pages.find((p) => p && p.id === general.pageId) || next.pages[0];
      next.pages = next.pages.map((p) =>
        p === target ? { ...p, layout: withScrollable(p.layout, on) } : p,
      );
    } else if (Array.isArray(next.layout)) {
      next.layout = withScrollable(next.layout, on);
    }
  }
  return next;
}

/** True when a Save has nothing to change. */
export function noDashboardSettings(changes = {}) {
  const {
    bindings = [],
    listeners = {},
    prefs = [],
    general = null,
    accounts = {},
    botAccounts = {},
  } = changes || {};
  return (
    !hasGeneral(general) &&
    Object.keys(accounts || {}).length === 0 &&
    Object.keys(botAccounts || {}).length === 0 &&
    bindings.length === 0 &&
    ((listeners && listeners.adds) || []).length === 0 &&
    ((listeners && listeners.removes) || []).length === 0 &&
    prefs.length === 0
  );
}
