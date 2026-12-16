import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  WidgetSheet,
  widgetSheetStatus,
  widgetTarget,
  withPlaceLayout,
} from "./WidgetSheet";
import { brokenRows, sendRows } from "./SendsTo";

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

describe("the widget window (DASH-332 board)", () => {
  test("its status line: what kind of widget, and its package", () => {
    const bot = {
      component: "dash.bots.BotResults",
      userPrefs: { title: "Unread email summary" },
    };
    expect(widgetSheetStatus(bot, { name: "Bot results" })).toBe(
      "Bot results · @dash/bots",
    );
    // No config name: the component's name, as words.
    expect(widgetSheetStatus(bot, null)).toBe("Bot Results · @dash/bots");
    // The copy's own title is never the kind.
    expect(
      widgetSheetStatus(bot, {
        userConfig: { title: { defaultValue: "Results" } },
        displayName: "Bot results",
      }),
    ).toBe("Bot results · @dash/bots");
    expect(widgetSheetStatus(null, null)).toBeNull();
  });

  test("its name, status, ✕ and the Settings / Events tabs", () => {
    const onClose = jest.fn();
    render(
      <WidgetSheet
        dashboard={dashboard}
        uuid="9-acme.Prs-3"
        onClose={onClose}
        onSave={() => {}}
      />,
    );
    expect(screen.getByRole("heading", { name: "acme.Prs" })).toBeTruthy();
    expect(screen.getByTestId("widget-sheet")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Events" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  test("a widget that isn't on the dashboard shows nothing", () => {
    const { container } = render(
      <WidgetSheet
        dashboard={dashboard}
        uuid="nope"
        onClose={() => {}}
        onSave={() => {}}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
