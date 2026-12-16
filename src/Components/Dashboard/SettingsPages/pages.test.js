import {
  DASHBOARD_PAGES,
  dashboardPageText,
  dashboardPages,
  initialDashboardPage,
  stagedChangeCount,
} from "./pages";

describe("Dashboard settings pages", () => {
  // The screen map's Dashboard settings (DASH-333, marks 13–16).
  it("the screen map's menu, in order", () => {
    expect(dashboardPages().map((p) => p.label)).toEqual([
      "General",
      "Widgets",
      "Connections",
      "Wiring",
      "Notifications",
      "Permissions",
      "Dependencies",
      "Team",
    ]);
    // The old keys stay, so old links and test ids keep working.
    expect(dashboardPages().map((p) => p.key)).toEqual([
      "general",
      "widgets",
      "providers",
      "listeners",
      "notifications",
      "permissions",
      "dependencies",
      "team",
    ]);
  });

  it("a search matches a label or a page's words", () => {
    expect(dashboardPages("LIST").map((p) => p.key)).toEqual(["listeners"]);
    expect(dashboardPages("wiring").map((p) => p.key)).toEqual(["listeners"]);
    expect(dashboardPages("providers").map((p) => p.key)).toEqual([
      "providers",
    ]);
    expect(dashboardPages("pinned").map((p) => p.key)).toEqual(["general"]);
    expect(dashboardPages("events").map((p) => p.key)).toEqual(["listeners"]);
    expect(dashboardPages("mcp").map((p) => p.key)).toEqual(["permissions"]);
    expect(dashboardPages("budget").map((p) => p.key)).toEqual(["team"]);
    expect(dashboardPages("bots").map((p) => p.key)).toEqual([
      "listeners",
      "team",
    ]);
    expect(dashboardPages("nothing like it")).toEqual([]);
  });

  it("opens on a known page, else General", () => {
    expect(initialDashboardPage("listeners")).toBe("listeners");
    // DASH-334: the Bots page is Team; an old "bots" link opens it.
    expect(initialDashboardPage("team")).toBe("team");
    expect(initialDashboardPage("bots")).toBe("team");
    // The screen map's names open the renamed pages.
    expect(initialDashboardPage("connections")).toBe("providers");
    expect(initialDashboardPage("wiring")).toBe("listeners");
    expect(initialDashboardPage("providers")).toBe("providers");
    expect(initialDashboardPage("nope")).toBe("general");
    expect(initialDashboardPage(undefined)).toBe("general");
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
