import { deepCopy } from "@trops/dash-react";
import {
  NOT_IN_A_FOLDER,
  folderOf,
  sameId,
  withFolder,
} from "./dashboardFolders";

/** What a dragged dashboard carries: its id (Settings › Dashboards, nav). */
export const DRAG_TYPE = "application/x-dash-dashboard";

/** Is this drag a dashboard? */
export const dragsDashboard = (e) =>
  Array.from((e.dataTransfer && e.dataTransfer.types) || []).includes(
    DRAG_TYPE,
  );

/**
 * What makes a row carry its dashboard. The layout editor's drag code
 * (react-dnd) listens on the whole window: it cancels a drag it didn't start
 * and throws on its drop, so these events stop here.
 */
export const dragProps = (ws, onDrag = () => {}) => ({
  draggable: true,
  onDragStart: (e) => {
    e.stopPropagation();
    e.dataTransfer.setData(DRAG_TYPE, String(ws.id));
    e.dataTransfer.effectAllowed = "move";
    // After the browser took the drag: changing the list now can end it.
    setTimeout(() => onDrag(true), 0);
  },
  onDragEnd: (e) => {
    e.stopPropagation();
    onDrag(false);
  },
});

/**
 * What takes a dropped dashboard: `onOver(true|false)` while one is over it,
 * `onDrop(id)`. Anything else dragged over it is left alone.
 */
export const dropProps = ({ onOver, onDrop }) => ({
  onDragOver: (e) => {
    if (!dragsDashboard(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    onOver(true);
  },
  onDragLeave: (e) => {
    // Moving over its own rows isn't leaving.
    if (!e.currentTarget.contains(e.relatedTarget)) onOver(false);
  },
  onDrop: (e) => {
    if (!dragsDashboard(e)) return;
    e.preventDefault();
    e.stopPropagation();
    onOver(false);
    const id = e.dataTransfer.getData(DRAG_TYPE);
    if (id) onDrop(id);
  },
});

/** A dashboard cleaned of runtime-only widgetConfig before saving. */
export function forSave(ws) {
  const copy = deepCopy(ws);
  copy.layout = (copy.layout || []).map((item) => {
    const cleaned = { ...item };
    delete cleaned.widgetConfig;
    return cleaned;
  });
  return copy;
}

/**
 * A dashboard dropped on a folder (or on Uncategorized).
 *
 * @returns {{ ws, folder: object|null, moved }|null}  `moved`: the dashboard
 *   as it's saved; null when nothing changes (already there, or either is
 *   gone)
 */
export function dashboardMove(wsId, targetKey, workspaces, menuItems) {
  const ws = workspaces.find((w) => String(w.id) === String(wsId));
  if (!ws) return null;
  const out = targetKey === NOT_IN_A_FOLDER;
  const folder = out ? null : menuItems.find((m) => sameId(m.id, targetKey));
  if (!out && !folder) return null;
  const now = folderOf(ws, menuItems);
  if (folder ? now && sameId(now.id, folder.id) : !now) return null;
  return { ws, folder, moved: withFolder(ws, folder) };
}
