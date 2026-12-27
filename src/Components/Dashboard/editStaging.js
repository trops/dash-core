/**
 * Edit-mode staging helpers (create-entry CRE-006 AC6).
 *
 * While a dashboard is being edited, every change waits for Save. Save reads
 * each page's layout from `pageRefsMap` and the pinned sidebar's layout from
 * `sidebarWorkspaceRef` (LayoutBuilder keeps those current), so a change made
 * outside LayoutBuilder — a provider pick, a Dashboard Config bulk edit, a
 * grid ↔ sidebar move — must be mirrored into them or Save writes the stale
 * layout.
 */
import { followReplacedSince } from "../../utils/widgetSwap";

/**
 * Mirror a workspace's page layouts and sidebar layout into Save's refs.
 * Updates an existing page ref in place (a mounted LayoutBuilder holds that
 * object), and creates one for a page that has none yet.
 *
 * @param {object|null} ws
 * @param {{ pageRefsMap: { current: object },
 *           sidebarWorkspaceRef: { current: object|null } }} refs
 */
export function syncLayoutRefs(ws, { pageRefsMap, sidebarWorkspaceRef }) {
  if (!ws) return;
  if (Array.isArray(ws.sidebarLayout)) {
    sidebarWorkspaceRef.current = {
      ...(sidebarWorkspaceRef.current || {}),
      layout: ws.sidebarLayout,
    };
  }
  if (!Array.isArray(ws.pages)) return;
  for (const page of ws.pages) {
    if (!page || !page.id || !Array.isArray(page.layout)) continue;
    if (!pageRefsMap.current[page.id]) {
      pageRefsMap.current[page.id] = { current: null };
    }
    pageRefsMap.current[page.id].current = {
      ...(pageRefsMap.current[page.id].current || {}),
      layout: page.layout,
    };
  }
}

/**
 * Dashboard settings › General (DASH-333) while editing: the editor's Save
 * reads name, folder, theme and the layout switches from its working copy
 * (`currentWorkspaceRef.current`), so the saved values go there too.
 *
 * @param {object|null} target  the editor's working copy
 * @param {object} ws  the workspace with the settings applied
 * @param {{ general?: object }} changes  the window's onSaveAll changes
 */
export function copyGeneral(target, ws, changes) {
  const general = (changes && changes.general) || {};
  if (!target || !ws) return;
  for (const k of [
    "name",
    "menuId",
    "themeKey",
    "sidebarEnabled",
    "widgetSpacing",
  ]) {
    if (k in general) target[k] = ws[k];
  }
}

/**
 * Dashboard settings › General saved while viewing: Scrollable is read from
 * the page refs first, so they're mirrored; a new name or folder shows in
 * the nav once the list reloads, so `reload` is returned to run after the
 * save (else undefined).
 */
export function generalSaved(changes, ws, refs, reload) {
  const general = (changes && changes.general) || {};
  if ("scrollable" in general) syncLayoutRefs(ws, refs);
  return "name" in general || "menuId" in general ? reload : undefined;
}

/**
 * The shown dashboard after a page's LayoutBuilder edited it: that page's
 * layout, and the workspace-level `selectedProviders` (layer 2, written by a
 * widget's own settings). A widget that became another in its cell takes the
 * listeners on the other pages and the pinned sidebar with it (US-013 AC8);
 * those are mirrored into Save's refs.
 */
export function withEditedPage(tab, pageId, updated, refs) {
  const ws = tab && tab.workspace;
  if (!ws || !updated) return tab;
  const pages = Array.isArray(ws.pages)
    ? ws.pages.map((p) =>
        p && p.id === pageId ? { ...p, layout: updated.layout } : p,
      )
    : ws.pages;
  const next = followReplacedSince(ws, {
    ...ws,
    pages,
    selectedProviders: updated.selectedProviders ?? ws.selectedProviders,
  });
  if (next.pages !== pages || next.sidebarLayout !== ws.sidebarLayout)
    syncLayoutRefs(next, refs);
  return { ...tab, workspace: next };
}
