/**
 * createModel.js — what the Create window says and lists (lead-workspace
 * release 8, screen map marks 64–76): the five kinds, each kind's ways,
 * the title, the made screen's words, and the sections a detail shows for
 * a registry package, a file or one of yours. Pure.
 */
import {
  MAKE_KINDS,
  makingStart,
  waysFor,
} from "../LeadWorkspace/workspaceStart";
import { CHANNELS } from "../../utils/themeParts";
import { toDisplayColor } from "../../utils/colorUtils";
import { providerLabel } from "./planChecklist";
import {
  lineBots,
  scheduleOf,
  scheduleText,
  storedFirst,
} from "../Bots/Workflow/workflowModel";

import { isOnTeam } from "../Bots/teamUtils";
/** Kinds Create makes; anything else (a change) isn't Create's. */
export const CREATE_KINDS = [
  "dashboard",
  "bot",
  "widget",
  "theme",
  "skill",
  // The sixth card (DASH-350, mark 93).
  "check",
];

// The board's hints (mark 64): today's MAKE_KINDS lines, a colon for the
// bot's dash.
const HINTS = {
  bot: "Works on its own: on a schedule, an event or a click",
  check: "Makes sure a step's work is right before the job goes on",
};
// A kind that isn't one of the lead's MAKE_KINDS (DASH-350: Check).
const MORE_KINDS = { check: { title: "Check", icon: "circle-check" } };

/**
 * Step 1's five equal cards, in the board's order: { kind, title, hint,
 * icon }. From MAKE_KINDS, the title without its article ("A dashboard" →
 * "Dashboard").
 */
export const KIND_CARDS = CREATE_KINDS.map((kind) => {
  const k = MAKE_KINDS.find((m) => m.kind === kind) ||
    MORE_KINDS[kind] || { kind };
  const bare = String(k.title || kind).replace(/^an? /i, "");
  return {
    kind,
    title: bare.charAt(0).toUpperCase() + bare.slice(1),
    hint: HINTS[kind] || k.hint || "",
    icon: k.icon || "plus",
  };
});

/** "a bot", "a widget"… */
export function kindWhat(kind) {
  const s = makingStart({ kind });
  return s ? s.text : `a ${kind}`;
}

/** The window's title: "Create", then "Making a bot". */
export function createTitle(kind) {
  return kind ? `Making ${kindWhat(kind)}` : "Create";
}

/** A way Dash has no screen for: shown dimmed, never invented. */
export const NONE = "Not in Dash today";

// Widget, theme and skill get the same ways screen (mark 69). A bot's and
// a dashboard's are workspaceStart's.
const MORE_WAYS = {
  widget: {
    ai: "Describe it in your own words. The Dash team plans it with you and builds it; you see it running before it's installed.",
    registry: [
      "A widget from the registry",
      "Install a widget package, then add it to any dashboard",
    ],
    copy: ["Copy one of your widgets", NONE],
    blank: ["A blank widget", "Build it by hand in the Widget Builder"],
    file: ["A widget file", "Install a package from a .zip file or a folder"],
  },
  theme: {
    ai: "Describe it in your own words — colors, a mood, a brand. You see it dark and light before anything is saved.",
    registry: ["A theme from the registry", "Install a shared theme"],
    copy: ["Copy one of your themes", "Duplicate one and change it"],
    blank: ["A blank theme", "A preset, one color, or a website's colors"],
    file: ["A theme file", NONE],
  },
  skill: {
    ai: "Describe the work in your own words. The Dash team writes the skill with you and says which bots get it.",
    registry: ["A skill from the registry", NONE],
    copy: ["Copy one of your skills", NONE],
    blank: ["A blank skill", "Write when to use it and the know-how yourself"],
    file: ["A skill folder", "Import a skill folder from your Mac"],
  },
};
const WAY_ICONS = {
  registry: "cloud-arrow-down",
  copy: "copy",
  blank: "square-plus",
  file: "file-import",
};

/**
 * A kind's ways: { title, ai: { title, sub, icon }, from: [{ way, title,
 * sub, icon, none }] } — Ask AI first, then registry, copy, blank, file.
 */
export function createWays(kind) {
  if (kind === "check") return CHECK_WAYS;
  const base = waysFor(kind);
  if (base) {
    return {
      ...base,
      from: base.from.map((w) => ({ ...w, none: false })),
    };
  }
  const m = MORE_WAYS[kind];
  if (!m) return null;
  return {
    title: `How do you want to make the ${kind}?`,
    ai: { title: "Ask AI", sub: m.ai, icon: "wand-magic-sparkles" },
    from: ["registry", "copy", "blank", "file"].map((way) => {
      const [title, sub] = m[way];
      return { way, title, sub, icon: WAY_ICONS[way], none: sub === NONE };
    }),
  };
}

/** What kind of bot (bot-teams TEAM-018 AC38): asked before how to make it. */
export const BOT_KINDS = [
  {
    kind: "ai",
    title: "Uses AI",
    sub: "Reads, writes and decides. For planning, coding or answering. Each run costs AI.",
    icon: "brain",
  },
  {
    kind: "none",
    title: "No AI",
    sub: "Does the same steps every time. For moving a ticket or adding an event. Free to run.",
    icon: "list-check",
  },
];

/** A bot's ways, by its kind; a No AI bot is described or built from steps. */
export function botWays(botKind) {
  const ways = createWays("bot");
  const title = "What kind of bot?";
  if (botKind !== "none") return { ...ways, title };
  return {
    ...ways,
    title,
    ai: {
      title: "Describe it",
      sub: "Say what it should do. AI writes the steps once, you read them, and from then on it runs without AI.",
      icon: "wand-magic-sparkles",
    },
    from: [
      {
        way: "steps",
        title: "Pick the steps yourself",
        sub: "Choose from what your connections can do, and fill in the blanks",
        icon: "list-ol",
        none: false,
      },
      ...ways.from.filter((w) => w.way !== "blank"),
    ],
  };
}

/**
 * Making a check's ways (DASH-350, mark 98; John, 2026-12-16: never only
 * AI-made checks): Describe it first, then the others ("Or make it").
 */
export const CHECK_WAYS = {
  title: "How do you want to make the check?",
  orLabel: "Or make it",
  ai: {
    title: "Describe it",
    sub: "Say it in your own words. AI writes it once as rules, a script, a tool call or a command, and you read it before it's saved. It runs without AI.",
    icon: "wand-magic-sparkles",
  },
  from: [
    {
      way: "command",
      title: "Run a command",
      sub: "One you already have, like npm test. Its output is kept as proof",
      icon: "terminal",
    },
    {
      way: "bot",
      title: "A bot's verdict",
      sub: "A bot reads the work each time and says pass or fail. Costs AI on every job",
      icon: "robot",
    },
    {
      way: "write",
      title: "Write it yourself",
      sub: "Rules, a script or a read-only tool call, in the checks editor",
      icon: "pen-to-square",
    },
    {
      way: "registry",
      title: "A check from the registry",
      sub: "Install a check package, then use its checks on any step",
      icon: "cloud-arrow-down",
    },
    {
      way: "copy",
      title: "Copy one you have",
      sub: "Start from one of your checks. The copy is its own check",
      icon: "copy",
    },
  ].map((w) => ({ ...w, none: false })),
};

/** The made screen's line (mark 69), by kind. */
const DONE_TEXT = {
  dashboard: "Its lead is ready. Done opens it.",
  widget: "It's on the Widgets page, ready to add to any dashboard.",
  theme: "It's with your themes; pick it in Settings or a dashboard's General.",
  skill: "It's in Settings › Skills; give it to a team from there.",
  check:
    "It's in Settings › Workflow checks. Pick it on any workflow's check step.",
};

/** "Added 1 paused bot. Turn it on when you're ready." */
export function doneText(kind, { bots = 1 } = {}) {
  if (kind === "bot") {
    const n = Math.max(1, Number(bots) || 1);
    return `Added ${n} paused bot${n === 1 ? "" : "s"}. Turn ${
      n === 1 ? "it" : "them"
    } on when you're ready.`;
  }
  return DONE_TEXT[kind] || "";
}

/** "Weather is installed" / "Autumn is made". */
export function doneTitle(name, installed = false) {
  return `${name || "It"} is ${installed ? "installed" : "made"}`;
}

/**
 * Where a door says a bot goes: { id, name } | { none: true } | null, and
 * the line beside the title ("for the Code Factory dashboard", "from the
 * Bots page").
 */
export function goesOnText(making) {
  const t = making && making.target;
  if (t && t.none) return "on no dashboard";
  if (t && t.id != null && t.id !== "")
    return `for the ${t.name || "your"} dashboard`;
  if (making && making.from === "bots") return "from the Bots page";
  return null;
}

// ---- What a detail shows --------------------------------------------------

/**
 * A theme's swatches named as in the app (Main, Second, Highlight, Greys):
 * [[name, hex]]. A color the theme doesn't have is left out (a theme with
 * no Greys shows three).
 */
export function themeSwatches(source) {
  if (!source || typeof source !== "object") return [];
  const c =
    source.colors && typeof source.colors === "object" ? source.colors : source;
  return CHANNELS.map((ch) => [
    ch.name,
    toDisplayColor(c[ch.key] || ""),
  ]).filter(([, hex]) => !!hex);
}

const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
const uniq = (list) => [...new Set(list.filter(Boolean))];

/** "@trops/smart-home" — a package's name with its scope. */
export function packageId(pkg) {
  if (!pkg) return "";
  const scope = String(pkg.scope || "").replace(/^@/, "");
  const name = pkg.name || pkg.packageName || "";
  return name ? (scope ? `@${scope}/${name}` : name) : "";
}

/** "by trops · v1.3.0 · @trops/smart-home" */
export function packageLine(pkg) {
  if (!pkg) return "";
  const scope = String(pkg.scope || "").replace(/^@/, "");
  const name = pkg.name || pkg.packageName || "";
  return [
    pkg.author || scope ? `by ${pkg.author || scope}` : null,
    pkg.version ? `v${pkg.version}` : null,
    name ? (scope ? `@${scope}/${name}` : name) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

const WIDGET_STATUS = {
  installed: "Installed",
  available: "Will install",
};

/**
 * A registry dashboard's sections (today's RegistryDashboardDetail): its
 * theme, required widgets with Installed / Will install, providers, tools,
 * event wiring and bots. `preview` is getDashboardPreview's answer, when
 * it came.
 */
export function dashboardPackageSections(pkg, preview = null) {
  const p = pkg || {};
  const v = preview || {};
  const out = [];
  if (p.theme)
    out.push(["Includes theme", [p.theme.name || p.theme.key || "A theme"]]);
  const widgets = v.widgets || p.widgets || [];
  const compat = (v.compatibility && v.compatibility.widgets) || {};
  if (widgets.length) {
    out.push([
      "Required widgets",
      widgets.map((w) => {
        const key =
          w.scope && w.packageName && w.widgetName
            ? `${w.scope}.${w.packageName}.${w.widgetName}`
            : w.id || w.package || w.name;
        const status = compat[key];
        return [
          w.displayName || w.name || w.package || "Widget",
          WIDGET_STATUS[status] || (status ? "Not available" : ""),
        ];
      }),
    ]);
  }
  const providers = uniq([
    ...(v.providers || []).map((x) => (x && (x.type || x.name)) || null),
    ...(v.providerTypes || p.providerTypes || []),
  ]).map(providerLabel);
  if (providers.length) out.push(["Required connections", providers]);
  const perms = v.permissions || p.permissions || null;
  if (perms && typeof perms === "object") {
    const tools = Object.entries(perms).map(([server, block]) =>
      block && Array.isArray(block.tools) && block.tools.length
        ? `${server}: ${block.tools.join(", ")}`
        : server,
    );
    if (tools.length) out.push(["Required tools", tools]);
  }
  const wiring = v.wiring || [];
  if (wiring.length) {
    out.push([
      "Event wiring",
      wiring.map(
        (w) =>
          `${w.from || "Source"} → ${w.to || "Target"}${w.event ? ` (${w.event})` : ""}`,
      ),
    ]);
  }
  const team = v.team || p.team;
  const bots = ((team && team.members) || []).map((m) => m && m.name);
  if (bots.filter(Boolean).length)
    out.push([`Bots (${bots.filter(Boolean).length})`, bots.filter(Boolean)]);
  return out;
}

/** A widget package's sections: its widgets, the providers they need. */
export function widgetPackageSections(pkg) {
  const p = pkg || {};
  const out = [];
  const widgets = (p.widgets || p.packageWidgets || []).map(
    (w) => (w && (w.displayName || w.name)) || null,
  );
  if (widgets.filter(Boolean).length)
    out.push(["Widgets in this package", widgets.filter(Boolean)]);
  const providers = uniq([
    ...(p.providers || p.packageProviders || []).map((x) => x && x.type),
    ...(p.widgets || p.packageWidgets || []).flatMap((w) =>
      ((w && w.providers) || []).map((x) => x && x.type),
    ),
  ]).map(providerLabel);
  if (providers.length) out.push(["Required connections", providers]);
  return out;
}

/** A theme package's sections (its colors are the swatches). */
export function themePackageSections(pkg) {
  const p = pkg || {};
  const out = [];
  if (p.strength)
    out.push([
      "Strength",
      [
        String(p.strength).charAt(0).toUpperCase() +
          String(p.strength).slice(1),
      ],
    ]);
  return out;
}

/**
 * A bot or team package's sections (bots.searchRegistry): its bots, the
 * providers they need, the model ("your default for new bots": a package
 * carries no model, DASH-348) and its effort when it has one.
 */
export function botPackageSections(pkg, { defaultModel = "" } = {}) {
  const p = pkg || {};
  const out = [];
  const members = ((p.team && p.team.members) || []).map((m) => m && m.name);
  if (members.filter(Boolean).length)
    out.push([
      `Bots (${members.filter(Boolean).length})`,
      members.filter(Boolean),
    ]);
  const providers = uniq(p.providerTypes || []).map(providerLabel);
  if (providers.length) out.push(["Required connections", providers]);
  // "Claude Sonnet 5.5 · Your default for new bots" (the board's row).
  out.push([
    "Model",
    [
      defaultModel
        ? [defaultModel, "Your default for new bots"]
        : ["Your default for new bots", ""],
    ],
  ]);
  if (p.effort) out.push(["Effort", [[String(p.effort), "From the package"]]]);
  return out;
}

// ---- One of yours, before you copy it ------------------------------------

/** Every widget on a dashboard, on every page: [{ component, name }]. */
export function dashboardWidgets(ws) {
  const items = [];
  const seen = new Set();
  const add = (list) => {
    for (const it of list || []) {
      if (!it || it.type !== "widget" || !it.component) continue;
      const k = String(it.id != null ? it.id : `${items.length}`);
      if (seen.has(k)) continue;
      seen.add(k);
      items.push({
        component: it.component,
        name:
          it.title ||
          (it.userPrefs && it.userPrefs.title) ||
          String(it.component).split(".").pop(),
      });
    }
  };
  for (const page of (ws && ws.pages) || []) add(page && page.layout);
  if (!items.length) add(ws && ws.layout);
  return items;
}

/**
 * What a copy of a dashboard holds (mark 72, dashboardTeamCopy): its theme,
 * widgets, every bot with its role (Lead, Step N in the workflow, or on its
 * team), its workflow, and the providers its widgets use.
 * @param {string} [workflowName]  the team's workflow name, when it has one
 */
export function dashboardCopySections(
  ws,
  { themes = {}, bots = [], workflowName = "" } = {},
) {
  const out = [];
  const theme = ws && ws.themeKey ? themes[ws.themeKey] : null;
  out.push([
    "Theme",
    [
      theme
        ? theme.name || ws.themeKey
        : ws && ws.themeKey
          ? ws.themeKey
          : "The app's theme",
    ],
  ]);
  const widgets = dashboardWidgets(ws);
  out.push([
    `Widgets (${widgets.length})`,
    widgets.length ? widgets.map((w) => w.name) : ["None yet"],
  ]);
  const mine = (bots || []).filter(
    (b) => b && ws && b.system !== "dash-team" && isOnTeam(b, ws.id),
  );
  const line = lineBots(mine, storedFirst(ws));
  const step = new Map(line.map((b, i) => [b.id, i + 1]));
  if (mine.length) {
    out.push([
      `Bots (${mine.length})`,
      mine.map((b) => [
        b.name,
        b.role === "lead"
          ? step.has(b.id)
            ? `Lead · Step ${step.get(b.id)}`
            : "Lead"
          : step.has(b.id)
            ? `Step ${step.get(b.id)}`
            : "On its team",
      ]),
    ]);
  }
  if (line.length) {
    const sched = line[0] ? scheduleOf(line[0]) : null;
    out.push([
      "Workflows",
      [
        `${workflowName || "Workflow"} — ${line.length} step${
          line.length === 1 ? "" : "s"
        }${sched && sched.cron ? `, ${scheduleText(sched.cron)}` : ""}`,
      ],
    ]);
  }
  const providers = uniq(
    Object.values((ws && ws.selectedProviders) || {}).flatMap((v) =>
      v && typeof v === "object" ? Object.values(v) : [v],
    ),
  ).map(String);
  if (providers.length) out.push(["Connections it uses", providers]);
  return out;
}

/** What a copy of a theme holds: strength and what uses it. */
export function themeCopySections(
  key,
  raw,
  { appThemeKey = null, dashboards = [] } = {},
) {
  const used = [
    ...(key === appThemeKey ? ["The app"] : []),
    ...(dashboards || [])
      .filter((d) => d && d.themeKey === key)
      .map((d) => d.name || String(d.id)),
  ];
  const s = (raw && raw.strength) || "balanced";
  return [
    ["Strength", [s.charAt(0).toUpperCase() + s.slice(1)]],
    ["Used by", used.length ? used : ["Nothing yet"]],
  ];
}

/** A bot's own settings, as its copy gets them. */
export function botCopySections(bot, { dashboards = [] } = {}) {
  const b = bot || {};
  const mySkills = (Array.isArray(b.skills) ? b.skills : [])
    .map((x) => (x && typeof x === "object" ? x.name : x))
    .filter((x) => typeof x === "string" && x);
  const tools = uniq([
    ...Object.keys(b.mcpServers || {}),
    ...Object.keys(b.toolSelections || {}),
  ]);
  const rl = b.runLimits || {};
  const cap = rl.monthlyBudget
    ? `$${rl.monthlyBudget} a month`
    : rl.maxCost
      ? `$${rl.maxCost} a run`
      : "No cap";
  const ws = (dashboards || []).find(
    (d) => d && String(d.id) === String(b.workspaceId),
  );
  return [
    ["Skills", mySkills.length ? mySkills : ["None"]],
    ["Tools and permissions", tools.length ? tools : ["None"]],
    [
      "Model",
      [[b.model || "Your default for new bots", "Copied from this bot"]],
    ],
    ["Spending cap", [cap]],
    [
      "Works on now",
      ws
        ? [
            [
              ws.name || "A dashboard",
              b.role === "lead" ? "Lead" : "On its team",
            ],
          ]
        : ["No dashboard"],
    ],
  ];
}

// The registry's web pages (as Settings › Account's package access link).
const REGISTRY_WEB = "https://main.d919rwhuzp7rj.amplifyapp.com/package";

/** A package's page in the registry, for View in registry; null without a name. */
export function registryPageUrl(pkg) {
  if (!pkg) return null;
  if (typeof pkg.registryUrl === "string" && pkg.registryUrl)
    return pkg.registryUrl;
  const name = pkg.name || pkg.packageName;
  if (!name) return null;
  const scope = String(pkg.scope || pkg.packageScope || pkg.author || "")
    .replace(/^@/, "")
    .trim();
  return scope
    ? `${REGISTRY_WEB}/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`
    : null;
}
