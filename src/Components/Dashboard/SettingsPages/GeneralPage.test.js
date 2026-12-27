/**
 * Dashboard settings › General (DASH-333, screen map mark 13): Name,
 * Folder, Theme, and the Layout card's Scrollable and Pinned sidebar,
 * staged for the window's one Save and applied by applyDashboardSettings.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { DashboardConfigModal } from "../DashboardConfigModal";
import { generalChanges, generalValues } from "./GeneralPage";
import {
  applyDashboardSettings,
  noDashboardSettings,
} from "../../../utils/applyDashboardSettings";

jest.mock("../../../ComponentManager", () => ({
  ComponentManager: {
    config: jest.fn().mockReturnValue(null),
    resolve: jest.fn().mockReturnValue(null),
  },
}));

const menuItems = [
  { id: 1, name: "Work" },
  { id: "1777165825716", name: "Home" },
];
const themes = {
  "theme-indigo": { name: "Indigo" },
  "theme-default": { name: "Default 1" },
};
const workspace = {
  id: 7,
  name: "Code Factory",
  menuId: 1,
  themeKey: "theme-default",
  sidebarEnabled: false,
  pages: [
    { id: "p1", layout: [{ id: 1, parent: 0, scrollable: false }] },
    { id: "p2", layout: [{ id: 2, parent: 0, scrollable: false }] },
  ],
};

const menuItem = (name) =>
  within(screen.getAllByRole("navigation")[0]).getByRole("button", {
    name: new RegExp(`^${name}`),
  });
const changes = () => screen.getByTestId("dashboard-settings-changes");

function renderGeneral(props = {}) {
  window.mainApi = {
    bots: {
      list: jest.fn().mockResolvedValue([]),
      listToolSources: jest.fn().mockResolvedValue([]),
    },
  };
  const onSaveAll = jest.fn();
  const setIsOpen = jest.fn();
  render(
    <DashboardConfigModal
      isOpen
      setIsOpen={setIsOpen}
      workspace={workspace}
      appProviders={{}}
      providersLoaded
      getWidgetRequirements={() => []}
      getWidgetConfig={() => null}
      onSaveBindings={() => {}}
      onSaveListeners={() => {}}
      onSaveAll={onSaveAll}
      initialTab="general"
      menuItems={menuItems}
      themes={themes}
      scrollableEnabled={false}
      activePageId="p2"
      {...props}
    />,
  );
  return { onSaveAll, setIsOpen };
}

afterEach(() => {
  delete window.mainApi;
});

describe("General page", () => {
  it("opens on General with the dashboard's values", () => {
    renderGeneral();
    expect(menuItem("General")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "General" })).toBeVisible();
    expect(screen.getByLabelText("Name")).toHaveValue("Code Factory");
    expect(screen.getByLabelText("Folder")).toHaveValue("1");
    expect(screen.getByLabelText("Theme")).toHaveValue("theme-default");
    expect(
      screen.getByRole("switch", { name: "Scrollable" }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("switch", { name: "Pinned sidebar" }),
    ).not.toBeChecked();
    expect(screen.getByText("Layout")).toBeInTheDocument();
  });

  it("the folder list has Uncategorized, then the folders A–Z", () => {
    renderGeneral();
    const options = within(screen.getByLabelText("Folder"))
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(options).toEqual(["Uncategorized", "Home", "Work"]);
  });

  it("stages each change for Save, sends them in one call, and closes", () => {
    const { onSaveAll, setIsOpen } = renderGeneral();
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Code Factory 2" },
    });
    fireEvent.click(screen.getByRole("switch", { name: "Pinned sidebar" }));
    fireEvent.change(screen.getByLabelText("Folder"), {
      target: { value: "1777165825716" },
    });
    fireEvent.change(screen.getByLabelText("Theme"), {
      target: { value: "theme-indigo" },
    });
    fireEvent.click(screen.getByRole("switch", { name: "Scrollable" }));
    expect(changes()).toHaveTextContent("5 unsaved changes");
    // Kept across pages.
    fireEvent.click(menuItem("Wiring"));
    fireEvent.click(menuItem("General"));
    expect(screen.getByLabelText("Name")).toHaveValue("Code Factory 2");
    fireEvent.click(screen.getByText("Save"));
    expect(onSaveAll).toHaveBeenCalledWith({
      bindings: [],
      listeners: { adds: [], removes: [] },
      prefs: [],
      general: {
        name: "Code Factory 2",
        sidebarEnabled: true,
        menuId: "1777165825716",
        themeKey: "theme-indigo",
        scrollable: true,
        pageId: "p2",
      },
    });
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });

  it("Space between widgets is on until it's turned off, and is saved", () => {
    expect(generalValues({}).widgetSpacing).toBe(true);
    const { onSaveAll } = renderGeneral();
    const spacing = screen.getByRole("switch", {
      name: "Space between widgets",
    });
    expect(spacing).toBeChecked();
    fireEvent.click(spacing);
    expect(changes()).toHaveTextContent("1 unsaved change");
    fireEvent.click(screen.getByText("Save"));
    expect(onSaveAll.mock.calls[0][0].general).toMatchObject({
      widgetSpacing: false,
    });
  });

  it("putting a value back, or emptying the name, isn't a change", () => {
    renderGeneral();
    const pinned = screen.getByRole("switch", { name: "Pinned sidebar" });
    fireEvent.click(pinned);
    expect(changes()).toHaveTextContent("1 unsaved change");
    fireEvent.click(pinned);
    expect(changes()).toHaveTextContent("No unsaved changes");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "" } });
    expect(changes()).toHaveTextContent("No unsaved changes");
  });

  it("Discard puts the saved values back", () => {
    const { onSaveAll } = renderGeneral();
    fireEvent.change(screen.getByLabelText("Folder"), {
      target: { value: "none" },
    });
    expect(changes()).toHaveTextContent("1 unsaved change");
    fireEvent.click(screen.getByText("Discard"));
    expect(screen.getByLabelText("Folder")).toHaveValue("1");
    expect(changes()).toHaveTextContent("No unsaved changes");
    expect(onSaveAll).not.toHaveBeenCalled();
  });
});

describe("generalValues / generalChanges", () => {
  it("reads the saved values; a folder that's gone is none", () => {
    expect(
      generalValues(
        { ...workspace, menuId: 99 },
        { scrollable: true, menuItems },
      ),
    ).toEqual({
      name: "Code Factory",
      menuId: null,
      themeKey: "theme-default",
      scrollable: true,
      sidebarEnabled: false,
      widgetSpacing: true,
    });
  });

  it("keeps only what differs; ids compare as text", () => {
    const saved = generalValues(workspace, { menuItems });
    expect(
      generalChanges(saved, {
        name: " Code Factory ",
        menuId: "1",
        themeKey: "theme-default",
        sidebarEnabled: false,
      }),
    ).toEqual({});
    expect(generalChanges(saved, { menuId: null, name: " New " })).toEqual({
      menuId: null,
      name: "New",
    });
  });
});

describe("applyDashboardSettings › general", () => {
  it("sets name, folder, theme and Pinned sidebar", () => {
    const next = applyDashboardSettings(workspace, {
      general: {
        name: "Renamed",
        menuId: null,
        themeKey: "theme-indigo",
        sidebarEnabled: true,
      },
    });
    expect(next).toMatchObject({
      name: "Renamed",
      menuId: null,
      themeKey: "theme-indigo",
      sidebarEnabled: true,
    });
    expect(next.pages).toBe(workspace.pages);
    expect(workspace.name).toBe("Code Factory");
  });

  it("Scrollable sets the given page's root item only", () => {
    const next = applyDashboardSettings(workspace, {
      general: { scrollable: true, pageId: "p2" },
    });
    expect(next.pages[0]).toBe(workspace.pages[0]);
    expect(next.pages[1].layout[0].scrollable).toBe(true);
  });

  it("Scrollable without pages sets the dashboard's own root item", () => {
    const flat = {
      id: 1,
      layout: [
        { id: 1, parent: 0 },
        { id: 2, parent: 1 },
      ],
    };
    const next = applyDashboardSettings(flat, {
      general: { scrollable: true },
    });
    expect(next.layout[0].scrollable).toBe(true);
    expect(next.layout[1].scrollable).toBeUndefined();
  });

  it("only a pageId is nothing to do", () => {
    expect(noDashboardSettings({ general: { pageId: "p1" } })).toBe(true);
    expect(noDashboardSettings({ general: { sidebarEnabled: true } })).toBe(
      false,
    );
    expect(
      applyDashboardSettings(workspace, { general: { pageId: "p1" } }),
    ).toBe(workspace);
  });
});

describe("General page help and folders (John, 2026-12-20)", () => {
  const { GeneralPage } = require("./GeneralPage");
  const values = {
    name: "Code Factory",
    menuId: null,
    themeKey: null,
    scrollable: true,
    sidebarEnabled: false,
  };
  it("each setting but Name has an ⓘ that shows what it does", () => {
    render(<GeneralPage values={values} menuItems={[]} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "About Folder" }));
    expect(screen.getByRole("note")).toHaveTextContent(
      "Folders group dashboards",
    );
    for (const n of ["Theme", "Scrollable", "Pinned sidebar"]) {
      expect(
        screen.getByRole("button", { name: `About ${n}` }),
      ).toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: "About Name" })).toBeNull();
  });
  it("with no folders it says so, and Make a folder opens New folder", () => {
    const heard = jest.fn();
    window.addEventListener("dash:open-page", heard);
    render(<GeneralPage values={values} menuItems={[]} onChange={() => {}} />);
    expect(screen.getByTestId("general-no-folders")).toHaveTextContent(
      "You have no folders yet.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Make a folder" }));
    expect(heard.mock.calls[0][0].detail).toEqual({
      page: "dashboards",
      newFolder: true,
    });
    window.removeEventListener("dash:open-page", heard);
  });
  it("with folders, no hint", () => {
    render(
      <GeneralPage
        values={values}
        menuItems={[{ id: 2, name: "Work" }]}
        onChange={() => {}}
      />,
    );
    expect(screen.queryByTestId("general-no-folders")).toBeNull();
  });
});
