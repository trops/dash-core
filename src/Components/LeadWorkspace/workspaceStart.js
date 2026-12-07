/**
 * workspaceStart.js — what a new Dash Lead conversation opened by a page's
 * New button says (lead-workspace release 6c, frame 41), and the registry's
 * dashboards as Start from lists them (frame 42). Pure.
 */
import { providerLabel } from "../Create/planChecklist";
import { starterToPlan } from "../Create/starters";
import { usageText } from "../Create/editCreate";
import { normalizeUserConfig } from "../../utils/userConfigFields";

const MAKING = {
  widget: {
    what: "a widget",
    title: "What should the widget do?",
    text: "Describe it in your own words. The Dash team plans it with you and builds it; it lands on the Widgets page, ready to add to any dashboard.",
    starters: [
      "Show my calendar for today",
      "Track a stock price",
      "A to-do list",
      "Show my AWS bill",
    ],
  },
  bot: {
    what: "a bot",
    title: "What should the bot do?",
    text: "Describe it in your own words — what it watches, when it runs, what it tells you. The Dash team plans it with you; it's saved paused until you turn it on.",
    starters: [
      "Sum up my email each morning",
      "Tell me when a stock moves 5%",
      "Check my AWS bill every day",
      "Remind me of tomorrow's meetings",
    ],
  },
  // Lead-workspace theme round (frame 44): the Themes page's Describe it.
  theme: {
    what: "a theme",
    title: "What should the theme look like?",
    text: "Describe it in your own words — colors, a mood, a brand. The Dash team plans it with you and shows how it looks, dark and light; nothing is saved until you say yes.",
    starters: [
      "Warm autumn colors, dark",
      "Calm ocean blues",
      "High contrast black and yellow",
      "Soft pastels",
    ],
  },
  // Skills in Create (DASH-270): the Skills page's Make with AI.
  skill: {
    what: "a skill",
    title: "What should the skill teach your bots?",
    text: "Describe the work in your own words — or name bots whose instructions repeat the same steps. The Dash team plans the skill with you: its instructions, which bots get it, and what leaves their instructions. Nothing is saved until you say yes.",
    starters: [
      "How to open a pull request",
      "How my bots should hand work to me",
      "Pull the hand-off rules out of my Life HQ bots",
      "How to work a Jira ticket",
    ],
  },
  dashboard: {
    what: "a dashboard",
    title: "What should the dashboard show?",
    text: "Describe it in your own words. The Dash team plans it with you — its widgets, bots and layout — and nothing is made until you say yes.",
    starters: [
      "My smart home",
      "My day: calendar, email and weather",
      "My AWS costs",
      "Sales at a glance",
    ],
  },
};

const PAGES = {
  widgets: "the Widgets page",
  bots: "the Bots page",
  dashboards: "the Dashboards page",
  themes: "the Themes page",
  skills: "the Skills page",
};

/**
 * What the Dash team can make, for a new Dash Lead conversation (Create —
 * one place to start, frame 1): a card each, with a hint and an example
 * that goes in the box.
 */
export const MAKE_KINDS = [
  {
    kind: "dashboard",
    title: "A dashboard",
    hint: "Widgets and bots together on one screen",
    example: "A dashboard for my smart home",
    icon: "table-cells-large",
  },
  {
    kind: "widget",
    title: "A widget",
    hint: "One tile that shows or does one thing",
    example: "A widget that shows my calendar",
    icon: "puzzle-piece",
  },
  {
    kind: "bot",
    title: "A bot",
    hint: "Works on its own — on a schedule, an event or a click",
    example: "A bot that sums up my email each morning",
    icon: "robot",
  },
  {
    kind: "theme",
    title: "A theme",
    hint: "Colors for the app or one dashboard",
    example: "A Halloween theme",
    icon: "palette",
  },
  {
    kind: "skill",
    title: "A skill",
    hint: "Know-how your bots load only when they need it",
    example: "A skill for opening pull requests",
    icon: "wand-magic-sparkles",
  },
  {
    kind: "change",
    title: "A change",
    hint: "To a dashboard, widget, bot or theme you have",
    example: "Change one of my dashboards",
    icon: "pen",
  },
];

/**
 * Other ways to start a Dash Lead conversation (frame 13; in the middle
 * since "one place to start"). `kind` is what LeadWorkspace's startFrom
 * does: "registry" | "copy" | "blank" | "import" | "widget". Describing it
 * is the box itself.
 */
export const START_FROM = [
  {
    kind: "registry",
    title: "A dashboard from the registry",
    sub: "Install a ready-made one and its bots, then adjust it",
    icon: "cloud-arrow-down",
  },
  {
    kind: "copy",
    title: "Copy one of your dashboards",
    sub: "Start from what you have and change it",
    icon: "copy",
  },
  // The Create window's no-AI starts (release 6c).
  {
    kind: "blank",
    title: "A blank dashboard",
    sub: "Start empty and add widgets yourself",
    icon: "square-plus",
  },
  {
    kind: "import",
    title: "A dashboard file",
    sub: "Import one someone shared with you",
    icon: "file-import",
  },
  {
    kind: "widget",
    title: "Edit a widget you have",
    sub: "Open it in the Widget Builder",
    icon: "code",
  },
];

/**
 * A page's New: { kind: "widget" | "bot" | "dashboard", from?: page } →
 * the conversation's start — its "Making:" line, greeting and starters,
 * and what the Dash Lead is told with the first question. null for
 * anything else.
 */
export function makingStart(making) {
  // Changing a saved theme (theme change round, frame 48).
  if (making && making.kind === "themechange" && making.theme) {
    const name = String(making.theme).slice(0, 60);
    const by = making.by ? String(making.by).slice(0, 60) : null;
    return {
      label: "Changing",
      text: by ? `${name} — a theme by ${by}` : `${name} — your theme`,
      title: `What should change in ${name}?`,
      greeting: by
        ? `Describe it in your own words. ${name} is by ${by}, so it isn't changed: the Dash team saves your version as a remix that credits them. Nothing is saved until you say yes.`
        : `Describe it in your own words. The Dash team plans the new colors with you — everything that uses ${name} changes, and your font and corners from the theme editor stay. Nothing changes until you say yes.`,
      starters: [
        "Make it warmer",
        "Make it calmer",
        "More contrast",
        "Brighter accents",
      ],
      note: `(The user wants to change their saved theme "${name}" — plan a change to it, source "update".)`,
    };
  }
  const m = making && MAKING[making.kind];
  if (!m) return null;
  const page = making.from ? PAGES[making.from] : null;
  const start = {
    label: "Making",
    text: page ? `${m.what} — from ${page}` : m.what,
    title: m.title,
    greeting: m.text,
    starters: m.starters,
    // Goes with the first question (and the first reply after a reopen).
    note: `(The user wants to make ${m.what} — plan ${m.what}.)`,
  };
  if (making.kind !== "bot") return start;
  // A bot goes on one of the user's dashboards or none — never a new one:
  // set by a dashboard's Add bot or Where it goes (`target`), else asked.
  const t = making.target;
  if (t && t.none) {
    return {
      ...start,
      text: "a bot — on no dashboard",
      note: "(The user wants to make a bot on no dashboard — plan one bot and leave dashboard out; don't ask which dashboard.)",
    };
  }
  if (t && t.id !== undefined && t.id !== null && t.id !== "") {
    const name = String(t.name || "their dashboard").slice(0, 80);
    return {
      ...start,
      text: `a bot — for the ${name} dashboard`,
      note: `(The user wants to make a bot for their "${name}" dashboard — plan one bot with "dashboard": {"id": "${String(t.id)}", "name": "${name}"}; don't ask which dashboard.)`,
    };
  }
  return {
    ...start,
    note: "(The user wants to make a bot — plan a bot. Ask which of their dashboards it goes on, or no dashboard; a bot never makes a new dashboard.)",
  };
}

// Making a bot or a dashboard (lead-workspace "make it in Create"): Ask AI,
// or one other way to start at a time — each opens on its own, with Back.
const WAYS = {
  bot: {
    title: "How do you want to make the bot?",
    ai: {
      title: "Ask AI",
      sub: "Describe it in your own words. The Dash team asks what it needs, plans it with you, and sets it up — nothing is made until you say yes.",
      icon: "wand-magic-sparkles",
    },
    from: [
      {
        way: "registry",
        title: "A bot from the registry",
        sub: "Install a ready-made bot or team, then adjust it",
        icon: "cloud-arrow-down",
      },
      {
        way: "copy",
        title: "Copy one of your bots",
        sub: "Start from one you have. The copy is its own bot — changing one never changes the other",
        icon: "copy",
      },
      {
        way: "blank",
        title: "A blank bot",
        sub: "Fill in the bot form yourself",
        icon: "square-plus",
      },
      {
        way: "file",
        title: "A bot file",
        sub: "Import a bot or team someone shared with you",
        icon: "file-import",
      },
    ],
  },
  dashboard: {
    title: "How do you want to make the dashboard?",
    ai: {
      title: "Ask AI",
      sub: "Describe it in your own words. The Dash team plans it with you — widgets, bots, what to connect — and nothing is made until you say yes.",
      icon: "wand-magic-sparkles",
    },
    from: [
      {
        way: "registry",
        title: "A dashboard from the registry",
        sub: "Install a ready-made one and its bots, then adjust it",
        icon: "cloud-arrow-down",
      },
      {
        way: "copy",
        title: "Copy one of your dashboards",
        sub: "Start from what you have and change it",
        icon: "copy",
      },
      {
        way: "blank",
        title: "A blank dashboard",
        sub: "Start empty and add widgets yourself",
        icon: "square-plus",
      },
      {
        way: "file",
        title: "A dashboard file",
        sub: "Import one someone shared with you",
        icon: "file-import",
      },
    ],
  },
};

/**
 * How a bot or a dashboard can be made: { title, ai, from: [{ way, title,
 * sub, icon }] } — Ask AI first. null for anything else (it starts in the
 * box).
 */
export function waysFor(kind) {
  return WAYS[kind] || null;
}

/** "row 2, column 1" — and its size when it spans more than one cell. */
export function cellPlace(cell) {
  const [row, col] = String((cell && cell.cellNumber) || "")
    .split(".")
    .map((n) => Number(n));
  if (!row || !col) return "the empty cell";
  const span = (cell && cell.span) || {};
  const wide = Number(span.col) || 1;
  const tall = Number(span.row) || 1;
  const size = wide > 1 || tall > 1 ? ` (${wide} × ${tall})` : "";
  return `the empty cell in row ${row}, column ${col}${size}`;
}

/**
 * An empty cell's Build with AI (release 6c, frame 38):
 * the conversation's "For:" line, greeting and starters, and what the lead
 * is told — one widget, for that cell, placed by the editor. `cell`:
 * { workspaceId, gridItemId, cellNumber, pageId, scope, span? }.
 */
export function cellStart(cell, { dashboardName = "", leadName = "" } = {}) {
  if (!cell || cell.gridItemId == null || !cell.cellNumber) return null;
  const name = dashboardName || "this dashboard";
  const place = cellPlace(cell);
  return {
    label: "For",
    text: `${dashboardName || "Your dashboard"} — ${place}`,
    title: "What should go in this cell?",
    greeting: `Describe it, or pick one below. ${leadName || "The lead"} brings in the Dash team to find or make it, and it goes in the cell you picked — nothing changes until you say yes.`,
    starters: [
      "My calendar for today",
      "The weather",
      "A clock",
      "Something from the registry",
    ],
    note: `(The user is editing ${name} and picked ${place}. Plan exactly one widget for that cell — no bots, theme or layout. The user previews the widget and it goes into that one cell. Put the connection and settings they want on the widget piece. When you bring in the Dash team, tell the Planner this.)`,
    cell: { ...cell, dashboardName: dashboardName || "" },
  };
}

/** A setting's value in a few words: "on", "not set", the text. */
export const shownSetting = (v) => {
  if (v === undefined || v === null || v === "") return "not set";
  if (typeof v === "boolean") return v ? "on" : "off";
  const t = typeof v === "object" ? JSON.stringify(v) : String(v);
  return t.length > 40 ? `${t.slice(0, 39)}…` : t;
};

/**
 * What a widget should show from a bot (team-dashboards TD-009), from the
 * Bots diagram's line: the bot, its event, the listener Dash named and the
 * user's words — or null.
 */
export function widgetWire(w) {
  if (!w || typeof w !== "object") return null;
  const s = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const wire = {
    botId: s(w.botId, 80),
    botName: s(w.botName, 80),
    ref: s(w.ref, 200),
    event: s(w.event, 160),
    eventLabel: s(w.eventLabel, 80),
    handlerName: s(w.handlerName, 60),
    ask: s(w.ask, 1000),
  };
  return wire.botId && wire.ref && wire.event && wire.handlerName ? wire : null;
}

/**
 * Where the team finds what the bot really sends, by event: its answers
 * (completed), its latest result (result.<name>), or nothing to read (a
 * failure's or a tool's text).
 */
export function wireSamples(wire) {
  const bot = wire.botName || "the bot";
  if (wire.event === "completed") {
    return `Read ${bot}'s real answers with bot_answers (bot "${bot}") first and plan from the format it really uses — never guess it; if its answers differ in shape or there are none yet, ask the user.`;
  }
  if (String(wire.event).startsWith("result.")) {
    return `It's ${bot}'s "${wire.event.slice(7)}" result: a list of items (message.items). Read the latest one with bot_results first and plan from the fields its items really have — never guess them.`;
  }
  return wire.event === "failed"
    ? "Its message is the error text (message.error): show it as text."
    : "Its message is what the tool returned, as text (message.result): show it as text.";
}

/**
 * A widget's "Change with AI" (release 6c, frame 40): the conversation's
 * "Changing:" line, greeting and starters, and what the lead is told — that
 * widget only; on a dashboard, a change to only its settings is a
 * "settings" piece (nothing is built, only that copy changes); otherwise in
 * place (`mode` "update") or as a new widget ("new").
 * @param {object} widget  the door's { component, itemId, workspaceId,
 *   pageId, scope, gridItemId, cellNumber, settings, providers, error }
 * @param {{ target, mode, usedOn, dashboardName, leadName }} found
 *   (useWidgetTarget)
 */
export function widgetStart(
  widget,
  {
    target,
    mode,
    usedOn = [],
    dashboardName = "",
    leadName = "",
    canInPlace = false,
    canSignIn = false,
  } = {},
) {
  if (!widget || !target || !mode) return null;
  const name = target.displayName || target.componentName;
  const onDashboard = widget.itemId != null && widget.workspaceId != null;
  const dash = dashboardName || "your dashboard";
  const fields = normalizeUserConfig((target.config || {}).userConfig);
  const settingsNow = {};
  // Only what the copy itself has (not defaults it follows): what a build
  // starts its preview from (DASH-252).
  const settingsOwn = {};
  const settingLabels = {};
  const settingOptions = {};
  // A key, token or password: its value isn't told to the AI or saved with
  // the conversation.
  const secret = (key, field) =>
    /key|token|secret|password|passwd|credential|auth/i.test(key) ||
    /password|secret/i.test(String((field && field.type) || ""));
  for (const [key, field] of Object.entries(fields)) {
    const mine = widget.settings && widget.settings[key];
    const value = mine !== undefined ? mine : field && field.defaultValue;
    if (!secret(key, field)) settingsNow[key] = value;
    if (!secret(key, field) && mine !== undefined) settingsOwn[key] = mine;
    settingLabels[key] = (field && (field.displayName || field.label)) || key;
    const options = Array.isArray(field && field.options) ? field.options : [];
    if (options.length) {
      settingOptions[key] = {};
      for (const o of options) {
        if (o && typeof o === "object" && o.value !== undefined)
          settingOptions[key][String(o.value)] = String(
            o.displayName || o.label || o.value,
          );
      }
    }
  }
  const settingsList = Object.keys(fields)
    .map((k) =>
      k in settingsNow
        ? `${k} (now ${shownSetting(settingsNow[k])})`
        : `${k} (set — not shown)`,
    )
    .join(", ");
  const where =
    mode === "update"
      ? `the change goes into ${target.componentName} itself (in place)${
          usedOn.length ? `, which is on ${usageText(usedOn)}` : ""
        }: its piece is source "update" with package "${target.package}" and the name "${target.componentName}". A setting whose default the change changes reaches every copy where the user never set that setting themselves — those copies show the new default; only a copy where the user set it keeps their value, and its settings offer the new default. A value listed here can be the default the copy follows, so never tell the user a copy keeps its old value because of it.`
      : `the change is saved as a new widget — ${target.componentName} stays as it is: its piece is source "new" with a new name${
          onDashboard ? `, and it takes this copy's place on ${dash}` : ""
        }.`;
  const error = widget.error
    ? ` It stopped working with this error, quoted from the app: ${JSON.stringify(
        String(widget.error).replace(/\s+/g, " ").trim().slice(0, 400),
      )}.`
    : "";
  const wire = onDashboard ? widgetWire(widget.wire) : null;
  const wireRule = wire
    ? ` It should show what their bot ${wire.botName || "the bot"} sends when it ${(
        wire.eventLabel || wire.event
      ).toLowerCase()} (event ${wire.event}). Dash already knows which bot it is: don't look it up, check its id or ask the user about it. ${wireSamples(wire)} The change adds a listener named ${wire.handlerName} and the display, and keeps the rest; Dash connects the bot to it after the user saves — that's not a step of the plan, and the widget piece has no "listens" for it. It's not a settings change, and the widget needs no provider for this.`
    : "";
  const settingsRule =
    !wire && onDashboard && settingsList
      ? `If the change is only to its settings — ${settingsList} — plan one widget piece {"kind": "widget", "name": "${name}", "source": "settings", "settings": {only the settings that change, by those names}}: nothing is built, and only this copy changes. Otherwise `
      : "";
  const out = {
    label: "Changing",
    text: onDashboard ? `${name} — on ${dash}` : name,
    title: `What should change in ${name}?`,
    greeting: [
      "Say what you want different.",
      // Only a widget with settings can change just them (live check).
      onDashboard && settingsList
        ? `Its settings change right here on ${dash}; a change to what it does goes to the Builder, and you see it running before it's saved.`
        : "The Builder makes the change, and you see it running before it's saved.",
      mode === "update"
        ? `${name} changes everywhere it's used${usedOn.length ? ` (${usageText(usedOn)})` : ""}.`
        : `It's saved as a new widget — ${name} stays as it is.`,
      `${leadName || "The lead"} brings in the Dash team.`,
    ].join(" "),
    starters: widget.error
      ? ["Fix the error so it works again"]
      : onDashboard && settingsList
        ? [
            "Change its settings",
            "Show more",
            "Make it look different",
            "Something's wrong with it",
          ]
        : [
            "Show more",
            "Make it look different",
            "Add an option",
            "Something's wrong with it",
          ],
    note: `(The user wants to change their widget ${target.componentName} — package ${target.package}, component ${target.component}${
      onDashboard ? `, the copy on ${dash}` : ""
    }. Read it with read_widget first. ${settingsRule}${settingsRule ? where.charAt(0) : where.charAt(0).toUpperCase()}${where.slice(1)} Plan only that widget — no other widgets, bots, theme, layout or dashboard — and say what the change adds and what it keeps.${error} When you bring in the Dash team, tell the Planner all of this.)`,
    widget: {
      component: target.component,
      componentName: target.componentName,
      displayName: name,
      package: target.package,
      mode,
      usedOn,
      onDashboard,
      dashboardName: onDashboard ? dashboardName : "",
      workspaceId: widget.workspaceId ?? null,
      itemId: widget.itemId ?? null,
      pageId: widget.pageId ?? null,
      scope: widget.scope || "main",
      gridItemId: widget.gridItemId ?? null,
      cellNumber: widget.cellNumber ?? null,
      settingsNow,
      settingsOwn,
      settingLabels,
      settingOptions,
      canInPlace: !!canInPlace,
      canSignIn: !!canSignIn,
      providers:
        widget.providers && typeof widget.providers === "object"
          ? widget.providers
          : null,
    },
  };
  if (!wire) return out;
  const bot = wire.botName || "the bot";
  return {
    ...out,
    text: `${name} on ${dash} — to show what ${bot} sends`,
    title: `What should ${name} show from ${bot}?`,
    greeting: `The Dash team reads ${bot}'s answers, plans how ${name} shows them, and you preview it with ${bot}'s last answer before anything is saved. Once it's saved, Dash connects ${bot} to it.`,
    starters: [],
    note: `(The user wants their widget ${target.componentName} — package ${target.package}, component ${target.component}, the copy on ${dash} — to show what one of their bots sends. Read it with read_widget first.${wireRule} ${where.charAt(0).toUpperCase()}${where.slice(1)} Plan only that widget — no other widgets, bots, theme, layout or dashboard — and say what the change adds and what it keeps. When you bring in the Dash team, tell the Planner all of this.)`,
    widget: { ...out.widget, wire },
  };
}

/** What the conversation saves as its `about` (AskStep): line, note, cell. */
export function makingAbout(start) {
  return start
    ? {
        label: start.label,
        text: start.text,
        note: start.note,
        ...(start.cell ? { cell: start.cell } : {}),
        ...(start.widget ? { widget: start.widget } : {}),
      }
    : null;
}

const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * The registry index's public dashboards, as Start from lists them:
 * { key, packageName, name, sub } — "trops · 4 widgets · 1 bot · needs
 * Home Assistant".
 */
export function registryDashboards(index) {
  const list = Array.isArray(index)
    ? index
    : (index && Array.isArray(index.packages) && index.packages) || [];
  return list
    .filter((p) => p && p.type === "dashboard" && p.visibility !== "private")
    .map((p) => {
      const widgets = (p.widgets || []).length;
      const bots = ((p.team && p.team.members) || []).length;
      const needs = (p.providerTypes || []).map(providerLabel);
      return {
        key: `${p.scope || ""}/${p.name}`,
        packageName: p.name,
        name: p.displayName || p.name,
        sub: [
          p.scope || null,
          widgets ? plural(widgets, "widget") : null,
          bots ? plural(bots, "bot") : null,
          needs.length ? `needs ${needs.join(", ")}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      };
    });
}

/**
 * A registry dashboard as a new Dash Lead conversation's seed: its plan
 * (as Create's starters made it), what the user picked, and the lead
 * asking whether to set it up.
 */
export function registrySeed(dashboard, config) {
  const plan = starterToPlan(config, { displayName: dashboard.name });
  return {
    plan,
    label: `Start from ${dashboard.name}`,
    messages: [
      { who: "you", text: `Start from ${dashboard.name}, from the registry` },
    ],
    step: { bot: "the registry", label: `Read ${dashboard.name}` },
    reply: `Here's ${dashboard.name} from the registry as a plan — it's on the right. Want me to set it up? Tell me anything to change first.`,
  };
}
