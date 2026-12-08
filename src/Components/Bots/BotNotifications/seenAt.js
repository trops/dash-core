/**
 * seenAt — when the Planner rail's Inbox was last looked at (its NEW), and
 * the dashboards' names by id. Kept from the old right-rail notifications
 * panel (BotNotificationsPanel), which DASH-292 removed: the Planner rail
 * (DASH-291) shows its sections in the Inbox and History tabs.
 */
import { useEffect, useRef, useState } from "react";

const SEEN_KEY = "dash:botNotifications:seenAt";

/** When the user last looked at the panel — a convenience, per device. */
export function readSeenAt() {
  try {
    return Number(window.localStorage.getItem(SEEN_KEY)) || 0;
  } catch (_e) {
    return 0;
  }
}
export function writeSeenAt(at) {
  try {
    window.localStorage.setItem(SEEN_KEY, String(at));
  } catch (_e) {
    // private window: NEW just isn't remembered
  }
}

/**
 * NEW: since the user last looked — read when it's opened, written when
 * it's closed (or goes away open). The Planner rail's Inbox (DASH-291).
 */
export function useSeenAt(collapsed) {
  const [seenAt, setSeenAt] = useState(() => readSeenAt());
  const wasCollapsed = useRef(collapsed);
  useEffect(() => {
    if (wasCollapsed.current && !collapsed) setSeenAt(readSeenAt());
    if (!wasCollapsed.current && collapsed) writeSeenAt(Date.now());
    wasCollapsed.current = collapsed;
  }, [collapsed]);
  useEffect(
    () => () => {
      if (!wasCollapsed.current) writeSeenAt(Date.now());
    },
    [],
  );
  return seenAt;
}

/** The dashboards' names by id: { "3": "Probe" }. */
export function dashboardNames(workspaces) {
  const out = {};
  for (const w of workspaces || []) {
    if (w && w.id != null) out[String(w.id)] = w.name || w.label || "";
  }
  return out;
}
