import { widgetTarget, withPlaceLayout } from "./WidgetSheet";
import { brokenRows, sendRows } from "./SendsTo";
import { addWidgetLists, widgetsOnDashboard } from "./AddWidgetRail";

jest.mock("./WidgetPanel", () => ({ WidgetPanel: () => null }));
jest.mock("../../Widgets/Bots", () => ({
  BOT_WIDGET_CONFIGS: [
    "BotResults",
    "BotActivity",
    "StartJob",
    "JobRun",
    "TalkToBot",
    "Team",
  ].map((n) => ({ id: `dash.bots.${n}` })),
}));
jest.mock("../../Models", () => ({
  LayoutModel: (item) => ({ ...item, normalized: true }),
}));
jest.mock("../../ComponentManager", () => ({
  ComponentManager: {
    config: (name) =>
      ({
        "acme.Tickets": { events: ["ticketSelected"], eventHandlers: [] },
        "acme.Prs": { events: [], eventHandlers: ["refresh"] },
      })[name] || null,
    map: () => ({}),
  },
}));
// The rail's rows drag; not needed for its lists.
jest.mock("react-dnd", () => ({ useDrag: () => [{}, null] }), {
  virtual: true,
});
jest.mock("../Navigation/WidgetSidebar", () => ({
  sidebarWidgets: (map) =>
    Object.keys(map).map((key) => ({ key, widget: map[key] })),
  widgetTitle: (key, w) => (w && w.displayName) || key,
}));

const tickets = {
  id: 2,
  uuid: "9-acme.Tickets-2",
  component: "acme.Tickets",
  dashboardId: 9,
  events: ["ticketSelected"],
};
const prs = {
  id: 3,
  uuid: "9-acme.Prs-3",
  component: "acme.Prs",
  dashboardId: 9,
  eventHandlers: ["refresh"],
  listeners: {
    refresh: ["acme.Tickets[2].ticketSelected", "acme.Gone[7].changed"],
  },
};
const page = [{ id: 1, parent: 0, grid: { rows: 1, cols: 2 } }, tickets, prs];
const dashboard = {
  id: 9,
  activePageId: "p1",
  layout: page,
  pages: [
    { id: "p1", layout: page },
    { id: "p2", layout: [] },
  ],
};

describe("WidgetSheet helpers (DASH-314)", () => {
  test("finds a widget's page and keeps its uuid", () => {
    const t = widgetTarget(dashboard, "9-acme.Prs-3");
    expect(t.where).toEqual({ pageId: "p1" });
    expect(t.item.uuid).toBe("9-acme.Prs-3");
    expect(t.item.normalized).toBe(true);
    expect(widgetTarget(dashboard, "nope")).toBeNull();
  });

  test("a saved page goes back in its place", () => {
    const next = withPlaceLayout(
      dashboard,
      { pageId: "p1" },
      { layout: [tickets], selectedProviders: { 2: { jira: "J" } } },
    );
    expect(next.pages[0].layout).toEqual([tickets]);
    expect(next.pages[1].layout).toEqual([]);
    expect(next.layout).toEqual([tickets]);
    expect(next.selectedProviders).toEqual({ 2: { jira: "J" } });
  });
});

describe("Sends and broken links (the WidgetMenu board's Events tab)", () => {
  const ws = { id: 9, layout: page };
  test("what a widget sends, and who listens", () => {
    const rows = sendRows(tickets, ws);
    expect(rows).toHaveLength(1);
    expect(rows[0].event).toBe("ticketSelected");
    expect(rows[0].handler).toBe("refresh");
    expect(sendRows(prs, ws)).toEqual([]);
  });

  test("a link to a widget that's gone is broken", () => {
    const rows = brokenRows(prs, ws);
    expect(rows).toHaveLength(1);
    expect(rows[0].from).toBe("gone");
    expect(brokenRows(tickets, ws)).toEqual([]);
  });
});

describe("the edit rail's lists (the EditMode board)", () => {
  const map = {
    "dash.bots.Team": { type: "widget", displayName: "Team" },
    "dash.bots.JobRun": { type: "widget", displayName: "Job run" },
    "acme.Release": { type: "widget", displayName: "Release checklist" },
  };
  test("Dash widgets in the board's order, then Installed; search by name", () => {
    const all = addWidgetLists(map);
    expect(all.dash.map((r) => r.title)).toEqual(["Job run", "Team"]);
    expect(all.installed.map((r) => r.title)).toEqual(["Release checklist"]);
    const hit = addWidgetLists(map, "release");
    expect(hit.dash).toEqual([]);
    expect(hit.installed).toHaveLength(1);
  });

  test("what's on the dashboard already (any page) shows as Added", () => {
    const on = widgetsOnDashboard(dashboard);
    expect(on.has("acme.Tickets")).toBe(true);
    expect(on.has("dash.bots.Team")).toBe(false);
  });
});
