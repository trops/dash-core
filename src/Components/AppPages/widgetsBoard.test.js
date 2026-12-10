/**
 * widgetsBoard — Settings › Widgets as the Library board draws it
 * (DASH-317): built-ins in the boards' order, installed rows, just built.
 */
import { builtInRows, installedRows, justBuilt } from "./widgetsBoard";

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

describe("builtInRows", () => {
  it("the Dash widgets in the boards' order, then the rest by name", () => {
    const rows = builtInRows(
      org([
        pkg({
          id: "builtin:Bots",
          isBuiltIn: true,
          widgets: [
            { name: "dash.bots.BotActivity", componentNames: [] },
            { name: "Zeta", displayName: "Zeta", componentNames: [] },
            { name: "dash.bots.JobRun", componentNames: [] },
          ],
        }),
      ]),
      {
        "dash.bots.JobRun": { displayName: "Job run" },
        "dash.bots.BotActivity": { displayName: "Bot activity" },
      },
    );
    expect(rows.map((r) => r.title)).toEqual([
      "Job run",
      "Bot activity",
      "Zeta",
    ]);
    expect(rows[0].packageId).toBe("builtin:Bots");
  });
});

describe("installedRows", () => {
  it("one row per widget: providers · where it's used", () => {
    const rows = installedRows(
      org([
        pkg({
          widgets: [
            {
              name: "a.Tickets",
              displayName: "Open tickets",
              providers: [{ type: "jira", required: true }],
            },
          ],
          widgetUsage: {
            "a.Tickets": [
              { workspaceId: 1, workspaceName: "Code Factory" },
              { workspaceId: 2, workspaceName: "Probe" },
            ],
          },
        }),
        pkg({ id: "builtin:x", isBuiltIn: true, widgets: [{ name: "B" }] }),
      ]),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe("Open tickets");
    expect(rows[0].meta).toMatch(/ · on Code Factory, Probe$/);
  });
});

describe("justBuilt", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  const built = (at, usage = []) =>
    org([
      pkg({
        builtAt: at,
        widgets: [{ name: "r.Checklist", displayName: "Release checklist" }],
        widgetUsage: { "r.Checklist": usage },
      }),
    ]);

  it("the widget built in the last day", () => {
    expect(justBuilt(built("2026-12-09T08:00:00Z"), { now })).toEqual({
      key: "r.Checklist",
      title: "Release checklist",
      packageId: "@x/p",
    });
  });

  it("not one built more than a day ago, or already on this dashboard", () => {
    expect(justBuilt(built("2026-12-07T08:00:00Z"), { now })).toBeNull();
    expect(
      justBuilt(built("2026-12-09T08:00:00Z", [{ workspaceId: 7 }]), {
        now,
        workspaceId: 7,
      }),
    ).toBeNull();
  });
});
