/**
 * gutterSizes — the layout editor's compact size pickers (DASH-331). The
 * owner kept the old picker (John, 2026-12-18: "more compact with S, G
 * 1, 2, 3"): a small button showing the size ("S", "G", "1x"; a column's
 * "G", "S" or its fraction) that opens a row of choices. What each choice
 * stores is unchanged from the old editor (DASH-319).
 *
 * Rows: `grid.rowModes[r]` ("shrink" / "grow"; absent = fixed) and
 * `grid.rowHeights[r]` (the fixed multiple of the row unit, 1 by default).
 * Columns: `grid.colModes[c]` (absent = "grow").
 */

export const ROW_SIZE_OPTIONS = [
  { value: "shrink", label: "S" },
  { value: "grow", label: "G" },
  { value: "fixed-1", label: "1x" },
  { value: "fixed-2", label: "2x" },
  { value: "fixed-3", label: "3x" },
];

export const COL_SIZE_OPTIONS = [
  { value: "grow", label: "G" },
  { value: "shrink", label: "S" },
  { value: "1/4", label: "1/4" },
  { value: "1/3", label: "1/3" },
  { value: "1/2", label: "1/2" },
  { value: "2/3", label: "2/3" },
];

/** The row picker's value for a grid's row. */
export function rowSizeValue(grid, row) {
  const mode = (grid && grid.rowModes && grid.rowModes[String(row)]) || "";
  if (mode === "shrink" || mode === "grow") return mode;
  const mult = Number(grid && grid.rowHeights && grid.rowHeights[String(row)]);
  return `fixed-${mult >= 1 && mult <= 3 ? mult : 1}`;
}

/**
 * What a row choice changes: `[mode, multiple]` for
 * onChangeRowSizing(id, row, mode, multiple).
 */
export function rowSizeChange(value) {
  if (value === "shrink" || value === "grow") return [value, undefined];
  const m = /^fixed-(\d)$/.exec(String(value || ""));
  return ["fixed", m ? Number(m[1]) : 1];
}

/** The column picker's value for a grid's column. */
export function colSizeValue(grid, col) {
  const mode = grid && grid.colModes && grid.colModes[String(col)];
  return COL_SIZE_OPTIONS.some((o) => o.value === mode) ? mode : "grow";
}

/** The picker button's label, and whether it isn't the default. */
export function sizeLabel(options, value, defaultValue) {
  const o = options.find((x) => x.value === value) || options[0];
  return { label: o.label, changed: value !== defaultValue };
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
    default:
      // "grow": one share of the width.
      return "minmax(0, 1fr)";
  }
}
