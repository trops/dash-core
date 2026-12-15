import {
  DASHBOARD_PAGES,
  dashboardPageText,
  dashboardPages,
  initialDashboardPage,
  stagedChangeCount,
} from "./pages";

describe("Dashboard settings pages", () => {
  it("the mockup's menu, in order", () => {
    expect(dashboardPages().map((p) => p.label)).toEqual([
      "Providers",
      "Listeners",
      "Notifications",
      "Widgets",
      "Permissions",
      "Dependencies",
      "Team",
    ]);
  });

  it("a search matches a label or a page's words", () => {
    expect(dashboardPages("LIST").map((p) => p.key)).toEqual(["listeners"]);
    expect(dashboardPages("events").map((p) => p.key)).toEqual(["listeners"]);
    expect(dashboardPages("mcp").map((p) => p.key)).toEqual(["permissions"]);
    expect(dashboardPages("budget").map((p) => p.key)).toEqual(["team"]);
    expect(dashboardPages("bots").map((p) => p.key)).toEqual([
      "listeners",
      "team",
    ]);
    expect(dashboardPages("nothing like it")).toEqual([]);
  });

  it("opens on a known page, else Providers", () => {
    expect(initialDashboardPage("listeners")).toBe("listeners");
    // DASH-334: the Bots page is Team; an old "bots" link opens it.
    expect(initialDashboardPage("team")).toBe("team");
    expect(initialDashboardPage("bots")).toBe("team");
    expect(initialDashboardPage("nope")).toBe("providers");
    expect(initialDashboardPage(undefined)).toBe("providers");
  });

  it("every page has a heading and both texts", () => {
    for (const p of DASHBOARD_PAGES) {
      const [title, what, when] = dashboardPageText(p.key);
      expect(title).toBe(p.label);
      expect(what).toBeTruthy();
      expect(when).toBeTruthy();
    }
  });

  it("counts staged changes across pages", () => {
    expect(stagedChangeCount()).toBe(0);
    expect(
      stagedChangeCount(
        { w1: { slack: "A", gmail: "" }, w2: {} },
        { adds: [{}], removes: [{}, {}] },
        { w1: { path: "/x" } },
      ),
    ).toBe(6);
  });
});
