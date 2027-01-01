/**
 * Settings' menu: its four groups in John's order (2026-12-26), and Search.
 */
import { SETTINGS_GROUPS, keyOf, searchSettings } from "./settingsMenu";

const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "settingsMenu.js"), "utf8");

describe("AppSettingsModal — sections", () => {
  it("the groups and their items, in order", () => {
    expect(
      SETTINGS_GROUPS.map((g) => [g.label, g.items.map((i) => i.label)]),
    ).toEqual([
      ["Capabilities", ["AI models", "Connections", "Skills"]],
      [
        "What you build",
        // Workflow checks after Themes (DASH-350, mark 90).
        ["Dashboards", "Bots & teams", "Widgets", "Themes", "Workflow checks"],
      ],
      ["What's happening", ["Jobs", "Issues", "Spending", "Activity log"]],
      [
        "How Dash behaves",
        [
          "Permissions & approvals",
          "Notifications",
          // Its own page, above Account & app (DASH-372).
          "MCP Server",
          "Account & app",
          "Profiles",
        ],
      ],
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
      "mcp-server",
    ]) {
      expect(keys).toContain(key);
    }
    // General is part of Account & app; MCP Server is its own (DASH-372).
    expect(keyOf("general")).toBe("account");
    expect(keyOf("mcp-server")).toBe("mcp-server");
  });

  it("Search keeps the items whose name or words have every word", () => {
    const labels = (q) =>
      searchSettings(SETTINGS_GROUPS, q).flatMap((g) =>
        g.items.map((i) => i.label),
      );
    expect(labels("")).toHaveLength(17);
    expect(labels("audit")).toEqual(["Activity log"]);
    expect(labels("checks")).toEqual(["Workflow checks"]);
    expect(labels("mcp server")).toEqual(["MCP Server"]);
    expect(labels("claude desktop")).toEqual(["MCP Server"]);
    expect(labels("other computers")).toEqual(["MCP Server"]);
    expect(labels("voice")).toEqual(["MCP Server"]);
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
