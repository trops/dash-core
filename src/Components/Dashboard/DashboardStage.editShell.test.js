/**
 * Full-screen edit shell (create-entry phase 1b).
 *
 * In edit mode the dashboard fills the window: the app's left rail, the
 * open-tabs bar and the assistant rail are hidden, and the right-hand
 * EditPanel (Add / Dashboard / Theme) replaces the old widget sidebar.
 *
 * The dashboard column itself must stay in the same place in the tree —
 * the bars are dropped with conditionals in their existing slots — so
 * widgets don't remount (and reconnect their providers) on entering or
 * leaving edit mode.
 *
 * DashboardStage is too large to mount in a unit test; like its other
 * pins these check the source.
 */
const fs = require("fs");
const path = require("path");

const source = fs.readFileSync(
  path.join(__dirname, "DashboardStage.js"),
  "utf8",
);

describe("DashboardStage — full-screen edit shell", () => {
  test("isEditingDashboard is derived once from preview, popout, stage and selection", () => {
    expect(source).toMatch(
      /const isEditingDashboard =\s*!popout &&\s*!previewMode &&\s*stageMode === "dashboard" &&\s*workspaceSelected !== null;/,
    );
  });

  test("the app's left rail hides while editing", () => {
    expect(source).toMatch(
      /\{!popout && !isEditingDashboard && \(\s*<DashSidebar/,
    );
  });

  test("there's no open-tabs bar (DASH-292)", () => {
    expect(source).not.toMatch(/<DashTabBar\b/);
    expect(source).not.toMatch(/openTabs/);
  });

  test("the Planner rail replaces the host's dock and stays mounted while editing (DASH-291)", () => {
    expect(source).toMatch(
      /\{!popout && \(\s*<WorkspaceContext\.Provider value=\{dockWorkspaceContext\}>/,
    );
    expect(source).toMatch(
      /<PlannerRail[\s\S]{0,120}editing=\{isEditingDashboard\}/,
    );
    // Accepted from an older dash-electron, never drawn: one rail.
    expect(source).not.toMatch(
      /[^=]\{\s*(isEditingDashboard \? null : )?renderAiAssistant\s*\}/,
    );
  });

  test("the EditPanel replaces the old widget sidebar", () => {
    // Wrapped so its notifications / schedule editors wait for Save.
    expect(source).toMatch(
      /\{isEditingDashboard && \(\s*<PendingSettingsContext\.Provider value=\{pendingSettings\}>\s*<EditPanel/,
    );
    expect(source).not.toMatch(/<WidgetSidebar/);
  });

  test("the header no longer receives dashboard settings (the panel does)", () => {
    const header = source.match(/<DashboardHeader([\s\S]*?)\/>/);
    expect(header).not.toBeNull();
    expect(header[1]).not.toMatch(/onFolderChange=/);
    expect(header[1]).not.toMatch(/onThemeChange=/);
    expect(header[1]).not.toMatch(/onScrollableChange=/);
    expect(header[1]).not.toMatch(/onSidebarChange=/);
    expect(header[1]).not.toMatch(/onOpenConfig=/);
  });

  test("the stage places the team with teamPlacement (DASH-290)", () => {
    expect(source).toMatch(/const placement = teamPlacement\(\{/);
    expect(source).toMatch(/\{hasTeamStrip \? \(\s*<div[^>]*>\s*<TeamStrip/);
  });

  test("the header's cog opens Dashboard settings, which leaves edit mode only when editing", () => {
    // From its own props on: actions holds an element of its own.
    const header = source.match(
      /<DashboardHeader[\s\S]*?(workspace=\{workspaceSelected\}[\s\S]*?)\/>/,
    );
    expect(header[1]).toMatch(
      /onOpenSettings=\{\s*popout \? null : \(\) => setIsConfigModalOpen\(true\)\s*\}/,
    );
    expect(source).toMatch(
      /if \(!previewModeRef\.current\) handleToggleEditMode\(\);/,
    );
  });
});
