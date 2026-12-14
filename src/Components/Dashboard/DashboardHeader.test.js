import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import { DashboardHeader } from "./DashboardHeader";
import { ThemeContext } from "../../Context";

// The Context barrel pulls in the layout builder; the header only needs
// ThemeContext.
jest.mock("../../Context", () => ({
  ThemeContext: require("react").createContext({ currentTheme: {} }),
}));
jest.mock("../Theme/ThemeColorDots", () => ({ ThemeColorDots: () => null }));

const workspace = { id: 7, name: "kitchen sink" };

function renderHeader(props = {}) {
  return render(
    <ThemeContext.Provider value={{ currentTheme: {}, themes: {} }}>
      <DashboardHeader workspace={workspace} preview {...props} />
    </ThemeContext.Provider>,
  );
}

describe("DashboardHeader — viewing, on the mockup layout (DASH-290)", () => {
  it("has the title, the settings cog and Edit layout — no view switch", () => {
    const onOpenSettings = jest.fn();
    const onClickEdit = jest.fn();
    renderHeader({ onOpenSettings, onClickEdit });
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByText("Kitchen sink")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Dashboard settings"));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Edit layout"));
    expect(onClickEdit).toHaveBeenCalledTimes(1);
  });

  it("no cog or Edit layout when the host doesn't offer them (a popout)", () => {
    renderHeader();
    expect(screen.queryByLabelText("Dashboard settings")).toBeNull();
    expect(screen.queryByText("Edit layout")).toBeNull();
  });

  it("pops out from the dashboard view", () => {
    const onPopout = jest.fn();
    renderHeader({ onPopout });
    fireEvent.click(screen.getByLabelText("Pop out"));
    expect(onPopout).toHaveBeenCalled();
  });

  it("the Jobs view says which, and the name goes back", () => {
    const onStageModeChange = jest.fn();
    renderHeader({
      stageMode: "goals",
      onStageModeChange,
      onPopout: jest.fn(),
      onClickEdit: jest.fn(),
      onOpenSettings: jest.fn(),
    });
    expect(screen.getByText("Jobs")).toBeInTheDocument();
    // Dashboard-only actions are hidden there.
    expect(screen.queryByLabelText("Pop out")).toBeNull();
    expect(screen.queryByText("Edit layout")).toBeNull();
    expect(screen.queryByLabelText("Dashboard settings")).toBeNull();
    fireEvent.click(screen.getByLabelText("Back to Kitchen sink"));
    expect(onStageModeChange).toHaveBeenCalledWith("dashboard");
  });

  // DASH-329: Workflow and Jobs are on the team bar on every dashboard;
  // the header keeps Edit layout, ⚙ and Pop out only.
  it("has no Team or Jobs actions: the team bar has Workflow and Jobs", () => {
    renderHeader({
      onPopout: jest.fn(),
      onClickEdit: jest.fn(),
      onOpenSettings: jest.fn(),
      onOpenTeam: jest.fn(),
      onOpenJobs: jest.fn(),
      goalsWorking: 3,
    });
    expect(screen.queryByTestId("header-jobs")).toBeNull();
    expect(screen.queryByTestId("header-team")).toBeNull();
    expect(screen.getByLabelText("Pop out")).toBeInTheDocument();
    expect(screen.getByText("Edit layout")).toBeInTheDocument();
    expect(screen.getByLabelText("Dashboard settings")).toBeInTheDocument();
  });

  it("edit mode has no cog or view breadcrumb", () => {
    renderHeader({
      preview: false,
      stageMode: "dashboard",
      onOpenSettings: jest.fn(),
      onStageModeChange: jest.fn(),
    });
    expect(screen.queryByLabelText("Dashboard settings")).toBeNull();
    expect(screen.queryByText("Edit layout")).toBeNull();
  });
});

describe("DashboardHeader — edit mode (phase 1b)", () => {
  it("says what is being edited, with Cancel and Save", () => {
    const onClickEdit = jest.fn();
    const onSaveChanges = jest.fn();
    renderHeader({ preview: false, onClickEdit, onSaveChanges });
    expect(screen.getByText("Editing")).toBeInTheDocument();
    expect(screen.getByText("Kitchen sink")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Cancel"));
    expect(onClickEdit).toHaveBeenCalled();
    fireEvent.click(screen.getByText("Save"));
    expect(onSaveChanges).toHaveBeenCalled();
  });

  it("keeps dashboard settings out of the header (they live in the Edit panel)", () => {
    renderHeader({
      preview: false,
      onClickEdit: jest.fn(),
      onSaveChanges: jest.fn(),
      onNameChange: jest.fn(),
      onFolderChange: jest.fn(),
      onThemeChange: jest.fn(),
      onScrollableChange: jest.fn(),
      onSidebarChange: jest.fn(),
      menuItems: [{ id: 1, name: "Work" }],
      themes: { t1: { name: "Bluish Hue" } },
    });
    expect(screen.queryByDisplayValue("kitchen sink")).toBeNull();
    expect(screen.queryByText("Scrollable")).toBeNull();
    expect(screen.queryByText("Sidebar")).toBeNull();
    expect(screen.queryByText("Bluish Hue")).toBeNull();
  });
});

describe("DashboardHeader — selection breadcrumb and grid buttons (phase 1c)", () => {
  it("shows the selection, and the dashboard name goes back to the dashboard", () => {
    const onClearSelection = jest.fn();
    renderHeader({
      preview: false,
      onClickEdit: jest.fn(),
      selectionLabel: "Important Emails",
      selectionKind: "widget",
      onClearSelection,
    });
    expect(screen.getByText("Important Emails")).toBeInTheDocument();
    expect(screen.getByText("widget")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Kitchen sink" }));
    expect(onClearSelection).toHaveBeenCalled();
  });

  it("without a selection the name is plain text", () => {
    renderHeader({ preview: false, onClickEdit: jest.fn() });
    expect(screen.queryByRole("button", { name: "Kitchen sink" })).toBeNull();
    expect(screen.getByText("Kitchen sink")).toBeInTheDocument();
  });

  it("adds a row or column", () => {
    const onAddRow = jest.fn();
    const onAddColumn = jest.fn();
    renderHeader({
      preview: false,
      onClickEdit: jest.fn(),
      onAddRow,
      onAddColumn,
    });
    fireEvent.click(screen.getByText("+ Row"));
    fireEvent.click(screen.getByText("+ Column"));
    expect(onAddRow).toHaveBeenCalled();
    expect(onAddColumn).toHaveBeenCalled();
  });

  // DASH-319: the old tools, in the EditMode board's bar (an accent-tinted
  // box drawn with Aurora variables, so a theme colours it).
  it("puts the edit tools in the board's edit bar", () => {
    renderHeader({
      preview: false,
      onClickEdit: jest.fn(),
      onSaveChanges: jest.fn(),
      onAddRow: jest.fn(),
      onAddColumn: jest.fn(),
    });
    const bar = screen.getByRole("toolbar", { name: "Layout editing" });
    expect(bar.style.background).toBe("var(--accent-soft)");
    for (const name of [
      "Editing",
      "Kitchen sink",
      "+ Row",
      "+ Column",
      "Cancel",
      "Save",
    ])
      expect(bar).toHaveTextContent(name);
  });
});
