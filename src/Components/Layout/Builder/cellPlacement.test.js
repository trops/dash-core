/**
 * cellPlacement (lead-workspace release 6c): only an empty cell is filled.
 */
import { cellProblem } from "./cellPlacement";

const layout = [
  {
    id: 3,
    component: "LayoutGridContainer",
    grid: {
      rows: 2,
      cols: 2,
      1.1: { component: 10, hide: false },
      1.2: { component: null, hide: true },
      2.1: { component: null, hide: false },
    },
  },
];

test("an empty cell (or one never set) can be filled", () => {
  expect(cellProblem(layout, 3, "2.1")).toBeNull();
  expect(cellProblem(layout, 3, "2.2")).toBeNull();
});

test("a cell with a widget, or covered by another, is taken", () => {
  expect(cellProblem(layout, 3, "1.1")).toBe("taken");
  expect(cellProblem(layout, 3, "1.2")).toBe("taken");
});

test("no such grid or cell: gone", () => {
  expect(cellProblem(layout, 9, "1.1")).toBe("gone");
  expect(cellProblem(layout, 3, "3.1")).toBe("gone");
  expect(cellProblem(layout, 3, "x")).toBe("gone");
  expect(cellProblem(null, 3, "1.1")).toBe("gone");
});

describe("alreadyThere (DASH-257)", () => {
  const { alreadyThere } = require("./cellPlacement");
  const layout = [
    { id: 4, component: "ai-built.fsprobe2.FsProbe2" },
    { id: 5, component: "ai-built.other.Other" },
  ];
  test("an in-place update: the copy already is that widget", () => {
    expect(alreadyThere(layout, 4, "ai-built.fsprobe2.FsProbe2")).toBe(true);
    expect(alreadyThere(layout, "4", "ai-built.fsprobe2.FsProbe2")).toBe(true);
  });
  test("a remix: another widget takes the copy's place", () => {
    expect(alreadyThere(layout, 4, "ai-built.fsprobe3.FsProbe3")).toBe(false);
  });
  test("no such copy, or nothing named", () => {
    expect(alreadyThere(layout, 9, "ai-built.fsprobe2.FsProbe2")).toBe(false);
    expect(alreadyThere(layout, 4, null)).toBe(false);
    expect(alreadyThere(null, 4, "x")).toBe(false);
  });
});

describe("followNewWidget (DASH-258)", () => {
  const { followNewWidget } = require("./cellPlacement");
  const remix = {
    userConfig: {
      label: { type: "text", defaultValue: "Remix v1" },
      folder: { type: "text", defaultValue: "Alpha" },
    },
    userPrefs: { label: "Remix v1", folder: "Alpha" },
  };
  const swapped = (extra) => ({
    id: 4,
    type: "widget",
    component: "ai-built.fsprobe2remix.FsProbe2Remix",
    userPrefs: { label: "Read v14", folder: "Beta" },
    userPrefsDefaults: { label: "Read v14", folder: "Alpha" },
    ...extra,
  });
  test("a followed default becomes the new widget's; the user's own stays", () => {
    const [item] = followNewWidget(
      [swapped({ userPrefsSet: ["folder"] })],
      4,
      () => remix,
    );
    expect(item.userPrefs.label).toBe("Remix v1");
    expect(item.userPrefs.folder).toBe("Beta");
  });
  test("a label the user set comes along, and the new default is offered", () => {
    const [item] = followNewWidget(
      [
        swapped({
          userPrefs: { label: "Mine", folder: "Alpha" },
          userPrefsSet: ["label"],
        }),
      ],
      4,
      () => remix,
    );
    expect(item.userPrefs.label).toBe("Mine");
    expect(item.defaultChanges.map((c) => c.to)).toEqual(["Remix v1"]);
  });
  test("other copies are left as they are", () => {
    const other = { id: 5, type: "widget", component: "x", userPrefs: {} };
    const out = followNewWidget([swapped({}), other], 4, () => remix);
    expect(out[1]).toBe(other);
  });
  test("the copy's componentName names the new widget too", () => {
    const [item] = followNewWidget(
      [swapped({ componentName: "ai-built.fsprobe2.FsProbe2" })],
      4,
      () => remix,
    );
    expect(item.componentName).toBe("ai-built.fsprobe2remix.FsProbe2Remix");
  });
});
