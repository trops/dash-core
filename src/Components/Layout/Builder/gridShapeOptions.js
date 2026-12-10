/**
 * The edit bar's choices (DASH-314, the EditMode board) — no imports, so
 * the bar can use them without the layout models.
 */
// Row height: every row the same way. Fixed sizes are px per row.
export const ROW_SIZES = [
  { value: "fit", label: "Fit screen", mode: "grow" },
  { value: "content", label: "Fit widgets", mode: "shrink" },
  { value: "small", label: "Small", mode: "fixed", unit: 200 },
  { value: "medium", label: "Medium", mode: "fixed", unit: 300 },
  { value: "large", label: "Large", mode: "fixed", unit: 400 },
];
// Gap: the grid's Tailwind gap class (gap-2 is Dash's default spacing).
export const GAPS = [
  { value: "gap-1", label: "Tight" },
  { value: "gap-2", label: "Normal" },
  { value: "gap-4", label: "Wide" },
];
export const MAX_COLUMNS = 12;
