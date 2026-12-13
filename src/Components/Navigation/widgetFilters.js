/**
 * widgetFilters — the widget filters of the dashboard Add panel
 * (WidgetSidebar) and Settings › Widgets (DASH-345, John's decision 50):
 * search, Show (Mine / Installed / Built in), Packages, Providers, Events
 * and Handlers, with "N of M widgets" and Clear. One function decides what
 * passes, so both lists narrow the same way. Pure.
 *
 * An entry is `{ key, widget }`: the widget's component key and its config
 * (`name`, `description`, `package`, `author`, `providers`, `events`,
 * `eventHandlers`).
 */
import { getUserConfigurableProviders } from "../../utils/providerUtils";
import { matchesSource } from "./widgetSource";

/** No filter set: every widget passes. */
export const NO_WIDGET_FILTERS = Object.freeze({
  query: "",
  source: "all",
  group: "all",
  provider: "all",
  events: "all",
  handlers: "all",
});

/** A widget's group for the Packages filter: package > author > "Other". */
export const widgetGroup = (widget) =>
  (widget && (widget.package || widget.author)) || "Other";

/** The Packages filter's choices: every group, A–Z. */
export function widgetGroups(entries = []) {
  return [...new Set(entries.map(({ widget }) => widgetGroup(widget)))].sort();
}

/**
 * The Providers filter's choices: every provider type a widget reads, A–Z.
 * Through getUserConfigurableProviders, so a null entry in a widget's
 * `providers` can't crash the list (a prod crash once unmounted the Add
 * panel), and the non-configurable `api` class is left out.
 */
export function widgetProviderTypes(entries = []) {
  const types = new Set();
  entries.forEach(({ widget }) =>
    getUserConfigurableProviders(widget?.providers).forEach((p) =>
      types.add(p.type),
    ),
  );
  return [...types].sort();
}

/** Is any filter set (a search counts)? */
export function hasActiveWidgetFilters(filters = NO_WIDGET_FILTERS) {
  const f = { ...NO_WIDGET_FILTERS, ...filters };
  return !!(
    f.query ||
    f.source !== "all" ||
    f.group !== "all" ||
    f.provider !== "all" ||
    f.events !== "all" ||
    f.handlers !== "all"
  );
}

/**
 * Does one widget pass the filters?
 * @param {{ key: string, widget: object }} entry
 * @param {object} filters   NO_WIDGET_FILTERS' shape (missing keys: "all")
 * @param {string} [username] the signed-in registry username (Mine)
 */
export function matchesWidgetFilters(entry, filters = {}, username = "") {
  const { key, widget = {} } = entry;
  const f = { ...NO_WIDGET_FILTERS, ...filters };
  // Search: its name, key or description.
  if (f.query) {
    const q = f.query.toLowerCase();
    const hit =
      ((widget && widget.name) || "").toLowerCase().includes(q) ||
      String(key || "")
        .toLowerCase()
        .includes(q) ||
      ((widget && widget.description) || "").toLowerCase().includes(q);
    if (!hit) return false;
  }
  // Show: Mine / Installed / Built in.
  if (!matchesSource({ key, widget }, f.source, username)) return false;
  // Packages.
  if (f.group !== "all" && widgetGroup(widget) !== f.group) return false;
  // Providers ("none": widgets that read none).
  if (f.provider !== "all") {
    const configurable = getUserConfigurableProviders(widget?.providers);
    if (f.provider === "none") {
      if (configurable.length > 0) return false;
    } else if (!configurable.some((p) => p.type === f.provider)) {
      return false;
    }
  }
  // Events.
  if (f.events !== "all") {
    const has = !!(widget && widget.events && widget.events.length > 0);
    if (f.events === "yes" && !has) return false;
    if (f.events === "no" && has) return false;
  }
  // Handlers.
  if (f.handlers !== "all") {
    const has = !!(
      widget &&
      widget.eventHandlers &&
      widget.eventHandlers.length > 0
    );
    if (f.handlers === "yes" && !has) return false;
    if (f.handlers === "no" && has) return false;
  }
  return true;
}

/** The entries that pass, in their order. */
export function filterWidgets(entries = [], filters = {}, username = "") {
  return entries.filter((e) => matchesWidgetFilters(e, filters, username));
}

/** "3 of 12 widgets" while filtering, else "12 widgets". */
export function widgetCountText(shown, total, active) {
  return active ? `${shown} of ${total} widgets` : `${total} widgets`;
}
