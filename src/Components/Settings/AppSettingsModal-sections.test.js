/**
 * Settings' menu as the approved Library board draws it (DASH-317): three
 * groups, then More (the pages the board has no spot for), and Search.
 */
import { SETTINGS_GROUPS, searchSettings } from "./settingsMenu";

const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "settingsMenu.js"), "utf8");

describe("AppSettingsModal — sections", () => {
  it("the board's groups and items, then More", () => {
    expect(
      SETTINGS_GROUPS.map((g) => [g.label, g.items.map((i) => i.label)]),
    ).toEqual([
      ["Capabilities", ["Connections", "AI models", "Skills"]],
      [
        "What you build",
        // Workflow checks after Themes (DASH-350, mark 90).
        // Dashboards first (John, 2026-12-26; was More).
        [
          "Dashboards",
          "Bots & teams",
          "Spending",
          "Activity log",
          "Widgets",
          "Themes",
          "Workflow checks",
        ],
      ],
      [
        "How Dash behaves",
        ["Permissions & approvals", "Notifications", "Account & app"],
      ],
      ["More", ["Jobs", "Issues", "Profiles"]],
    ]);
  });

  it("the old keys still open their pages (links open them by key)", () => {
    const keys = SETTINGS_GROUPS.flatMap((g) => g.items.map((i) => i.key));
    for (const key of [
      "providers",
      "ai-assistant",
      "privacy-security",
      "account",
      "profiles",
      "notifications",
    ]) {
      expect(keys).toContain(key);
    }
    // General and MCP Server are part of Account & app now.
    expect(src).toMatch(/general: "account", "mcp-server": "account"/);
  });

  it("Search keeps the items whose name or words have every word", () => {
    const labels = (q) =>
      searchSettings(SETTINGS_GROUPS, q).flatMap((g) =>
        g.items.map((i) => i.label),
      );
    expect(labels("")).toHaveLength(16);
    expect(labels("audit")).toEqual(["Activity log"]);
    expect(labels("checks")).toEqual(["Workflow checks"]);
    expect(labels("mcp server")).toEqual(["Account & app"]);
    expect(labels("themes")).toEqual(["Themes"]);
    expect(labels("zzz")).toEqual([]);
  });

  it("no longer renders the sections that became Manage pages", () => {
    for (const name of [
      "DashboardsSection",
      "FoldersSection",
      "ProvidersSection",
      "BotsSection",
      "WidgetsSection",
      "ThemesSection",
    ]) {
      expect(src).not.toMatch(new RegExp(`<${name}\\b`));
    }
  });
});
