import React, { useContext, useEffect, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  ButtonIcon3,
  FontAwesomeIcon,
  StatusBadge,
  SubHeading,
} from "@trops/dash-react";
import { ThemeContext } from "../../Context";
import deepEqual from "deep-equal";

/**
 * DashboardHeader — the dashboard's title row (DASH-290, the dash-react
 * Screens/Main story).
 *
 * Viewing: the title, a settings cog (Dashboard settings, DASH-289) and
 * "Edit layout"; Pop out beside it. The team bar under it (TeamStrip) has
 * the dashboard's other two actions, Workflow and Jobs, on every
 * dashboard (DASH-329). While Jobs shows, the title is a breadcrumb
 * ("← Code Factory › Jobs") whose name goes back.
 * Editing (DASH-331, the Layout editor board's mark 19): the same title row
 * turns into edit mode — the name (with the selection after it, "Code
 * Factory › Open tickets", whose name clears it), an "Editing layout" badge,
 * then Cancel and Save where Edit layout was. There's no tinted Editing bar
 * and no + Row / + Column: rows and columns are added in the grid's gutters.
 */
const VIEW_NAMES = { bots: "Workflow", goals: "Jobs" };

export const DashboardHeader = ({
  // The team's Workflow and Jobs, first in the title row's buttons.
  actions = null,
  workspace,
  preview,
  onClickEdit = null,
  onPopout = null,
  onSaveChanges = null,
  // The cog: Dashboard settings (DASH-289). Viewing only.
  onOpenSettings = null,
  // Select-to-edit (phase 1c): the breadcrumb.
  selectionLabel = null,
  selectionKind = null,
  onClearSelection = null,
  // Name, folder, theme, layout toggles and Dashboard Config moved to the
  // EditPanel (create-entry phase 1b).
  // The stage's view: "dashboard", the team ("bots") or its jobs ("goals").
  // `onStageModeChange(mode)` switches; the breadcrumb's name passes
  // "dashboard".
  stageMode = "dashboard",
  onStageModeChange = null,
}) => {
  const [workspaceSelected, setWorkspaceSelected] = useState(workspace);
  const { currentTheme } = useContext(ThemeContext);
  const dashboardTitle = (workspaceSelected.name || "Untitled").replace(
    /^./,
    (c) => c.toUpperCase(),
  );
  const muted = `${currentTheme["text-neutral-medium"] || ""} dr-role-muted`;
  const strong = `${currentTheme["text-neutral-light"] || ""} dr-role-text`;

  useEffect(() => {
    if (deepEqual(workspace, workspaceSelected) === false) {
      setWorkspaceSelected(() => workspace);
    }
  }, [workspace, workspaceSelected]);

  const onDashboard = stageMode === "dashboard";

  return (
    <div
      className={`dr-header flex flex-row justify-between shrink items-center gap-4 px-4 py-3 ${currentTheme["bg-none"]}`}
    >
      {preview === true ? (
        <>
          <div className="flex flex-row items-center gap-3 min-w-0">
            {onDashboard ? (
              <SubHeading
                title={dashboardTitle}
                padding={false}
                className="truncate"
              />
            ) : (
              <Button3
                onClick={() =>
                  onStageModeChange && onStageModeChange("dashboard")
                }
                ariaLabel={`Back to ${dashboardTitle}`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <FontAwesomeIcon icon="arrow-left" className="h-3 w-3" />
                  {dashboardTitle}
                </span>
              </Button3>
            )}
            {onDashboard ? null : (
              <>
                <span className={muted} aria-hidden="true">
                  ›
                </span>
                {/* The same type scale as the name before it. */}
                <span className={`text-sm font-semibold truncate ${strong}`}>
                  {VIEW_NAMES[stageMode] || stageMode}
                </span>
              </>
            )}
            {onDashboard && onOpenSettings !== null ? (
              // The board's quiet bordered cog (DASH-308): ButtonIcon3's
              // outline variant paints the strong text colour.
              <button
                type="button"
                aria-label="Dashboard settings"
                title="Dashboard settings"
                className="flex-shrink-0 flex items-center justify-center h-8 w-8 rounded-lg border text-sm dr-role-muted"
                style={{ borderColor: "var(--hairline-strong)" }}
                onClick={onOpenSettings}
              >
                <FontAwesomeIcon icon="cog" className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <div className="flex flex-row items-center gap-2 shrink-0">
            {onDashboard ? actions : null}
            {onDashboard && onPopout !== null ? (
              <ButtonIcon3
                icon="arrow-up-right-from-square"
                ariaLabel="Pop out"
                tooltip="Pop out this dashboard"
                tooltipSide="bottom"
                onClick={onPopout}
              />
            ) : null}
            {onDashboard && onClickEdit !== null ? (
              <Button3 onClick={onClickEdit}>
                <span className="inline-flex items-center gap-1.5">
                  <FontAwesomeIcon icon="pen" className="h-3 w-3" />
                  Edit layout
                </span>
              </Button3>
            ) : null}
          </div>
        </>
      ) : (
        // The title row in edit mode (DASH-331, mark 19). It keeps the
        // "Layout editing" toolbar name, so Cancel and Save are found the
        // same way.
        <div
          role="toolbar"
          aria-label="Layout editing"
          className="flex flex-row items-center justify-between gap-3 flex-1 min-w-0"
        >
          <nav
            aria-label="What you are editing"
            className="flex flex-row items-center gap-3 flex-1 min-w-0"
          >
            {selectionLabel ? (
              <>
                <Button3
                  title={dashboardTitle}
                  onClick={onClearSelection}
                  size="sm"
                />
                <span className={muted} aria-hidden="true">
                  ›
                </span>
                <span className={`text-sm font-semibold truncate ${strong}`}>
                  {selectionLabel}
                </span>
                {selectionKind && (
                  <span
                    className={`text-xs ${currentTheme["text-primary-medium"] || ""} dr-role-accent`}
                  >
                    {selectionKind}
                  </span>
                )}
              </>
            ) : (
              // Its own width (SubHeading is w-full), so the badge sits
              // beside the name as the board draws it.
              <div className="min-w-0">
                <SubHeading
                  title={dashboardTitle}
                  padding={false}
                  className="truncate"
                />
              </div>
            )}
            <StatusBadge dot={false} state="info" className="whitespace-nowrap">
              Editing layout
            </StatusBadge>
          </nav>
          <div className="flex flex-row gap-3 shrink-0 items-center">
            {onClickEdit !== null && (
              <Button2 onClick={onClickEdit}>Cancel</Button2>
            )}
            {onSaveChanges !== null && (
              <Button onClick={onSaveChanges}>
                <span className="inline-flex items-center gap-1.5">
                  <FontAwesomeIcon icon="check" className="h-3 w-3" />
                  Save
                </span>
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
