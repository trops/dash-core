/**
 * swapConnections.js — where a widget goes in the swap list by the
 * connections (MCP, API) it uses (layout-builder-hybrid PRD, US-013 AC10):
 * the swapped widget's own first, then those the dashboard uses, then the
 * rest. Listeners are widgetSwap.js's. Pure.
 */
import { canUseProvider, getUserConfigurableProviders } from "./providerUtils";
import { forEachWidget, resolveProviderName } from "./providerResolution";
import { providerList } from "./serviceAccounts";

export const SAME = 1;
export const ON_DASHBOARD = 2;
export const OTHER = 3;

/** The service a need is for, however many of it a widget uses. */
export const serviceOf = (need) => need.service || need.type;

const needsOf = (declared) =>
  getUserConfigurableProviders(Array.isArray(declared) ? declared : []).filter(
    (n) => n && n.type,
  );

/** What a widget on the dashboard runs on: [{ service, name|null }]. */
function connectionsOf(item, { workspace, configOf, ...providers }) {
  const config = configOf(item);
  return needsOf(config && config.providers).map((need) => ({
    service: serviceOf(need),
    name: resolveProviderName({
      providerType: need.type,
      need,
      layoutItem: item,
      widgetId: item.uuidString || item.uuid || item.id || null,
      workspace,
      ...providers,
    }),
  }));
}

/**
 * @param {object} args  workspace, item (the one being swapped),
 *   configOf(item), appProviders, providersLoaded
 * @returns {{ same: object[], dashboard: object[] }}  `dashboard`: only
 *   connections that are set, on its other widgets
 */
export function swapConnections({ item, ...ctx }) {
  if (!item) return { same: [], dashboard: [] };
  const dashboard = new Map();
  forEachWidget(ctx.workspace, (it) => {
    if (it.component === item.component && it.id === item.id) return;
    for (const c of connectionsOf(it, ctx))
      if (c.name) dashboard.set(c.name, c);
  });
  return {
    same: connectionsOf(item, ctx),
    dashboard: [...dashboard.values()],
  };
}

/**
 * Where a widget that declares these connections goes.
 * @returns {{ group: 1|2|3, uses: string[], missing: string[] }}  services:
 *   all it uses, and the required ones none of the user's connections will do
 */
export function connectionFit(declared, { same, dashboard }, appProviders) {
  const all = providerList(appProviders);
  const needs = needsOf(declared);
  const runsOn = (list) =>
    needs.some((need) =>
      list.some((c) => {
        const p = c.name && all.find((x) => x.name === c.name);
        return p ? canUseProvider(need, p) : serviceOf(need) === c.service;
      }),
    );
  const services = (list) => [...new Set(list.map(serviceOf))];
  return {
    group: runsOn(same) ? SAME : runsOn(dashboard) ? ON_DASHBOARD : OTHER,
    uses: services(needs),
    missing: services(
      needs.filter(
        (need) =>
          need.required !== false && !all.some((p) => canUseProvider(need, p)),
      ),
    ),
  };
}
