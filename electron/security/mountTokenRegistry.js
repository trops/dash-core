/**
 * mountTokenRegistry.js
 *
 * Trusted root of widget identity at the IPC boundary. Each time
 * `WidgetFactory` mounts a widget it calls
 * `framework:register-widget-mount`, which calls `register(widgetId)`
 * here. The returned token is baked into the widget's bound API
 * (`makeBoundApi`) and sent on every gated IPC call. Gates resolve the
 * widgetId via `lookup(token)` instead of trusting whatever the
 * renderer claims.
 *
 * Why server-generated tokens: the renderer-supplied widgetId path was
 * the original consent-bypass surface. Tokens are produced by
 * `crypto.randomBytes(24)` here (192 bits) and are NEVER accepted from
 * the renderer — the renderer can only present tokens it received from
 * a prior `register` call. A widget cannot fabricate a token for
 * another widgetId.
 *
 * Limit: in single-renderer (one BrowserWindow shared across all
 * widgets), a malicious widget can still walk the React fiber tree to
 * find another widget's bound API and call its functions — the bound
 * function fires IPC with the *victim's* token. Fully closing that
 * residual requires per-widget BrowserView (multi-week refactor). The
 * token model raises the bar from "type a widgetId string" to "walk
 * the fiber tree and call another widget's bound function," which is
 * a deliberate malicious step that's visible at install-time review.
 */
"use strict";

const crypto = require("crypto");

// token → { widgetId, instanceId }. instanceId ("<dashboardId>:<uuid>") names
// the one placed widget the mount belongs to, so MCP grants can be kept per
// widget instead of per widget type (DASH-46). null when the caller didn't
// send one.
const _byToken = new Map();

function _generateToken() {
  // 24 random bytes = 48 hex chars = 192 bits of entropy. More than
  // enough; collision probability is negligible.
  return crypto.randomBytes(24).toString("hex");
}

/**
 * Register a widgetId mount and return a fresh token bound to it.
 * @param {string} widgetId
 * @param {string} [instanceId] the placed widget ("<dashboardId>:<uuid>");
 *   anything but a non-empty string is stored as null.
 * @returns {string} token
 */
function register(widgetId, instanceId) {
  if (typeof widgetId !== "string" || widgetId.length === 0) {
    throw new Error(
      "mountTokenRegistry.register: widgetId must be a non-empty string",
    );
  }
  let token = _generateToken();
  // Defensive — collision is astronomically unlikely but if it did
  // happen we'd silently overwrite a valid mapping. Regenerate.
  while (_byToken.has(token)) {
    token = _generateToken();
  }
  _byToken.set(token, {
    widgetId,
    instanceId:
      typeof instanceId === "string" && instanceId.length > 0
        ? instanceId
        : null,
  });
  return token;
}

/**
 * Resolve a token to the widgetId it was bound to.
 * @param {string} token
 * @returns {string|null}
 */
function lookup(token) {
  const identity = lookupIdentity(token);
  return identity ? identity.widgetId : null;
}

/**
 * Resolve a token to the widget type and placed instance it was bound to.
 * @param {string} token
 * @returns {{ widgetId: string, instanceId: string|null } | null}
 */
function lookupIdentity(token) {
  if (typeof token !== "string") return null;
  const entry = _byToken.get(token);
  return entry
    ? { widgetId: entry.widgetId, instanceId: entry.instanceId }
    : null;
}

/**
 * Drop a token. Silent no-op for unknown tokens or non-strings —
 * unregister is called from unmount cleanup paths and should never
 * throw.
 * @param {string} token
 */
function unregister(token) {
  if (typeof token !== "string") return;
  if (_byToken.delete(token)) _noteUnmounted(token);
}

// Tokens dropped in the last minute (DASH-260). A widget that unmounts —
// a save that remounts the dashboard, a remix swapping a copy — can have a
// call still on its way; it reaches the gate after its token is gone.
// That isn't an unverifiable widget: the gates say it was unmounted, and
// the renderer doesn't record it as a widget problem.
const UNMOUNTED_FOR_MS = 60 * 1000;
const UNMOUNTED_MAX = 500;
const _unmounted = new Map();

function _noteUnmounted(token, now = Date.now()) {
  _unmounted.set(token, now);
  for (const [t, at] of _unmounted) {
    if (_unmounted.size <= UNMOUNTED_MAX && now - at <= UNMOUNTED_FOR_MS) break;
    _unmounted.delete(t);
  }
}

/** Whether this token belonged to a widget that unmounted a moment ago. */
function wasUnmounted(token, now = Date.now()) {
  if (typeof token !== "string") return false;
  const at = _unmounted.get(token);
  return typeof at === "number" && now - at <= UNMOUNTED_FOR_MS;
}

/** The refusal for a call whose widget unmounted before it ran. */
const UNMOUNTED_REASON = "the widget was unmounted before its call ran";

/** Test-only — clears the registry between cases. */
function _resetForTests() {
  _byToken.clear();
  _unmounted.clear();
}

module.exports = {
  register,
  lookup,
  lookupIdentity,
  unregister,
  wasUnmounted,
  UNMOUNTED_REASON,
  _resetForTests,
};
