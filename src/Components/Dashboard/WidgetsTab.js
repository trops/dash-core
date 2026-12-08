import React, { useState, useMemo, useEffect } from "react";
import {
  Button,
  Button3,
  Caption,
  Card,
  ListRow,
  PanelHeader,
  StatusBadge,
  useDashTokens,
} from "@trops/dash-react";
import { forEachWidget } from "../../utils/providerResolution";
import {
  pickWidgetDisplayName,
  pickWidgetRef,
  widgetPackageLabel,
  belongsToWorkspace,
  isUserWidget,
} from "../../utils/widgetIdentity";
import { PanelEditForm } from "../../Context/Modal/Panel/PanelEditForm";
import { numberDuplicateLabels } from "../../utils/numberDuplicateLabels";
import { useConfigTokens } from "./ConfigListRow";

const ALL_WIDGETS_ID = "__ALL__";
const fieldsText = (n) =>
  n === 0 ? "No configurable fields" : `${n} field${n === 1 ? "" : "s"}`;

/**
 * Build the scoped registry identifier for a widget. Surfaces the
 * `scope.packageName.component` triple in the settings UI so users
 * can verify what a widget's registry identity is — useful when
 * diagnosing dashboard-install warnings ("why didn't this widget
 * install?" → scoped id in the warning vs scoped id shown here).
 * Returns just the component name when scope/package metadata is
 * unavailable (e.g. bare built-ins).
 */
function buildScopedId(widget) {
  if (!widget?.component) return null;
  const scope = widget.scope ? String(widget.scope).replace(/^@/, "") : null;
  const pkg = widget.packageName
    ? scope
      ? String(widget.packageName).replace(new RegExp(`^@?${scope}/`), "")
      : String(widget.packageName).replace(/^@/, "")
    : null;
  if (scope && pkg) return `${scope}.${pkg}.${widget.component}`;
  if (pkg) return `${pkg}.${widget.component}`;
  return widget.component;
}

/**
 * WidgetsTab — Dashboard settings › Widgets (DASH-289: one bordered box,
 * the widgets on the left by where they are, the picked one pinned on the
 * right). Left column lists
 * every widget on the workspace, right pane renders that widget's
 * userConfig form (reuses PanelEditForm so the editor UI is identical
 * to the per-widget gear settings). A pinned "All Widgets" row at the
 * top surfaces fields shared across 2+ widgets and lets the user apply
 * one value to every matching widget at once.
 *
 * Edits are staged by the parent modal via `stagePrefField` and
 * `stagePrefFieldForAll`; this component reads the staged overlay to
 * show live values. The parent flushes on Save.
 *
 * @param {object} workspace              Current workspace.
 * @param {(componentName) => object | null} getWidgetConfig
 *                                        ComponentManager entry for the widget.
 * @param {object} stagedPrefs            { [widgetId]: { [fieldKey]: value } } — live staged overlay.
 * @param {(widgetId, key, value) => void} stagePrefField
 * @param {(widgets: Array<{id}>, key, value) => void} stagePrefFieldForAll
 */
export const WidgetsTab = ({
  workspace,
  getWidgetConfig,
  stagedPrefs,
  stagePrefField,
  stagePrefFieldForAll,
  // In the editor (consolidation Phase 3P): one widget shows a summary and
  // "Edit in panel" instead of its own settings form.
  onEditInPanel = null,
}) => {
  const t = useDashTokens();
  const { muted } = useConfigTokens();
  // Flatten every widget on the workspace, preserving which layout
  // section each came from (Main / Page N / Sidebar) so the left
  // column can group them cleanly. forEachWidget already dedupes.
  const widgets = useMemo(() => {
    if (!workspace) return [];
    const seen = new Set();
    const result = [];
    const pushFromSection = (section) => (item) => {
      // Skip framework chrome (LayoutGridContainer / Container) —
      // the WidgetsTab is for user-configurable widgets only.
      if (!isUserWidget(item)) return;
      // Cross-dashboard isolation: skip items whose dashboardId
      // stamp doesn't match this workspace. Closes the same leak
      // the Listeners tab already filters against.
      if (!belongsToWorkspace(item, workspace)) return;
      const id = item.uuidString || item.uuid || item.id;
      if (!id || seen.has(id)) return;
      seen.add(id);
      const cfg = getWidgetConfig ? getWidgetConfig(item.component) || {} : {};
      result.push({
        id,
        component: item.component,
        displayName: pickWidgetDisplayName(item, cfg),
        widgetRef: pickWidgetRef(item),
        section,
        userConfig: cfg.userConfig || {},
        userPrefs: item.userPrefs || {},
        // For the summary and the hand-off to the panel.
        uuid: item.uuid || item.uuidString || null,
        itemId: item.id,
        selectedProviders: item.selectedProviders || {},
        listenerCount: Object.values(item.listeners || {}).reduce(
          (n, list) => n + (Array.isArray(list) ? list.length : 0),
          0,
        ),
        scope: cfg.scope || item.scope || null,
        packageName: cfg.packageName || cfg.name || item.packageName || null,
      });
    };
    const walkWithSection = (items, section) => {
      if (!Array.isArray(items)) return;
      forEachWidget({ layout: items }, pushFromSection(section));
    };
    walkWithSection(workspace.layout, "Main");
    if (Array.isArray(workspace.pages)) {
      workspace.pages.forEach((page, idx) => {
        walkWithSection(page?.layout, page?.name || `Page ${idx + 1}`);
      });
    }
    walkWithSection(workspace.sidebarLayout, "Sidebar");
    // Two of a kind: "Notepad 1" / "Notepad 2", not internal ids.
    return numberDuplicateLabels(result, "displayName");
  }, [workspace, getWidgetConfig]);

  // Fields declared by ≥ 2 widgets with matching type. Secrets are
  // excluded from bulk edit — credentials shouldn't be spread across
  // widgets from a single input.
  const sharedFields = useMemo(() => {
    const byKey = new Map();
    for (const w of widgets) {
      for (const [key, schema] of Object.entries(w.userConfig)) {
        if (!schema || schema.type === "secret") continue;
        const bucketKey = `${key}::${schema.type}`;
        const bucket = byKey.get(bucketKey) || { key, schema, widgets: [] };
        bucket.widgets.push(w);
        byKey.set(bucketKey, bucket);
      }
    }
    return [...byKey.values()].filter((b) => b.widgets.length >= 2);
  }, [widgets]);

  const [selectedId, setSelectedId] = useState(null);
  useEffect(() => {
    // Prefer "All Widgets" when shared fields exist (the bulk-edit use
    // case that motivated this feature). Otherwise select the first
    // widget.
    if (sharedFields.length > 0) setSelectedId(ALL_WIDGETS_ID);
    else if (widgets.length > 0) setSelectedId(widgets[0].id);
    else setSelectedId(null);
  }, [sharedFields.length, widgets.length]);

  const groupedWidgets = useMemo(() => {
    const groups = new Map();
    for (const w of widgets) {
      if (!groups.has(w.section)) groups.set(w.section, []);
      groups.get(w.section).push(w);
    }
    return [...groups.entries()];
  }, [widgets]);

  const isAllMode = selectedId === ALL_WIDGETS_ID;
  const selectedWidget =
    !isAllMode && selectedId ? widgets.find((w) => w.id === selectedId) : null;

  function effectivePrefs(widget) {
    return { ...widget.userPrefs, ...(stagedPrefs?.[widget.id] || {}) };
  }

  const row = `rounded-none pl-3.5 pr-3.5 py-0.5 border-b ${t.hairline}`;
  if (widgets.length === 0) {
    return (
      <span className={`text-sm ${muted}`} data-testid="widgets-empty">
        This dashboard has no widgets yet.
      </span>
    );
  }

  return (
    <Card
      variant="outline"
      padding="p-0"
      className="overflow-clip"
      testId="widgets-page"
    >
      <div className="grid grid-cols-5 items-start">
        {/* The widgets, by where they are; the detail stays pinned beside
            them while the page scrolls. */}
        <div
          className={`col-span-2 flex flex-col min-w-0 border-r ${t.hairline}`}
        >
          {sharedFields.length > 0 && (
            <ListRow
              className={row}
              icon="layer-group"
              title="All widgets"
              selected={isAllMode}
              onClick={() => setSelectedId(ALL_WIDGETS_ID)}
              control={<Caption>{sharedFields.length}</Caption>}
            />
          )}
          {groupedWidgets.map(([section, sectionWidgets]) => (
            <div key={section} className="flex flex-col">
              <PanelHeader title={section} className="py-3" />
              {sectionWidgets.map((w) => {
                const stagedForWidget = stagedPrefs?.[w.id]
                  ? Object.keys(stagedPrefs[w.id]).length
                  : 0;
                return (
                  <ListRow
                    key={w.id}
                    testId={`widget-row-${w.id}`}
                    className={row}
                    title={w.displayName}
                    meta={
                      <Caption>
                        {[
                          widgetPackageLabel(w.widgetRef),
                          fieldsText(Object.keys(w.userConfig).length),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Caption>
                    }
                    selected={selectedId === w.id}
                    onClick={() => setSelectedId(w.id)}
                    control={
                      stagedForWidget > 0 ? (
                        <span
                          className="flex items-center"
                          title="Unsaved changes"
                        >
                          <StatusBadge compact state="warning" />
                        </span>
                      ) : null
                    }
                  />
                );
              })}
            </div>
          ))}
        </div>

        <div
          className={`col-span-3 sticky top-0 min-w-0 -ml-px border-l p-4 ${t.hairline}`}
          data-testid="widgets-detail"
        >
          {!selectedId && (
            <div className={`text-sm ${muted}`}>Pick a widget.</div>
          )}
          {isAllMode && (
            <BulkEditPane
              sharedFields={sharedFields}
              stagedPrefs={stagedPrefs}
              onApplyAll={stagePrefFieldForAll}
            />
          )}
          {selectedWidget && (
            <SingleWidgetPane
              widget={selectedWidget}
              effectivePrefs={effectivePrefs(selectedWidget)}
              onFieldChange={(key, value) =>
                stagePrefField(selectedWidget.id, key, value)
              }
              onEditInPanel={onEditInPanel}
            />
          )}
        </div>
      </div>
    </Card>
  );
};

/**
 * One widget, in the editor (consolidation Phase 3P): what's set on it and
 * "Edit in panel" — its settings, connections and listeners are edited in
 * the edit panel, so nothing else edits one widget.
 */
function WidgetSummary({ widget, prefs, onEditInPanel }) {
  const { muted, strong } = useConfigTokens();
  const settings = Object.entries(prefs || {})
    .filter(([, v]) => v !== "" && v != null && typeof v !== "object")
    .slice(0, 4)
    .map(([k, v]) => {
      const label = (widget.userConfig[k] || {}).displayName || k;
      const text = String(v);
      return `${label}: ${text.length > 24 ? `${text.slice(0, 23)}…` : text}`;
    });
  const connections = Object.entries(widget.selectedProviders || {}).map(
    ([type, name]) => `${type} · ${name}`,
  );
  const rows = [
    ["Settings", settings.length ? settings.join(" · ") : "Nothing set"],
    ["Connections", connections.length ? connections.join(" · ") : "None"],
    [
      "Listens for",
      widget.listenerCount
        ? `${widget.listenerCount} ${widget.listenerCount === 1 ? "event" : "events"}`
        : "Nothing yet",
    ],
  ];
  return (
    <div className="flex flex-col gap-4" data-testid="widget-summary">
      <div className="flex flex-col gap-0.5">
        <div className={`font-semibold ${strong}`}>{widget.displayName}</div>
        <div className={`text-sm ${muted}`}>{widget.section}</div>
      </div>
      <div
        className="grid gap-x-4 gap-y-1 text-sm"
        style={{ gridTemplateColumns: "7rem minmax(0, 1fr)" }}
      >
        {rows.map(([k, v]) => (
          <React.Fragment key={k}>
            <span className={muted}>{k}</span>
            <span className={strong}>{v}</span>
          </React.Fragment>
        ))}
      </div>
      <div className="flex flex-col gap-1 items-start">
        <Button
          title="Edit in panel"
          size="sm"
          onClick={() =>
            onEditInPanel({
              uuid: widget.uuid,
              component: widget.component,
              itemId: widget.itemId,
            })
          }
        />
        <span className={`text-sm ${muted}`}>
          Closes this and selects {widget.displayName} on the dashboard, where
          all of its settings are. Anything you changed here stays as an unsaved
          dashboard change.
        </span>
      </div>
    </div>
  );
}

function SingleWidgetPane({
  widget,
  effectivePrefs,
  onFieldChange,
  onEditInPanel = null,
}) {
  const { muted, strong } = useConfigTokens();
  const hasFields = Object.keys(widget.userConfig).length > 0;
  if (onEditInPanel) {
    return (
      <WidgetSummary
        widget={widget}
        prefs={effectivePrefs}
        onEditInPanel={onEditInPanel}
      />
    );
  }
  return (
    <div>
      <div className="mb-3">
        <div className={`font-semibold ${strong}`}>{widget.displayName}</div>
        {widgetPackageLabel(widget.widgetRef) && (
          <div className={`text-sm truncate mt-0.5 ${muted}`}>
            {widgetPackageLabel(widget.widgetRef)}
          </div>
        )}
        <div className={`text-sm mt-0.5 ${muted}`}>{widget.section}</div>
      </div>
      {hasFields ? (
        <PanelEditForm
          userConfig={widget.userConfig}
          userPrefs={effectivePrefs}
          onFieldChange={onFieldChange}
        />
      ) : (
        <div className={`text-sm italic ${muted}`}>
          This widget has no configurable fields. It may be event-driven — pair
          it with a widget that publishes the events it listens for.
        </div>
      )}
    </div>
  );
}

function BulkEditPane({ sharedFields, stagedPrefs, onApplyAll }) {
  const { muted, strong } = useConfigTokens();
  return (
    <div>
      <div className="mb-3">
        <div className={`font-semibold ${strong}`}>All widgets</div>
        <div className={`text-sm ${muted}`}>
          Fields declared by 2+ widgets on this dashboard. Apply once to update
          every matching widget.
        </div>
      </div>
      <div className="flex flex-col">
        {sharedFields.map((field) => (
          <SharedFieldRow
            key={`${field.key}::${field.schema.type}`}
            field={field}
            stagedPrefs={stagedPrefs}
            onApplyAll={onApplyAll}
          />
        ))}
        {sharedFields.length === 0 && (
          <div className={`text-sm italic ${muted}`}>
            No shared fields across widgets on this dashboard.
          </div>
        )}
      </div>
    </div>
  );
}

function SharedFieldRow({ field, stagedPrefs, onApplyAll }) {
  // Per-widget values = persisted + staged overlay. Used to decide
  // whether the field is "converged" and to show a distinct-values hint.
  const currentValues = field.widgets.map((w) => {
    const eff = { ...w.userPrefs, ...(stagedPrefs?.[w.id] || {}) };
    return eff[field.key] ?? "";
  });
  const distinctValues = [...new Set(currentValues)];
  const allSame = distinctValues.length === 1;
  const [draft, setDraft] = useState(allSame ? distinctValues[0] : "");
  useEffect(() => {
    if (allSame) setDraft(distinctValues[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allSame, distinctValues[0]]);

  const { muted, strong, hairline, fieldBg } = useConfigTokens();
  const fieldClass = `w-full px-2 py-1.5 rounded-lg border text-sm ${fieldBg} ${hairline} ${strong}`;

  return (
    // A section of the pane (no card inside the page's box): a rule above.
    <div className={`border-t py-3 ${hairline}`}>
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex-1 min-w-0">
          <div className={`text-sm font-semibold ${strong}`}>
            {field.schema.displayName || field.key}
          </div>
          <div className={`text-sm ${muted}`}>
            Applies to {field.widgets.length} widgets
            {allSame
              ? ""
              : ` · ${distinctValues.length} distinct values in use`}
          </div>
        </div>
        <Button3
          title="Apply to all"
          size="sm"
          onClick={() => onApplyAll(field.widgets, field.key, draft)}
        />
      </div>
      {field.schema.type === "select" ? (
        <select
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className={fieldClass}
        >
          {(field.schema.options || []).map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.displayName}
            </option>
          ))}
        </select>
      ) : (
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={allSame ? "" : "(multiple values — set one for all)"}
          className={fieldClass}
        />
      )}
    </div>
  );
}

export default WidgetsTab;
