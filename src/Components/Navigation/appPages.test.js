import { APP_PAGES, getAppPage, pageForSettingsSection } from "./appPages";

describe("appPages (app-navigation NAV-001; in Settings, DASH-292)", () => {
  it("lists the Manage pages in sidebar order (Skills after Providers; Jobs, then Issues, after Widgets)", () => {
    expect(APP_PAGES.map((p) => p.key)).toEqual([
      "dashboards",
      "bots",
      "providers",
      "skills",
      "widgets",
      "jobs",
      "issues",
      "themes",
      // DASH-350: Settings › Workflow checks.
      "checks",
    ]);
    for (const p of APP_PAGES) {
      expect(p.label).toBeTruthy();
      expect(p.icon).toBeTruthy();
      expect(p.description).toBeTruthy();
    }
  });

  it("knows its pages only", () => {
    expect(getAppPage("providers").label).toBe("Connections");
    expect(getAppPage("nope")).toBeNull();
  });

  it("maps the Settings sections that moved to their page", () => {
    expect(pageForSettingsSection("bots").key).toBe("bots");
    expect(pageForSettingsSection("providers").key).toBe("providers");
    expect(pageForSettingsSection("widgets").key).toBe("widgets");
    expect(pageForSettingsSection("themes").key).toBe("themes");
    expect(pageForSettingsSection("dashboards").key).toBe("dashboards");
    expect(pageForSettingsSection("folders").key).toBe("dashboards");
    expect(pageForSettingsSection("general")).toBeNull();
    expect(pageForSettingsSection("privacy-security")).toBeNull();
  });
});
