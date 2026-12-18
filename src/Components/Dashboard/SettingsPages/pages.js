/**
 * The Dashboard settings window's pages (DASH-289, the Dashboard settings
 * mockup; dash-react's `Screens/Dashboard settings › Listeners`): the menu,
 * each page's heading and its "What this is / When you'd change it" text,
 * the words a menu search matches, and the footer's change count. Pure, so
 * it's tested on its own.
 */

// [key, label, extra search words], in menu order: the screen map's
// Dashboard settings (DASH-333, marks 13–16): General first, Providers
// shown as Connections and Listeners as Wiring, Team last. The keys stay
// "providers" and "listeners" so old links and test ids keep working.
export const DASHBOARD_PAGES = [
  {
    key: "general",
    label: "General",
    words: "name rename folder theme colors layout scrollable pinned sidebar",
  },
  {
    key: "widgets",
    label: "Widgets",
    words: "settings fields values bulk all",
  },
  {
    key: "providers",
    label: "Connections",
    words:
      "providers accounts services credentials missing unresolved connect llm connectors",
  },
  {
    key: "listeners",
    label: "Wiring",
    words: "listeners events wire handlers senders bots unwire",
  },
  {
    key: "notifications",
    label: "Notifications",
    words: "alerts notify enable disable",
  },
  {
    key: "permissions",
    label: "Permissions",
    words: "mcp tools grants allow revoke consent",
  },
  {
    key: "dependencies",
    label: "Dependencies",
    words: "packages installed references unknown",
  },
  // DASH-334 (screen map mark 16): the Bots page is Team, the menu's last.
  {
    key: "team",
    label: "Team",
    words:
      "bots lead status workflow shared values work folder repos base branch tracker skills budget spending export publish",
  },
];

// The screen map's page names, for links that use them.
const PAGE_ALIASES = {
  bots: "team",
  connections: "providers",
  wiring: "listeners",
};

// Pages whose changes are written as they're made, not by the footer's
// Save (notification switches, MCP grants).
export const IMMEDIATE_PAGES = ["notifications", "permissions"];

/** The menu, filtered by a search (a page's label or its words). */
export function dashboardPages(query = "") {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  return DASHBOARD_PAGES.filter(
    (p) => !q || p.label.toLowerCase().includes(q) || p.words.includes(q),
  ).map(({ key, label }) => ({ key, label }));
}

/**
 * The page to open on: a page key, else General. "bots" is Team now;
 * "connections" and "wiring" (the screen map's names) open Providers and
 * Listeners.
 */
export function initialDashboardPage(tab) {
  const key = PAGE_ALIASES[tab] || tab;
  return DASHBOARD_PAGES.some((p) => p.key === key) ? key : "general";
}

/** [title, what this is, when you'd change it] for a page. */
export function dashboardPageText(page) {
  const T = {
    general: [
      "General",
      "This dashboard's name, its folder, its theme and how its layout behaves.",
      "To rename it, move it to another folder, or change its look.",
    ],
    providers: [
      "Connections",
      "The account this dashboard uses for each service, and the one each widget and bot uses when it picks another.",
      "A widget or bot needs an account, or should use another one.",
    ],
    listeners: [
      "Wiring",
      "What happens when a widget or a bot sends an event: the widgets that listen to it.",
      "One widget should react to another, or to a bot.",
    ],
    notifications: [
      "Notifications",
      "Which widgets on this dashboard may notify you, and about what.",
      "A widget notifies you too often, or about something you want to know.",
    ],
    widgets: [
      "Widgets",
      "Each widget's own settings, and the ones several widgets share.",
      "Several widgets need the same value, like a folder or a channel.",
    ],
    permissions: [
      "Permissions",
      "The MCP tools each widget here may use without asking you.",
      "A widget keeps asking before a tool, or shouldn't use one.",
    ],
    team: [
      "Team",
      "This dashboard's team: its bots, the values they share, its skills and its budget.",
      "To open a bot, or change what the team shares, knows or spends.",
    ],
    dependencies: [
      "Dependencies",
      "The widget packages this dashboard uses, and where each one appears.",
      "Before publishing it, or when a widget shows as missing.",
    ],
  };
  return T[page] || [page, "", ""];
}

/**
 * How many changes wait for Save: each staged provider choice, listener
 * add or remove, and widget setting.
 */
export function stagedChangeCount(staged = {}, listeners = {}, prefs = {}) {
  const fields = (byWidget) =>
    Object.values(byWidget || {}).reduce(
      (n, f) => n + Object.keys(f || {}).length,
      0,
    );
  return (
    fields(staged) +
    ((listeners.adds || []).length + (listeners.removes || []).length) +
    fields(prefs)
  );
}

/**
 * The staged provider choices that change something: a choice equal to
 * the widget's own pick (or, for an older row without one, the provider it
 * resolves to) is dropped, so only real changes count and save.
 * @param {object} staged  widgetId → { [providerType]: providerName }
 * @param {Array} bindings  getAllProviderBindings() rows, as saved
 */
export function realProviderChanges(staged = {}, bindings = []) {
  const out = {};
  for (const [widgetId, byType] of Object.entries(staged || {})) {
    for (const [type, name] of Object.entries(byType || {})) {
      const b = bindings.find(
        (x) =>
          String(x.widgetId) === String(widgetId) && x.providerType === type,
      );
      // Against the widget's own pick (Connections, DASH-335): choosing
      // "Same as dashboard" clears it.
      const current = b
        ? b.ownProviderName !== undefined
          ? b.ownProviderName || ""
          : b.resolvedProviderName || ""
        : null;
      if (current !== null && (name || "") === current) continue;
      out[widgetId] = { ...(out[widgetId] || {}), [type]: name };
    }
  }
  return out;
}
