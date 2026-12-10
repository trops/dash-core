/**
 * Edit-mode grid operations keep their result through Save (DASH-325).
 *
 * Bug (e2e action flow L10): + Column, merge the two cells, Save — the saved
 * dashboard was a 1×1 grid with no span. The new column and the merge were
 * both gone.
 *
 * Cause: DashboardModel._normalizeGrid "compacted" every column (and row)
 * whose cells were all hidden, including cells hidden because a merge covers
 * them. Right after the merge, mergeGridCells normalised the grid and folded
 * the merged column away; every later load (the [workspace] effect, Save,
 * reopening the dashboard) did the same. Only hidden cells that no span
 * covers (persisted corruption) may be compacted.
 *
 * Each test drives the model the way LayoutBuilder's handlers do — a fresh
 * DashboardModel from the workspace the previous edit committed — then
 * "saves" by round-tripping through JSON and a new DashboardModel, as the
 * saved dashboard is read back.
 */
import { DashboardModel } from "./DashboardModel";

jest.mock("../utils/layout", () => ({ getNearestParentWorkspace: () => null }));
jest.mock("../ComponentManager", () => ({
  ComponentManager: {
    componentMap: () => ({}),
    config: () => null,
  },
}));

const GRID_ID = 1;

function dashboard(grid, extraLayout = []) {
  return {
    id: "ws-325",
    name: "Grid edits",
    layout: [
      {
        id: GRID_ID,
        parent: 0,
        component: "LayoutGridContainer",
        hasChildren: 1,
        canHaveChildren: true,
        grid,
      },
      ...extraLayout,
    ],
  };
}

function cells(rows, cols, overrides = {}) {
  const g = { rows, cols };
  for (let r = 1; r <= rows; r++) {
    for (let c = 1; c <= cols; c++) {
      g[`${r}.${c}`] = { component: null, hide: false };
    }
  }
  return { ...g, ...overrides };
}

// One edit, as a LayoutBuilder handler does it.
function edit(workspace, op) {
  const model = new DashboardModel(workspace);
  const result = op(model);
  expect(result).toBeTruthy();
  return model.workspace();
}

// Save, then read the stored dashboard back.
function saveAndReload(workspace) {
  const stored = JSON.parse(JSON.stringify(workspace));
  return new DashboardModel(stored).workspace();
}

const gridOf = (ws) => ws.layout.find((i) => i.id === GRID_ID).grid;

describe("edit-mode grid operations survive Save (DASH-325)", () => {
  test("L10: + Column, merge the two cells, Save keeps the column and the span", () => {
    let ws = dashboard(cells(1, 1));
    ws = edit(ws, (m) => m.addGridColumn(GRID_ID, 1));
    expect(gridOf(ws).cols).toBe(2);
    ws = edit(ws, (m) => m.mergeGridCells(GRID_ID, ["1.1", "1.2"], null));

    const saved = gridOf(saveAndReload(ws));
    expect(saved.rows).toBe(1);
    expect(saved.cols).toBe(2);
    expect(saved["1.1"].span).toEqual({ row: 1, col: 2 });
    expect(saved["1.1"].hide).toBe(false);
    expect(saved["1.2"].hide).toBe(true);
  });

  test("+ Row, merge the two cells vertically, Save keeps the row and the span", () => {
    let ws = dashboard(cells(1, 1));
    ws = edit(ws, (m) => m.addGridRow(GRID_ID, 1));
    ws = edit(ws, (m) => m.mergeGridCells(GRID_ID, ["1.1", "2.1"], null));

    const saved = gridOf(saveAndReload(ws));
    expect(saved.rows).toBe(2);
    expect(saved.cols).toBe(1);
    expect(saved["1.1"].span).toEqual({ row: 2, col: 1 });
    expect(saved["2.1"].hide).toBe(true);
  });

  test("merging every row across keeps the merged column", () => {
    let ws = dashboard(cells(2, 2));
    ws = edit(ws, (m) => m.mergeGridCells(GRID_ID, ["1.1", "1.2"], null));
    ws = edit(ws, (m) => m.mergeGridCells(GRID_ID, ["2.1", "2.2"], null));

    const saved = gridOf(saveAndReload(ws));
    expect(saved.cols).toBe(2);
    expect(saved["1.1"].span).toEqual({ row: 1, col: 2 });
    expect(saved["2.1"].span).toEqual({ row: 1, col: 2 });
  });

  test("the merged cell keeps its widget through Save", () => {
    const widget = { id: 7, parent: GRID_ID, component: "Clock", uuid: "u7" };
    let ws = dashboard(cells(1, 2, { 1.2: { component: 7, hide: false } }), [
      widget,
    ]);
    ws = edit(ws, (m) => m.mergeGridCells(GRID_ID, ["1.1", "1.2"], 7));

    const saved = gridOf(saveAndReload(ws));
    expect(saved.cols).toBe(2);
    expect(saved["1.1"].component).toBe(7);
    expect(saved["1.1"].span).toEqual({ row: 1, col: 2 });
  });

  test("deleting a column leaves an earlier merge alone", () => {
    let ws = dashboard(
      cells(2, 3, {
        1.1: { component: null, hide: false, span: { row: 1, col: 2 } },
        2.1: { component: null, hide: false, span: { row: 1, col: 2 } },
      }),
    );
    ws = edit(ws, (m) => m.deleteGridColumn(GRID_ID, 3));

    const saved = gridOf(saveAndReload(ws));
    expect(saved.cols).toBe(2);
    expect(saved["1.1"].span).toEqual({ row: 1, col: 2 });
    expect(saved["2.1"].span).toEqual({ row: 1, col: 2 });
  });

  test("deleting a row leaves an earlier vertical merge alone", () => {
    let ws = dashboard(
      cells(3, 2, {
        1.1: { component: null, hide: false, span: { row: 2, col: 1 } },
        1.2: { component: null, hide: false, span: { row: 2, col: 1 } },
      }),
    );
    ws = edit(ws, (m) => m.deleteGridRow(GRID_ID, 3));

    const saved = gridOf(saveAndReload(ws));
    expect(saved.rows).toBe(2);
    expect(saved["1.1"].span).toEqual({ row: 2, col: 1 });
    expect(saved["1.2"].span).toEqual({ row: 2, col: 1 });
  });

  test.each([
    ["row height", (m) => m.changeRowHeight(GRID_ID, 1, 2)],
    ["row mode", (m) => m.changeRowMode(GRID_ID, 1, "fixed")],
    ["column mode", (m) => m.changeColMode(GRID_ID, 1, "fixed")],
  ])("changing the %s keeps a merge", (_name, op) => {
    let ws = dashboard(cells(1, 1));
    ws = edit(ws, (m) => m.addGridColumn(GRID_ID, 1));
    ws = edit(ws, (m) => m.mergeGridCells(GRID_ID, ["1.1", "1.2"], null));
    ws = edit(ws, op);

    const saved = gridOf(saveAndReload(ws));
    expect(saved.cols).toBe(2);
    expect(saved["1.1"].span).toEqual({ row: 1, col: 2 });
  });

  test("a merged cell can be split back into two", () => {
    let ws = dashboard(cells(1, 1));
    ws = edit(ws, (m) => m.addGridColumn(GRID_ID, 1));
    ws = edit(ws, (m) => m.mergeGridCells(GRID_ID, ["1.1", "1.2"], null));
    ws = edit(ws, (m) => m.splitGridCell(GRID_ID, "1.1", "horizontal", 2));

    const saved = gridOf(saveAndReload(ws));
    expect(saved.cols).toBe(2);
    expect(saved["1.1"].span).toBeUndefined();
    expect(saved["1.2"].hide).toBe(false);
  });

  test("moving a widget into a merged cell keeps the merge", () => {
    const widget = { id: 7, parent: GRID_ID, component: "Clock", uuid: "u7" };
    let ws = dashboard(
      cells(2, 2, {
        1.1: { component: null, hide: false, span: { row: 1, col: 2 } },
        2.1: { component: 7, hide: false },
      }),
      [widget],
    );
    const model = new DashboardModel(ws);
    model.moveWidgetToCell(GRID_ID, "2.1", "1.1");
    ws = model.workspace();

    const saved = gridOf(saveAndReload(ws));
    expect(saved["1.1"].component).toBe(7);
    expect(saved["1.1"].span).toEqual({ row: 1, col: 2 });
  });

  test("a stored column of hidden cells that no merge covers is still repaired", () => {
    const ws = dashboard(cells(1, 2, { 1.2: { component: null, hide: true } }));
    const saved = gridOf(saveAndReload(ws));
    expect(saved.cols).toBe(1);
    expect(saved["1.1"].hide).toBe(false);
  });
});
