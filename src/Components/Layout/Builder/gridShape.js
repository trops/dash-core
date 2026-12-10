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
