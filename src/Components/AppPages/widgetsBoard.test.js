/**
 * widgetsBoard — Settings › Widgets' one list (DASH-345): every widget in
 * Dash once, A–Z, with its package id as its subtitle, its providers and
 * where it's used, its tag, and the entry the shared filters read.
 */
import { packageSubtitle, widgetRows } from "./widgetsBoard";
import { filterWidgets } from "../Navigation/widgetFilters";

// widgetSummary reads the installed-widgets hook, which pulls in the app.
jest.mock("../../ComponentManager", () => ({ ComponentManager: {} }));

const pkg = (over) => ({
  id: "@x/p",
  isBuiltIn: false,
  isDraft: false,
  widgets: [],
  widgetUsage: {},
  ...over,
});
const org = (packages) => [{ name: "o", packages }];

describe("widgetRows", () => {
  const orgs = org([
    pkg({
      id: "@trops/jira",
      update: { latestVersion: "2.0.0" },
      widgets: [
        {
          name: "trops.jira.Tickets",
          displayName: "Open tickets",
          providers: [{ type: "jira", required: true }],
        },
      ],
      widgetUsage: {
        "trops.jira.Tickets": [
          { workspaceId: 1, workspaceName: "Code Factory" },
          { workspaceId: 2, workspaceName: "Probe" },
        ],
      },
    }),
    pkg({
      id: "builtin:Bots",
      isBuiltIn: true,
      widgets: [{ name: "dash.bots.JobRun", componentNames: [] }],
    }),
    pkg({
      id: "@ai-built/draft-x",
      isDraft: true,
      widgets: [{ name: "ai-built.draft-x.Thing", displayName: "Thing" }],
    }),
  ]);
  const componentMap = {
    "dash.bots.JobRun": { displayName: "Job run", events: ["jobDone"] },
  };

  it("every widget once, built-ins and drafts too, by name", () => {
    const rows = widgetRows(orgs, { componentMap });
    expect(rows.map((r) => r.title)).toEqual([
      "Job run",
      "Open tickets",
      "Thing",
    ]);
  });

  it("subtitle: the package id, @dash/<package> for Dash's own, none for a draft", () => {
    const rows = widgetRows(orgs, { componentMap });
    const by = (t) => rows.find((r) => r.title === t);
    expect(by("Open tickets").subtitle).toBe("@trops/jira");
    expect(by("Job run").subtitle).toBe("@dash/bots");
    expect(by("Thing").subtitle).toBeNull();
  });

  it("providers · where it's used, and its tag", () => {
    const rows = widgetRows(orgs, {
      componentMap,
      failedChecks: (p) => p.id === "@trops/jira",
    });
    const tickets = rows.find((r) => r.title === "Open tickets");
    expect(tickets.meta).toMatch(/ · on Code Factory, Probe$/);
    expect(tickets).toMatchObject({ update: true, fix: true, draft: false });
    expect(rows.find((r) => r.title === "Thing")).toMatchObject({
      draft: true,
      meta: "not on a dashboard",
    });
  });

  it("each row's entry works with the shared filters", () => {
    const rows = widgetRows(orgs, { componentMap });
    const entries = rows.map((r) => r.entry);
    const keys = (f) => filterWidgets(entries, f).map((e) => e.key);
    expect(keys({ source: "builtin" })).toEqual(["dash.bots.JobRun"]);
    expect(keys({ source: "mine" })).toEqual(["ai-built.draft-x.Thing"]);
    expect(keys({ group: "@trops/jira" })).toEqual(["trops.jira.Tickets"]);
    expect(keys({ group: "Other" })).toEqual(["ai-built.draft-x.Thing"]);
    expect(keys({ events: "yes" })).toEqual(["dash.bots.JobRun"]);
    expect(keys({ provider: "jira" })).toEqual(["trops.jira.Tickets"]);
    expect(keys({ query: "open" })).toEqual(["trops.jira.Tickets"]);
  });
});

describe("packageSubtitle", () => {
  it("a built-in without a Dash id falls back to its package label", () => {
    expect(
      packageSubtitle(pkg({ id: "builtin:Dash Samples", isBuiltIn: true }), {
        name: "Notepad",
      }),
    ).toBe("Dash Samples");
  });
});
