/**
 * editModeStyle — the layout editor's look: the old editor's tools (DASH-319),
 * restyled to the screen map's Layout editor board (DASH-331, marks 19–22).
 * Every colour is an Aurora CSS variable, so a theme still colours it
 * (auroraTokens sets them per theme; dash-react's designSystem.css has the
 * defaults).
 *
 * Board values: there's no edit bar — the title row turns into edit mode
 * (DashboardHeader); the gutters are dash-react icon buttons and a size
 * menu; a widget's card while editing is a WidgetChrome card (`dr-card`);
 * an empty spot is a 1px dashed strong hairline with 12px corners; no frame
 * around the grid; the side panel is the raised surface with one hairline at
 * its left.
 */

/** An empty cell (or a widget that isn't found) while editing (board 21). */
export const EMPTY_CELL_STYLE = {
  borderStyle: "dashed",
  borderWidth: "1px",
  borderColor: "var(--hairline-strong)",
};

/** The picked empty cell: the accent, solid. */
export const EMPTY_CELL_PICKED_STYLE = {
  borderStyle: "solid",
  borderWidth: "1px",
  borderColor: "var(--accent)",
  background: "var(--accent-soft)",
};

/** The edit panel (the side panel, board 22): the raised surface and the
 * one divider at its left (board 21). */
export const RAIL_STYLE = {
  background: "var(--raised)",
  borderColor: "var(--hairline)",
};
