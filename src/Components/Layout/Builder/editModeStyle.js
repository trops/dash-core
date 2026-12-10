/**
 * editModeStyle — the layout editor's look (DASH-319): the old editor's
 * tools, drawn with the EditMode board's styling (Aurora). Every colour is
 * an Aurora CSS variable, so a theme still colours it (auroraTokens sets
 * them per theme; dash-react's designSystem.css has the defaults).
 *
 * Board values: the edit bar is an accent-tinted box (12px corners);
 * buttons and gutter controls are 8px-cornered with a strong hairline on a
 * solid fill; widget cards in edit mode are a solid surface with a 1.5px
 * dashed accent edge; an empty spot is a 1.5px dashed strong hairline;
 * the right rail is the darker shell with a hairline at its left; list
 * rows are solid cards with 10px corners.
 */

/** The header's edit bar ("Editing <name>", + Row, + Column, Cancel, Save). */
export const EDIT_BAR_STYLE = {
  background: "var(--accent-soft)",
  borderColor: "color-mix(in srgb, var(--accent) 45%, transparent)",
};

/** A gutter control (+, ×, R1 / C1 sizing): the board's small button. */
export const GRID_CTRL_STYLE = {
  background: "var(--solid)",
  borderColor: "var(--hairline-strong)",
};

/** The sizing pop-over beside a gutter control. */
export const POPOVER_STYLE = {
  background: "var(--solid)",
  borderColor: "var(--hairline-strong)",
};

/** A widget's card while editing: a solid surface, dashed accent edge. */
export const EDIT_CARD_STYLE = {
  background: "var(--solid)",
  borderStyle: "dashed",
  borderWidth: "1.5px",
  borderColor: "color-mix(in srgb, var(--accent) 45%, var(--hairline-strong))",
};

/** An empty cell (or a widget that isn't found) while editing. */
export const EMPTY_CELL_STYLE = {
  borderStyle: "dashed",
  borderWidth: "1.5px",
  borderColor: "var(--hairline-strong)",
};

/** The picked empty cell: the accent, solid. */
export const EMPTY_CELL_PICKED_STYLE = {
  borderStyle: "solid",
  borderWidth: "1.5px",
  borderColor: "var(--accent)",
  background: "var(--accent-soft)",
};

/** The edit panel (right rail). */
export const RAIL_STYLE = {
  background: "var(--chat-shell)",
  borderColor: "var(--hairline)",
};

/** A row in the widget library: a solid card. */
export const PICK_STYLE = {
  background: "var(--solid)",
  borderColor: "var(--hairline)",
  borderRadius: "10px",
};
