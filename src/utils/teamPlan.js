// A copy of electron/bots/teamPlan.js for the renderer (the Create screen's
// Plan step, phase 4). Keep the two the same — teamPlan.parity.test.js checks.
/**
 * teamPlan.js
 *
 * The Dash team's plan (create-entry PRD CRE-002 / CRE-012, scenarios G11):
 * what the Planner hands back before anything is built. The Create screen
 * will show it (phase 4); defined now so the Planner's output can be checked
 * by tests and by the app.
 *
 *   {
 *     summary:   "A widget with your unread Gmail count",
 *     dashboard?: { id, name },   // a dashboard the user has: the plan
 *                                 // changes it instead of making one (5e-2b)
 *     questions: [{ question, options?: [string] }],       // for the user
 *       // Which of the user's providers: { question, pick: "providers",
 *       // options: [exact provider names], reasons?: { name: what it reads },
 *       // forBots?: true } — ticked, never chosen for them.
 *     pieces:    [{ kind: "widget" | "bot" | "layout" | "theme" | "skill",
 *                   name,
 *                   source: "yours" | "ai-built" | "registry" | "new" | "update"
 *                     | "settings",  // settings: only that widget's settings (6c)
 *                   colors?,         // a new theme: { primary, secondary, tertiary, neutral } as #rrggbb
 *                   colorNames?,     // a new theme: a plain name for each color ("rust"), shown on its rows
 *                   colorNamesNow?,  // a change to a theme (source "update"): names for its colors now
 *                   package?,        // yours / ai-built / registry / update
 *                   component?,      // which widget, when the package has several
 *                   providers?: [type],
 *                   // widget: which connection per type, and its settings
 *                   provider?: { [type]: connection name },
 *                   settings?: { [userConfig key]: value },
 *                   // layout: the new dashboard's pages (planPages), each
 *                   // with an optional grid: where every widget goes
 *                   pages?: [{ name, widgets: [widget name],
 *                              grid?: { cols, rows,
 *                                colWidths?: { [col]: "1/4"|"1/3"|"1/2"|"2/3"|"shrink"|"grow" },
 *                                rowHeights?: { [row]: "shrink"|"grow" },
 *                                cells: [{ widget, row, col, rowSpan?, colSpan? }] } }],
 *                   notes?,
 *                   // widget: events it publishes; bot results it shows
 *                   events?: [string], listens?: [{ bot, result, handler }],
 *                   // new bot (saved as planned, 4d-2)
 *                   instructions?, tools?: [{ provider, tools: [string] }],
 *                   schedule?: { cron, prompt? }, results?: [{ name, label? }],
 *                   on?: [{ widget, event }], showResults?: boolean,
                   // made-up lines for the plan's preview (5d)
                   sample?: [string],
                   // a new widget, part by part (Review & build): what it
                   // shows, its empty words, the tools it reads and may
                   // change with, how often it reads again
                   shows?: string, whenEmpty?: string, reads?: [string],
                   changes?: [string], refresh?: string,
                   // what each of its events means (Talks to)
                   sends?: [{ event, when, carries }],
                   // the read the Looks previews are drawn from
                   preview?: { tool, args? },
                   // a change to a widget the user has (Phase 3): what it
                   // adds, and what it keeps (settings, connection, events)
                   adds?: string, keeps?: [string] }],
                   // theme: one of the user's saved themes (source "yours")
 *     beforeBuilding: [{ kind: "connect" | "install" | "approve", what }],
 *     checks:    [string],                                 // how to tell it worked
 *     access?:   [string],                                 // what bots can / can't do (CRE-003 AC5)
 *     estimate:  { build: string, running?: string|null }
 *   }
 *
 * The Planner ends its answer with the plan as JSON inside <plan></plan>.
 * Pure (NFR-006).
 */
const KINDS = ["widget", "bot", "layout", "theme", "skill"];
// "settings": a change to only the settings of the widget being changed
// (lead-workspace release 6c, context.settings).
const SOURCES = ["yours", "ai-built", "registry", "new", "update", "settings"];
const BEFORE_KINDS = ["connect", "install", "approve"];
// Pieces that already exist somewhere and so must say which package.
const NEEDS_PACKAGE = new Set(["yours", "ai-built", "registry", "update"]);

const isStr = (v) => typeof v === "string" && v.trim().length > 0;
// Sent by Dash for every widget (widgetEvents.js): never "not listed".
const RESERVED_EVENTS = ["readComplete", "renderComplete", "readFailed"];
const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** A new or changed theme's colors that aren't #rrggbb (theme rounds). */
function badThemeColors(p) {
  const colors = isObject(p.colors) ? p.colors : null;
  return ["primary", "secondary", "tertiary", "neutral"].filter(
    (c) => !colors || !/^#[0-9a-f]{6}$/i.test(String(colors[c] || "")),
  );
}

// What a planned grid may ask for — what the dashboard grid draws
// (LayoutGridContainer colModes / rowModes).
const COL_WIDTHS = ["1/4", "1/3", "1/2", "2/3", "shrink", "grow"];
const ROW_HEIGHTS = ["shrink", "grow"];
const MAX_COLS = 6;
const MAX_ROWS = 12;
const isWhole = (v, min, max) =>
  Number.isInteger(v) && v >= min && (max === undefined || v <= max);
const nameKey = (v) =>
  String(v || "")
    .trim()
    .toLowerCase();

/**
 * A planned grid's cells that fit: [{ widget, row, col, rowSpan, colSpan }]
 * in order, and the problems with the rest — outside the grid, on top of
 * another cell, or a second cell for the same widget.
 */
function gridCells(grid) {
  const fits = [];
  const problems = [];
  const taken = new Map(); // "r.c" → widget
  const seen = new Set();
  for (const c of Array.isArray(grid.cells) ? grid.cells : []) {
    if (!c || !isStr(c.widget)) {
      problems.push("each cell needs a widget name.");
      continue;
    }
    const cell = {
      widget: c.widget.trim(),
      row: c.row,
      col: c.col,
      rowSpan: c.rowSpan === undefined ? 1 : c.rowSpan,
      colSpan: c.colSpan === undefined ? 1 : c.colSpan,
    };
    if (
      ![cell.row, cell.col, cell.rowSpan, cell.colSpan].every((n) =>
        isWhole(n, 1),
      )
    ) {
      problems.push(
        `${cell.widget} needs a row and col (whole numbers from 1).`,
      );
      continue;
    }
    if (
      cell.row + cell.rowSpan - 1 > grid.rows ||
      cell.col + cell.colSpan - 1 > grid.cols
    ) {
      problems.push(
        `${cell.widget} is outside the ${grid.rows}×${grid.cols} grid.`,
      );
      continue;
    }
    if (seen.has(nameKey(cell.widget))) {
      problems.push(`${cell.widget} has more than one cell.`);
      continue;
    }
    let clash = null;
    for (let r = cell.row; r < cell.row + cell.rowSpan && !clash; r++) {
      for (let k = cell.col; k < cell.col + cell.colSpan && !clash; k++) {
        clash = taken.get(`${r}.${k}`) || null;
      }
    }
    if (clash) {
      problems.push(`${cell.widget} overlaps ${clash}.`);
      continue;
    }
    for (let r = cell.row; r < cell.row + cell.rowSpan; r++) {
      for (let k = cell.col; k < cell.col + cell.colSpan; k++) {
        taken.set(`${r}.${k}`, cell.widget);
      }
    }
    seen.add(nameKey(cell.widget));
    fits.push(cell);
  }
  return { fits, problems, taken };
}

/** Whether a planned grid has a usable size. */
function gridSized(grid) {
  return (
    isObject(grid) &&
    isWhole(grid.cols, 1, MAX_COLS) &&
    isWhole(grid.rows, 1, MAX_ROWS)
  );
}

/**
 * The pages a new dashboard gets from its layout piece: [{ name, widgets:
 * [widget piece index], grid? }] — each widget on the first page that names
 * it (in its list or a grid cell, any case), widgets no page names on the
 * first page; pages with the same name are merged, blank ones dropped. No
 * named page: [] (a single page keeps its name — plan grids).
 *
 * A page with a usable grid gets `grid`: { cols, rows, colModes, rowModes
 * (every row, "grow" unless planned), cells: [{ piece, row, col, rowSpan,
 * colSpan }] }. Cells that don't fit are left out, and a widget on the page
 * without a cell gets the first free cell no other widget is planned for
 * (none left: no cell, and the build adds a row).
 */
function planPages(plan) {
  const pieces = ((plan && plan.pieces) || []).filter(Boolean);
  const layout = pieces.find((p) => p.kind === "layout");
  if (!layout || !Array.isArray(layout.pages)) return [];
  const widgets = pieces.filter((p) => p.kind === "widget");
  const key = (v) =>
    String(v || "")
      .trim()
      .toLowerCase();
  const pages = [];
  for (const pg of layout.pages) {
    if (!pg || !isStr(pg.name)) continue;
    let page = pages.find((x) => key(x.name) === key(pg.name));
    if (!page) {
      page = { name: pg.name.trim(), names: [], grid: null };
      pages.push(page);
    }
    if (Array.isArray(pg.widgets)) page.names.push(...pg.widgets.map(key));
    if (!page.grid && gridSized(pg.grid)) {
      page.grid = pg.grid;
      const { fits } = gridCells(pg.grid);
      page.names.push(...fits.map((c) => key(c.widget)));
    }
  }
  if (!pages.length) return [];
  const out = pages.map((p) => ({ name: p.name, widgets: [] }));
  widgets.forEach((w, i) => {
    const at = pages.findIndex((p) => p.names.includes(key(w.name)));
    out[at < 0 ? 0 : at].widgets.push(i);
  });
  pages.forEach((p, n) => {
    if (p.grid) out[n].grid = pageGrid(p.grid, out[n].widgets, widgets);
  });
  return out;
}

/** A page's planned grid for the build (see planPages). */
function pageGrid(grid, onPage, widgets) {
  const colModes = {};
  for (const [c, v] of Object.entries(
    isObject(grid.colWidths) ? grid.colWidths : {},
  )) {
    if (COL_WIDTHS.includes(v) && isWhole(Number(c), 1, grid.cols)) {
      colModes[String(Number(c))] = v;
    }
  }
  const rowModes = {};
  const heights = isObject(grid.rowHeights) ? grid.rowHeights : {};
  for (let r = 1; r <= grid.rows; r++) {
    rowModes[String(r)] = ROW_HEIGHTS.includes(heights[r])
      ? heights[r]
      : "grow";
  }
  const { fits, taken } = gridCells(grid);
  const cells = [];
  const placed = new Set();
  for (const c of fits) {
    const piece = onPage.find(
      (i) => !placed.has(i) && nameKey(widgets[i].name) === nameKey(c.widget),
    );
    if (piece === undefined) continue;
    placed.add(piece);
    cells.push({
      piece,
      row: c.row,
      col: c.col,
      rowSpan: c.rowSpan,
      colSpan: c.colSpan,
    });
  }
  // Widgets on the page with no cell: the first free cells, in reading order.
  for (const piece of onPage) {
    if (placed.has(piece)) continue;
    let free = null;
    for (let r = 1; r <= grid.rows && !free; r++) {
      for (let k = 1; k <= grid.cols && !free; k++) {
        if (!taken.has(`${r}.${k}`)) free = { row: r, col: k };
      }
    }
    if (!free) continue;
    taken.set(`${free.row}.${free.col}`, widgets[piece].name);
    placed.add(piece);
    cells.push({ piece, ...free, rowSpan: 1, colSpan: 1 });
  }
  cells.sort((a, b) => a.piece - b.piece);
  return {
    cols: grid.cols,
    rows: grid.rows,
    colModes,
    rowModes,
    cells,
  };
}

/** A layout page's planned grid → problems into errors / warnings. */
function checkGrid(grid, at, names, errors, warnings) {
  if (!gridSized(grid)) {
    errors.push(
      `${at} needs cols (1–${MAX_COLS}) and rows (1–${MAX_ROWS}) as whole numbers.`,
    );
    return;
  }
  if (grid.colWidths !== undefined) {
    if (!isObject(grid.colWidths))
      errors.push(`${at}.colWidths must be an object.`);
    else {
      for (const [c, v] of Object.entries(grid.colWidths)) {
        if (!isWhole(Number(c), 1, grid.cols)) {
          errors.push(`${at}.colWidths names column ${c}, outside the grid.`);
        } else if (!COL_WIDTHS.includes(v)) {
          errors.push(
            `${at}.colWidths: "${v}" isn't one of ${COL_WIDTHS.join(", ")}.`,
          );
        }
      }
    }
  }
  if (grid.rowHeights !== undefined) {
    if (!isObject(grid.rowHeights))
      errors.push(`${at}.rowHeights must be an object.`);
    else {
      for (const [r, v] of Object.entries(grid.rowHeights)) {
        if (!isWhole(Number(r), 1, grid.rows)) {
          errors.push(`${at}.rowHeights names row ${r}, outside the grid.`);
        } else if (!ROW_HEIGHTS.includes(v)) {
          errors.push(
            `${at}.rowHeights: "${v}" isn't one of ${ROW_HEIGHTS.join(", ")}.`,
          );
        }
      }
    }
  }
  if (!Array.isArray(grid.cells)) {
    errors.push(`${at}.cells must be a list.`);
    return;
  }
  const { fits, problems } = gridCells(grid);
  for (const p of problems) errors.push(`${at}: ${p}`);
  for (const c of fits) {
    if (!names.has(nameKey(c.widget))) {
      warnings.push(
        `${at} names "${c.widget}", which isn't a widget in the plan.`,
      );
    }
  }
}

/**
 * The dashboard a plan changes (5e-2b): { id, name } with the id as a
 * string, or null when the plan makes a new dashboard.
 */
function planTarget(plan) {
  const d = plan && plan.dashboard;
  if (!d || typeof d !== "object") return null;
  const id = typeof d.id === "number" ? String(d.id) : d.id;
  if (!isStr(id)) return null;
  return { id: id.trim(), name: isStr(d.name) ? d.name.trim() : id.trim() };
}

/** The plan inside a Planner answer's <plan>…</plan>, or null. */
function extractPlan(text) {
  const m = /<plan>([\s\S]*?)<\/plan>/i.exec(String(text || ""));
  if (!m) return null;
  const body = m[1].trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    return JSON.parse(body);
  } catch (_e) {
    return null;
  }
}

/**
 * An answer that carried a plan that can't be read (DASH-36): a <plan> or
 * </plan> is in it, but no whole plan — cut short, or not valid JSON.
 */
function planLost(text) {
  const s = String(text || "");
  return /<\/?plan>/i.test(s) && !extractPlan(s);
}

/**
 * Check a plan's shape and its promises.
 * @param {object} plan
 * @param {{ providers?: string[], dashboards?: [{ id }], themes?: string[] }}
 *   [context]  the user's provider types — a piece needing one they don't
 *   have must list it under beforeBuilding — and, when given, their
 *   dashboards and saved theme names (a target or theme must be one of them);
 *   context.cell: a plan for one cell of a dashboard being edited
 *   (consolidation Phase 2b) — exactly one widget, nothing else;
 *   context.bot: a plan for one bot (Phase 2c-1) — exactly one new bot;
 *   context.edit: a change to one widget the user has ({ package, mode },
 *   Phase 3) — exactly that widget: "update" changes it in place (source
 *   "update", its package), "new" saves the change as a new widget;
 *   context.settings: a change to only the settings of one widget on a
 *   dashboard (lead-workspace release 6c) — exactly one widget piece, source
 *   "settings", with the settings that change.
 * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
 */
function validatePlan(plan, context = {}) {
  const errors = [];
  const warnings = [];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    return { valid: false, errors: ["The plan isn't an object."], warnings };
  }
  // What it says about itself (summary, checks, access, estimate) is
  // shown, not built: a slip there is a warning — only what the build needs
  // stops it (consolidation Phase 1b, the main process refuses errors).
  if (!isStr(plan.summary)) warnings.push("summary is missing.");

  const questions = plan.questions === undefined ? [] : plan.questions;
  if (!Array.isArray(questions)) errors.push("questions must be a list.");
  else {
    questions.forEach((q, i) => {
      if (!q || !isStr(q.question))
        errors.push(`questions[${i}] has no question.`);
      if (q && q.options !== undefined && !Array.isArray(q.options)) {
        errors.push(`questions[${i}].options must be a list.`);
      }
      if (q && q.pick !== undefined && q.pick !== "providers") {
        errors.push(`questions[${i}].pick must be "providers".`);
      }
      if (
        q &&
        q.pick === "providers" &&
        !(
          Array.isArray(q.options) &&
          q.options.length &&
          q.options.every((o) => isStr(o))
        )
      ) {
        errors.push(
          `questions[${i}] picks providers: options must be their names.`,
        );
      }
      if (
        q &&
        q.reasons !== undefined &&
        (!q.reasons ||
          typeof q.reasons !== "object" ||
          Array.isArray(q.reasons) ||
          !Object.values(q.reasons).every((v) => typeof v === "string"))
      ) {
        warnings.push(`questions[${i}].reasons must map names to text.`);
      }
    });
  }

  const pieces = plan.pieces === undefined ? [] : plan.pieces;
  if (!Array.isArray(pieces)) errors.push("pieces must be a list.");
  else if (!pieces.length && !(Array.isArray(questions) && questions.length)) {
    errors.push("A plan needs pieces, or questions to ask first.");
  }

  // A plan that changes a dashboard the user has (5e-2b).
  const target = planTarget(plan);
  // A widget for one cell (Phase 2b): the editor places it, so a cell plan
  // is exactly one widget — no bots, theme, layout or dashboard.
  if (context.cell && Array.isArray(pieces)) {
    const widgets = pieces.filter((p) => p && p.kind === "widget");
    if (widgets.length !== 1 || pieces.length !== 1 || target) {
      errors.push(
        context.standalone
          ? "A plan for one widget is that widget — no bots, theme, layout or dashboard."
          : "A plan for one cell is one widget — no bots, theme, layout or dashboard.",
      );
    }
  }
  // A change to one widget (Phase 3): that widget and nothing else — in
  // place (its own package) or as a new widget.
  if (context.edit && Array.isArray(pieces)) {
    const widgets = pieces.filter((p) => p && p.kind === "widget");
    const one =
      widgets.length === 1 && pieces.length === 1 && !target
        ? widgets[0]
        : null;
    if (!one) {
      errors.push(
        "A change to a widget is that one widget — no bots, theme, layout or dashboard.",
      );
    } else if (context.edit.mode === "update") {
      if (
        one.source !== "update" ||
        nameKey(one.package) !== nameKey(context.edit.package)
      ) {
        errors.push(
          `This change updates ${context.edit.package} in place: its piece must be source "update" with package "${context.edit.package}".`,
        );
      }
    } else if (one.source !== "new") {
      errors.push(
        'This change is saved as a new widget: its piece must be source "new".',
      );
    }
  }
  // Only a widget's settings (release 6c): that widget, source "settings",
  // with what changes — nothing is built.
  if (context.settings && Array.isArray(pieces)) {
    const one = pieces.length === 1 ? pieces[0] : null;
    if (
      !one ||
      one.kind !== "widget" ||
      one.source !== "settings" ||
      !isObject(one.settings) ||
      !Object.keys(one.settings).length
    ) {
      errors.push(
        'A change to a widget\'s settings is that one widget, source "settings", with the settings that change.',
      );
    }
  } else if (
    Array.isArray(pieces) &&
    pieces.some((p) => p && p.source === "settings")
  ) {
    errors.push(
      'Only the widget being changed can have source "settings" — a change to one widget\'s settings.',
    );
  }
  // One bot (Phase 2c-1): saved on the dashboard it names, or Unassigned —
  // exactly one new bot, nothing else.
  if (context.bot && Array.isArray(pieces)) {
    const bots = pieces.filter(
      (p) => p && p.kind === "bot" && p.source === "new",
    );
    if (bots.length !== 1 || pieces.length !== 1) {
      errors.push(
        "A plan for one bot is one new bot — no widgets, theme or layout.",
      );
    }
  }
  if (plan.dashboard !== undefined && plan.dashboard !== null && !target) {
    errors.push(
      "dashboard must be one of the user's dashboards, with its id from list_dashboards — or leave dashboard out for no dashboard. A bot never makes a new dashboard.",
    );
  }
  if (
    target &&
    Array.isArray(context.dashboards) &&
    !context.dashboards.some((d) => d && String(d.id) === target.id)
  ) {
    errors.push(`The "${target.name}" dashboard isn't there any more.`);
  }

  const before = plan.beforeBuilding === undefined ? [] : plan.beforeBuilding;
  if (!Array.isArray(before)) errors.push("beforeBuilding must be a list.");
  else {
    before.forEach((b, i) => {
      if (!b || !BEFORE_KINDS.includes(b.kind)) {
        errors.push(
          `beforeBuilding[${i}].kind must be one of ${BEFORE_KINDS.join(", ")}.`,
        );
      }
      if (!b || !isStr(b.what))
        errors.push(`beforeBuilding[${i}] has no what.`);
    });
  }
  const beforeText = (Array.isArray(before) ? before : [])
    .map((b) => `${b && b.kind} ${b && b.what}`.toLowerCase())
    .join(" | ");

  const have = new Set(
    (context.providers || []).map((p) => String(p).toLowerCase()),
  );
  if (Array.isArray(pieces)) {
    pieces.forEach((p, i) => {
      const at = `pieces[${i}]`;
      if (!p || typeof p !== "object") {
        errors.push(`${at} isn't an object.`);
        return;
      }
      if (!KINDS.includes(p.kind)) {
        errors.push(`${at}.kind must be one of ${KINDS.join(", ")}.`);
      }
      if (!isStr(p.name)) errors.push(`${at} has no name.`);
      // A layout is always new, so the Planner may leave its source out.
      const layoutAsNew = p.kind === "layout" && p.source === undefined;
      if (!layoutAsNew && !SOURCES.includes(p.source)) {
        errors.push(`${at}.source must be one of ${SOURCES.join(", ")}.`);
      } else if (NEEDS_PACKAGE.has(p.source) && p.kind === "widget") {
        if (!isStr(p.package)) {
          errors.push(`${at} (${p.source}) must say which package.`);
        }
      }
      if (p.kind === "layout" && target) {
        errors.push(
          `${at}: a plan that changes a dashboard you have can't add a layout.`,
        );
      }
      // A theme: one of the user's saved ones (source "yours"), or a new
      // one made from four colors (source "new", lead-workspace theme round).
      if (p.kind === "theme" && p.source === "new") {
        const bad = badThemeColors(p);
        if (bad.length) {
          errors.push(
            `${at} (a new theme) needs its colors as #rrggbb: ${bad.join(", ")}.`,
          );
        }
        if (
          isStr(p.name) &&
          Array.isArray(context.themes) &&
          context.themes.some(
            (n) => String(n).toLowerCase() === p.name.trim().toLowerCase(),
          )
        ) {
          errors.push(
            `${at}: there's already a theme called "${p.name}" — name the new one differently.`,
          );
        }
      } else if (p.kind === "theme" && p.source === "update") {
        // A change to a saved theme (theme change round): all four colors,
        // and one of the user's themes by name — any of them, even one this
        // conversation made (savedThemes; themes leaves those out).
        const bad = badThemeColors(p);
        if (bad.length) {
          errors.push(
            `${at} (a change to a theme) needs all four colors as #rrggbb: ${bad.join(", ")}.`,
          );
        }
        const saved = Array.isArray(context.savedThemes)
          ? context.savedThemes
          : context.themes;
        if (
          isStr(p.name) &&
          Array.isArray(saved) &&
          !saved.some(
            (n) => String(n).toLowerCase() === p.name.trim().toLowerCase(),
          )
        ) {
          errors.push(`${at}: there's no saved theme called "${p.name}".`);
        }
      } else if (p.kind === "theme") {
        if (p.source !== "yours") {
          errors.push(
            `${at} (a theme) is one of your saved themes, a new one with its colors, or a change to a saved one.`,
          );
        } else if (
          isStr(p.name) &&
          Array.isArray(context.themes) &&
          !context.themes.includes(p.name.trim())
        ) {
          errors.push(`${at}: there's no saved theme called "${p.name}".`);
        }
      }
      // A skill (bot-skills DASH-270): a new one or a change to one of
      // the user's, with its instructions; who gets it and what it takes
      // out of their instructions are optional.
      if (p.kind === "skill") {
        if (!["new", "update"].includes(p.source)) {
          errors.push(`${at} (a skill) is a new skill or a change to yours.`);
        }
        if (isStr(p.name) && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.name.trim())) {
          errors.push(
            `${at}: a skill's name is lowercase letters, digits and hyphens.`,
          );
        }
        if (!isStr(p.description)) {
          errors.push(`${at} (a skill) needs a description: when to use it.`);
        }
        if (!isStr(p.instructions)) {
          errors.push(`${at} (a skill) needs its instructions.`);
        }
        if (
          p.attachTo !== undefined &&
          !(Array.isArray(p.attachTo) && p.attachTo.every(isStr))
        ) {
          errors.push(`${at}.attachTo must be a list of bot names, or "team".`);
        }
        if (
          p.replaces !== undefined &&
          !(isObject(p.replaces) && Object.values(p.replaces).every(isStr))
        ) {
          errors.push(
            `${at}.replaces maps a bot's name to the text it takes out of its instructions.`,
          );
        }
      }
      if (p.component !== undefined && !isStr(p.component)) {
        errors.push(`${at}.component must be the component's name.`);
      }
      if (p.providers !== undefined && !Array.isArray(p.providers)) {
        errors.push(`${at}.providers must be a list.`);
      }
      // Which of the user's connections a widget uses, and its settings —
      // the user's answers, applied when it's placed (build fixes 2).
      if (
        p.provider !== undefined &&
        !(isObject(p.provider) && Object.values(p.provider).every(isStr))
      ) {
        errors.push(
          `${at}.provider must map a provider type to a connection name.`,
        );
      }
      if (p.settings !== undefined && !isObject(p.settings)) {
        errors.push(`${at}.settings must be an object.`);
      }
      if (p.kind === "layout" && p.pages !== undefined) {
        if (!Array.isArray(p.pages)) errors.push(`${at}.pages must be a list.`);
        else {
          const names = new Set(
            pieces
              .filter((x) => x && x.kind === "widget" && isStr(x.name))
              .map((x) => x.name.trim().toLowerCase()),
          );
          p.pages.forEach((pg, j) => {
            if (!pg || !isStr(pg.name) || !Array.isArray(pg.widgets)) {
              errors.push(
                `${at}.pages[${j}] needs a name and a list of widgets.`,
              );
              return;
            }
            for (const w of pg.widgets) {
              if (!names.has(String(w).trim().toLowerCase())) {
                warnings.push(
                  `${at}.pages[${j}] names "${w}", which isn't a widget in the plan.`,
                );
              }
            }
            if (pg.grid !== undefined) {
              // A layout slip is a warning: cells that don't fit are
              // skipped when it's placed (planPages), so it still builds.
              checkGrid(
                pg.grid,
                `${at}.pages[${j}].grid`,
                names,
                warnings,
                warnings,
              );
            }
          });
        }
      }
      // What a change adds and keeps (Phase 3): shown, never built.
      if (p.adds !== undefined && typeof p.adds !== "string") {
        warnings.push(`${at}.adds should be a sentence; it isn't shown.`);
      }
      if (
        p.keeps !== undefined &&
        !(Array.isArray(p.keeps) && p.keeps.every((x) => typeof x === "string"))
      ) {
        warnings.push(`${at}.keeps should be a list of short lines.`);
      }
      // A bot's approval policy and run limits (DASH-26): saved as planned;
      // a value the bot can't take is left out, and said.
      if (
        p.approvalPolicy !== undefined &&
        !["ask", "ask-every", "allow", "unattended"].includes(p.approvalPolicy)
      ) {
        warnings.push(
          `${at}.approvalPolicy should be "ask", "ask-every", "allow" or "unattended" — it's left as "ask".`,
        );
      }
      if (
        p.runLimits !== undefined &&
        !(
          p.runLimits &&
          typeof p.runLimits === "object" &&
          ["steps", "minutes"].some((k) => Number(p.runLimits[k]) > 0)
        )
      ) {
        warnings.push(
          `${at}.runLimits should be { steps, minutes } with positive numbers — the defaults are kept.`,
        );
      }
      // Its built-in tools (DASH-27).
      if (
        p.builtinTools !== undefined &&
        !["none", "read-only", "all"].includes(p.builtinTools)
      ) {
        warnings.push(
          `${at}.builtinTools should be "none", "read-only" or "all" — it's left as "all".`,
        );
      }
      // Made-up preview data (5d): never blocks building — the preview
      // only shows short text lines.
      if (
        p.sample !== undefined &&
        !(
          Array.isArray(p.sample) &&
          p.sample.every((x) => typeof x === "string")
        )
      ) {
        warnings.push(
          `${at}.sample should be a list of short lines; it isn't shown.`,
        );
      }
      // What a new widget will be (Review & build): shown to the user,
      // never blocks building.
      for (const k of ["shows", "whenEmpty", "refresh"]) {
        if (p[k] !== undefined && typeof p[k] !== "string") {
          warnings.push(
            `${at}.${k} should be a short sentence; it isn't shown.`,
          );
        }
      }
      for (const k of ["reads", "changes"]) {
        if (
          p[k] !== undefined &&
          !(Array.isArray(p[k]) && p[k].every((x) => typeof x === "string"))
        ) {
          warnings.push(`${at}.${k} should be a list of tool names.`);
        }
      }
      if (
        p.sends !== undefined &&
        !(
          Array.isArray(p.sends) &&
          p.sends.every((s) => s && typeof s === "object" && isStr(s.event))
        )
      ) {
        warnings.push(
          `${at}.sends should be a list of { event, when, carries }.`,
        );
      }
      if (
        p.preview !== undefined &&
        !(isObject(p.preview) && isStr(p.preview.tool))
      ) {
        warnings.push(`${at}.preview should be { tool, args }.`);
      }
      // A registry widget is installed first — the user approves it.
      if (
        p.source === "registry" &&
        isStr(p.package) &&
        !beforeText.includes("install")
      ) {
        warnings.push(
          `${at} comes from the registry, but beforeBuilding doesn't list installing it.`,
        );
      }
      // A provider the user doesn't have: the build waits on that step
      // ("needs a provider", CRE-004 AC5) — a warning, not an error.
      if (have.size && Array.isArray(p.providers)) {
        for (const type of p.providers) {
          const t = String(type).toLowerCase();
          if (!have.has(t) && !beforeText.includes(t)) {
            warnings.push(
              `${at} needs ${type}, which isn't connected — add it to beforeBuilding.`,
            );
          }
        }
      }
    });
  }

  // Bots are saved exactly as planned (phase 4d-2): a new bot needs
  // instructions; what starts it must name a widget in the plan, and what a
  // widget shows must name a bot in the plan.
  if (Array.isArray(pieces)) {
    const byName = (kind) => {
      const out = new Map();
      for (const p of pieces) {
        if (p && p.kind === kind && isStr(p.name)) {
          out.set(p.name.trim().toLowerCase(), p);
        }
      }
      return out;
    };
    const widgets = byName("widget");
    const bots = byName("bot");
    // Bots already on the plan's dashboard: a new widget can show what
    // they send (a lead sends no results).
    const target = planTarget(plan);
    const there =
      (target &&
        Array.isArray(context.dashboards) &&
        (context.dashboards.find((d) => d && String(d.id) === target.id) || {})
          .bots) ||
      [];
    const onDashboard = new Set(
      [...(Array.isArray(context.bots) ? context.bots : []), ...there]
        .map(String)
        .filter((n) => !/ \(lead\)$/.test(n))
        .map((n) => n.trim().toLowerCase()),
    );
    pieces.forEach((p, i) => {
      if (!p || typeof p !== "object") return;
      const at = `pieces[${i}]`;
      if (p.kind === "bot" && p.source === "new" && !isStr(p.instructions)) {
        errors.push(`${at} (a new bot) needs instructions.`);
      }
      for (const key of ["events", "results", "tools"]) {
        if (p[key] !== undefined && !Array.isArray(p[key])) {
          errors.push(`${at}.${key} must be a list.`);
        }
      }
      if (p.on !== undefined) {
        if (!Array.isArray(p.on)) errors.push(`${at}.on must be a list.`);
        else {
          p.on.forEach((o, j) => {
            if (!o || !isStr(o.widget) || !isStr(o.event)) {
              errors.push(`${at}.on[${j}] needs a widget and an event.`);
              return;
            }
            const w = widgets.get(o.widget.trim().toLowerCase());
            if (!w) {
              errors.push(
                `${at}.on[${j}] names "${o.widget}", which isn't a widget in the plan.`,
              );
            } else if (
              Array.isArray(w.events) &&
              !w.events.includes(o.event) &&
              !RESERVED_EVENTS.includes(o.event)
            ) {
              warnings.push(
                `${at}.on[${j}]: ${o.widget} doesn't list the event "${o.event}".`,
              );
            }
          });
        }
      }
      if (p.listens !== undefined) {
        if (!Array.isArray(p.listens)) {
          errors.push(`${at}.listens must be a list.`);
        } else {
          p.listens.forEach((l, j) => {
            if (!l || !isStr(l.bot) || !isStr(l.result) || !isStr(l.handler)) {
              errors.push(
                `${at}.listens[${j}] needs a bot, a result and a handler.`,
              );
            } else if (
              !bots.has(l.bot.trim().toLowerCase()) &&
              // A bot already there: by the id the user picked in Talks to
              // (Dash wires it — the editor, for a cell's widget).
              !(
                isStr(l.botId) &&
                (context.cell || onDashboard.has(l.bot.trim().toLowerCase()))
              )
            ) {
              errors.push(
                `${at}.listens[${j}] names "${l.bot}", which isn't a bot in the plan (a bot already on the dashboard is picked by the user, in Talks to).`,
              );
            }
          });
        }
      }
    });
  }

  // A skill plan is only skills (DASH-270): nothing else is built with it.
  if (
    Array.isArray(pieces) &&
    pieces.some((p) => p && p.kind === "skill") &&
    pieces.some((p) => p && p.kind !== "skill")
  ) {
    errors.push(
      "A plan that makes skills has only skill pieces — make the rest in another plan.",
    );
  }
  if (
    Array.isArray(pieces) &&
    pieces.filter((p) => p && p.kind === "theme").length > 1
  ) {
    errors.push("A plan applies one theme at most.");
  }

  if (plan.checks !== undefined && !Array.isArray(plan.checks)) {
    warnings.push("checks must be a list.");
  } else if (
    Array.isArray(pieces) &&
    pieces.some(
      (p) =>
        p &&
        p.kind !== "theme" &&
        p.kind !== "skill" &&
        ["new", "update"].includes(p.source),
    ) &&
    !(plan.checks || []).length
  ) {
    warnings.push("Something gets built, but there are no checks.");
  }

  if (plan.access !== undefined) {
    if (!Array.isArray(plan.access) || plan.access.some((a) => !isStr(a))) {
      warnings.push("access must be a list of sentences.");
    }
  } else if (
    Array.isArray(pieces) &&
    pieces.some((p) => p && p.kind === "bot")
  ) {
    warnings.push(
      "The plan has bots but doesn't say what they can and can't do.",
    );
  }

  if (!plan.estimate || !isStr(plan.estimate.build)) {
    warnings.push("estimate.build is missing.");
  }

  return { valid: errors.length === 0, errors, warnings };
}

export {
  KINDS,
  SOURCES,
  BEFORE_KINDS,
  extractPlan,
  planLost,
  planPages,
  planTarget,
  validatePlan,
};
