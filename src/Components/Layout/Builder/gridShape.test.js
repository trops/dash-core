import {
  gutterTracks,
  firstFreeCell,
  mainGridOf,
  pageScrolls,
  rowTemplate,
} from "./gridShape";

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

// US-012 (John 2026-12-19): on a page that isn't scrollable a numbered row
// never goes below N x 300px and grows into spare room by its multiple; S
// rows shrink, G rows grow; a scrollable page keeps 300px a step.
describe("rowTemplate", () => {
  test("not scrollable: two 1x rows are equal shares of the window", () => {
    expect(rowTemplate({ rows: 2 }, { fill: true })).toBe(
      "minmax(300px, 1fr) minmax(300px, 1fr)",
    );
  });

  test("not scrollable: a 2x row is twice a 1x row; 3x is 3fr", () => {
    expect(rowTemplate({ rows: 2, rowHeights: { 2: 2 } }, { fill: true })).toBe(
      "minmax(300px, 1fr) minmax(600px, 2fr)",
    );
    expect(rowTemplate({ rows: 1, rowHeights: { 1: 3 } }, { fill: true })).toBe(
      "minmax(900px, 3fr)",
    );
  });

  test("not scrollable: a numbered row next to S rows keeps its full size (L14)", () => {
    expect(
      rowTemplate(
        { rows: 3, rowModes: { 1: "shrink", 3: "shrink" } },
        { fill: true },
      ),
    ).toBe("auto minmax(300px, 1fr) auto");
  });

  test("not scrollable: shrink and grow keep their meaning", () => {
    expect(
      rowTemplate(
        { rows: 3, rowModes: { 1: "shrink", 3: "grow" }, rowHeights: { 2: 2 } },
        { fill: true },
      ),
    ).toBe("auto minmax(600px, 2fr) minmax(0, 1fr)");
  });

  test("scrollable: fixed rows are 300px a step", () => {
    expect(rowTemplate({ rows: 2, rowHeights: { 2: 2 } })).toBe("300px 600px");
    expect(rowTemplate({ rows: 2, rowModes: { 1: "shrink", 2: "grow" } })).toBe(
      "auto minmax(0, 1fr)",
    );
  });

  test("a grid's own row unit", () => {
    expect(rowTemplate({ rows: 1, rowUnit: 200, rowHeights: { 1: 3 } })).toBe(
      "600px",
    );
  });
});

describe("merged cells", () => {
  const hidden = { component: null, hide: true };
  // Algolia merchandising (John, 2026-12-28): three widgets over 4 rows.
  const all = { rows: 4, cols: 3, rowModes: { 1: "shrink" } };
  // Code Factory's columns: widgets start at 1, 4 and 9 of 15.
  const line = { rows: 2, cols: 15 };
  for (let c = 1; c <= 15; c++) {
    if (c <= 3) {
      all[`1.${c}`] = { component: c, span: { row: 4, col: 1 } };
      for (let r = 2; r <= 4; r++) all[`${r}.${c}`] = hidden;
    }
    line[`1.${c}`] = [1, 4].includes(c) ? { component: c } : hidden;
    line[`2.${c}`] = [1, 4, 9].includes(c) ? { component: c } : hidden;
  }

  test("rows under merged cells force no height on a page that doesn't scroll", () => {
    expect(rowTemplate(all, { fill: true })).toBe(
      "auto minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)",
    );
    // A widget starting in one of them needs its row's full size again.
    const grid = { ...all, 3.1: { component: 9 } };
    expect(rowTemplate(grid, { fill: true })).toBe(
      "auto minmax(0, 1fr) minmax(300px, 1fr) minmax(0, 1fr)",
    );
    expect(rowTemplate(all)).toBe("auto 300px 300px 300px");
  });

  test("controls only for rows and columns a widget starts in, over all they cover", () => {
    expect(gutterTracks(all, "row")).toEqual([{ n: 1, span: 4 }]);
    expect(gutterTracks(all, "col").map((t) => t.n)).toEqual([1, 2, 3]);
    expect(gutterTracks(line, "col")).toEqual([
      { n: 1, span: 3 },
      { n: 4, span: 5 },
      { n: 9, span: 7 },
    ]);
  });
});
