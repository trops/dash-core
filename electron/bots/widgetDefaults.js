/**
 * widgetDefaults.js — what an update to a widget does to the settings of
 * the copies already on dashboards (DASH-252, item 3 of DASH-181).
 *
 * When the Builder updates a widget in place and one of its settings'
 * defaults changes, each placed copy either follows the new default (the
 * user never set that setting) or keeps its own value and is offered the
 * new one in its settings (src/utils/defaultChanges.js). The build's report
 * says which, so the lead's summary names every changed default and what
 * happened to the copies.
 *
 * Configs are read with configDiff's parser — never executed.
 */
"use strict";

const { parseDashConfig } = require("../utils/dashConfigParser");
const { settingsOf } = require("./configDiff");

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Settings whose default changed between two .dash.js sources:
 * [{ key, label, from, to }]. Unreadable source: [].
 */
function changedDefaults(oldSource, newSource) {
  const before = parseDashConfig(oldSource || "");
  const after = parseDashConfig(newSource || "");
  if (!before.ok || !after.ok) return [];
  const a = settingsOf(before.config || {});
  const b = settingsOf(after.config || {});
  const out = [];
  for (const key of Object.keys(a)) {
    const o = a[key] || {};
    const n = b[key];
    if (!n || !("defaultValue" in o) || !("defaultValue" in n)) continue;
    if (same(o.defaultValue, n.defaultValue)) continue;
    out.push({
      key,
      label: n.displayName || o.displayName || key,
      from: o.defaultValue,
      to: n.defaultValue,
    });
  }
  return out;
}

/** Every placed copy of a widget, across dashboards and their pages. */
function copiesOf(workspaces, component) {
  const out = [];
  const seen = new Set();
  // A copy saved before its name was scoped goes by the bare name.
  const bare = String(component).split(".").pop();
  const isIt = (c) => c === component || c === bare;
  const walk = (items, wsId) => {
    for (const item of items || []) {
      if (!item || !isIt(item.component)) continue;
      const key = `${wsId}:${item.uuid || item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
  };
  for (const ws of workspaces || []) {
    if (!ws) continue;
    walk(ws.layout, ws.id);
    for (const page of ws.pages || []) walk(page && page.layout, ws.id);
  }
  return out;
}

/**
 * Each changed default with what happens to the placed copies:
 * { key, label, from, to, follow, keep } — `keep`: copies the user set
 * that setting on (they keep theirs and are offered the new one).
 */
function withCopies(changes, copies) {
  return changes.map((c) => {
    let keep = 0;
    for (const item of copies) {
      const set = Array.isArray(item.userPrefsSet) ? item.userPrefsSet : [];
      if (set.includes(c.key)) keep += 1;
    }
    return { ...c, follow: copies.length - keep, keep };
  });
}

/**
 * For the build's update step: the installed widget's config against the
 * draft's, and the copies on dashboards. Never throws: [] when it can't
 * tell.
 * @param {{ previewConfig, workspaces }} deps
 */
async function defaultChangesOf(deps, { draft, component }) {
  try {
    if (!deps || !deps.previewConfig || !draft || !component) return [];
    const [before, after] = await Promise.all([
      deps.previewConfig({ component }),
      deps.previewConfig({ draft }),
    ]);
    if (!before || !after) return [];
    const changes = changedDefaults(before.configCode, after.configCode);
    if (!changes.length) return [];
    const all = deps.workspaces ? (await deps.workspaces()) || [] : [];
    return withCopies(changes, copiesOf(all, component));
  } catch (_e) {
    return [];
  }
}

/**
 * A placed copy's settings without the ones that only hold the default it
 * follows (DASH-181): a value it saved because it was the default — the
 * user never set it — isn't the copy's own, so a preview of a revised
 * widget shows the new default there, as the dashboard will. A copy saved
 * before defaults were tracked keeps everything.
 */
function ownSettings(item) {
  const prefs = (item && item.userPrefs) || null;
  if (!prefs) return null;
  const recorded = (item && item.userPrefsDefaults) || {};
  const set = Array.isArray(item.userPrefsSet) ? item.userPrefsSet : [];
  const out = {};
  for (const [key, value] of Object.entries(prefs)) {
    const follows =
      Object.prototype.hasOwnProperty.call(recorded, key) &&
      !set.includes(key) &&
      same(value, recorded[key]);
    if (!follows) out[key] = value;
  }
  return out;
}

module.exports = {
  changedDefaults,
  copiesOf,
  withCopies,
  defaultChangesOf,
  ownSettings,
};
