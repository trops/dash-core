/**
 * gridShape — where a page's grid is and its first empty cell (the add
 * flows' "Add to <dashboard>" and the lead's preview, DASH-315). Pure.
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

/**
 * Whether a page's grid scrolls as a page while viewing (DASH-319). Only
 * when it's set Scrollable and has a row that can be taller than the
 * window. Rows that all fit the screen ("grow", the old G / Fit screen)
 * have no height of their own on a scrolling page: they'd take their
 * widgets' height (a chat's whole history), push the grid past the window
 * and let it scroll up under the header. So they fill the space below the
 * header instead, and each widget scrolls inside itself. Editing keeps the
 * Scrollable setting as it is (its gutters follow it).
 */
export function pageScrolls(grid, scrollable, editing = false) {
  if (!scrollable) return false;
  if (editing) return true;
  if (!grid || !grid.rows) return true;
  const modes = grid.rowModes || {};
  for (let r = 1; r <= grid.rows; r++) {
    if (modes[String(r)] !== "grow") return true;
  }
  return false;
}
