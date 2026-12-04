/**
 * defaultChanges.js — a widget's new setting defaults reach the copies
 * already on dashboards (DASH-181).
 *
 * A placed widget saves its settings (`userPrefs`), and a saved value always
 * won over the widget's defaults. So when a widget was revised and a
 * setting's default changed ("Send to Lead" → "Add factory-dash"), every
 * copy kept the old text, though the user never chose it.
 *
 * Each copy now keeps:
 *   - `userPrefsDefaults`: { key: the default it last had } — what "never
 *     changed by the user" means for that copy;
 *   - `userPrefsSet`: [keys the user set themselves] (settings panel), so a
 *     value the user typed that happens to equal the default is still theirs.
 *
 * On load, for each setting whose default changed since:
 *   - never set by the user and still the old default → the new default;
 *   - set by the user → kept, and listed in `defaultChanges` so the
 *     settings panel can offer the new one.
 * A copy saved before this has no record: its defaults are recorded now and
 * it follows changes from then on.
 *
 * Pure.
 */

const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * @param {object} p
 * @param {object} p.userConfig        the widget's userConfig now
 * @param {object} p.userPrefs         the copy's settings, defaults filled in
 * @param {object} [p.savedPrefs]      what the copy saved (no defaults)
 * @param {object} [p.recorded]        its userPrefsDefaults
 * @param {string[]} [p.userSet]       its userPrefsSet
 * @returns {{ userPrefs, userPrefsDefaults, updated: string[],
 *   defaultChanges: { key, label, value, from, to }[] }}
 */
export function applyDefaultChanges({
  userConfig = {},
  userPrefs = {},
  savedPrefs = {},
  recorded = null,
  userSet = [],
} = {}) {
  const prefs = { ...(userPrefs || {}) };
  const nextDefaults = {};
  const updated = [];
  const defaultChanges = [];
  const mine = new Set(Array.isArray(userSet) ? userSet : []);
  for (const key of Object.keys(userConfig || {})) {
    const field = userConfig[key] || {};
    if (!has(field, "defaultValue")) continue;
    const now = field.defaultValue;
    if (!has(recorded, key)) {
      nextDefaults[key] = now;
      continue;
    }
    const was = recorded[key];
    if (same(was, now)) {
      nextDefaults[key] = was;
      continue;
    }
    const saved = has(savedPrefs, key) ? savedPrefs[key] : undefined;
    const untouched =
      !mine.has(key) && (saved === undefined || same(saved, was));
    if (untouched) {
      prefs[key] = now;
      nextDefaults[key] = now;
      updated.push(key);
    } else {
      // Theirs: kept until they choose. The old default stays recorded,
      // so it's offered again until answered.
      nextDefaults[key] = was;
      defaultChanges.push({
        key,
        label: field.displayName || key,
        value: saved,
        from: was,
        to: now,
      });
    }
  }
  return {
    userPrefs: prefs,
    userPrefsDefaults: nextDefaults,
    updated,
    defaultChanges,
  };
}

/**
 * The user set a setting (settings panel): it's theirs from now on.
 * Returns the new list.
 */
export function markUserSet(userSet, key) {
  const list = Array.isArray(userSet) ? userSet : [];
  return list.includes(key) ? list : [...list, key];
}

/**
 * Answer an offered new default: `use` takes it (and the setting follows
 * defaults again); otherwise their value stays and the offer goes.
 * Returns the item's new { userPrefs, userPrefsDefaults, userPrefsSet }.
 */
export function answerDefaultChange(item, change, use) {
  const userPrefs = { ...((item && item.userPrefs) || {}) };
  const userPrefsDefaults = {
    ...((item && item.userPrefsDefaults) || {}),
    [change.key]: change.to,
  };
  let userPrefsSet = Array.isArray(item && item.userPrefsSet)
    ? item.userPrefsSet
    : [];
  if (use) {
    userPrefs[change.key] = change.to;
    userPrefsSet = userPrefsSet.filter((k) => k !== change.key);
  }
  return { userPrefs, userPrefsDefaults, userPrefsSet };
}

/** "Your Button label is still 'Send to Lead'; the new default is 'Add factory-dash'." */
export function defaultChangeText(change) {
  const show = (v) => (typeof v === "string" ? `'${v}'` : JSON.stringify(v));
  return `Your ${change.label} is still ${show(change.value)}; the new default is ${show(change.to)}.`;
}

/**
 * What an update did to the copies on dashboards, one sentence per changed
 * default (DASH-252): "Button label now defaults to 'Read v2' (was 'Read
 * v1'): 2 copies show it now; 1 keeps its own and offers it in its
 * settings." From the build's made.defaultChanges ({ key, label, from, to,
 * follow, keep }).
 */
export function defaultChangeSummary(changes = []) {
  const show = (v) => (typeof v === "string" ? `'${v}'` : JSON.stringify(v));
  const copies = (n) => `${n} ${n === 1 ? "copy" : "copies"}`;
  return (Array.isArray(changes) ? changes : [])
    .filter((c) => c && c.key)
    .map((c) => {
      const follow = Number(c.follow) || 0;
      const keep = Number(c.keep) || 0;
      const what = [];
      if (follow)
        what.push(
          `${copies(follow)} ${follow === 1 ? "shows" : "show"} it now`,
        );
      if (keep) {
        what.push(
          `${keep === 1 ? "1 keeps its own value" : `${keep} keep their own values`} and ${keep === 1 ? "offers" : "offer"} the new one in ${keep === 1 ? "its" : "their"} settings`,
        );
      }
      const head = `${c.label || c.key} now defaults to ${show(c.to)} (was ${show(c.from)})`;
      return what.length
        ? `${head}: ${what.join("; ")}.`
        : `${head}. It isn't on a dashboard yet.`;
    });
}

/**
 * A placed copy's own settings: without values that only hold the default
 * it follows (the user never set them). What a change to the widget starts
 * from, so its preview shows a revised default where the dashboard will
 * (DASH-252). Same rule as electron/bots/widgetDefaults.js ownSettings.
 */
export function ownPrefs(item) {
  const prefs = (item && item.userPrefs) || null;
  if (!prefs) return null;
  const recorded = (item && item.userPrefsDefaults) || {};
  const set = Array.isArray(item.userPrefsSet) ? item.userPrefsSet : [];
  const out = {};
  for (const [key, value] of Object.entries(prefs)) {
    const follows =
      has(recorded, key) && !set.includes(key) && same(value, recorded[key]);
    if (!follows) out[key] = value;
  }
  return out;
}

export default applyDefaultChanges;
