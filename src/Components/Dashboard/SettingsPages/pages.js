/**
 * The Dashboard settings window's pages (DASH-289, the Dashboard settings
 * mockup; dash-react's `Screens/Dashboard settings › Listeners`): the menu,
 * each page's heading and its "What this is / When you'd change it" text,
 * the words a menu search matches, and the footer's change count. Pure, so
 * it's tested on its own.
 */

// [key, label, extra search words], in menu order.
export const DASHBOARD_PAGES = [
  {
    key: "providers",
    label: "Providers",
    words: "connections accounts services credentials missing unresolved",
  },
  {
    key: "listeners",
    label: "Listeners",
    words: "events wiring handlers senders bots unwire",
  },
  {
    key: "notifications",
    label: "Notifications",
    words: "alerts notify enable disable",
  },
  {
    key: "widgets",
    label: "Widgets",
    words: "settings fields values bulk all",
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

/** The page to open on: a page key, else Providers. "bots" is Team now. */
export function initialDashboardPage(tab) {
  if (tab === "bots") return "team";
  return DASHBOARD_PAGES.some((p) => p.key === tab) ? tab : "providers";
}

/** [title, what this is, when you'd change it] for a page. */
export function dashboardPageText(page) {
  const T = {
    providers: [
      "Providers",
      "The account or service each widget uses, set for every widget of a kind at once or one widget at a time.",
      "A widget needs a provider, or should use another account.",
    ],
    listeners: [
      "Listeners",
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
 * the provider a widget already resolves to is dropped (so "Every widget"
 * only counts and saves the rows it really changes).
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
      const current = b ? b.resolvedProviderName || "" : null;
      if (current !== null && (name || "") === current) continue;
      out[widgetId] = { ...(out[widgetId] || {}), [type]: name };
    }
  }
  return out;
}
