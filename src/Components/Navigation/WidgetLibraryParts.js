import React, { useState } from "react";
import { useDrag } from "react-dnd";
import {
  Button3,
  FontAwesomeIcon,
  ListRow,
  SectionLabel,
  SelectInput,
  useDashTokens,
} from "@trops/dash-react";
import { SIDEBAR_WIDGET_TYPE } from "../../utils/dragTypes";
import { getUserConfigurableProviders } from "../../utils/providerUtils";
import { bareComponentName } from "../../utils/scopedComponentId";
import { connectionName } from "../../utils/widgetConnections";
import { widgetPackageLabel } from "../../utils/widgetIdentity";

/**
 * WidgetLibraryParts — the widget library's rows, groups and filters (the
 * layout editor's Add tab, DASH-331: the Layout editor board's list rows,
 * "Show N more" and the Show / Packages / Providers / Events / Handlers
 * selects, all dash-react parts). WidgetSidebar composes them.
 */

// ComponentConfigModel's fallback `name` for a config that sets none — it
// isn't the widget's name, so it never titles a row.
const DEFAULT_CONFIG_NAME = "My Workspace";

// "ComposedWidget3" → "Composed Widget 3", "MCPServer" → "MCP Server".
const splitWords = (s) =>
  String(s)
    .replace(/([a-z])([A-Z0-9])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([0-9])([A-Za-z])/g, "$1 $2");

/**
 * The title for a widget row: its displayName, else its own name (unless
 * that's the model default), else its component name as words.
 */
export function widgetTitle(widgetKey, widget = {}) {
  if (widget && widget.displayName) return widget.displayName;
  if (widget && widget.name && widget.name !== DEFAULT_CONFIG_NAME)
    return widget.name;
  const bare = bareComponentName(widgetKey);
  return bare ? splitWords(bare) : widgetKey || "Widget";
}

/**
 * A widget's second line: its package (@scope/package), then the providers
 * it needs and its events / handlers, so the board's one-line row
 * (DASH-331) still says what the old badges said.
 */
export function widgetRowMeta(widgetKey, widget = {}) {
  const providerTypes = getUserConfigurableProviders(widget?.providers).map(
    (p) => p.type,
  );
  const eventCount = ((widget && widget.events) || []).length;
  const handlerCount = ((widget && widget.eventHandlers) || []).length;
  const events = [
    eventCount > 0 ? `${eventCount} event${eventCount > 1 ? "s" : ""}` : "",
    handlerCount > 0
      ? `${handlerCount} handler${handlerCount > 1 ? "s" : ""}`
      : "",
  ]
    .filter(Boolean)
    .join(", ");
  return [widgetPackageLabel(widgetKey), providerTypes.join(", "), events]
    .filter(Boolean)
    .join(" · ");
}

/**
 * A widget in the Add tab: a box with a grip, so it reads as something to
 * pick up (John, 2026-12-22), around its name and package. Drag it onto the dashboard, or —
 * with an empty cell picked — click it to place it there (phase 1d).
 */
export const DraggableWidgetItem = ({ widgetKey, widget, onPick = null }) => {
  const [{ isDragging }, drag] = useDrag(
    () => ({
      type: SIDEBAR_WIDGET_TYPE,
      item: { widgetKey, widget },
      collect: (monitor) => ({ isDragging: monitor.isDragging() }),
    }),
    [widgetKey],
  );
  const t = useDashTokens();
  return (
    <div
      ref={drag}
      className={`cursor-grab select-none rounded-lg border ${t.surface} ${t.hairline} ${isDragging ? "opacity-30" : ""}`}
      data-widget-key={widgetKey}
    >
      <ListRow
        title={widgetTitle(widgetKey, widget)}
        meta={widgetRowMeta(widgetKey, widget) || null}
        onClick={onPick ? () => onPick(widgetKey) : null}
        control={
          <span className={`pr-3 text-xs ${t.faint}`} aria-hidden="true">
            <FontAwesomeIcon icon="grip-vertical" />
          </span>
        }
      />
    </div>
  );
};

// A group shows this many widgets, then "Show N more" (DASH-331, SM-E7).
export const GROUP_PREVIEW = 3;

/** A group in the Add tab: its label, its first widgets, Show N more. */
export const WidgetGroup = ({
  label,
  items,
  onPick,
  showAll = false,
  testId,
}) => {
  const [open, setOpen] = useState(false);
  const all = showAll || open;
  const shown = all ? items : items.slice(0, GROUP_PREVIEW);
  const more = items.length - shown.length;
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <SectionLabel>{label}</SectionLabel>
      {shown.map(({ key, widget }) => (
        <DraggableWidgetItem
          key={key}
          widgetKey={key}
          widget={widget}
          onPick={onPick}
        />
      ))}
      {more > 0 ? (
        <div>
          <Button3
            size="sm"
            title={`Show ${more} more`}
            onClick={() => setOpen(true)}
          />
        </div>
      ) : null}
    </div>
  );
};

const value = (v) => (v && v.target ? v.target.value : v);

/**
 * The library's filters: Show, then Packages / Providers and Events /
 * Handlers two by two (the shared widget filters, widgetFilters.js).
 *
 * @param {object} filters          NO_WIDGET_FILTERS's shape
 * @param {(name) => (value) => void} setFilter
 * @param {string[]} packages       the Packages choices
 * @param {string[]} providers      the Providers choices
 */
export const WidgetFilterSelects = ({
  filters,
  setFilter,
  packages = [],
  providers = [],
}) => (
  <div role="group" aria-label="Filters" className="flex flex-col gap-2">
    <SelectInput
      size="sm"
      ariaLabel="Show"
      value={filters.source}
      onChange={(v) => setFilter("source")(value(v))}
      options={[
        { value: "all", label: "All widgets" },
        { value: "mine", label: "Mine" },
        { value: "installed", label: "Installed" },
        { value: "builtin", label: "Built in" },
      ]}
    />
    <div className="grid grid-cols-2 gap-2">
      <SelectInput
        size="sm"
        ariaLabel="Packages"
        value={filters.group}
        onChange={(v) => setFilter("group")(value(v))}
        options={[
          { value: "all", label: "All Packages" },
          ...packages.map((a) => ({ value: a, label: a })),
        ]}
      />
      <SelectInput
        size="sm"
        ariaLabel="Connections"
        value={filters.provider}
        onChange={(v) => setFilter("provider")(value(v))}
        options={[
          { value: "all", label: "All Connections" },
          { value: "none", label: "No Connections" },
          ...providers.map((p) => ({ value: p, label: connectionName(p) })),
        ]}
      />
      <SelectInput
        size="sm"
        ariaLabel="Events"
        value={filters.events}
        onChange={(v) => setFilter("events")(value(v))}
        options={[
          { value: "all", label: "Events: Any" },
          { value: "yes", label: "Has Events" },
          { value: "no", label: "No Events" },
        ]}
      />
      <SelectInput
        size="sm"
        ariaLabel="Handlers"
        value={filters.handlers}
        onChange={(v) => setFilter("handlers")(value(v))}
        options={[
          { value: "all", label: "Handlers: Any" },
          { value: "yes", label: "Has Handlers" },
          { value: "no", label: "No Handlers" },
        ]}
      />
    </div>
  </div>
);
