/**
 * The Bot settings window's pages (DASH-287): the menu's groups, each
 * page's heading and its "What this is / When you'd change it" text, the
 * words a menu search matches, and how the old tabs and focus targets map
 * onto pages. Pure, so it's tested on its own.
 */

// Pages BotPage shows itself, read-only; the rest are the bot form's
// (BotDetail), saved by the footer. The board's two groups (Watch, The
// bot; DASH-338's Bot Window story). No When it runs page for any bot
// (John, 2026-12-17): a bot runs as a workflow step, as a check's verdict,
// or when you or the lead ask; Results it reports is its own page.
import { isHelper } from "../teamUtils";

export const WATCH_PAGES = ["activity", "log", "spend", "used"];

/**
 * [key, label, extra search words]. `when(ctx)` hides a page that doesn't
 * apply to this bot. A lead has none of the pages for doing work: it tells
 * you about its dashboard and passes work to its bots (TEAM-002 AC12).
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
        // A Dash team role too: "Dash team", with Open greyed (DASH-338).
        words: "dashboard team teams workflow folder repos",
      },
      { key: "log", label: "Log", words: "audit tools calls" },
    ],
  },
  {
    label: "The bot",
    items: [
      // A helper bot's jobs (TEAM-018 AC35).
      {
        key: "does",
        label: "What it does",
        words: "jobs steps works with connection",
        when: (c) => c.helps,
      },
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
        when: (c) => !c.isLead,
      },
      {
        key: "cmds",
        label: "Commands",
        words: "shell terminal allow deny block",
        when: (c) => !c.isTeamRole && !c.isLead,
      },
      {
        key: "model",
        label: "Model",
        words: "ai engine style turns steps limits minutes cost program",
      },
      // Its own page (John, 2026-12-17, DASH-338): the lists it reports,
      // which Wiring and widgets read. Not a Dash team role (it reports
      // nothing to a dashboard).
      {
        key: "results",
        label: "Results it reports",
        words: "results publishes reports lists outputs wiring widgets",
        when: (c) => !c.isTeamRole && !c.isLead,
      },
      {
        key: "steps",
        label: "Setup and teardown",
        words: "steps setup teardown always",
        when: (c) => !c.isTeamRole && !c.isLead,
      },
      {
        key: "job",
        label: "Its own settings",
        words: "settings values job",
        when: (c) => !c.isTeamRole && !c.isLead,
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
    // Not loaded yet: its page may be the one asked for (Edit bot on a step).
    helps: !bot || isHelper(bot),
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
  // When it runs is gone (DASH-338): its Results have their own page; a
  // lead's team tasks are on Dashboard settings › Team, so Team opens
  // Activity.
  results: "results",
  team: "activity",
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
  // A lead has no tools of its own: SOUL.md says what it does.
  if (ctx.isLead && focus && FOCUS_PAGES[focus]) return "soul";
  return keys.includes(want) ? want : "activity";
}

/** A page as the old tabs name it (hosts that remember the tab). */
export function tabOfPage(page) {
  if (page === "activity" || page === "log") return page;
  if (page === "spend") return "spending";
  return "settings";
}

/**
 * [title, what this is, when you'd change it] for a page of bot `name`.
 * "What this is" is the screen map's words (DASH-338's Bot Window board);
 * the bot window shows only that box, as the board draws it.
 */
export function pageText(page, name = "this bot") {
  const n = name || "this bot";
  const T = {
    activity: [
      "Activity",
      "What it did recently, run by run.",
      "You want to know why it did something, or skipped it.",
    ],
    log: [
      "Log",
      "Everything it ran, in order.",
      "You want to check exactly what it touched.",
    ],
    spend: [
      "Spending",
      "What it costs, and an optional cap.",
      "It is costing more than you expect, or you want a monthly limit.",
    ],
    used: [
      "Used in",
      "The workflows this bot is a step in.",
      "Before a change, to see what it affects.",
    ],
    does: [
      "What it does",
      "The jobs a workflow can give this bot. Each runs the same steps every time, with no AI.",
      "A step does the wrong thing, or it should use another connection.",
    ],
    soul: [
      "SOUL.md",
      "Who it is and how it works, in general terms.",
      "It keeps doing the wrong kind of thing, or works in a way you don't like.",
    ],
    skills: [
      "Skills",
      "Know-how it loads only when a task needs it.",
      "You keep repeating the same advice in its SOUL.md.",
    ],
    tools: [
      "Tools and permissions",
      "What it can use, and what it may do without asking.",
      "It says it can't reach something, asks too often, or should ask before something risky.",
    ],
    cmds: [
      "Commands",
      "Shell commands it may run without asking.",
      "It keeps asking before a safe command, or should never run one.",
    ],
    model: [
      "Model",
      "Which AI model runs it and how hard it thinks.",
      "You want it cheaper and faster, or better on tricky work.",
    ],
    results: [
      "Results it reports",
      "Lists it reports to its dashboard. Widgets show them, and Wiring connects them.",
      "A widget should show something this bot finds.",
    ],
    steps: [
      "Setup and teardown",
      "Tool calls run before and after each job.",
      "It needs something ready before it starts, or cleaned up after.",
    ],
    job: [
      "Its own settings",
      "Values only this bot uses.",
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
