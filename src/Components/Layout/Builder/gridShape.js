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

/** Whether a cell starts in this row ("row") or column ("col"): the rest are
 * only there under merged cells. */
export function startsIn(grid, kind, n) {
  const across = (kind === "row" ? grid.cols : grid.rows) || 0;
  for (let i = 1; i <= across; i++) {
    const cell = grid[kind === "row" ? `${n}.${i}` : `${i}.${n}`];
    if (!cell || !cell.hide) return true;
  }
  return !across;
}

/** The rows or columns to draw controls for, each with the ones after it
 * that merged cells cover: [{ n, span }]. */
export function gutterTracks(grid, kind) {
  const out = [];
  const count = (kind === "row" ? grid.rows : grid.cols) || 0;
  for (let n = 1; n <= count; n++) {
    if (!out.length || startsIn(grid, kind, n)) out.push({ n, span: 1 });
    else out[out.length - 1].span += 1;
  }
  return out;
}

/**
 * A grid's CSS row tracks (layout-builder-hybrid US-012, John 2026-12-19).
 *
 * - `fill` false (a scrollable page): a fixed row is its multiple of the
 *   row unit (`grid.rowUnit`, 300px): 1x 300px, 2x 600px, 3x 900px.
 * - `fill` true (the page isn't scrollable): a numbered row never goes
 *   below its full size (N x the row unit) and grows into spare room in its
 *   1:2:3 share: `minmax(N*300px, Nfr)`. Two 1x rows share the window
 *   equally; 1x + 2x is one share and two. A row no cell starts in (it's
 *   under merged cells) keeps its share but forces no height, so a merge
 *   can't push the page past the window (John, 2026-12-28).
 *
 * Either way a "grow" (G) row grows into what's left and a "shrink" (S) row
 * is its content's height: S rows are the only ones that shrink (John,
 * 2026-12-19).
 */
export function rowTemplate(grid, { fill = false } = {}) {
  if (!grid || !grid.rows) return "";
  const unit = grid.rowUnit || 300;
  const heights = grid.rowHeights || {};
  const modes = grid.rowModes || {};
  const tracks = [];
  for (let r = 1; r <= grid.rows; r++) {
    const mode = modes[String(r)] || "fixed";
    if (mode === "shrink") tracks.push("auto");
    else if (mode === "grow") tracks.push("minmax(0, 1fr)");
    else {
      const mult = Number(heights[String(r)]) || 1;
      tracks.push(
        fill
          ? `minmax(${startsIn(grid, "row", r) ? `${unit * mult}px` : 0}, ${mult}fr)`
          : `${unit * mult}px`,
      );
    }
  }
  return tracks.join(" ");
}
