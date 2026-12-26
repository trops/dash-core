import {
  DRAG_TYPE,
  dashboardMove,
  dragProps,
  dropProps,
  forSave,
} from "./moveDashboard";

const WS = [
  { id: 1, name: "A", menuId: "10" },
  { id: 2, name: "B", menuId: null },
];
const FOLDERS = [
  { id: 10, name: "Work" },
  { id: 20, name: "Home" },
];
const move = (id, key) => dashboardMove(id, key, WS, FOLDERS);

describe("dashboardMove", () => {
  test("into a folder, and out of one; the folder's id as it's saved", () => {
    expect(move("2", "20").moved).toEqual({ ...WS[1], menuId: 20 });
    expect(move("1", "none").moved).toEqual({ ...WS[0], menuId: null });
  });
  test("nothing to do: already there, or gone", () => {
    expect(move("1", "10")).toBeNull();
    expect(move("2", "none")).toBeNull();
    expect(move("9", "10")).toBeNull();
    expect(move("1", "99")).toBeNull();
  });
  test("saved without runtime-only widgetConfig", () => {
    const ws = { id: 1, layout: [{ id: 1, widgetConfig: { x: 1 } }] };
    expect(forSave(ws).layout).toEqual([{ id: 1 }]);
    expect(ws.layout[0].widgetConfig).toBeDefined();
  });
});

describe("a dashboard's drag never reaches the layout editor's", () => {
  const event = (types = [DRAG_TYPE]) => ({
    preventDefault: jest.fn(),
    stopPropagation: jest.fn(),
    dataTransfer: { types, setData: jest.fn(), getData: () => "2" },
  });
  test("start, over and drop stop at the row and the folder", () => {
    const onDrop = jest.fn();
    const drag = dragProps(WS[1]);
    const drop = dropProps({ onOver: jest.fn(), onDrop });
    for (const f of [drag.onDragStart, drop.onDragOver, drop.onDrop]) {
      const e = event();
      f(e);
      expect(e.stopPropagation).toHaveBeenCalled();
    }
    expect(onDrop).toHaveBeenCalledWith("2");
  });
  test("a widget dragged over a folder is left to the editor", () => {
    const onDrop = jest.fn();
    const drop = dropProps({ onOver: jest.fn(), onDrop });
    for (const f of [drop.onDragOver, drop.onDrop]) {
      const e = event(["widget"]);
      f(e);
      expect(e.stopPropagation).not.toHaveBeenCalled();
    }
    expect(onDrop).not.toHaveBeenCalled();
  });
});
