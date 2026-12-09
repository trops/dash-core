/**
 * The Bot settings window's pages (DASH-287): the menu's groups, each
 * page's heading and its "What this is / When you'd change it" text, the
 * words a menu search matches, and how the old tabs and focus targets map
 * onto pages. Pure, so it's tested on its own.
 */

// Pages BotPage shows itself, read-only; the rest are the bot form's
// (BotDetail), saved by the footer. The board's two groups (Watch, The
// bot), then More: the kept pages it has no spot for (DASH-313).
export const WATCH_PAGES = ["activity", "log", "spend", "used"];

/**
 * [key, label, extra search words]. `when(ctx)` hides a page that doesn't
 * apply to this bot.
 */
const ALL_GROUPS = [
  {
    label: "Watch",
    items: [
      { key: "activity", label: "Activity", words: "runs history jobs" },
      { key: "spend", label: "Spending", words: "cost budget money cap" },
      {
        key: "used",
        label: "Used in",
        words: "dashboard team workflow",
        // A Dash team role is on no dashboard: Dash hands it work.
        when: (c) => !c.isTeamRole,
      },
    ],
  },
  {
    label: "The bot",
    items: [
      {
        key: "soul",
        label: "SOUL.md",
        words: "instructions name prompt test",
      },
      {
        key: "skills",
        label: "Skills",
        words: "know-how always load",
        when: (c) => !c.program,
      },
      {
        key: "tools",
        label: "Tools and permissions",
        words:
          "providers services mcp approval ask folders built-in strict allow",
      },
      {
        key: "cmds",
        label: "Commands",
        words: "shell terminal allow deny block",
        when: (c) => !c.isTeamRole,
      },
      {
        key: "model",
        label: "Model",
        words: "ai engine style turns steps limits minutes cost program",
      },
    ],
  },
  // Kept pages the board has no spot for (DASH-313): under the board's
  // two groups, so its pages stay where it draws them.
  {
    label: "More",
    items: [
      { key: "log", label: "Log", words: "audit tools calls" },
      {
        key: "runs",
        label: "When it runs",
        words:
          "schedule events triggers team dashboard paused cron results publishes sends work hands tasks mcp",
        when: (c) => !c.isTeamRole,
      },
      {
        key: "steps",
        label: "Setup and teardown",
        words: "steps setup teardown always",
        when: (c) => !c.hasBuiltin,
      },
      {
        key: "job",
        label: "Its own settings",
        words: "settings values job",
        when: (c) => !c.isTeamRole && !c.hasBuiltin,
      },
    ],
  },
];

/** What decides which pages a bot has. */
export function pageContext(bot, { hasDashboard = false } = {}) {
  const isTeamRole = !!bot && bot.system === "dash-team";
  const isLead = !!bot && bot.role === "lead";
  return {
    isTeamRole,
    isLead,
    hasBuiltin: isTeamRole || isLead,
    program: !!(bot && bot.step),
    hasDashboard,
  };
}

/**
 * The menu for a bot: its groups with the pages that apply, filtered by a
 * search (a page's label or its words).
 * @returns {Array<{ label, items: Array<{ key, label }> }>}
 */
export function pageGroups(ctx = {}, query = "") {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  return ALL_GROUPS.map((g) => ({
    label: g.label,
    items: g.items
      .filter((p) => !p.when || p.when(ctx))
      .filter(
        (p) =>
          !q ||
          p.label.toLowerCase().includes(q) ||
          (p.words || "").includes(q),
      )
      .map(({ key, label }) => ({ key, label })),
  })).filter((g) => g.items.length > 0);
}

/** Every page key a bot has, in menu order. */
export function pageKeys(ctx = {}) {
  return pageGroups(ctx).flatMap((g) => g.items.map((p) => p.key));
}

// The old tab names (hosts, notifications, "Finish setup ›") → pages.
const TAB_PAGES = {
  // Pages folded into When it runs (DASH-287 review).
  results: "runs",
  team: "runs",
  activity: "activity",
  conversation: "activity",
  log: "log",
  spending: "spend",
  settings: "soul",
};
// A refusal's fix (DASH-115) → the page with that field.
const FOCUS_PAGES = {
  commands: "cmds",
  folders: "tools",
  tools: "tools",
  providers: "tools",
};

/**
 * The page to open on: a focus target's page, else a page key or old tab
 * name, else Activity. A page this bot doesn't have opens Activity.
 */
export function initialPage(tab, focus = null, ctx = {}) {
  const keys = pageKeys(ctx);
  const want =
    (focus && FOCUS_PAGES[focus]) ||
    (keys.includes(tab) ? tab : TAB_PAGES[tab]) ||
    "activity";
  return keys.includes(want) ? want : "activity";
}

/** A page as the old tabs name it (hosts that remember the tab). */
export function tabOfPage(page) {
  if (page === "activity" || page === "log") return page;
  if (page === "spend") return "spending";
  return "settings";
}

/** [title, what this is, when you'd change it] for a page of bot `name`. */
export function pageText(page, name = "this bot") {
  const n = name || "this bot";
  const T = {
    activity: [
      "Activity",
      `What ${n} did recently, run by run.`,
      "You want to know why it did something, or skipped it.",
    ],
    log: [
      "Log",
      `Every tool ${n} called and what you allowed or denied.`,
      "You want to check exactly what it touched.",
    ],
    spend: [
      "Spending",
      `How much ${n} costs, per run and per day, and an optional cap.`,
      "It is costing more than you expect, or you want a monthly limit.",
    ],
    used: [
      "Used in",
      "The workflows this bot is a step in. Changes to the bot apply in all of them.",
      "Before a change, to see what it affects.",
    ],
    soul: [
      "SOUL.md",
      `Who ${n} is and how it works, in general terms. Repos, tickets and project names come from the dashboard and the task.`,
      "It keeps doing the wrong kind of thing, or works in a way you don't like.",
    ],
    skills: [
      "Skills",
      "Packaged know-how it loads only when a task needs it, shared with other bots.",
      "You keep repeating the same advice in its SOUL.md.",
    ],
    tools: [
      "Tools and permissions",
      "Which kinds of services it can use and what it may do with each without asking you.",
      "It says it can't reach something, asks too often, or should ask before something risky.",
    ],
    cmds: [
      "Commands",
      "Shell commands it may run without asking you, like npm test or git status.",
      "It keeps asking before a safe command, or should never run one.",
    ],
    model: [
      "Model",
      `Which AI model runs ${n} and how hard it thinks.`,
      "You want it cheaper and faster, or better on tricky work.",
    ],
    runs: [
      "When it runs",
      `The dashboard ${n} works for, its schedule, the events that start it, what it reports and where its work goes next.`,
      "It should run at another time or on something else, or hand its work to another bot.",
    ],
    steps: [
      "Setup and teardown",
      "Steps that run before and after its work, and always at the end.",
      "It needs something ready before it starts, or cleaned up after.",
    ],
    job: [
      "Its own settings",
      "Values this bot asks for, kept on the bot, like a label or a channel.",
      "Its job needs a value it doesn't have yet.",
    ],
  };
  return T[page] || [page, "", ""];
}

/**
 * How many of the form's fields differ from when it opened (or was last
 * saved): both are the form's JSON snapshots.
 */
export function changedCount(snapshot, baseline) {
  if (snapshot === baseline) return 0;
  let a;
  let b;
  try {
    a = JSON.parse(snapshot);
    b = JSON.parse(baseline);
  } catch (_e) {
    return 1;
  }
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  let n = 0;
  keys.forEach((k) => {
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) n += 1;
  });
  return n;
}

/** "No unsaved changes" / "1 unsaved change" / "3 unsaved changes". */
export function changesText(n) {
  if (!n) return "No unsaved changes";
  return `${n} unsaved change${n === 1 ? "" : "s"}`;
}

/**
 * Add bot's steps (DASH-288, dash-react's `Screens/Add bot` story): the
 * pages a new bot shares with Bot settings, first its name and SOUL.md.
 * [key, menu label, what this is, when you'd change it]; `key` is the
 * form page (BotSettingsPage) each one shows.
 */
export const ADD_BOT_STEPS = [
  [
    "soul",
    "Name and SOUL.md",
    "What the bot is called, who it is and how it works, in general terms. No repos or tickets: the dashboard brief and the task supply those.",
    "Always: this is the one thing a new bot needs.",
  ],
  [
    "skills",
    "Skills",
    "Packaged know-how it loads only when needed.",
    "You want it to follow a known recipe.",
  ],
  [
    "tools",
    "Tools and permissions",
    "Kinds of services it can use and what it may do without asking.",
    "It needs GitHub, Jira or another service.",
  ],
  [
    "cmds",
    "Commands",
    "Shell commands it may run without asking you.",
    "It needs to run tests or git without asking each time.",
  ],
  [
    "model",
    "Model",
    "Which AI model runs it and how hard it thinks.",
    "You want it cheaper, or better on hard work.",
  ],
];

/** The step after (+1) or before (-1) `key`, or null at either end. */
export function nextStep(key, dir = 1) {
  const i = ADD_BOT_STEPS.findIndex(([k]) => k === key);
  const next = ADD_BOT_STEPS[i + dir];
  return i < 0 || !next ? null : next[0];
}
