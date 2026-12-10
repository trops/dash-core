import { DashboardModel } from "../../../Models";
import { GAPS, MAX_COLUMNS, ROW_SIZES } from "./gridShapeOptions";

/**
 * gridShape — the edit bar's Columns, Row height and Gap (DASH-314, the
 * EditMode board) on a page's grid, and where the rail's Add puts a
 * widget. Pure, except setGridShape, which works on a DashboardModel copy.
 */

/** The page's grid: its top grid, else the first one. */
export function mainGridOf(layout) {
  const list = (layout || []).filter((i) => i && i.grid && i.grid.rows);
  return list.find((i) => i.parent === 0) || list[0] || null;
}

/** "r.c" of the first empty, shown cell, reading across then down. */
export function firstFreeCell(grid) {
  if (!grid) return null;
  for (let r = 1; r <= (grid.rows || 0); r++) {
    for (let c = 1; c <= (grid.cols || 0); c++) {
      const cell = grid[`${r}.${c}`];
      if (!cell || (!cell.component && !cell.hide)) return `${r}.${c}`;
    }
  }
  return null;
}

export { GAPS, MAX_COLUMNS, ROW_SIZES };

/**
 * What the bar shows for a grid item: { cols, rowSize, gap }. rowSize is
 * "mixed" when its rows are sized differently (set one by one before).
 */
export function gridShapeOf(gridItem) {
  const grid = gridItem && gridItem.grid;
  if (!grid) return null;
  const modes = grid.rowModes || {};
  const heights = grid.rowHeights || {};
  const unit = grid.rowUnit || 300;
  const sizeOf = (r) => {
    const mode = modes[String(r)] || (Object.keys(modes).length ? "fixed" : "");
    if (!mode) return gridItem.scrollable ? "medium" : "fit";
    if (mode === "grow") return "fit";
    if (mode === "shrink") return "content";
    const px = unit * (heights[String(r)] || 1);
    const hit = ROW_SIZES.find((s) => s.unit === px);
    return hit ? hit.value : "mixed";
  };
  const sizes = new Set();
  for (let r = 1; r <= (grid.rows || 0); r++) sizes.add(sizeOf(r));
  return {
    cols: grid.cols || 1,
    rowSize: sizes.size === 1 ? [...sizes][0] : "mixed",
    gap: GAPS.some((g) => g.value === grid.gap) ? grid.gap : "gap-2",
  };
}

/**
 * The workspace with the grid's shape changed: `cols` (columns are added
 * or taken off at the right; one holding a widget isn't taken off),
 * `rowSize` (a ROW_SIZES value) or `gap` (a GAPS value).
 * @returns {{ workspace: object|null, error: string|null }}
 */
export function setGridShape(workspace, gridId, { cols, rowSize, gap } = {}) {
  // Only Columns goes through the model (it moves cells); Row height and
  // Gap change the grid's own settings, nothing else.
  const model = cols != null ? new DashboardModel(workspace) : null;
  const find = () =>
    ((model ? model.workspace() : workspace).layout || []).find(
      (i) => i && i.id === gridId,
    );
  let grid = find();
  if (!grid || !grid.grid) return { workspace: null, error: null };
  let error = null;
  if (model) {
    const want = Math.max(1, Math.min(MAX_COLUMNS, Number(cols) || 1));
    while (grid.grid.cols < want) {
      if (!model.addGridColumn(gridId, grid.grid.cols)) break;
      grid = find();
    }
    while (grid.grid.cols > want) {
      const last = grid.grid.cols;
      let used = false;
      for (let r = 1; r <= grid.grid.rows; r++) {
        const cell = grid.grid[`${r}.${last}`];
        if (cell && (cell.component || cell.hide)) used = true;
      }
      if (used) {
        error = `Column ${last} has a widget in it: move it or remove it first.`;
        break;
      }
      if (!model.deleteGridColumn(gridId, last)) break;
      grid = find();
    }
  }
  const next = model ? model.workspace() : workspace;
  const layout = (next.layout || []).map((i) => {
    if (!i || i.id !== gridId || !i.grid) return i;
    const g = { ...i.grid };
    if (gap && GAPS.some((x) => x.value === gap)) g.gap = gap;
    const size = ROW_SIZES.find((x) => x.value === rowSize);
    let scrollable = i.scrollable;
    if (size) {
      g.rowModes = {};
      g.rowHeights = {};
      for (let r = 1; r <= g.rows; r++) {
        g.rowModes[String(r)] = size.mode;
        g.rowHeights[String(r)] = 1;
      }
      if (size.unit) g.rowUnit = size.unit;
      // Fixed rows can be taller than the window: the page scrolls.
      scrollable = size.mode === "fixed" ? true : i.scrollable;
    }
    return { ...i, grid: g, scrollable };
  });
  return { workspace: { ...next, layout }, error };
}

/**
 * The edit rail's Add and the edit bar's grid shape, for a page's
 * LayoutBuilder (it hears `dash:edit-widget-action`; only the builder for
 * the shown page's main grid acts).
 *   add:      { widgetKey } — the first free cell, else a new row
 *   set-grid: { cols?, rowSize?, gap? }
 * @param {object} detail  the event's detail
 * @param {object} o  { ws, scope, pageId, commit(ws), place(gridId, cell,
 *   key, baseWorkspace) }
 */
export function railGridAction(detail, { ws, scope, pageId, commit, place }) {
  const d = detail || {};
  if ((d.scope || "main") !== scope || scope !== "main") return;
  if (d.pageId != null && pageId != null && d.pageId !== pageId) return;
  const grid = mainGridOf(ws && ws.layout);
  if (!grid) return;
  if (d.action === "add") {
    if (!d.widgetKey) return;
    let base = ws;
    let target = grid;
    let cell = firstFreeCell(grid.grid);
    if (!cell) {
      const model = new DashboardModel(ws);
      if (!model.addGridRow(grid.id, grid.grid.rows)) return;
      base = model.workspace();
      target = base.layout.find((i) => i && i.id === grid.id) || grid;
      cell = firstFreeCell(target.grid);
    }
    if (cell) place(target.id, cell, d.widgetKey, base);
    return;
  }
  const next = setGridShape(ws, grid.id, d);
  if (next.error && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("dash:notify", {
        detail: { type: "warning", title: next.error, duration: 6000 },
      }),
    );
  }
  if (next.workspace) commit(next.workspace);
}
