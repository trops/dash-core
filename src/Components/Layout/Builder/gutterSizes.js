/**
 * gutterSizes — the layout editor's size menus, in words (DASH-331, the
 * Layout editor board's mark 20: "Shrink to fit, Grow, 1×, 2×, 3×"). They
 * replace the old one-letter sizing buttons ("S", "G", "1x") and their
 * pop-over; what each choice stores is unchanged.
 *
 * Rows: `grid.rowModes[r]` ("shrink" / "grow"; absent = fixed) and
 * `grid.rowHeights[r]` (the fixed multiple, 1 by default).
 * Columns: `grid.colModes[c]` (absent = "grow"). A column can also be 1×, 2×
 * or 3× (its share of the width, as a row's multiple is of the height), and
 * keeps today's fractions (1/4, 1/3, 1/2, 2/3), which the board doesn't draw.
 */

export const ROW_SIZE_OPTIONS = [
  { value: "shrink", label: "Shrink to fit" },
  { value: "grow", label: "Grow" },
  { value: "fixed-1", label: "1×" },
  { value: "fixed-2", label: "2×" },
  { value: "fixed-3", label: "3×" },
];

export const COL_SIZE_OPTIONS = [
  { value: "shrink", label: "Shrink to fit" },
  { value: "grow", label: "Grow" },
  { value: "1x", label: "1×" },
  { value: "2x", label: "2×" },
  { value: "3x", label: "3×" },
  { value: "1/4", label: "1/4" },
  { value: "1/3", label: "1/3" },
  { value: "1/2", label: "1/2" },
  { value: "2/3", label: "2/3" },
];

/** The row size menu's value for a grid's row. */
export function rowSizeValue(grid, row) {
  const mode = (grid && grid.rowModes && grid.rowModes[String(row)]) || "";
  if (mode === "shrink" || mode === "grow") return mode;
  const mult = Number(grid && grid.rowHeights && grid.rowHeights[String(row)]);
  return `fixed-${mult >= 1 && mult <= 3 ? mult : 1}`;
}

/**
 * What a row size choice changes: `[mode, multiple]` for
 * onChangeRowSizing(id, row, mode, multiple).
 */
export function rowSizeChange(value) {
  if (value === "shrink" || value === "grow") return [value, undefined];
  const m = /^fixed-(\d)$/.exec(String(value || ""));
  return ["fixed", m ? Number(m[1]) : 1];
}

/** The column size menu's value for a grid's column. */
export function colSizeValue(grid, col) {
  const mode = grid && grid.colModes && grid.colModes[String(col)];
  return COL_SIZE_OPTIONS.some((o) => o.value === mode) ? mode : "grow";
}

/** A column's CSS grid track for its size. */
export function colTrack(mode) {
  switch (mode) {
    case "shrink":
      return "auto";
    case "1/4":
      return "25%";
    case "1/3":
      return "33.333%";
    case "1/2":
      return "50%";
    case "2/3":
      return "66.667%";
    case "2x":
      return "minmax(0, 2fr)";
    case "3x":
      return "minmax(0, 3fr)";
    default:
      // "grow" and "1x": one share of the width.
      return "minmax(0, 1fr)";
  }
}
