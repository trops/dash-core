// The models reach the layout builder's components (for rendering); these
// helpers don't need them.
jest.mock("../../Layout/Builder/index", () => ({}));
jest.mock("../../Layout/index", () => ({}));
jest.mock("react-dnd", () => ({ useDrag: () => [{}, null] }), {
  virtual: true,
});

import {
  addableWidgets,
  categoriesOf,
  defaultCell,
  isMadeByYou,
  keysOnDashboard,
  listenSuggestion,
  liveTitle,
  matchWidgets,
  pickerChoices,
  placeWidget,
  providerStatus,
  searchWords,
  settingFields,
  sizeOptions,
  slotMap,
  startSettings,
  widgetsIn,
  withListen,
} from "./addFlows";

const cell = (component = null, extra = {}) => ({
  component,
  hide: false,
  ...extra,
});
const page = (grid, widgets = []) => ({
  id: 7,
  name: "Code Factory",
  type: "workspace",
  layout: [
    {
      id: 1,
      parent: 0,
      type: "grid",
      component: "LayoutGridContainer",
      workspace: "layout",
      dashboardId: 7,
      grid,
    },
    ...widgets.map((w) => ({
      parent: 1,
      type: "widget",
      workspace: "layout",
      dashboardId: 7,
      ...w,
    })),
  ],
});

const MAP = {
  "dash.bots.JobRun": { type: "widget", displayName: "Job run" },
  "dash.bots.TalkToBot": { type: "widget", displayName: "Talk to a bot" },
  "trops.github.PullRequests": {
    type: "widget",
    displayName: "Pull requests",
    description: "Open pull requests and their review state",
    providers: [{ type: "github", required: true }],
    userConfig: {
      filter: {
        type: "select",
        displayName: "Show",
        defaultValue: "review",
        options: [
          { value: "review", displayName: "Waiting for review" },
          { value: "all", displayName: "All open and recent" },
        ],
      },
      repo: { type: "text", displayName: "Repo" },
      secret: { type: "secret", displayName: "Hidden" },
    },
  },
  "trops.jira.TicketList": {
    type: "widget",
    displayName: "Ticket list",
    providers: [{ type: "jira" }],
  },
  "ai-built.ReleaseNotes": {
    type: "widget",
    displayName: "Runs this week",
    description: "A chart of runs per day",
  },
  "trops.x.Draft": { type: "workspace", displayName: "Not a widget" },
};
const DASH = new Set(["dash.bots.JobRun", "dash.bots.TalkToBot"]);
const rows = () => addableWidgets(MAP, DASH);

describe("the gallery's widgets (DASH-315, the AddGallery board)", () => {
  test("every widget, the Dash ones first in the boards' order", () => {
    expect(rows().map((r) => r.title)).toEqual([
      "Job run",
      "Talk to a bot",
      "Pull requests",
      "Runs this week",
      "Ticket list",
    ]);
  });

  test("categories: Dash's own, and who made it", () => {
    const by = Object.fromEntries(
      rows().map((r) => [r.title, categoriesOf(r, { dashIds: DASH })]),
    );
    expect(by["Job run"]).toEqual(["dash"]);
    expect(by["Pull requests"]).toEqual([]);
    expect(by["Ticket list"]).toEqual([]);
    expect(by["Runs this week"]).toEqual(["mine"]);
    expect(isMadeByYou("trops.a.B", {}, "@trops")).toBe(true);
    expect(isMadeByYou("other.a.B", {}, "trops")).toBe(false);
  });

  test("Suggested leaves out what's on the dashboard, ready ones first", () => {
    const onDashboard = new Set(["dash.bots.TalkToBot"]);
    const appProviders = { "My Jira": { type: "jira" } };
    expect(
      widgetsIn("suggested", rows(), { onDashboard, appProviders }).map(
        (r) => r.title,
      ),
    ).toEqual(["Job run", "Runs this week", "Ticket list", "Pull requests"]);
    // All has it too.
    expect(
      widgetsIn("all", rows(), { onDashboard, appProviders }).map(
        (r) => r.title,
      ),
    ).toContain("Talk to a bot");
    expect(
      widgetsIn("dash", rows(), { dashIds: DASH }).map((r) => r.title),
    ).toEqual(["Job run", "Talk to a bot"]);
  });

  test("a card's provider chip: ready, or what it still needs", () => {
    const w = MAP["trops.github.PullRequests"];
    expect(providerStatus(w, {})).toEqual({
      needs: [{ type: "github", label: "GitHub", have: false }],
      ready: false,
      missing: { type: "github", label: "GitHub", have: false },
    });
    expect(providerStatus(w, { gh: { type: "github" } }).ready).toBe(true);
    expect(providerStatus(MAP["dash.bots.JobRun"], {})).toEqual({
      needs: [],
      ready: true,
      missing: null,
    });
  });

  test("a search matches its words, names before descriptions", () => {
    expect(searchWords("pull requests waiting for review")).toEqual([
      "pull",
      "request",
      "review",
    ]);
    expect(
      matchWidgets(rows(), "pull requests waiting for review").map(
        (r) => r.title,
      ),
    ).toEqual(["Pull requests"]);
    expect(matchWidgets(rows(), "chart").map((r) => r.title)).toEqual([
      "Runs this week",
    ]);
    expect(matchWidgets(rows(), "release notes for this week")).toEqual([
      rows()[3],
    ]);
    expect(matchWidgets(rows(), "  ")).toEqual([]);
  });

  test("keysOnDashboard reads every page and the sidebar", () => {
    const d = {
      pages: [{ layout: [{ id: 2, component: "a.b.C" }] }],
      sidebarLayout: [{ id: 3, component: "d.e.F" }],
    };
    expect([...keysOnDashboard(d)].sort()).toEqual(["a.b.C", "d.e.F"]);
  });
});

describe("the in-place picker (DASH-315, the AddInPlace board)", () => {
  test("two choices: installed matches, then the registry's", () => {
    const registry = [
      { key: "@x/review/ReviewQueue", name: "Review queue" },
      { key: "@x/pr/PullRequests", name: "Pull requests" },
    ];
    const got = pickerChoices(rows(), registry, "pull requests review");
    expect(got.map((c) => [c.title, c.registry])).toEqual([
      ["Pull requests", false],
      ["Review queue", true],
    ]);
    // Nothing typed: the first suggestions, no registry.
    expect(pickerChoices(rows(), registry, "").map((c) => c.title)).toEqual([
      "Job run",
      "Talk to a bot",
    ]);
  });
});

describe("Try with your data (DASH-315, the AddConfigure board)", () => {
  const cfg = MAP["trops.github.PullRequests"];

  test("its settings in order, the kinds the form can show", () => {
    expect(settingFields(cfg).map((f) => [f.key, f.type])).toEqual([
      ["filter", "select"],
      ["repo", "text"],
    ]);
    expect(startSettings(cfg, { repo: "dash-core" })).toEqual({
      filter: "review",
      repo: "dash-core",
    });
  });

  test("the live box's title says the picked choices", () => {
    expect(liveTitle("Pull requests", cfg, { filter: "review" })).toBe(
      "Pull requests · waiting for review",
    );
    expect(liveTitle("Pull requests", cfg, { filter: "all" })).toBe(
      "Pull requests · all open and recent",
    );
  });

  const grid = {
    rows: 2,
    cols: 3,
    1.1: cell(2),
    1.2: cell(),
    1.3: cell(),
    2.1: cell(),
    2.2: cell(),
    2.3: cell(3),
  };
  const ws = () =>
    page(grid, [
      {
        id: 2,
        component: "trops.jira.TicketList",
        userPrefs: { title: "Open tickets" },
      },
      { id: 3, component: "dash.bots.JobRun", events: ["jobPicked"] },
    ]);

  test("Where it goes: every cell, the picked one named for the new widget", () => {
    expect(slotMap(ws(), "1.2", "Pull requests")).toEqual([
      { cell: "1.1", empty: false, picked: false, label: "Open tickets" },
      { cell: "1.2", empty: true, picked: true, label: "Pull requests" },
      { cell: "1.3", empty: true, picked: false, label: "empty" },
      { cell: "2.1", empty: true, picked: false, label: "empty" },
      { cell: "2.2", empty: true, picked: false, label: "empty" },
      { cell: "2.3", empty: false, picked: false, label: "Job Run" },
    ]);
    expect(defaultCell(ws())).toBe("1.2");
    expect(defaultCell(ws(), "2.2")).toBe("2.2");
    expect(defaultCell(ws(), "1.1")).toBe("1.2");
  });

  test("Size: blocks of empty cells from the picked one", () => {
    expect(sizeOptions(ws(), "1.2").map((o) => o.label)).toEqual([
      "1 column, 1 row",
      "2 columns, 1 row",
      "1 column, 2 rows",
    ]);
    expect(sizeOptions(ws(), null).map((o) => o.value)).toEqual(["1x1"]);
  });

  test("Add puts it in the cell with its settings, spanning what was picked", () => {
    const out = placeWidget(ws(), {
      widgetKey: "trops.github.PullRequests",
      config: cfg,
      cell: "1.2",
      cols: 2,
      settings: { filter: "all" },
    });
    const g = out.workspace.layout.find((i) => i.id === 1).grid;
    expect(out.cell).toBe("1.2");
    expect(out.item.component).toBe("trops.github.PullRequests");
    expect(out.item.userPrefs).toEqual({ filter: "all" });
    expect(g["1.2"].component).toBe(out.item.id);
    expect(g["1.2"].span).toEqual({ row: 1, col: 2 });
    expect(g["1.3"].hide).toBe(true);
  });

  test("a full grid gets a new row", () => {
    const full = page({ rows: 1, cols: 1, 1.1: cell(2) }, [
      { id: 2, component: "dash.bots.JobRun" },
    ]);
    const out = placeWidget(full, {
      widgetKey: "dash.bots.TalkToBot",
      config: MAP["dash.bots.TalkToBot"],
    });
    const g = out.workspace.layout.find((i) => i.id === 1).grid;
    expect(g.rows).toBe(2);
    expect(out.cell).toBe("2.1");
    expect(g["2.1"].component).toBe(out.item.id);
  });

  test("Listen to …? only when there's one way to wire them", () => {
    const listener = { eventHandlers: ["onJobPicked"] };
    const s = listenSuggestion(ws(), listener);
    expect(s).toEqual({
      source: { id: 3, component: "dash.bots.JobRun", name: "Job Run" },
      event: "jobPicked",
      handler: "onJobPicked",
    });
    expect(listenSuggestion(ws(), { eventHandlers: ["a", "b"] })).toBeNull();
    expect(listenSuggestion(ws(), {})).toBeNull();
    const placed = placeWidget(ws(), {
      widgetKey: "trops.github.PullRequests",
      config: { ...cfg, eventHandlers: ["onJobPicked"] },
    });
    const wired = withListen(placed.workspace, placed.item, s);
    const item = wired.layout.find((i) => i.id === placed.item.id);
    expect(item.listeners).toEqual({
      onJobPicked: ["dash.bots.JobRun[3].jobPicked"],
    });
  });
});

describe("Install and try", () => {
  test("finds the installed widget's key by its component name", () => {
    const { installedKeyFor } = require("./addFlows");
    const map = {
      "trops.review.ReviewQueue": { _sourcePackage: "@trops/review" },
      "other.x.ReviewQueue": { _sourcePackage: "@other/x" },
    };
    expect(
      installedKeyFor(map, { key: "review/ReviewQueue" }, "@trops/review"),
    ).toBe("trops.review.ReviewQueue");
    expect(installedKeyFor(map, { key: "x/Nope" })).toBeNull();
  });
});
