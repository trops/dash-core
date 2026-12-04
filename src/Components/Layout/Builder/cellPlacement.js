import { refreshCopy } from "../../../utils/refreshCopyDefaults";

/**
 * cellPlacement.js — whether a widget can go into a grid cell the user is
 * editing (lead-workspace release 6c: an empty cell's conversation). A cell
 * is only ever filled while it's empty, so trying again never replaces a
 * widget. Pure.
 *
 * @returns {null | "gone" | "taken"} null: it can go in; "gone": no such
 *   grid or cell; "taken": the cell has a widget (or another cell covers it)
 */
export function cellProblem(layout, gridItemId, cellNumber) {
  const grid = (Array.isArray(layout) ? layout : []).find(
    (item) => item && item.id === gridItemId,
  );
  if (!grid || !grid.grid) return "gone";
  const [row, col] = String(cellNumber || "")
    .split(".")
    .map((n) => Number(n));
  const rows = Number(grid.grid.rows) || 0;
  const cols = Number(grid.grid.cols) || 0;
  if (!row || !col || row > rows || col > cols) return "gone";
  const cell = grid.grid[cellNumber];
  if (cell && (cell.component != null || cell.hide)) return "taken";
  return null;
}

export default cellProblem;

/**
 * A copy after a swap to another widget (DASH-258): settings it followed
 * take the new widget's defaults; ones the user set come along. The same
 * rule as a revised widget (DASH-181), against the widget it is now.
 *
 * @param {object[]} layout     the page's layout after the swap
 * @param {*} widgetId          the swapped copy's id
 * @param {(item) => object|null} configOf  a widget's config now
 */
export function followNewWidget(layout, widgetId, configOf) {
  if (!Array.isArray(layout)) return layout;
  return layout.map((item) => {
    if (!item || String(item.id) !== String(widgetId)) return item;
    // A saved copy also names its widget in `componentName`, which
    // LayoutModel reads over `component`: left as the old one, the copy
    // turned back into the old widget in the panel and after a reload.
    const named =
      "componentName" in item && item.componentName !== item.component
        ? { ...item, componentName: item.component }
        : item;
    return refreshCopy(named, configOf);
  });
}

/**
 * Whether a swap would change nothing: the copy is already that widget (the
 * Widget Builder updated it in place). Swapping then would only write the
 * page back as the builder last saw it, putting back defaults the update
 * just changed (DASH-257). Pure.
 */
export function alreadyThere(layout, widgetId, component) {
  if (!component || widgetId == null) return false;
  const copy = (Array.isArray(layout) ? layout : []).find(
    (item) => item && String(item.id) === String(widgetId),
  );
  return !!copy && copy.component === component;
}
