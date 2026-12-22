import React, { useContext, useEffect, useMemo, useState } from "react";
import {
  Button,
  Button2,
  FontAwesomeIcon,
  InputText,
  Tag3,
  ThemeContext,
  useDashTokens,
} from "@trops/dash-react";
import { AppContext } from "../../../Context/App/AppContext";
import { ComponentManager } from "../../../ComponentManager";
import { useWidgetRegistryVersion } from "../../../hooks/useWidgetRegistryVersion";
import { useRegistrySearch } from "../../../hooks/useRegistrySearch";
import { BOT_WIDGET_CONFIGS } from "../../../Widgets/Bots";
import { addableWidgets, keysOnDashboard, pickerChoices } from "./addFlows";
import { openAddWidget, useOpenPicker } from "./addFlowStore";

const DASH_IDS = new Set(BOT_WIDGET_CONFIGS.map((c) => c.id));

/**
 * The picker in an empty cell (DASH-315, the AddInPlace board): "What
 * should go here?", what you type, the two best matches — your widgets,
 * then the Registry's — each with Try (the Try with your data step, for
 * this cell), More choices… as the last row, with an arrow (the gallery,
 * with what you typed), and Cancel.
 */
const CellPicker = ({ dashboard, workspaceId, cell, onCancel }) => {
  const t = useDashTokens();
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const app = useContext(AppContext) || {};
  const [query, setQuery] = useState("");
  const version = useWidgetRegistryVersion();
  const registry = useRegistrySearch();
  const { setSearchQuery } = registry;
  useEffect(() => {
    setSearchQuery(query);
  }, [query, setSearchQuery]);
  const rows = useMemo(
    () => addableWidgets(ComponentManager.map(), DASH_IDS),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version],
  );
  const choices = pickerChoices(rows, registry.flatWidgets || [], query, {
    onDashboard: keysOnDashboard(dashboard),
    appProviders: app.providers || {},
  });
  const tryIt = (c) =>
    openAddWidget(
      c.registry
        ? { workspaceId, open: "install", registry: c.widget, cell }
        : { workspaceId, open: "configure", widgetKey: c.key, cell },
    );
  const id = `add-here-${cell.gridItemId}-${cell.cellNumber}`;
  return (
    <div
      className={`w-full h-full box-border flex flex-col gap-2 p-3.5 rounded-xl border-2 ${
        currentTheme["border-primary-medium"] || ""
      } ${t.accentSoft}`}
      aria-label="Add to this slot"
      data-testid="add-in-place"
    >
      <label htmlFor={id} className={`text-xs ${t.muted}`}>
        What should go here?
      </label>
      <InputText
        id={id}
        value={query}
        onChange={(v) => setQuery(v && v.target ? v.target.value : v)}
        ariaLabel="What should go here?"
        placeholder="Search, or describe what you want to see"
      />
      {choices.map((c, i) => (
        <div
          key={c.key}
          className={`flex flex-row items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm ${t.well}`}
          data-testid="add-in-place-choice"
        >
          <span
            className={`flex flex-row items-center gap-1.5 min-w-0 ${t.text}`}
          >
            <span className="truncate">{c.title}</span>
            {c.registry ? <Tag3 text="Registry" /> : null}
          </span>
          {i === 0 ? (
            <Button size="sm" title="Try" onClick={() => tryIt(c)} />
          ) : (
            <Button2 size="sm" title="Try" onClick={() => tryIt(c)} />
          )}
        </div>
      ))}
      <button
        type="button"
        className={`flex flex-row items-center justify-between gap-2 rounded-lg px-2 py-2.5 text-sm text-left cursor-pointer opacity-90 hover:opacity-100 ${t.well} ${t.text}`}
        data-testid="add-in-place-more"
        onClick={() =>
          openAddWidget({ workspaceId, open: "gallery", query, cell })
        }
      >
        <span className="truncate">More choices…</span>
        <FontAwesomeIcon
          icon="chevron-right"
          className={`h-3 w-3 mr-2 ${t.muted}`}
          aria-hidden="true"
        />
      </button>
      <div className="mt-auto flex flex-row items-center justify-end gap-2">
        <Button2 size="sm" title="Cancel" onClick={onCancel} />
      </div>
    </div>
  );
};

/**
 * An empty cell while the dashboard is viewed (DASH-315, the AddInPlace
 * board): "+ Add something here"; a click opens the picker in the cell
 * (one at a time).
 *
 * @param {object} cell  { gridItemId, cellNumber, scope }
 * @param {{ workspaceId, dashboard }} ctx  AddInPlaceContext's value
 */
export const AddInPlaceTile = ({ cell, ctx }) => {
  const t = useDashTokens();
  const [open, setOpen] = useOpenPicker();
  const key = `${ctx.workspaceId}:${cell.gridItemId}:${cell.cellNumber}`;
  if (open === key) {
    return (
      <CellPicker
        dashboard={ctx.dashboard}
        workspaceId={ctx.workspaceId}
        cell={cell}
        onCancel={() => setOpen(null)}
      />
    );
  }
  return (
    <button
      type="button"
      className={`w-full h-full flex items-center justify-center rounded-xl border-2 border-dashed text-sm cursor-pointer ${t.hairline} ${t.faint}`}
      data-testid="preview-empty-cell"
      data-cell-number={cell.cellNumber}
      onClick={() => setOpen(key)}
    >
      + Add something here
    </button>
  );
};

export default AddInPlaceTile;
