// The models reach the layout builder's components (for rendering); the
// grid's shape doesn't need them.
jest.mock("./index", () => ({}));
jest.mock("../index", () => ({}));

import {
  firstFreeCell,
  gridShapeOf,
  mainGridOf,
  setGridShape,
} from "./gridShape";
import { resizeCells } from "./EditCardFooter";

const cell = (component = null, extra = {}) => ({
  component,
  hide: false,
  ...extra,
});
const ws = (grid, widgets = []) => ({
  id: 1,
  name: "D",
  type: "workspace",
  layout: [
    {
      id: 1,
      parent: 0,
      type: "grid",
      component: "LayoutGridContainer",
      workspace: "layout",
      dashboardId: 1,
      grid,
    },
    ...widgets.map((id) => ({
      id,
      parent: 1,
      type: "widget",
      component: "dash.bots.Team",
      workspace: "layout",
      dashboardId: 1,
    })),
  ],
});

describe("gridShape (DASH-314, the EditMode board's bar and rail)", () => {
  test("the page's grid and its first free cell, across then down", () => {
    const grid = {
      rows: 2,
      cols: 2,
      1.1: cell(2),
      1.2: cell(null, { hide: true }),
      2.1: cell(),
    };
    expect(mainGridOf(ws(grid, [2]).layout).id).toBe(1);
    expect(firstFreeCell(grid)).toBe("2.1");
    expect(firstFreeCell({ rows: 1, cols: 1, 1.1: cell(2) })).toBeNull();
  });

  test("the bar reads columns, one row height for all rows, and the gap", () => {
    expect(gridShapeOf({ grid: { rows: 2, cols: 3, gap: "gap-4" } })).toEqual({
      cols: 3,
      rowSize: "fit",
      gap: "gap-4",
    });
    expect(
      gridShapeOf({
        grid: {
          rows: 2,
          cols: 1,
          rowModes: { 1: "fixed", 2: "fixed" },
          rowUnit: 300,
        },
      }).rowSize,
    ).toBe("medium");
    expect(
      gridShapeOf({
        grid: { rows: 2, cols: 1, rowModes: { 1: "shrink", 2: "grow" } },
      }).rowSize,
    ).toBe("mixed");
  });

  test("Columns adds at the right, and won't take off one holding a widget", () => {
    const grid = { rows: 1, cols: 1, 1.1: cell(2) };
    const wider = setGridShape(ws(grid, [2]), 1, { cols: 3 });
    expect(wider.error).toBeNull();
    const g = wider.workspace.layout.find((i) => i.id === 1).grid;
    expect(g.cols).toBe(3);
    const narrower = setGridShape(wider.workspace, 1, { cols: 1 });
    expect(narrower.workspace.layout.find((i) => i.id === 1).grid.cols).toBe(1);
    const held = { rows: 1, cols: 2, 1.1: cell(), 1.2: cell(2) };
    const refused = setGridShape(ws(held, [2]), 1, { cols: 1 });
    expect(refused.error).toMatch(/Column 2 has a widget/);
    expect(refused.workspace.layout.find((i) => i.id === 1).grid.cols).toBe(2);
  });

  test("Row height sets every row; a fixed size scrolls; Gap sets the class", () => {
    const grid = { rows: 2, cols: 1, 1.1: cell(), 2.1: cell() };
    const r = setGridShape(ws(grid), 1, { rowSize: "large", gap: "gap-1" });
    const item = r.workspace.layout.find((i) => i.id === 1);
    expect(item.grid.rowModes).toEqual({ 1: "fixed", 2: "fixed" });
    expect(item.grid.rowUnit).toBe(400);
    expect(item.grid.gap).toBe("gap-1");
    expect(item.scrollable).toBe(true);
    const fit = setGridShape(ws(grid), 1, { rowSize: "content" });
    expect(fit.workspace.layout.find((i) => i.id === 1).grid.rowModes).toEqual({
      1: "shrink",
      2: "shrink",
    });
  });
});

describe("resizeCells (the card's resize corner)", () => {
  const grid = {
    rows: 2,
    cols: 3,
    1.1: cell(2),
    1.2: cell(),
    1.3: cell(3),
    2.1: cell(),
    2.2: cell(),
    2.3: cell(),
  };
  test("grows right and down over empty cells, its own cell first", () => {
    expect(resizeCells(grid, "1.1", "2.2")).toEqual([
      "1.1",
      "1.2",
      "2.1",
      "2.2",
    ]);
  });
  test("won't cover another widget, go up or left, or stay inside itself", () => {
    expect(resizeCells(grid, "1.1", "1.3")).toBeNull();
    expect(resizeCells(grid, "2.2", "1.1")).toBeNull();
    expect(resizeCells(grid, "1.1", "1.1")).toBeNull();
  });
  test("a spanning widget grows past what it covers", () => {
    const spanned = {
      ...grid,
      1.1: cell(2, { span: { row: 1, col: 2 } }),
      1.2: cell(null, { hide: true }),
    };
    expect(resizeCells(spanned, "1.1", "2.1", { row: 1, col: 2 })).toEqual([
      "1.1",
      "2.1",
      "2.2",
    ]);
  });
});
