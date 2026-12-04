/**
 * An open dashboard's copies follow a widget's new defaults when it's
 * updated, without a reload, and unsaved edits stay (DASH-254).
 */
import {
  refreshCopy,
  refreshWorkspaceDefaults,
  withLiveLayouts,
} from "./refreshCopyDefaults";

const V3 = {
  userConfig: {
    folder: { type: "text", defaultValue: "Alpha", displayName: "Folder" },
    label: {
      type: "text",
      defaultValue: "Read v3",
      displayName: "Button label",
    },
  },
  userPrefs: { folder: "Alpha", label: "Read v3" },
};
const configOf = () => V3;
const copy = (over = {}) => ({
  id: 5,
  type: "widget",
  component: "ai-built.fsprobe2.FsProbe2",
  userPrefs: { folder: "Alpha", label: "Read v2" },
  userPrefsDefaults: { folder: "Alpha", label: "Read v2" },
  userPrefsSet: [],
  ...over,
});

test("a copy that never set it follows the new default now", () => {
  const next = refreshCopy(copy(), configOf);
  expect(next.userPrefs.label).toBe("Read v3");
  expect(next.userPrefsDefaults.label).toBe("Read v3");
  expect(next.defaultChanges).toEqual([]);
});

test("a copy that set it keeps it, and is offered the new one", () => {
  const next = refreshCopy(
    copy({
      userPrefs: { folder: "Alpha", label: "Mine" },
      userPrefsSet: ["label"],
    }),
    configOf,
  );
  expect(next.userPrefs.label).toBe("Mine");
  expect(next.defaultChanges.map((c) => [c.key, c.to])).toEqual([
    ["label", "Read v3"],
  ]);
});

test("nothing changed, not a widget, or no config: the same object", () => {
  const same = copy({
    userPrefs: { folder: "Alpha", label: "Read v3" },
    userPrefsDefaults: { folder: "Alpha", label: "Read v3" },
    defaultChanges: [],
  });
  expect(refreshCopy(same, configOf)).toBe(same);
  const grid = { id: 1, type: "grid", component: "LayoutGridContainer" };
  expect(refreshCopy(grid, configOf)).toBe(grid);
  const c = copy();
  expect(refreshCopy(c, () => null)).toBe(c);
  expect(
    refreshCopy(c, () => {
      throw new Error("x");
    }),
  ).toBe(c);
});

test("every copy on a dashboard: layout, pages and sidebar; untouched stays the same object", () => {
  const ws = {
    id: 7,
    layout: [copy()],
    pages: [{ id: "p1", layout: [copy({ id: 6 })] }],
    sidebarLayout: [copy({ id: 8 })],
  };
  const next = refreshWorkspaceDefaults(ws, configOf);
  expect(next).not.toBe(ws);
  expect(next.layout[0].userPrefs.label).toBe("Read v3");
  expect(next.pages[0].layout[0].userPrefs.label).toBe("Read v3");
  expect(next.sidebarLayout[0].userPrefs.label).toBe("Read v3");
  expect(refreshWorkspaceDefaults(next, configOf)).toBe(next);
  expect(refreshWorkspaceDefaults(null, configOf)).toBeNull();
});

test("the dashboard being edited: its live layouts, unsaved edits and all", () => {
  const ws = {
    id: 7,
    pages: [{ id: "p1", layout: [copy()] }],
    sidebarLayout: [],
  };
  const edited = [
    copy(),
    { id: 9, type: "widget", component: "Clock", userPrefs: {} },
  ];
  const live = withLiveLayouts(
    ws,
    { current: { p1: { current: { layout: edited } } } },
    { current: { layout: [copy({ id: 8 })] } },
  );
  expect(live.pages[0].layout).toBe(edited);
  expect(live.sidebarLayout[0].id).toBe(8);
  const next = refreshWorkspaceDefaults(live, (i) =>
    i.component === "Clock" ? null : V3,
  );
  expect(next.pages[0].layout.map((i) => i.id)).toEqual([5, 9]);
  expect(next.pages[0].layout[0].userPrefs.label).toBe("Read v3");
  expect(withLiveLayouts(ws, null, null).pages[0].layout).toBe(
    ws.pages[0].layout,
  );
});
