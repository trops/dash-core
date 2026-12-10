import React, { useContext, useMemo, useState } from "react";
import { useDrag } from "react-dnd";
import {
  Button2,
  Button3,
  SearchInput,
  StatusBadge,
  ThemeContext,
  useStatusTokens,
} from "@trops/dash-react";
import { ComponentManager } from "../../ComponentManager";
import { SIDEBAR_WIDGET_TYPE } from "../../utils/dragTypes";
import { BOT_WIDGET_CONFIGS } from "../../Widgets/Bots";
import { sidebarWidgets, widgetTitle } from "../Navigation/WidgetSidebar";
import { useWidgetRegistryVersion } from "../../hooks/useWidgetRegistryVersion";
import { forEachWidget } from "../../utils/providerResolution";

// The Dash widgets in the board's order (DASH-314), then the rest.
const DASH_ORDER = [
  "dash.bots.JobRun",
  "dash.bots.TalkToBot",
  "dash.bots.BotActivity",
  "dash.bots.StartJob",
  "dash.bots.Team",
  "dash.bots.BotResults",
];
const INSTALLED_SHOWN = 3;
const DASH_IDS = new Set(BOT_WIDGET_CONFIGS.map((c) => c.id));

/** The component keys already on the dashboard (any page, the sidebar). */
export function widgetsOnDashboard(dashboard) {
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
 * The rail's two lists: Dash widgets (built in, the board's order) and
 * Installed (everything else you have), each { key, title }, matching
 * `query` by name.
 */
export function addWidgetLists(map, query = "") {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  const rows = sidebarWidgets(map).map(({ key, widget }) => ({
    key,
    title: widgetTitle(key, widget),
    widget,
  }));
  const hit = (r) => !q || r.title.toLowerCase().includes(q);
  const rank = (k) => {
    const i = DASH_ORDER.indexOf(k);
    return i === -1 ? DASH_ORDER.length : i;
  };
  return {
    dash: rows
      .filter((r) => DASH_IDS.has(r.key) && hit(r))
      .sort((a, b) => rank(a.key) - rank(b.key)),
    installed: rows
      .filter((r) => !DASH_IDS.has(r.key) && hit(r))
      .sort((a, b) => a.title.localeCompare(b.title)),
  };
}

const PickRow = ({ row, added, onAdd, tokens }) => {
  const [{ isDragging }, drag] = useDrag(
    () => ({
      type: SIDEBAR_WIDGET_TYPE,
      item: { widgetKey: row.key, widget: row.widget },
      collect: (monitor) => ({ isDragging: monitor.isDragging() }),
    }),
    [row.key],
  );
  return (
    <div
      ref={drag}
      data-testid="add-widget-row"
      className={`flex flex-row items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-sm cursor-grab select-none ${tokens.hairline} ${tokens.surface} ${isDragging ? "opacity-30" : ""}`}
    >
      <strong className={`min-w-0 truncate ${tokens.strong}`}>
        {row.title}
      </strong>
      {added ? (
        <StatusBadge dot={false} size="sm" state="info" label="Added" />
      ) : (
        <Button2
          title="Add"
          size="sm"
          ariaLabel={`Add ${row.title}`}
          onClick={() => onAdd(row.key)}
        />
      )}
    </div>
  );
};

/**
 * AddWidgetRail — edit mode's right rail (DASH-314, the EditMode board):
 * what needs you (Inbox · N need you, View), then Add a widget — a search,
 * the Dash widgets and what you've installed, each with Add (or Added when
 * it's on the dashboard already; drag one onto the dashboard to place it
 * yourself) — and All widgets (Settings › Widgets).
 *
 * Add places the widget in the empty cell you picked, else the first free
 * cell (a new row when the grid is full). With an empty cell picked, Build
 * with AI is there too (a conversation with the dashboard's lead).
 */
export const AddWidgetRail = ({
  dashboard,
  onAdd,
  inboxCount = 0,
  onViewInbox = null,
  onOpenAllWidgets = null,
  cellLabel = null,
  onBuildWithAi = null,
  footer = null,
}) => {
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const tokens = {
    muted: `${currentTheme["text-neutral-medium"] || ""} dr-role-muted`,
    strong: `${currentTheme["text-neutral-light"] || ""} dr-role-text`,
    hairline: `${currentTheme["border-neutral-dark"] || ""} dr-role-hairline`,
    surface: `${currentTheme["bg-neutral-very-dark"] || ""} dr-role-surface`,
  };
  const status = useStatusTokens();
  const [query, setQuery] = useState("");
  // A long Installed list shows its first few (Show N more), as the long
  // lists elsewhere do.
  const [allInstalled, setAllInstalled] = useState(false);
  const version = useWidgetRegistryVersion();
  const lists = useMemo(
    () => addWidgetLists(ComponentManager.map(), query),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, version],
  );
  const added = useMemo(() => widgetsOnDashboard(dashboard), [dashboard]);
  const group = (label) => (
    <span
      className={`text-xs font-semibold uppercase tracking-wider pt-1.5 ${tokens.muted}`}
    >
      {label}
    </span>
  );
  return (
    <div className="flex flex-col gap-2.5 p-4 flex-1 min-h-0 overflow-y-auto">
      {onViewInbox ? (
        <div
          className={`flex flex-row items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
            inboxCount > 0
              ? `${status.warning.bg || ""} ${status.warning.border || ""}`
              : tokens.hairline
          }`}
        >
          <span className={tokens.strong}>
            {inboxCount > 0
              ? `Inbox · ${inboxCount} need${inboxCount === 1 ? "s" : ""} you`
              : "Inbox · nothing needs you"}
          </span>
          <Button2 title="View" size="sm" onClick={onViewInbox} />
        </div>
      ) : null}
      <h2 className="dr-heading text-base font-semibold">Add a widget</h2>
      <SearchInput
        value={query}
        onChange={(v) => setQuery(v && v.target ? v.target.value : v)}
        placeholder="Search widgets"
        ariaLabel="Search widgets"
        inputClassName="py-1.5"
      />
      {cellLabel ? (
        <div className="flex flex-col gap-1.5" data-testid="empty-cell">
          <span className={`text-xs ${tokens.muted}`}>
            {`Adds to ${cellLabel.toLowerCase()}.`}
          </span>
          {onBuildWithAi ? (
            <div>
              <Button3
                title="Build with AI"
                size="sm"
                onClick={onBuildWithAi}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      {lists.dash.length ? group("Dash widgets") : null}
      {lists.dash.map((r) => (
        <PickRow
          key={r.key}
          row={r}
          added={added.has(r.key)}
          onAdd={onAdd}
          tokens={tokens}
        />
      ))}
      {lists.installed.length ? group("Installed") : null}
      {(allInstalled || query
        ? lists.installed
        : lists.installed.slice(0, INSTALLED_SHOWN)
      ).map((r) => (
        <PickRow
          key={r.key}
          row={r}
          added={added.has(r.key)}
          onAdd={onAdd}
          tokens={tokens}
        />
      ))}
      {!allInstalled && !query && lists.installed.length > INSTALLED_SHOWN ? (
        <div>
          <Button3
            title={`Show ${lists.installed.length - INSTALLED_SHOWN} more`}
            size="sm"
            onClick={() => setAllInstalled(true)}
          />
        </div>
      ) : null}
      {!lists.dash.length && !lists.installed.length ? (
        <span className={`text-sm ${tokens.muted}`}>
          No widget by that name.
        </span>
      ) : null}
      {onOpenAllWidgets ? (
        <div>
          <Button3 title="All widgets" size="sm" onClick={onOpenAllWidgets} />
        </div>
      ) : null}
      {footer}
    </div>
  );
};

export default AddWidgetRail;
