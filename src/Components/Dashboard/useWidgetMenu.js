import { useEffect, useRef, useState } from "react";
import { DashboardModel } from "../../Models";
import { widgetTarget, withPlaceLayout } from "./WidgetSheet";

/**
 * useWidgetMenu — a widget's ⋯ menu while viewing (DASH-314, the
 * WidgetMenu board), for DashboardStage. The frame sends
 * `dash:widget-menu` ({ action, workspaceId, uuid, id, component,
 * gridItemId, cellNumber, scope, label }):
 *   settings / events  its sheet opens beside the dashboard on that tab
 *   move               edit mode opens with it selected (Move or resize…)
 *   remove             asks first (widgetToRemove), then saves the
 *                      dashboard without it
 * The sheet closes on another dashboard or in edit mode.
 *
 * @returns {{ widgetSheet, setWidgetSheet, widgetToRemove,
 *   setWidgetToRemove }} widgetToRemove: { uuid, label, remove() }
 */
export function useWidgetMenu({
  workspaceSelected,
  isEditingDashboard,
  startEditing,
  setEditSelection,
  canSave,
  save,
}) {
  const [widgetSheet, setWidgetSheet] = useState(null);
  const [widgetToRemove, setWidgetToRemove] = useState(null);
  const ref = useRef(null);
  ref.current = (d) => {
    if (!d || !d.uuid || !workspaceSelected) return;
    if (
      d.workspaceId != null &&
      String(d.workspaceId) !== String(workspaceSelected.id)
    )
      return;
    if (d.action === "settings" || d.action === "events") {
      setWidgetSheet({ uuid: d.uuid, tab: d.action, request: Date.now() });
    } else if (d.action === "move") {
      setWidgetSheet(null);
      startEditing();
      setEditSelection({
        kind: "widget",
        uuid: d.uuid,
        id: d.id,
        component: d.component,
        gridItemId: d.gridItemId ?? null,
        cellNumber: d.cellNumber ?? null,
        scope: d.scope || "main",
        label: d.label || d.component,
      });
    } else if (d.action === "remove") {
      const dashboard = workspaceSelected;
      setWidgetToRemove({
        uuid: d.uuid,
        label: d.label || "this widget",
        remove: () => {
          const target = widgetTarget(dashboard, d.uuid);
          if (!target || !canSave) return;
          const model = new DashboardModel({
            ...dashboard,
            layout: target.workspace.layout,
          });
          model.removeItemFromLayout(target.item.id);
          setWidgetSheet((s) => (s && s.uuid === d.uuid ? null : s));
          save(withPlaceLayout(dashboard, target.where, model.workspace()));
        },
      });
    }
  };
  useEffect(() => {
    const on = (e) => ref.current(e && e.detail);
    window.addEventListener("dash:widget-menu", on);
    return () => window.removeEventListener("dash:widget-menu", on);
  }, []);
  const shownId = workspaceSelected ? workspaceSelected.id : null;
  useEffect(() => {
    setWidgetSheet(null);
  }, [shownId, isEditingDashboard]);
  return { widgetSheet, setWidgetSheet, widgetToRemove, setWidgetToRemove };
}

export default useWidgetMenu;
