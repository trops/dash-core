/**
 * providerChanges.js — tells the main process when a saved connection
 * changed, so what already runs with it can pick the change up.
 *
 *   { appId, name, was, removed }
 *     was      the old name, when the save renamed it
 *     removed  the connection was deleted
 */
"use strict";

const listeners = new Set();

/** @returns {() => void} stop listening */
function onProviderChanged(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** A listener's failure never gets in the way of the save. */
function providerChanged(change) {
  for (const fn of listeners) {
    try {
      fn(change);
    } catch (err) {
      console.warn("[providerChanges] listener failed:", err && err.message);
    }
  }
}

/**
 * What a sign-in was made for: the server config and the provider's fields
 * (URL, client id, …). A "Fetch Tools" sign-in only goes to a provider saved
 * with exactly these — never to another server or account.
 */
function signInFingerprint(mcpConfig, credentials) {
  const stable = (v) =>
    Array.isArray(v)
      ? v.map(stable)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, stable(v[k])]),
          )
        : v;
  return require("crypto")
    .createHash("sha256")
    .update(JSON.stringify(stable({ mcpConfig, credentials })))
    .digest("hex");
}

/**
 * Whether a saved connection's sign-in stays when it's saved again: not when
 * its server's address changed, unless the sign-in was made for the new one
 * ("Authorize" before "Save"). A sign-in from before it kept its server's
 * address (`server`) counts as made for the address saved with it.
 */
function keepsSignIn(entry, mcpConfig, decryptText) {
  if (!entry || !entry.oauth) return false;
  const before = entry.mcpConfig && entry.mcpConfig.url;
  const now = mcpConfig && mcpConfig.url;
  if (!before || !now || before === now) return true;
  try {
    return JSON.parse(decryptText(entry.oauth)).server === now;
  } catch (_e) {
    return false;
  }
}

/**
 * A connection being saved: when its key or settings last changed goes on
 * its entry (setupChangedAt), so a conversation that used it can be told.
 * Its allowed tools and default flag don't count: every run reads them.
 *
 * @param {object} entry  what will be saved (changed here)
 * @param {object} old    what was saved, {} for a new connection
 * @param {{ change, was, credentials, keyChanged, decryptText }}
 *   opts  was: the old name on a rename; keyChanged: a connected account's
 *   new key, which isn't kept here to compare
 * @returns {() => void} announces it, once it's saved
 */
function noteSetupChange(entry, old, opts) {
  const { change, was, credentials, keyChanged } = opts;
  let changed = false;
  if (old.credentials) {
    const before = opts.decryptText(old.credentials);
    changed =
      !!keyChanged ||
      before === null ||
      signInFingerprint(old.mcpConfig, JSON.parse(before)) !==
        signInFingerprint(entry.mcpConfig, credentials);
  }
  if (changed) entry.setupChangedAt = new Date().toISOString();
  else if (old.setupChangedAt) entry.setupChangedAt = old.setupChangedAt;
  return () => {
    if (changed || was) providerChanged({ ...change, ...(was ? { was } : {}) });
  };
}

module.exports = {
  onProviderChanged,
  providerChanged,
  noteSetupChange,
  signInFingerprint,
  keepsSignIn,
};
