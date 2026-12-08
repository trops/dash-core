/**
 * shownDashboard — the one dashboard on screen (DASH-292). The bottom tab
 * bar and its open-tabs model are gone: the left nav lists every
 * dashboard, and the Manage pages open in Settings. What's shown is
 * `{ id, name, workspace }` or null.
 *
 * Pure: returns new state; DashboardStage applies it.
 */

const sameId = (a, b) => a != null && b != null && Number(a) === Number(b);

/**
 * Fresh dashboards in: the shown one takes the new data. A deleted one
 * stops showing (null) — unless it was never saved (loaded from a file,
 * still being edited): it isn't in the list and stays.
 */
export function syncShown(shown, workspaces, unsaved = false) {
  if (!shown || !shown.workspace) return shown;
  const fresh = (workspaces || []).find((w) => sameId(w.id, shown.id));
  if (fresh) {
    return { ...shown, name: fresh.name || shown.name, workspace: fresh };
  }
  return unsaved ? shown : null;
}

/**
 * The dashboard to show from a saved session: the one that was shown, or —
 * from a session saved with tabs — the last one still there. Manage page
 * ids ("page:bots") and deleted dashboards match nothing.
 */
export function restoreShown(state, workspaces = []) {
  if (!state) return null;
  const find = (id) => workspaces.find((w) => w.id === id) || null;
  const active = state.activeTabId != null ? find(state.activeTabId) : null;
  if (active) return active;
  const ids = Array.isArray(state.openTabIds) ? state.openTabIds : [];
  for (let i = ids.length - 1; i >= 0; i -= 1) {
    const ws = find(ids[i]);
    if (ws) return ws;
  }
  return null;
}

/**
 * The left nav's attention counts: how many things need you on each
 * dashboard ({ "7": 2 }), from the Planner's Inbox items (useNeedsYou).
 */
export function needsByDashboard(items) {
  const out = {};
  for (const it of items || []) {
    if (!it || it.dashboard == null || it.dashboard === "") continue;
    const key = String(it.dashboard);
    out[key] = (out[key] || 0) + 1;
  }
  return out;
}
