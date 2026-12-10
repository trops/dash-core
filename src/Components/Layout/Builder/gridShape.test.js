import { firstFreeCell, mainGridOf, pageScrolls } from "./gridShape";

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

describe("gridShape", () => {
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
});

// DASH-319: a Fit screen grid on a Scrollable dashboard scrolled up under
// the header (its rows took their widgets' height).
describe("pageScrolls", () => {
  const grow = { rows: 2, cols: 3, rowModes: { 1: "grow", 2: "grow" } };
  test("rows that fit the screen never scroll as a page", () => {
    expect(pageScrolls(grow, true)).toBe(false);
    expect(pageScrolls(grow, false)).toBe(false);
  });
  test("a row taller than the window lets a Scrollable page scroll", () => {
    const mixed = { ...grow, rowModes: { 1: "grow", 2: "fixed" } };
    expect(pageScrolls(mixed, true)).toBe(true);
    expect(pageScrolls({ rows: 2, cols: 3 }, true)).toBe(true);
    expect(pageScrolls({ ...grow, rowModes: { 1: "grow" } }, true)).toBe(true);
    expect(pageScrolls(mixed, false)).toBe(false);
  });
  test("editing keeps the Scrollable setting (its gutters follow it)", () => {
    expect(pageScrolls(grow, true, true)).toBe(true);
  });
});
