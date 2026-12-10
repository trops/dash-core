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

  it("the team diagram and jobs views say which, and the name goes back", () => {
    const onStageModeChange = jest.fn();
    const { rerender } = renderHeader({
      stageMode: "bots",
      onStageModeChange,
      onPopout: jest.fn(),
      onClickEdit: jest.fn(),
      onOpenSettings: jest.fn(),
    });
    expect(screen.getByText("Team")).toBeInTheDocument();
    // Dashboard-only actions are hidden there.
    expect(screen.queryByLabelText("Pop out")).toBeNull();
    expect(screen.queryByText("Edit layout")).toBeNull();
    expect(screen.queryByLabelText("Dashboard settings")).toBeNull();
    fireEvent.click(screen.getByLabelText("Back to Kitchen sink"));
    expect(onStageModeChange).toHaveBeenCalledWith("dashboard");
    rerender(
      <ThemeContext.Provider value={{ currentTheme: {}, themes: {} }}>
        <DashboardHeader
          workspace={workspace}
          preview
          stageMode="goals"
          onStageModeChange={onStageModeChange}
        />
      </ThemeContext.Provider>,
    );
    expect(screen.getByText("Jobs")).toBeInTheDocument();
  });

  it("with no team strip: quiet Team and Jobs actions, Jobs with what's going on", () => {
    const onOpenJobs = jest.fn();
    const onOpenTeam = jest.fn();
    const { rerender } = renderHeader({ onOpenJobs, onOpenTeam });
    // Always offered, even with nothing going on.
    expect(screen.getByTestId("header-jobs")).toHaveTextContent("Jobs");
    fireEvent.click(screen.getByTestId("header-team"));
    expect(onOpenTeam).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("header-jobs"));
    expect(onOpenJobs).toHaveBeenCalled();
    rerender(
      <ThemeContext.Provider value={{ currentTheme: {}, themes: {} }}>
        <DashboardHeader
          workspace={workspace}
          preview
          onOpenJobs={onOpenJobs}
          goalsAttention={0}
          goalsWorking={2}
        />
      </ThemeContext.Provider>,
    );
    expect(screen.getByTestId("header-jobs")).toHaveTextContent("2 running");
    rerender(
      <ThemeContext.Provider value={{ currentTheme: {}, themes: {} }}>
        <DashboardHeader
          workspace={workspace}
          preview
          onOpenJobs={onOpenJobs}
          goalsAttention={1}
          goalsWorking={2}
        />
      </ThemeContext.Provider>,
    );
    expect(screen.getByTestId("header-jobs")).toHaveTextContent("1 needs you");
  });

  it("no Team or Jobs actions when the strip has them", () => {
    renderHeader({ goalsWorking: 3 });
    expect(screen.queryByTestId("header-jobs")).toBeNull();
    expect(screen.queryByTestId("header-team")).toBeNull();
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

describe("DashboardHeader — edit mode: the EditMode board's bar (DASH-314)", () => {
  it("says what is being edited, how many changes wait, with Cancel and Done", () => {
    const onClickEdit = jest.fn();
    const onSaveChanges = jest.fn();
    renderHeader({
      preview: false,
      onClickEdit,
      onSaveChanges,
      changeCount: 3,
    });
    expect(
      screen.getByRole("toolbar", { name: "Layout editing" }),
    ).toHaveTextContent("Editing Kitchen sink");
    expect(screen.getByText("3 changes")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Cancel"));
    expect(onClickEdit).toHaveBeenCalled();
    fireEvent.click(screen.getByText("Done"));
    expect(onSaveChanges).toHaveBeenCalled();
    expect(screen.queryByText("Save")).toBeNull();
    expect(screen.queryByText("+ Row")).toBeNull();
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

describe("DashboardHeader — the bar's grid and selection (DASH-314)", () => {
  it("Columns, Row height and Gap show the grid and change it", () => {
    const onGridChange = jest.fn();
    renderHeader({
      preview: false,
      onClickEdit: jest.fn(),
      gridShape: { cols: 3, rowSize: "medium", gap: "gap-2" },
      onGridChange,
    });
    expect(screen.getByLabelText("Columns")).toHaveValue("3");
    expect(screen.getByLabelText("Row height")).toHaveValue("medium");
    expect(screen.getByLabelText("Gap")).toHaveValue("gap-2");
    fireEvent.change(screen.getByLabelText("Columns"), {
      target: { value: "4" },
    });
    expect(onGridChange).toHaveBeenCalledWith({ cols: 4 });
    fireEvent.change(screen.getByLabelText("Gap"), {
      target: { value: "gap-4" },
    });
    expect(onGridChange).toHaveBeenCalledWith({ gap: "gap-4" });
  });

  it("names the selected widget after the dashboard", () => {
    renderHeader({
      preview: false,
      onClickEdit: jest.fn(),
      selectionLabel: "Important Emails",
    });
    expect(
      screen.getByRole("toolbar", { name: "Layout editing" }),
    ).toHaveTextContent("Editing Kitchen sink › Important Emails");
  });
});
