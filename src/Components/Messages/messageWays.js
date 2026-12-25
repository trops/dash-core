/**
 * The ways Dash reaches the user, for the screens that pick one (bot-teams
 * TEAM-018 AC31, app-navigation AC22). `null` picked follows the default.
 */
import { useCallback, useEffect, useState } from "react";

export const MAC_WAY = { id: "mac", kind: "mac", name: "This Mac" };

/** After a way is added or the Notifications page is saved. */
export const WAYS_CHANGED = "dash:message-ways-changed";
export const waysChanged = () =>
  window.dispatchEvent(new CustomEvent(WAYS_CHANGED));

const notificationsApi = () =>
  (typeof window !== "undefined" &&
    window.mainApi &&
    window.mainApi.notifications) ||
  null;

export const DEFAULT_SETTINGS = {
  ways: [MAC_WAY],
  defaultWay: "mac",
  when: { approval: true, failed: true, finished: false, budget: true },
  hours: { on: false, days: "weekdays", from: "09:00", to: "17:00" },
  problems: {},
};

/** Settings › Notifications' message settings, with what's missing filled. */
export const readSettings = (p) => ({
  ways: p && p.ways && p.ways.length ? p.ways : DEFAULT_SETTINGS.ways,
  defaultWay: (p && p.defaultWay) || DEFAULT_SETTINGS.defaultWay,
  when: { ...DEFAULT_SETTINGS.when, ...((p && p.when) || {}) },
  hours: { ...DEFAULT_SETTINGS.hours, ...((p && p.hours) || {}) },
  problems: (p && p.problems) || {},
});

// As last read, so a picker that opens doesn't show the defaults first.
let last = DEFAULT_SETTINGS;

/** The message settings as saved, kept fresh. */
export function useMessageSettings() {
  const [settings, setSettings] = useState(last);
  const load = useCallback(() => {
    const api = notificationsApi();
    if (!api || !api.getPreferences) return Promise.resolve();
    return Promise.resolve(api.getPreferences())
      .then((p) => {
        last = readSettings(p);
        setSettings(last);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const on = [WAYS_CHANGED, "dash:settings-closed"];
    on.forEach((e) => window.addEventListener(e, load));
    return () => on.forEach((e) => window.removeEventListener(e, load));
  }, [load]);
  return settings;
}

/** The ways ticked for `picked`: its own, else the default. */
export function tickedWays(picked, { ways, defaultWay }) {
  if (!Array.isArray(picked)) return defaultWay ? [defaultWay] : [];
  const known = picked.filter((id) => ways.some((w) => w.id === id));
  // Every one picked was taken away since: the default, as it's sent.
  return picked.length && !known.length && defaultWay ? [defaultWay] : known;
}

/**
 * The settings as "Ask me in" reads them: with "A bot needs my OK" off,
 * nothing is sent unless a way is picked, so there's no default.
 */
export const forAsking = (settings) =>
  settings.when.approval ? settings : { ...settings, defaultWay: null };

/** `picked` with one way ticked or unticked; just the default is null. */
export function toggleWay(picked, id, settings) {
  const now = tickedWays(picked, settings);
  const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
  if (next.length === 1 && next[0] === settings.defaultWay) return null;
  if (!next.length && !settings.defaultWay) return null;
  return settings.ways.map((w) => w.id).filter((x) => next.includes(x));
}

/** "Telegram, Slack", or "only in Dash" with none ticked. */
export function wayNames(picked, settings) {
  const ids = tickedWays(picked, settings);
  return (
    settings.ways
      .filter((w) => ids.includes(w.id))
      .map((w) => w.name)
      .join(", ") || "only in Dash"
  );
}

/** What "Same as my Notifications settings" means now. */
export function endsSay(settings) {
  const { failed, finished } = settings.when;
  const where = `in ${wayNames(null, settings)}`;
  if (failed && finished)
    return `Your settings now: every job that ends, ${where}.`;
  if (failed)
    return `Your settings now: jobs that fail, not ones that finish, ${where}.`;
  if (finished)
    return `Your settings now: jobs that finish, not ones that fail, ${where}.`;
  return "Your settings now: no messages when jobs end.";
}
