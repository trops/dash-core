import { createContext, useSyncExternalStore } from "react";

/**
 * The add flows' shared bits (DASH-315):
 *
 * - AddInPlaceContext: on for a dashboard being viewed (not edited, not a
 *   pop-out) — its empty cells have a quiet +.
 *   { workspaceId, dashboard, edit } or null.
 * - The lead's "Preview on dashboard" (the AddViaLead board): a ghost of
 *   the widget in the dashboard's first empty cell, until it's turned off.
 *
 * Doors to the gallery and the Try step are window events, as the other
 * doors are: `dash:add-widget` with { workspaceId, open: "gallery" |
 * "configure", query?, cell?, widgetKey?, settings? }.
 */
export const AddInPlaceContext = createContext(null);

function store(initial) {
  let value = initial;
  const subs = new Set();
  return {
    get: () => value,
    set: (next) => {
      value = next;
      subs.forEach((f) => f());
    },
    subscribe: (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
  };
}

const ghost = store(null);

/**
 * The previewed widget, { workspaceId, name, lines } or null, and setter.
 */
export function usePreviewGhost() {
  const value = useSyncExternalStore(ghost.subscribe, ghost.get, ghost.get);
  return [value, ghost.set];
}

export const previewGhost = ghost;

/** Open the gallery or the Try step (DashboardStage hears it). */
export function openAddWidget(detail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("dash:add-widget", { detail: detail || {} }),
  );
}
