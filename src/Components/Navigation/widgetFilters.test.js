/**
 * widgetFilters — the Add panel's widget filters, shared with Settings ›
 * Widgets (DASH-345): one function decides what passes.
 */
import {
  NO_WIDGET_FILTERS,
  filterWidgets,
  hasActiveWidgetFilters,
  matchesWidgetFilters,
  widgetCountText,
  widgetGroup,
  widgetGroups,
  widgetProviderTypes,
} from "./widgetFilters";

const entries = [
  {
    key: "dash.bots.JobRun",
    widget: {
      name: "Job run",
      package: "Bots (built in)",
      events: ["jobDone"],
      providers: [],
    },
  },
  {
    key: "trops.slack.Channels",
    widget: {
      name: "Slack Channels",
      description: "Your channels",
      package: "@trops/slack",
      providers: [{ type: "slack", providerClass: "mcp" }, null],
      eventHandlers: ["onPick"],
    },
  },
  {
    key: "ai-built.release.Checklist",
    widget: { name: "Release checklist", author: "jg", providers: [] },
  },
  { key: "loose.Widget", widget: { name: "Loose" } },
];
const keys = (f, username) =>
  filterWidgets(entries, f, username).map((e) => e.key);

describe("widgetFilters", () => {
  it("no filters: everything passes, nothing is active", () => {
    expect(keys(NO_WIDGET_FILTERS)).toHaveLength(4);
    expect(hasActiveWidgetFilters(NO_WIDGET_FILTERS)).toBe(false);
    expect(hasActiveWidgetFilters()).toBe(false);
  });

  it("search matches name, key or description, any case", () => {
    expect(keys({ query: "SLACK" })).toEqual(["trops.slack.Channels"]);
    expect(keys({ query: "your chan" })).toEqual(["trops.slack.Channels"]);
    expect(keys({ query: "jobrun" })).toEqual(["dash.bots.JobRun"]);
    expect(hasActiveWidgetFilters({ query: "x" })).toBe(true);
  });

  it("Show: Built in, Mine (ai-built or my scope), Installed", () => {
    expect(keys({ source: "builtin" })).toEqual(["dash.bots.JobRun"]);
    expect(keys({ source: "mine" })).toEqual(["ai-built.release.Checklist"]);
    expect(keys({ source: "mine" }, "trops")).toEqual([
      "trops.slack.Channels",
      "ai-built.release.Checklist",
    ]);
    expect(keys({ source: "installed" })).toEqual([
      "trops.slack.Channels",
      "loose.Widget",
    ]);
  });

  it("Packages: package > author > Other", () => {
    expect(widgetGroup(entries[0].widget)).toBe("Bots (built in)");
    expect(widgetGroup(entries[2].widget)).toBe("jg");
    expect(widgetGroup(entries[3].widget)).toBe("Other");
    expect(widgetGroup(undefined)).toBe("Other");
    expect(widgetGroups(entries)).toEqual([
      "@trops/slack",
      "Bots (built in)",
      "Other",
      "jg",
    ]);
    expect(keys({ group: "jg" })).toEqual(["ai-built.release.Checklist"]);
  });

  it("Providers: a type, or none; null entries never crash", () => {
    expect(widgetProviderTypes(entries)).toEqual(["slack"]);
    expect(keys({ provider: "slack" })).toEqual(["trops.slack.Channels"]);
    expect(keys({ provider: "none" })).toEqual([
      "dash.bots.JobRun",
      "ai-built.release.Checklist",
      "loose.Widget",
    ]);
  });

  it("Events and Handlers: has / has none", () => {
    expect(keys({ events: "yes" })).toEqual(["dash.bots.JobRun"]);
    expect(keys({ events: "no" })).toHaveLength(3);
    expect(keys({ handlers: "yes" })).toEqual(["trops.slack.Channels"]);
    expect(keys({ handlers: "no" })).toHaveLength(3);
  });

  it("filters combine", () => {
    expect(keys({ source: "installed", provider: "none" })).toEqual([
      "loose.Widget",
    ]);
    expect(
      matchesWidgetFilters(entries[1], { query: "slack", events: "yes" }),
    ).toBe(false);
  });

  it('"N of M widgets" while filtering, else "M widgets"', () => {
    expect(widgetCountText(2, 9, true)).toBe("2 of 9 widgets");
    expect(widgetCountText(9, 9, false)).toBe("9 widgets");
  });
});
