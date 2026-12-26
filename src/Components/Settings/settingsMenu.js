/**
 * settingsMenu — Settings' menu (pure; AppSettingsModal draws it).
 */
// The app's settings, as the approved Library board draws them (DASH-317):
// three groups — Capabilities (was "What bots can use": widgets use
// providers too, DASH-343), what you build, how Dash behaves — then
// More, the pages the board has no spot for (kept). The Manage pages
// (Dashboards, Bots, Providers, Skills, Widgets, Jobs, Issues, Themes) are
// drawn by DashboardStage (`renderPage`); `openAppSettings` sends the old
// section keys (folders, …) to their page. `words`: what Search finds it by.
const page = (key, label, words = "") => ({ key, label, page: true, words });
// A view of a page (`of`), drawn indented under it.
const sub = (key, label, of, view, words = "") => ({
  ...page(key, label, words),
  of,
  view,
  sub: true,
});
export const GROUPS = [
  {
    label: "Capabilities",
    items: [
      page("providers", "Connections", "providers tools mcp api keys sign in"),
      {
        // The key stays "ai-assistant" (links open it by key).
        key: "ai-assistant",
        label: "AI models",
        words: "ai claude api key default models spending limits run limits",
      },
      page("skills", "Skills", "instructions"),
    ],
  },
  {
    label: "What you build",
    items: [
      // First: dashboards are what Dash is for (John, 2026-12-26; was More).
      page("dashboards", "Dashboards", "folders"),
      page("bots", "Bots & teams", "bots teams leads"),
      // Bots & teams' Spending and Activity log views, indented under it as
      // the board draws them (DASH-343). They open that page on its view.
      sub("bots-spending", "Spending", "bots", "spending", "cost budget money"),
      sub("bots-activity", "Activity log", "bots", "log", "audit history"),
      page("widgets", "Widgets", "registry install build packages updates"),
      page("themes", "Themes", "colors palette"),
      // The checks library (DASH-350, mark 90): after Themes.
      page("checks", "Workflow checks", "checks library rules tests verify"),
    ],
  },
  {
    label: "How Dash behaves",
    items: [
      {
        key: "privacy-security",
        label: "Permissions & approvals",
        words: "privacy security permissions grants consent widgets mcp bots",
      },
      { key: "notifications", label: "Notifications", words: "alerts" },
      {
        // Account, General and MCP Server on one page (the board's "Sign-in,
        // updates, data folder, MCP server").
        key: "account",
        label: "Account & app",
        words:
          "sign in registry profile packages general starting up updates data folder app info mcp server claude code desktop",
      },
    ],
  },
  {
    // Kept: worked-on pages the board has no spot for.
    label: "More",
    items: [
      page("jobs", "Jobs", "runs"),
      page("issues", "Issues", "problems errors"),
      {
        key: "profiles",
        label: "Profiles",
        words: "separate setups this computer",
      },
    ],
  },
];
// Sections that are now part of another one.
export const MERGED = { general: "account", "mcp-server": "account" };
export const keyOf = (key) => MERGED[key] || key;

/**
 * The menu's items whose name or words have every word of the search.
 * @returns {Array<{ label, items }>} the groups with any left
 */
export function searchSettings(groups, query) {
  const words = String(query || "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return groups;
  return groups
    .map((g) => ({
      ...g,
      items: g.items.filter((it) => {
        const text = `${it.label} ${it.words || ""}`.toLowerCase();
        return words.every((w) => text.includes(w));
      }),
    }))
    .filter((g) => g.items.length);
}

/** The menu's groups and items (for tests). */
export const SETTINGS_GROUPS = GROUPS;
