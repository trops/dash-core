/**
 * settingsMenu — Settings' menu (pure; AppSettingsModal draws it).
 */
// The app's settings: you and your setup, then four groups (John,
// 2026-12-26): Capabilities, what you build, what's happening, how Dash
// behaves. They began as the Library
// board's (DASH-317, DASH-343). The Manage pages
// (Dashboards, Bots, Providers, Skills, Widgets, Jobs, Issues, Themes) are
// drawn by DashboardStage (`renderPage`); `openAppSettings` sends the old
// section keys (folders, …) to their page. `words`: what Search finds it by.
const page = (key, label, words = "") => ({ key, label, page: true, words });
// A view of a page (`of`): opens that page on it.
const viewOf = (key, label, of, view, words = "") => ({
  ...page(key, label, words),
  of,
  view,
});
export const GROUPS = [
  {
    // You and your setup, first and with no heading; Settings opens on
    // Account & app (John, 2027-01-01; was in How Dash behaves).
    key: "you",
    items: [
      {
        // Account and General on one page (the board's "Sign-in, updates,
        // data folder").
        key: "account",
        label: "Account & app",
        words:
          "sign in registry profile packages general starting up updates data folder app info",
      },
      {
        key: "profiles",
        label: "Profiles",
        words: "separate setups this computer",
      },
    ],
  },
  {
    label: "Capabilities",
    items: [
      {
        // The key stays "ai-assistant" (links open it by key).
        key: "ai-assistant",
        label: "AI models",
        words: "ai claude api key default models spending limits run limits",
      },
      page("providers", "Connections", "providers tools mcp api keys sign in"),
      {
        // Its own page (John, 2027-01-01, DASH-372; was in Account & app), after
        // Connections: how other apps reach Dash (John, same day).
        key: "mcp-server",
        label: "MCP Server",
        words:
          "claude code desktop token passphrase tasks tools connect app other computers network voice assistant",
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
      page("widgets", "Widgets", "registry install build packages updates"),
      page("themes", "Themes", "colors palette"),
      // The checks library (DASH-350, mark 90): after Themes.
      page("checks", "Workflow checks", "checks library rules tests verify"),
    ],
  },
  {
    // What to look at, not what you make (John, 2026-12-26; was More).
    label: "What's happening",
    items: [
      page("jobs", "Jobs", "runs"),
      page("issues", "Issues", "problems errors"),
      viewOf(
        "bots-spending",
        "Spending",
        "bots",
        "spending",
        "cost budget money",
      ),
      viewOf("bots-activity", "Activity log", "bots", "log", "audit history"),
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
    ],
  },
];
// Sections that are now part of another one.
export const MERGED = { general: "account" };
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
