/**
 * providerResolution.js
 *
 * Shared helpers for walking a workspace and figuring out which widgets
 * have required providers that are still unresolved after the 3-layer
 * resolution (widget → workspace → app-default → null). Used by:
 *
 *   - DashboardConfigModal to render the Providers tab
 *   - DashboardStage toolbar to show the unresolved-count badge
 *
 * Both places need the same answer, so keep the logic here to avoid drift
 * with the resolution inside `useMcpProvider` / `useWebSocketProvider`.
 */
import {
  pickWidgetDisplayName,
  pickWidgetRef,
  belongsToWorkspace,
  isUserWidget,
} from "./widgetIdentity";
import { canUseProvider, kindNeeded } from "./providerUtils";
import { providerList } from "./serviceAccounts";

/**
 * Whether a provider of this name exists. appProviders is a map keyed by
 * name or an array of { name }. Until the list has loaded (providersLoaded
 * not true) an empty list counts as unknown, so every name exists and
 * widgets don't flash a missing pill while providers load.
 */
export function providerExists(appProviders, name, providersLoaded) {
  const names = Array.isArray(appProviders)
    ? appProviders.map((p) => p?.name)
    : appProviders && typeof appProviders === "object"
      ? Object.keys(appProviders)
      : [];
  if (names.length === 0 && providersLoaded !== true) return true;
  return names.includes(name);
}

/**
 * The only connection of the user's that does what a widget needs: used
 * without asking (mcp-providers PRD, 2026-12-26). Tool connections only,
 * whose permissions ask first; a raw key is always the user's to give. One
 * of the user's own servers counts only when its service or tools say it's
 * the one: "own" alone doesn't.
 */
function onlyOneThatFits(need, providers) {
  if (kindNeeded(need) !== "mcp") return null;
  const fits = providers.filter((p) => canUseProvider(need, p));
  const known = (p) =>
    p.type === (need.service || need.type) ||
    ((need.tools || []).length > 0 && Array.isArray(p.toolNames));
  const [only, another] = fits;
  if (!only || another || only.providerClass !== "mcp") return null;
  return need.connector !== "own" || known(only) ? only.name : null;
}

/**
 * What a widget with no pick of its own uses (3–5 below).
 * @param {object} args  `dashboard`: the dashboard's connection for the
 *   service; `automatic: false`: never the only one that fits (5)
 */
export function sharedConnection({
  providerType,
  need = null,
  dashboard = null,
  automatic = true,
  appProviders,
  providersLoaded,
}) {
  // Listed more than once by the widget: each is the user's to set.
  if (need && need.ask) return null;
  const providers = providerList(appProviders);
  const fits = (p) =>
    need ? canUseProvider(need, p) : p.type === providerType;

  // 3. The dashboard's account for the type (Dashboard settings ›
  //    Connections, "Default for this dashboard", DASH-335).
  if (dashboard) {
    if (!providerExists(appProviders, dashboard, providersLoaded)) return null;
    const p = providers.find((x) => x.name === dashboard);
    if (!p || fits(p)) return dashboard;
  }

  // 4. App default — its own service's first (a named connection can be
  //    saved under another).
  const defaults = providers.filter(
    (p) => p.isDefaultForType === true && fits(p),
  );
  const byDefault =
    defaults.find((p) => p.type === (need?.service || providerType)) ||
    defaults[0];
  if (byDefault) return byDefault.name;

  // 5. The only one that will do.
  return need && automatic ? onlyOneThatFits(need, providers) : null;
}

/**
 * Resolve which provider name a given widget instance would bind to for
 * the given provider type. Mirrors the 3-layer chain in useMcpProvider
 * and useWebSocketProvider exactly:
 *
 *   1. widget-level override    (layoutItem.selectedProviders[type])
 *   2. workspace-level binding  (workspace.selectedProviders[id][type])
 *   3. the dashboard's account  (workspace.serviceAccounts[type], DASH-335)
 *   4. app default              (any provider of matching type flagged
 *                                `isDefaultForType` in appProviders)
 *   5. the only one that fits   (needs `need`)
 *   6. null                     (truly unresolved)
 *
 * `need` is what the widget declares, with what's known about it: 3 and 4
 * are passed over when they can't do it (the default Algolia connection
 * isn't the one it names).
 *
 * A binding to a provider that has since been deleted is unresolved too
 * (null, not the default): the runtime hooks bind to that name and fail.
 */
export function resolveProviderName({
  providerType,
  need = null,
  automatic = true,
  layoutItem,
  widgetId,
  workspace,
  appProviders,
  providersLoaded,
}) {
  // 1. Widget-level
  const widgetLevel = layoutItem?.selectedProviders?.[providerType];
  if (widgetLevel) {
    return providerExists(appProviders, widgetLevel, providersLoaded)
      ? widgetLevel
      : null;
  }

  // 2. Workspace-level
  const workspaceLevel =
    widgetId && workspace?.selectedProviders?.[widgetId]?.[providerType];
  if (workspaceLevel) {
    return providerExists(appProviders, workspaceLevel, providersLoaded)
      ? workspaceLevel
      : null;
  }

  // 3–5
  return sharedConnection({
    providerType,
    need,
    automatic,
    dashboard: workspace?.serviceAccounts?.[need?.service || providerType],
    appProviders,
    providersLoaded,
  });
}

/**
 * Walk every layout container in a workspace and yield each widget
 * instance with its concrete layout item. Handles the main layout,
 * per-page layouts, the sidebar, and nested LayoutGridContainers whose
 * children are stored on `items`/`layout`.
 *
 * Deduplicates by object identity AND by stable id so that shared
 * references across pages (or two structurally-distinct items that
 * carry the same uuidString / id, which is the wiring key) are
 * visited exactly once. Pipeline-style workspaces re-reference the
 * same widget objects across page layouts; without this dedupe the
 * Providers/Listeners tabs render one row per reference.
 */
export function forEachWidget(workspace, visit) {
  if (!workspace) return;

  const visitedObjects = new WeakSet();
  const visitedIds = new Set();

  // Canonical identity: `component|id-ish`. Including the component
  // prefix in every form aligns this with `canonicalItemKey` in
  // listenerResolution.js — they MUST agree or duplicates slip
  // between the visit loop and downstream dedupes. Prefer uuidString
  // (stable across sessions), then uuid, then numeric id.
  const stableId = (item) => {
    if (!item || !item.component) return null;
    if (item.uuidString) return `${item.component}|${item.uuidString}`;
    if (item.uuid) return `${item.component}|${item.uuid}`;
    if (item.id != null) return `${item.component}|${item.id}`;
    return null;
  };

  const walk = (items) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      // A "widget" is any layout item with a component name.
      // Containers can have both a component name AND nested items
      // (e.g. LayoutGridContainer), so still recurse.
      if (item.component) {
        const id = stableId(item);
        const alreadyByRef = visitedObjects.has(item);
        const alreadyById = id != null && visitedIds.has(id);
        if (!alreadyByRef && !alreadyById) {
          visitedObjects.add(item);
          if (id != null) visitedIds.add(id);
          visit(item);
        }
      }
      if (Array.isArray(item.items)) walk(item.items);
      if (Array.isArray(item.layout)) walk(item.layout);
    }
  };

  // Walk pages BEFORE workspace.layout. WorkspaceModel auto-migrates a
  // workspace with no persisted `pages` by aliasing pages[0].layout to
  // workspace.layout. After any per-page edit, pages[0].layout is
  // replaced with a new array (fresh) but workspace.layout is left
  // pointing at the original (stale) array. Walking layout first +
  // dedupe-by-stableId then visited the stale top-level item and
  // skipped the fresh page version, so the bulk-edit modal kept
  // reading pre-edit provider bindings. Walking pages first means the
  // fresh data wins; workspace.layout remains as a fallback for
  // widgets that only live there (e.g. AI-place writes that bypass
  // the page handler).
  if (Array.isArray(workspace.pages)) {
    for (const page of workspace.pages) walk(page?.layout);
  }
  walk(workspace.layout);
  walk(workspace.sidebarLayout);
}

/**
 * Compute the list of unresolved required providers across a workspace.
 *
 * @param {object} args
 * @param {object} args.workspace       The workspace (with layout/pages/sidebarLayout/selectedProviders).
 * @param {object|Array} args.appProviders
 *   Map keyed by provider name, or an array of provider objects. Each
 *   entry has at least `{ type, isDefaultForType }`.
 * @param {(componentName: string) => Array<{type, required?, providerClass?}>} args.getWidgetRequirements
 *   Returns the `providers: [...]` declaration from the component's
 *   `.dash.js` (via `ComponentManager.componentMap()[name].providers`).
 *
 * @returns {Array<{ widgetId, component, providerType, providerClass, layoutItem }>}
 *   One entry per (widget instance, required provider type) that lacks
 *   a binding.
 */
export function getUnresolvedProviders({
  workspace,
  appProviders,
  providersLoaded,
  getWidgetRequirements,
}) {
  if (!workspace || typeof getWidgetRequirements !== "function") return [];

  const unresolved = [];

  forEachWidget(workspace, (item) => {
    if (!isUserWidget(item)) return;
    if (!belongsToWorkspace(item, workspace)) return;
    const requirements = getWidgetRequirements(item.component) || [];
    if (!Array.isArray(requirements) || requirements.length === 0) return;

    const widgetId = item.uuidString || item.uuid || item.id || null;

    // Dedup requirements by provider type within a widget. AI-built
    // widget configs sometimes ship a `providers: [...]` array with
    // the same `type` listed twice (a Claude code-gen quirk), which
    // would otherwise produce duplicate rows in the Providers tab.
    const seenTypes = new Set();
    for (const req of requirements) {
      if (!req || !req.type) continue;
      if (seenTypes.has(req.type)) continue;
      seenTypes.add(req.type);
      if (req.required === false) continue; // optional, skip

      const name = resolveProviderName({
        providerType: req.type,
        need: req,
        layoutItem: item,
        widgetId,
        workspace,
        appProviders,
        providersLoaded,
      });
      if (!name) {
        unresolved.push({
          widgetId,
          component: item.component,
          providerType: req.type,
          providerClass: kindNeeded(req) || null,
          layoutItem: item,
        });
      }
    }
  });

  return unresolved;
}

/**
 * Group an unresolved-provider list (or any `{widget, providerType}` list)
 * by provider type, so the Providers tab can render one row per unique
 * type with N widgets beneath.
 */
export function groupByProviderType(unresolved) {
  const byType = new Map();
  for (const u of unresolved || []) {
    if (!u?.providerType) continue;
    if (!byType.has(u.providerType)) byType.set(u.providerType, []);
    byType.get(u.providerType).push(u);
  }
  return byType;
}

/**
 * Summarize every widget in the workspace that requires ANY provider,
 * regardless of whether it's already resolved. Drives the Providers tab's
 * "show per-widget overrides" expansion — the modal lists all widgets so
 * the user can change an explicit override even for types that are
 * already resolved via the app default.
 */
export function getAllProviderBindings({
  workspace,
  appProviders,
  providersLoaded,
  getWidgetRequirements,
}) {
  if (!workspace || typeof getWidgetRequirements !== "function") return [];

  const bindings = [];

  forEachWidget(workspace, (item) => {
    if (!isUserWidget(item)) return;
    if (!belongsToWorkspace(item, workspace)) return;
    const requirements = getWidgetRequirements(item.component) || [];
    if (!Array.isArray(requirements) || requirements.length === 0) return;

    const widgetId = item.uuidString || item.uuid || item.id || null;

    // Dedup requirements by provider type within a widget — AI-built
    // configs sometimes list the same `type` twice (a Claude code-gen
    // quirk) which would otherwise duplicate the per-widget row in
    // the Providers tab.
    const seenTypes = new Set();
    for (const req of requirements) {
      if (!req || !req.type) continue;
      if (seenTypes.has(req.type)) continue;
      seenTypes.add(req.type);
      const name = resolveProviderName({
        providerType: req.type,
        need: req,
        layoutItem: item,
        widgetId,
        workspace,
        appProviders,
        providersLoaded,
      });
      bindings.push({
        widgetId,
        component: item.component,
        // Friendly display name + canonical scoped id, derived once
        // here so every provider-tab consumer (Bulk pane, Per-widget
        // rows, override badges) shows the same label/subtitle as
        // the Listeners tab and the Widgets tab.
        label: pickWidgetDisplayName(item, null),
        widgetRef: pickWidgetRef(item),
        providerType: req.type,
        providerClass: req.providerClass || null,
        // Its service, where several of one are each kept by their own key.
        service: req.service || req.type,
        // What it calls and was built with (connectionFit.js).
        need: req,
        required: req.required !== false,
        resolvedProviderName: name,
        // The widget's own pick (layers 1–2), or null when it follows
        // the dashboard (Connections' "Dashboard default").
        ownProviderName:
          item.selectedProviders?.[req.type] ||
          (widgetId && workspace.selectedProviders?.[widgetId]?.[req.type]) ||
          null,
        layoutItem: item,
      });
    }
  });

  return bindings;
}
