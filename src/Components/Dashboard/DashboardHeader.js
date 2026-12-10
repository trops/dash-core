import React, { useContext, useEffect, useState } from "react";
import {
  Button,
  Button3,
  ButtonIcon3,
  FontAwesomeIcon,
  StatusBadge,
  SubHeading,
  Tag,
} from "@trops/dash-react";
import { ThemeContext } from "../../Context";
import { EDIT_BAR_STYLE } from "../Layout/Builder/editModeStyle";
import deepEqual from "deep-equal";

/**
 * DashboardHeader — the dashboard's title row (DASH-290, the dash-react
 * Screens/Main story).
 *
 * Viewing: the title, a settings cog (Dashboard settings, DASH-289) and
 * "Edit layout"; Pop out beside it. The team strip under it carries the
 * team (TeamStrip). The stage's other views — the team (Bots view) and its
 * jobs — open from the strip's ⋯, or from quiet "Team" and "Jobs" actions
 * here when there's no strip (a dashboard with no bots). While one shows,
 * the title is a breadcrumb ("← Code Factory › Team") whose name goes back.
 * Editing: what's being edited, + Row / + Column, Cancel and Save.
 */
const VIEW_NAMES = { bots: "Team", goals: "Jobs" };

export const DashboardHeader = ({
  workspace,
  preview,
  onClickEdit = null,
  onPopout = null,
  onSaveChanges = null,
  // The cog: Dashboard settings (DASH-289). Viewing only.
  onOpenSettings = null,
  // Select-to-edit (phase 1c): the breadcrumb and the grid buttons.
  selectionLabel = null,
  selectionKind = null,
  onClearSelection = null,
  onAddRow = null,
  onAddColumn = null,
  // Name, folder, theme, layout toggles and Dashboard Config moved to the
  // EditPanel (create-entry phase 1b).
  // The stage's view: "dashboard", the team ("bots") or its jobs ("goals").
  // `onStageModeChange(mode)` switches; the breadcrumb's name passes
  // "dashboard".
  stageMode = "dashboard",
  onStageModeChange = null,
  // No team strip (a dashboard with no bots): quiet "Team" and "Jobs"
  // actions open those views; Jobs shows what waits for you (amber) or is
  // being worked on.
  onOpenTeam = null,
  onOpenJobs = null,
  goalsAttention = 0,
  goalsWorking = 0,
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
  const jobsCount = goalsAttention > 0 ? goalsAttention : goalsWorking;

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
            {onDashboard && onOpenTeam !== null ? (
              <Button3 onClick={onOpenTeam} testId="header-team">
                <span className="inline-flex items-center gap-1.5">
                  <FontAwesomeIcon icon="users" className="h-3 w-3" />
                  Team
                </span>
              </Button3>
            ) : null}
            {onDashboard && onOpenJobs !== null ? (
              <Button3 onClick={onOpenJobs} testId="header-jobs">
                <span className="inline-flex items-center gap-1.5">
                  <FontAwesomeIcon icon="list-check" className="h-3 w-3" />
                  Jobs
                  {jobsCount > 0 ? (
                    <StatusBadge
                      dot={false}
                      size="sm"
                      state={goalsAttention > 0 ? "warning" : "info"}
                    >
                      {goalsAttention > 0
                        ? `${goalsAttention} need${goalsAttention === 1 ? "s" : ""} you`
                        : `${goalsWorking} running`}
                    </StatusBadge>
                  ) : null}
                </span>
              </Button3>
            ) : null}
            {onDashboard && onPopout !== null ? (
              <ButtonIcon3
                icon="arrow-up-right-from-square"
                ariaLabel="Pop out"
                tooltip="Pop out this dashboard"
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
        <div
          role="toolbar"
          aria-label="Layout editing"
          // The EditMode board's bar (DASH-319): an accent-tinted box with
          // the old editor's tools in it.
          className="flex flex-row items-center justify-between gap-3 flex-1 min-w-0 rounded-xl border px-3.5 py-2.5"
          style={EDIT_BAR_STYLE}
        >
          {/* Edit mode (create-entry phase 1b): say what is being edited;
              name, folder, theme, layout toggles and Dashboard Config live
              in the EditPanel on the right. */}
          <nav
            aria-label="What you are editing"
            className="flex flex-row items-center gap-3 flex-1 min-w-0"
          >
            <Tag text="Editing" />
            {selectionLabel ? (
              <>
                <Button3
                  title={dashboardTitle}
                  onClick={onClearSelection}
                  size="sm"
                />
                <span className="opacity-50">›</span>
                <span
                  className={`font-semibold truncate ${currentTheme["text-primary-light"] || ""}`}
                >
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
              <strong className={`text-sm font-semibold truncate ${strong}`}>
                {dashboardTitle}
              </strong>
            )}
          </nav>
          {/* +Row / +Column and Cancel stay quiet (ghost, as the board's
              Cancel); Save is the one primary button. */}
          <div className="flex flex-row gap-2 shrink-0 items-center">
            {onAddRow && <Button3 title="+ Row" onClick={onAddRow} />}
            {onAddColumn && <Button3 title="+ Column" onClick={onAddColumn} />}
            {onClickEdit !== null && (
              <Button3 title="Cancel" onClick={onClickEdit} />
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
