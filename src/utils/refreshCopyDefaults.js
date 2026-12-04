/**
 * refreshCopyDefaults.js — an open dashboard's copies follow a widget's new
 * defaults as soon as it's updated, not after a reload (DASH-254).
 *
 * A dashboard's copies go through LayoutModel when it loads; that's where a
 * copy that never set a setting follows a revised default (DASH-181). A
 * widget updated while the dashboard is open — in view or in edit mode —
 * left its copies on the old default until the window reloaded. This runs
 * the same rule again on the copies already open, changing only their
 * settings (and what's offered): unsaved edits stay as they are.
 */
import { applyDefaultChanges } from "./defaultChanges";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * One copy against its widget's config now. Returns the same item when
 * nothing changes.
 * @param {object} item     a placed widget (LayoutModel output)
 * @param {(item) => object|null} configOf  its widget's config now
 *   (ComponentManager.config): { userConfig, userPrefs }
 */
export function refreshCopy(item, configOf) {
  if (!item || item.type !== "widget" || typeof configOf !== "function") {
    return item;
  }
  let cfg = null;
  try {
    cfg = configOf(item);
  } catch (_e) {
    return item;
  }
  if (!cfg || !cfg.userConfig) return item;
  const next = applyDefaultChanges({
    userConfig: cfg.userConfig,
    userPrefs: { ...(cfg.userPrefs || {}), ...(item.userPrefs || {}) },
    savedPrefs: item.userPrefs || {},
    recorded: item.userPrefsDefaults || null,
    userSet: item.userPrefsSet || [],
  });
  if (
    same(next.userPrefs, item.userPrefs || {}) &&
    same(next.userPrefsDefaults, item.userPrefsDefaults || {}) &&
    same(next.defaultChanges, item.defaultChanges || [])
  ) {
    return item;
  }
  return {
    ...item,
    userPrefs: next.userPrefs,
    userPrefsDefaults: next.userPrefsDefaults,
    defaultChanges: next.defaultChanges,
  };
}

/**
 * Every copy on a dashboard (its layout, pages and sidebar). Returns the
 * same workspace when no copy changes, so nothing re-renders for nothing.
 */
export function refreshWorkspaceDefaults(workspace, configOf) {
  if (!workspace || typeof workspace !== "object") return workspace;
  let changed = false;
  const layoutOf = (list) => {
    if (!Array.isArray(list)) return list;
    let any = false;
    const out = list.map((item) => {
      const next = refreshCopy(item, configOf);
      if (next !== item) any = true;
      return next;
    });
    if (!any) return list;
    changed = true;
    return out;
  };
  const layout = layoutOf(workspace.layout);
  const sidebarLayout = layoutOf(workspace.sidebarLayout);
  const pages = Array.isArray(workspace.pages)
    ? workspace.pages.map((p) => {
        if (!p || !Array.isArray(p.layout)) return p;
        const l = layoutOf(p.layout);
        return l === p.layout ? p : { ...p, layout: l };
      })
    : workspace.pages;
  if (!changed) return workspace;
  return {
    ...workspace,
    ...(layout !== undefined ? { layout } : {}),
    ...(sidebarLayout !== undefined ? { sidebarLayout } : {}),
    ...(pages !== undefined ? { pages } : {}),
  };
}

/**
 * The dashboard being edited as it is now: its pages' and sidebar's live
 * layouts (the editor keeps unsaved edits in refs, not in the tab).
 */
export function withLiveLayouts(workspace, pageRefsMap, sidebarRef) {
  if (!workspace) return workspace;
  const pages = Array.isArray(workspace.pages)
    ? workspace.pages.map((page) => {
        const live =
          pageRefsMap &&
          pageRefsMap.current &&
          pageRefsMap.current[page.id] &&
          pageRefsMap.current[page.id].current &&
          pageRefsMap.current[page.id].current.layout;
        return Array.isArray(live) ? { ...page, layout: live } : page;
      })
    : workspace.pages;
  const side = sidebarRef && sidebarRef.current && sidebarRef.current.layout;
  return {
    ...workspace,
    ...(pages !== undefined ? { pages } : {}),
    ...(Array.isArray(side) ? { sidebarLayout: side } : {}),
  };
}

export default refreshWorkspaceDefaults;
