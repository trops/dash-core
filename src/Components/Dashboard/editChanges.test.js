import { describeEditChanges } from "./editChanges";

/**
 * What Cancel will discard (create-entry phase 1e, CRE-006 AC7): the
 * editor's staged dashboard compared with the copy taken on entering edit
 * mode, plus staged bot edits.
 */

const grid = (rows, cols, cells) => ({
  id: 1,
  parent: 0,
  component: "LayoutGridContainer",
  grid: { rows, cols, ...cells },
});
const widget = (id, component, extra = {}) => ({
  id,
  uuid: `u-${id}`,
  component,
  parent: 1,
  userPrefs: {},
  ...extra,
});

const original = {
  id: "ws1",
  name: "Inbox",
  themeKey: "dark",
  menuId: 1,
  layout: [
    grid(1, 2, { 1.1: { component: 2 }, 1.2: { component: 3 } }),
    widget(2, "Emails"),
    widget(3, "Clock"),
  ],
};
const nameOf = (w) => w.component;

function describe2(current, extra = {}) {
  return describeEditChanges({ original, current, nameOf, ...extra });
}

describe("describeEditChanges", () => {
  test("nothing changed", () => {
    expect(describe2(JSON.parse(JSON.stringify(original)))).toEqual({
      discarded: [],
      kept: [],
    });
  });

  test("dashboard name, theme and folder", () => {
    const r = describe2({
      ...original,
      name: "Inbox triage",
      themeKey: "light",
      menuId: 2,
    });
    expect(r.discarded).toEqual([
      'Renamed the dashboard to "Inbox triage"',
      "Changed the theme",
      "Moved it to another folder",
    ]);
  });

  test("added, removed and moved widgets; installs are kept", () => {
    const r = describe2({
      ...original,
      layout: [
        grid(2, 2, {
          1.1: { component: 3 },
          1.2: { component: null },
          2.1: { component: 4 },
        }),
        widget(3, "Clock"),
        widget(4, "Weather"),
      ],
    });
    expect(r.discarded).toEqual([
      "Added a row",
      "Added Weather",
      "Removed Emails",
      "Moved Clock",
    ]);
    expect(r.kept).toEqual([
      "Widgets you installed stay installed — only their place on this dashboard is undone.",
    ]);
  });

  // QA 2026-10-24: a renamed widget was named by its unsaved title.
  test("a widget's settings line names it as saved", () => {
    const named = (w) => w.userPrefs.title || w.component;
    const r = describeEditChanges({
      original: {
        ...original,
        layout: [
          original.layout[0],
          widget(2, "Emails", { userPrefs: { title: "Notepad" } }),
          original.layout[2],
        ],
      },
      current: {
        ...original,
        layout: [
          original.layout[0],
          widget(2, "Emails", { userPrefs: { title: "My Notes" } }),
          original.layout[2],
        ],
      },
      nameOf: named,
    });
    expect(r.discarded).toEqual(["Changed Notepad's settings"]);
  });

  test("a widget's settings", () => {
    const r = describe2({
      ...original,
      layout: [
        original.layout[0],
        widget(2, "Emails", { userPrefs: { title: "Mail" } }),
        original.layout[2],
      ],
    });
    expect(r.discarded).toEqual(["Changed Emails's settings"]);
  });

  // QA 2026-10-22: Discard listed Event Receiver's settings untouched.
  test("loading the editor isn't a change: dead wiring dropped, empty vs missing", () => {
    const withDeadWiring = {
      ...original,
      layout: [
        original.layout[0],
        widget(2, "Emails", {
          listeners: { onMessage: ["Gone[9].clicked"] },
        }),
        widget(3, "Clock", { userPrefs: { b: 2, a: 1 } }),
      ],
    };
    const r = describeEditChanges({
      original: withDeadWiring,
      current: {
        ...original,
        layout: [
          original.layout[0],
          widget(2, "Emails", { listeners: {}, providers: {} }),
          widget(3, "Clock", { userPrefs: { a: 1, b: 2 } }),
        ],
      },
      nameOf,
    });
    expect(r.discarded).toEqual([]);
    // The copy taken on entering edit mode isn't changed.
    expect(withDeadWiring.layout[1].listeners.onMessage).toHaveLength(1);
  });

  test("clearing a setting to empty is a change", () => {
    const r = describe2({
      ...original,
      layout: [
        original.layout[0],
        widget(2, "Emails", { userPrefs: { title: "" } }),
        original.layout[2],
      ],
    });
    expect(r.discarded).toEqual(["Changed Emails's settings"]);
  });

  test("staged bot edits", () => {
    const r = describe2(original, {
      pendingBotEdits: { b1: { id: "b1", name: "Triage" } },
    });
    expect(r.discarded).toEqual(['Changes to the bot "Triage"']);
  });

  test("paged dashboards compare pages, not the top-level mirror", () => {
    const paged = {
      ...original,
      layout: original.layout,
      pages: [{ id: "p1", name: "Main", layout: original.layout }],
    };
    const r = describeEditChanges({
      original: paged,
      current: {
        ...paged,
        layout: [],
        pages: [paged.pages[0], { id: "p2", name: "Reports", layout: [] }],
      },
      nameOf,
    });
    expect(r.discarded).toEqual(['Added page "Reports"']);
  });

  test("anything else is summed up rather than missed", () => {
    const r = describe2({
      ...original,
      layout: [
        { ...original.layout[0], scrollable: true },
        ...original.layout.slice(1),
      ],
    });
    expect(r.discarded).toEqual(["Other layout changes"]);
  });

  test("long lists end with a count", () => {
    const many = Array.from({ length: 12 }, (_, i) => widget(10 + i, `W${i}`));
    const r = describe2({
      ...original,
      layout: [...original.layout, ...many],
    });
    expect(r.discarded).toHaveLength(9);
    expect(r.discarded[8]).toBe("…and 4 more");
  });
});

test("a swapped widget has a new uuid, and is still one line (US-013)", () => {
  const at = (component) => ({
    ...original,
    layout: [
      original.layout[0],
      widget(2, component, { uuid: `7-${component}-2` }),
      original.layout[2],
    ],
  });
  expect(
    describeEditChanges({ original: at("Emails"), current: at("Inbox") })
      .discarded,
  ).toEqual(["Replaced Emails with Inbox"]);
});

test("a copy swapped for another widget says so (DASH-258)", () => {
  const current = {
    ...original,
    layout: [
      original.layout[0],
      widget(2, "EmailsRemix", { userPrefs: { title: "New" } }),
      original.layout[2],
    ],
  };
  expect(describe2(current).discarded).toEqual([
    "Replaced Emails with EmailsRemix",
  ]);
});
