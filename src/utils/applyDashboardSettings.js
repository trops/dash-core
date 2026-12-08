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
 * @param {{ bindings?: Array<{widgetId, providerType, providerName}>,
 *           listeners?: { adds?: Array, removes?: Array },
 *           prefs?: Array<{widgetId, key, value}> }} changes
 * @returns {object}
 */
export function applyDashboardSettings(workspace, changes = {}) {
  if (!workspace) return workspace;
  const { bindings = [], listeners = {}, prefs = [] } = changes || {};
  let next = workspace;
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
  return next;
}

/** True when a Save has nothing to change. */
export function noDashboardSettings(changes = {}) {
  const { bindings = [], listeners = {}, prefs = [] } = changes || {};
  return (
    bindings.length === 0 &&
    ((listeners && listeners.adds) || []).length === 0 &&
    ((listeners && listeners.removes) || []).length === 0 &&
    prefs.length === 0
  );
}
