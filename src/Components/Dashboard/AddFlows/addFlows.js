/**
 * addFlows — the four ways to add a widget (DASH-315, the approved boards
 * AddInPlace, AddGallery, AddConfigure and AddViaLead), as pure helpers:
 * which widgets the gallery lists under each category, how a search
 * matches, what a card's provider chip says, the "Where it goes" map, the
 * sizes a picked cell can take, and placing the widget on a page.
 *
 * Everything here reads what Dash already has (ComponentManager's widgets,
 * the user's providers, the dashboard's grid); nothing calls a model.
 */
import { DashboardModel } from "../../../Models";
import { addItemToItemLayout } from "../../../utils/layout";
import { applyWiringChanges } from "../../../utils/listenerResolution";
import { forEachWidget } from "../../../utils/providerResolution";
import { getUserConfigurableProviders } from "../../../utils/providerUtils";
import { normalizeUserConfig } from "../../../utils/userConfigFields";
import { pickWidgetDisplayName } from "../../../utils/widgetIdentity";
import { providerLabel } from "../../Create/planChecklist";
import { firstFreeCell, mainGridOf } from "../../Layout/Builder/gridShape";
import { sidebarWidgets, widgetTitle } from "../../Navigation/WidgetSidebar";

// The Dash widgets in the boards' order (DASH-314's rail, DASH-315's cards).
export const DASH_ORDER = [
  "dash.bots.JobRun",
  "dash.bots.TalkToBot",
  "dash.bots.BotActivity",
  "dash.bots.StartJob",
  "dash.bots.Team",
  "dash.bots.BotResults",
];

/** The gallery's categories, in the board's order. */
export const GALLERY_CATEGORIES = [
  { key: "suggested", label: "Suggested for this dashboard" },
  { key: "dash", label: "Dash: jobs, bots, chat" },
  { key: "code", label: "Code & pull requests" },
  { key: "tickets", label: "Tickets" },
  { key: "charts", label: "Charts & numbers" },
  { key: "mine", label: "Made by you" },
  { key: "registry", label: "Registry" },
];

// What puts a widget under Code / Tickets / Charts: words in its provider
// types, its package's category, its name or description.
const CODE_WORDS =
  /\b(github|gitlab|bitbucket|git|pull requests?|prs?|commits?|repos?|ci|code)\b/i;
const TICKET_WORDS =
  /\b(jira|linear|asana|trello|clickup|issues?|tickets?|tasks?)\b/i;
const CHART_WORDS =
  /\b(charts?|graphs?|metrics?|analytics|stats?|numbers?|counts?|trends?|kpis?)\b/i;

const lc = (v) => String(v == null ? "" : v).toLowerCase();

/** The words a widget is known by: name, description, providers, package. */
function widgetWords(row) {
  const w = row.widget || {};
  return [
    row.title,
    w.description,
    w.packageCategory,
    w.category,
    ...(Array.isArray(w.providers) ? w.providers.map((p) => p && p.type) : []),
  ]
    .filter(Boolean)
    .join(" ");
}

/** Is it one of yours: AI-built, or under your registry name. */
export function isMadeByYou(key, widget = {}, username = "") {
  const pkg = lc(widget._sourcePackage || widget.packageId || "");
  const scope = lc(String(key || "").split(".")[0]);
  if (pkg.startsWith("@ai-built/") || scope === "ai-built") return true;
  const me = lc(username).replace(/^@/, "");
  if (!me) return false;
  return pkg.startsWith(`@${me}/`) || scope === me;
}

/** The categories a widget row belongs to (not "suggested" / "registry"). */
export function categoriesOf(row, { dashIds, username = "" } = {}) {
  const out = [];
  if (dashIds && dashIds.has(row.key)) out.push("dash");
  const words = widgetWords(row);
  if (CODE_WORDS.test(words)) out.push("code");
  if (TICKET_WORDS.test(words)) out.push("tickets");
  if (CHART_WORDS.test(words)) out.push("charts");
  if (isMadeByYou(row.key, row.widget, username)) out.push("mine");
  return out;
}

/**
 * Every widget you can add: { key, title, widget, dash } — the Dash widgets
 * first (the boards' order), then the rest by name.
 */
export function addableWidgets(componentMap, dashIds = new Set()) {
  const rows = sidebarWidgets(componentMap).map(({ key, widget }) => ({
    key,
    title: widgetTitle(key, widget),
    widget,
    dash: dashIds.has(key),
  }));
  const rank = (r) => {
    const i = DASH_ORDER.indexOf(r.key);
    return r.dash ? (i === -1 ? DASH_ORDER.length : i) : 100;
  };
  return rows.sort(
    (a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title),
  );
}

/** The component keys already on a dashboard (any page, the sidebar). */
export function keysOnDashboard(dashboard) {
  const keys = new Set();
  if (!dashboard) return keys;
  const add = (ws) =>
    forEachWidget(ws, (li) => {
      if (li && li.component) keys.add(li.component);
    });
  for (const p of dashboard.pages || []) add({ layout: p.layout || [] });
  add({ layout: dashboard.layout || [] });
  add({ layout: dashboard.sidebarLayout || [] });
  return keys;
}

/**
 * A category's widgets. Suggested: what isn't on the dashboard yet, the
 * ones you can add now (their providers set up) before the ones that need
 * one.
 */
export function widgetsIn(category, rows, ctx = {}) {
  const { onDashboard = new Set(), appProviders = {} } = ctx;
  if (category === "suggested") {
    const left = rows.filter((r) => !onDashboard.has(r.key));
    const ready = (r) => (providerStatus(r.widget, appProviders).ready ? 0 : 1);
    return left
      .map((r, i) => ({ r, i }))
      .sort((a, b) => ready(a.r) - ready(b.r) || a.i - b.i)
      .map((x) => x.r);
  }
  return rows.filter((r) => categoriesOf(r, ctx).includes(category));
}

// Words that say nothing about which widget (a search for "pull requests
// waiting for review" is about pull requests and reviews).
const STOP = new Set(
  "a an and the of for to in on on my me i is it its with from that this these those what which who see show want shows waiting".split(
    " ",
  ),
);

/** The words of a search worth matching. */
export function searchWords(query) {
  return lc(query)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
}

/**
 * The widgets a search finds, best first: each word of the search found in
 * a widget's name counts twice, in its description or providers once.
 * Nothing typed: none.
 */
export function matchWidgets(rows, query) {
  const words = searchWords(query);
  if (!words.length) return [];
  const scored = [];
  rows.forEach((r, i) => {
    const title = lc(r.title);
    const rest = lc(widgetWords({ ...r, title: "" }));
    let score = 0;
    for (const w of words) {
      if (title.includes(w)) score += 2;
      else if (rest.includes(w)) score += 1;
    }
    if (score > 0) scored.push({ r, i, score });
  });
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).map((x) => x.r);
}

/**
 * The providers a widget needs and whether you have them: { needs:
 * [{ type, label, have }], ready, missing } — missing is the first one you
 * don't have (the card's "Needs <it>" chip and "Connect, then add").
 */
export function providerStatus(widget, appProviders = {}) {
  const have = new Set(
    Object.values(appProviders || {})
      .map((p) => p && lc(p.type))
      .filter(Boolean),
  );
  const needs = [];
  for (const p of getUserConfigurableProviders(widget && widget.providers)) {
    if (!p || !p.type || p.required === false) continue;
    if (needs.some((n) => n.type === p.type)) continue;
    needs.push({
      type: p.type,
      label: providerLabel(p.type),
      have: have.has(lc(p.type)),
    });
  }
  const missing = needs.find((n) => !n.have) || null;
  return { needs, ready: !missing, missing };
}

/** A widget's settings as the Try step shows them, in order. */
export function settingFields(config) {
  return Object.entries(normalizeUserConfig(config && config.userConfig))
    .filter(
      ([, f]) =>
        f &&
        typeof f === "object" &&
        ["text", "number", "boolean", "select"].includes(f.type),
    )
    .map(([key, f]) => ({
      key,
      type: f.type,
      label: f.displayName || key,
      options: Array.isArray(f.options) ? f.options : [],
      defaultValue: f.defaultValue,
      required: !!f.required,
    }));
}

/** Its settings' starting values: the defaults, then what was given. */
export function startSettings(config, given = {}) {
  const out = {};
  for (const f of settingFields(config)) {
    if (f.defaultValue !== undefined) out[f.key] = f.defaultValue;
  }
  return { ...out, ...(given || {}) };
}

/**
 * The live box's title: the widget's name, then each picked choice of its
 * select settings ("Pull requests · waiting for review").
 */
export function liveTitle(name, config, settings = {}) {
  const parts = [name];
  for (const f of settingFields(config)) {
    if (f.type !== "select") continue;
    const v = settings[f.key];
    const o = f.options.find((x) => x && String(x.value) === String(v));
    if (o && o.displayName) parts.push(lc(o.displayName));
  }
  return parts.join(" · ");
}

const cellKey = (r, c) => `${r}.${c}`;

/** The grid a widget goes in: the page's main grid. */
export function targetGrid(pageWorkspace) {
  return mainGridOf(pageWorkspace && pageWorkspace.layout);
}

/**
 * "Where it goes": the grid's cells, read across then down, each
 * { cell, label, empty, picked } — a widget's name, or "empty"; the picked
 * one shows the new widget's name. Cells another spans over are left out.
 */
export function slotMap(pageWorkspace, picked, newName) {
  const grid = targetGrid(pageWorkspace);
  if (!grid || !grid.grid) return [];
  const g = grid.grid;
  const layout = (pageWorkspace && pageWorkspace.layout) || [];
  const out = [];
  for (let r = 1; r <= (g.rows || 0); r++) {
    for (let c = 1; c <= (g.cols || 0); c++) {
      const key = cellKey(r, c);
      const cell = g[key];
      if (cell && cell.hide) continue;
      const id = cell && cell.component;
      const item = id != null ? layout.find((i) => i && i.id === id) : null;
      const empty = !item;
      out.push({
        cell: key,
        empty,
        picked: key === picked,
        label:
          key === picked
            ? newName
            : item
              ? pickWidgetDisplayName(item, null) ||
                widgetTitle(item.component, item)
              : "empty",
      });
    }
  }
  return out;
}

/** The cell a widget goes in unless you pick one: the first empty. */
export function defaultCell(pageWorkspace, wanted = null) {
  const grid = targetGrid(pageWorkspace);
  if (!grid) return null;
  if (wanted) {
    const c = grid.grid[wanted];
    if (!c || (!c.component && !c.hide)) return wanted;
  }
  return firstFreeCell(grid.grid);
}

/**
 * The sizes a widget can take from its cell: every block of empty cells
 * that starts there, up to 3 × 3 ("1 column, 1 row", "2 columns, 1 row" …).
 * Without a cell (the grid is full: it goes on a new row) only 1 × 1.
 */
export function sizeOptions(pageWorkspace, cell) {
  const one = [{ value: "1x1", cols: 1, rows: 1, label: "1 column, 1 row" }];
  const grid = targetGrid(pageWorkspace);
  if (!grid || !cell) return one;
  const g = grid.grid;
  const [r0, c0] = String(cell).split(".").map(Number);
  const free = (r, c) => {
    if (r > (g.rows || 0) || c > (g.cols || 0)) return false;
    const x = g[cellKey(r, c)];
    return !x || (!x.component && !x.hide);
  };
  const out = [];
  for (let rows = 1; rows <= 3; rows++) {
    for (let cols = 1; cols <= 3; cols++) {
      let ok = true;
      for (let r = r0; r < r0 + rows && ok; r++) {
        for (let c = c0; c < c0 + cols && ok; c++) {
          if (!free(r, c)) ok = false;
        }
      }
      if (!ok) continue;
      out.push({
        value: `${cols}x${rows}`,
        cols,
        rows,
        label: `${cols} ${cols === 1 ? "column" : "columns"}, ${rows} ${
          rows === 1 ? "row" : "rows"
        }`,
      });
    }
  }
  return out.length ? out : one;
}

/**
 * Put a widget on a page (the Add of the Try step): in `cell` (else the
 * first empty one, else a new row), spanning cols × rows of empty cells,
 * with its settings. Returns { workspace, item } or null.
 *
 * @param {object} pageWorkspace  the page as a workspace ({ ...dashboard,
 *   layout })
 * @param {{ widgetKey, config, cell?, cols?, rows?, settings?,
 *   dashboardId? }} what
 */
export function placeWidget(pageWorkspace, what) {
  const {
    widgetKey,
    config,
    cell = null,
    cols = 1,
    rows = 1,
    settings = null,
    dashboardId = null,
  } = what || {};
  if (!pageWorkspace || !widgetKey || !config) return null;
  let ws = JSON.parse(JSON.stringify(pageWorkspace));
  let grid = targetGrid(ws);
  if (!grid) return null;
  let at = defaultCell(ws, cell);
  if (!at) {
    const model = new DashboardModel(ws);
    if (!model.addGridRow(grid.id, grid.grid.rows)) return null;
    ws = model.workspace();
    grid = targetGrid(ws);
    at = firstFreeCell(grid.grid);
    if (!at) return null;
  }
  const widgetItem = {
    ...config,
    component: widgetKey,
    key: widgetKey,
    packageId: config._sourcePackage || config.packageId || null,
  };
  const layout = addItemToItemLayout(
    ws.layout,
    grid.id,
    widgetItem,
    widgetItem.type === "workspace",
    dashboardId != null ? dashboardId : ws.id || null,
  );
  const item = layout[layout.length - 1];
  if (settings && Object.keys(settings).length) {
    item.userPrefs = { ...(item.userPrefs || {}), ...settings };
  }
  const g = layout.find((i) => i && i.id === grid.id);
  g.grid[at] = { ...(g.grid[at] || {}), component: item.id, hide: false };
  ws = { ...ws, layout };
  if (cols > 1 || rows > 1) {
    const [r0, c0] = at.split(".").map(Number);
    const cells = [];
    for (let r = r0; r < r0 + rows; r++) {
      for (let c = c0; c < c0 + cols; c++) cells.push(cellKey(r, c));
    }
    const model = new DashboardModel(ws);
    if (model.mergeGridCells(grid.id, cells, item.id)) ws = model.workspace();
  }
  const placed = ws.layout.find((i) => i && i.id === item.id) || item;
  return { workspace: ws, item: placed, cell: at };
}

/**
 * "Listen to <widget>?": another widget on the page that sends an event
 * this one can take, when there's exactly one way to wire them (one
 * handler, one event) — else no suggestion (picking a pair is the
 * widget's Events, not a guess). { source: { id, component, name },
 * event, handler } or null.
 */
export function listenSuggestion(pageWorkspace, config) {
  const handlers = Array.isArray(config && config.eventHandlers)
    ? config.eventHandlers.filter(Boolean)
    : [];
  if (handlers.length !== 1) return null;
  const sources = [];
  forEachWidget(pageWorkspace || {}, (li) => {
    if (li && li.component && Array.isArray(li.events) && li.events.length)
      sources.push(li);
  });
  if (sources.length !== 1 || sources[0].events.length !== 1) return null;
  const s = sources[0];
  return {
    source: {
      id: s.id,
      component: s.component,
      name: pickWidgetDisplayName(s, null) || widgetTitle(s.component, s),
    },
    event: s.events[0],
    handler: handlers[0],
  };
}

/** The page with the new widget listening (Listen). */
export function withListen(pageWorkspace, item, suggestion) {
  if (!suggestion || !item) return pageWorkspace;
  return applyWiringChanges(pageWorkspace, {
    adds: [
      {
        receiverItemId: item.id,
        handlerName: suggestion.handler,
        sourceComponent: suggestion.source.component,
        sourceItemId: suggestion.source.id,
        eventName: suggestion.event,
      },
    ],
  });
}

/**
 * The in-place picker's two choices for what's typed: the best installed
 * matches, then registry ones (not installed) — nothing typed, the first
 * suggestions. Each { key, title, registry, widget }.
 */
export function pickerChoices(rows, registry = [], query = "", ctx = {}) {
  const typed = searchWords(query).length > 0;
  const mine = typed
    ? matchWidgets(rows, query)
    : widgetsIn("suggested", rows, ctx);
  const have = new Set(rows.map((r) => lc(r.title)));
  const reg = typed
    ? registry
        .filter((w) => w && !have.has(lc(w.name)))
        .map((w) => ({
          key: w.key,
          title: w.name,
          registry: true,
          widget: w,
        }))
    : [];
  return [...mine.map((r) => ({ ...r, registry: false })), ...reg].slice(0, 2);
}

/** The gallery's search box, as the board words it. */
export const SEARCH_PLACEHOLDER = "Search, or describe what you want to see";

/**
 * A registry widget's key once its package is installed: the component
 * whose name is the widget's (in that package, when the config says).
 */
export function installedKeyFor(componentMap, registryWidget, scopedId = "") {
  const w = registryWidget || {};
  const comp = String(w.key || "")
    .split("/")
    .pop();
  const keys = Object.keys(componentMap || {}).filter(
    (k) => k.split(".").pop() === comp,
  );
  const inPkg = keys.find(
    (k) => scopedId && (componentMap[k] || {})._sourcePackage === scopedId,
  );
  return inPkg || keys[0] || null;
}
