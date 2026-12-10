import { brokenRows } from "../../Dashboard/SendsTo";

/**
 * A widget's ⋯ while viewing (DASH-314, the WidgetMenu board): Settings and
 * Events open its sheet beside the dashboard, Move or resize… opens edit
 * mode on it, Remove from dashboard asks first (DashboardStage hears
 * `dash:widget-menu`). The main window only (a popout has Pop out's host,
 * so no onPopout there): without onPopout, null.
 */
export function widgetMenuItems({
  cellComponent,
  workspace,
  gridItemId,
  cellNumber,
  scope,
  label,
  onPopout,
}) {
  if (!onPopout) return null;
  const menuAction = (action) => () =>
    window.dispatchEvent(
      new CustomEvent("dash:widget-menu", {
        detail: {
          action,
          workspaceId: workspace?.id ?? null,
          uuid: cellComponent.uuid,
          id: cellComponent.id,
          component: cellComponent.component,
          gridItemId,
          cellNumber,
          scope: scope || "main",
          label,
        },
      }),
    );
  const broken = brokenRows(cellComponent, workspace).length;
  return [
    { label: "Settings", onClick: menuAction("settings") },
    { label: "Events", badge: broken, onClick: menuAction("events") },
    { label: "Pop out", onClick: onPopout },
    { label: "Move or resize…", onClick: menuAction("move") },
    {
      label: "Remove from dashboard",
      danger: true,
      onClick: menuAction("remove"),
    },
  ];
}
