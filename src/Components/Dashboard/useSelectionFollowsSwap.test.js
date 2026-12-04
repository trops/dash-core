import { selectionFor } from "./useSelectionFollowsSwap";

jest.mock("../../ComponentManager", () => ({
  ComponentManager: { config: () => null },
}));

/** The edit panel names the widget a copy is now (DASH-258). */
describe("selectionFor", () => {
  const sel = {
    kind: "widget",
    uuid: "u-4",
    component: "ai-built.fsprobe2.FsProbe2",
    label: "Fs Probe 2",
  };
  const configOf = () => ({ name: "Fs Probe 2 Remix" });
  test("a remix swapped the copy: the selection takes the new widget", () => {
    const next = selectionFor(
      sel,
      { uuid: "u-4", component: "ai-built.fsprobe2remix.FsProbe2Remix" },
      configOf,
    );
    expect(next.component).toBe("ai-built.fsprobe2remix.FsProbe2Remix");
    expect(next.label).toBe("Fs Probe 2 Remix");
    expect(next.kind).toBe("widget");
  });
  test("the same widget, or another copy: unchanged", () => {
    expect(
      selectionFor(sel, { uuid: "u-4", component: sel.component }, configOf),
    ).toBe(sel);
    expect(
      selectionFor(sel, { uuid: "u-9", component: "x.y.Z" }, configOf),
    ).toBe(sel);
    expect(selectionFor(null, { uuid: "u-4" }, configOf)).toBe(null);
  });
});
