/**
 * dashboardsList — the list column of Settings › Dashboards (DASH-301, the
 * mockup): every folder A–Z as a group with its dashboards under it, then
 * "Not in a folder" with the rest, each newest first. Pure.
 */
import {
  folderOf,
  newestFirst,
  sameId,
  sortedFolders,
} from "../../utils/dashboardFolders";

export const ALL = "all";
export const NEEDS_ATTENTION = "needs";

/** What needs the user on a dashboard: unset providers + bot approvals. */
export const attentionCount = (summary, approvals = 0) =>
  ((summary && summary.unresolvedProviders) || 0) + (approvals || 0);

/**
 * @param {object}   o
 * @param {Array}    o.workspaces
 * @param {Array}    o.menuItems     the folders
 * @param {Map}      o.summaries     id → dashboardSummary
 * @param {Function} o.approvalsFor  id → waiting approvals
 * @param {string}   o.query         matches dashboard, widget or folder names
 * @param {string}   o.filter        ALL | NEEDS_ATTENTION
 * @returns {{ folders: Array<{ folder, items, total }>, loose: Array }}
 */
export function dashboardsList({
  workspaces = [],
  menuItems = [],
  summaries = new Map(),
  approvalsFor = () => 0,
  query = "",
  filter = ALL,
}) {
  const q = (query || "").trim().toLowerCase();
  const needs = (ws) =>
    attentionCount(summaries.get(ws.id), approvalsFor(ws.id)) > 0;
  const matches = (ws) => {
    if (filter === NEEDS_ATTENTION && !needs(ws)) return false;
    if (!q) return true;
    const s = summaries.get(ws.id);
    return [
      ws.name || "",
      ...(s ? s.widgets.map((w) => `${w.name} ${w.component || ""}`) : []),
    ]
      .join(" ")
      .toLowerCase()
      .includes(q);
  };
  const ordered = newestFirst(workspaces);
  const filtering = !!q || filter === NEEDS_ATTENTION;

  const folders = sortedFolders(menuItems)
    .map((folder) => {
      const all = ordered.filter((ws) => sameId(ws.menuId, folder.id));
      // A folder whose name matches shows with all its dashboards.
      const named =
        !!q &&
        filter !== NEEDS_ATTENTION &&
        (folder.name || "").toLowerCase().includes(q);
      const items = named ? all : all.filter(matches);
      const shown = !filtering || named || items.length > 0;
      return shown ? { folder, items, total: all.length } : null;
    })
    .filter(Boolean);
  const loose = ordered
    .filter((ws) => !folderOf(ws, menuItems))
    .filter(matches);
  return { folders, loose };
}
