/**
 * DashboardsPage — Settings › Dashboards on the list + flat detail layout
 * (DASH-301, the mockup).
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import { ThemeContext } from "@trops/dash-react";
import { AppContext } from "../../Context/App/AppContext";

const mockEnsureAuthed = jest.fn(async () => true);
jest.mock("../../ComponentManager", () => ({
  ComponentManager: {
    config: jest.fn((name) =>
      name === "trops.slack.ChannelMessages"
        ? { providers: [{ type: "slack", required: true }] }
        : name === "trops.gmail.Inbox"
          ? { providers: [{ type: "gmail", required: true }] }
          : null,
    ),
  },
}));
jest.mock("../../hooks/useRegistryAuthGate", () => ({
  useRegistryAuthGate: () => ({
    ensureAuthed: mockEnsureAuthed,
    authGate: null,
    isAuthGateOpen: false,
  }),
}));
jest.mock("../Bots/useTeamBots", () => ({
  useTeamBots: (workspaceId) => ({
    loading: false,
    lead:
      String(workspaceId) === "7"
        ? { id: "lead7", name: "Kitchen Sink Lead", role: "lead" }
        : null,
    members:
      String(workspaceId) === "7" ? [{ id: "b1", name: "Inbox Watch" }] : [],
    statusOf: (id) => (id === "b1" ? "Needs approval" : "Idle"),
  }),
}));
jest.mock("./useApprovalsByDashboard", () => ({
  useApprovalsByDashboard: () => (id) => (String(id) === "7" ? 1 : 0),
}));
jest.mock("../Settings/details/StarRating", () => ({
  StarRating: () => <div data-testid="rating" />,
}));
jest.mock("../Settings/details/PublishDashboardModal", () => ({
  PublishDashboardModal: ({ isOpen }) =>
    isOpen ? <div data-testid="publish" /> : null,
}));

jest.mock("../Settings/details/IconPicker", () => ({
  IconPicker: ({ onSelectIcon }) => (
    <button type="button" onClick={() => onSelectIcon("house")}>
      pick house
    </button>
  ),
}));
const mockProfiles = {
  profiles: [],
  active: null,
  hasProfiles: false,
  otherHolders: () => [],
  removeFromActive: jest.fn(async () => ({ success: true })),
};
jest.mock("../../hooks/useProfiles", () => ({
  useProfiles: () => mockProfiles,
}));

import { DashboardsPage } from "./DashboardsPage";
import { SettingsLeaveGuard } from "../Settings/settingsLeaveGuard";

const ks = {
  id: 7,
  name: "Kitchen Sink",
  menuId: 1,
  themeKey: "aurora",
  pages: [
    {
      id: "p1",
      name: "Overview",
      layout: [
        {
          id: 99,
          component: "LayoutGridContainer",
          dashboardId: 7,
          grid: { rows: 1, cols: 2, 1.1: {}, 1.2: {} },
          items: [
            {
              id: 1,
              uuidString: "w1",
              component: "trops.slack.ChannelMessages",
              dashboardId: 7,
            },
            {
              id: 2,
              uuidString: "w2",
              component: "trops.gmail.Inbox",
              dashboardId: 7,
            },
          ],
        },
      ],
    },
    {
      id: "p2",
      name: "Notes",
      layout: [
        { id: 3, uuidString: "w3", component: "Notepad", dashboardId: 7 },
      ],
    },
  ],
};
const sales = {
  id: 8,
  name: "Sales",
  menuId: 2,
  pages: [],
  layout: [],
  registryRef: {
    package: "@trops/sales",
    kind: "dashboard",
    version: "1.0.0",
    origin: "installed",
  },
  _dashboardConfig: {
    registryPackage: "sales",
    registryScope: "trops",
    version: "1.0.0",
    originalAuthor: "Trops",
  },
};
const loose = { id: 9, name: "Loose", menuId: null, pages: [], layout: [] };
const menuItems = [
  { id: 1, name: "Work" },
  { id: 2, name: "Experiments" },
];

function setup(props = {}) {
  const dashApi = props.dashApi || {
    saveWorkspace: jest.fn((appId, ws, ok) => ok && ok()),
    deleteWorkspace: jest.fn((appId, id, ok) => ok && ok()),
    saveMenuItem: jest.fn((appId, item, ok) => ok && ok(null, {})),
    deleteMenuItem: jest.fn((appId, id, ok) => ok && ok(null, {})),
  };
  const handlers = {
    onOpenWorkspace: jest.fn(),
    onOpenBotsView: jest.fn(),
    onOpenDashboardConfig: jest.fn(),
    onReloadWorkspaces: jest.fn(),
    onReloadMenuItems: jest.fn(),
    onNewDashboard: jest.fn(),
  };
  const setDirty = jest.fn();
  const tree = (more = {}) => (
    <SettingsLeaveGuard.Provider value={{ setDirty }}>
      <ThemeContext.Provider
        value={{
          currentTheme: { "text-neutral-light": "tok-strong" },
          themes: { aurora: { name: "Aurora" } },
          loadThemes: () => {},
        }}
      >
        <AppContext.Provider
          value={{
            providers: {
              "Slack Work": { type: "slack", isDefaultForType: true },
            },
          }}
        >
          <DashboardsPage
            workspaces={[sales, ks, loose]}
            menuItems={menuItems}
            dashApi={dashApi}
            credentials={{ appId: "app" }}
            {...handlers}
            {...props}
            {...more}
          />
        </AppContext.Provider>
      </ThemeContext.Provider>
    </SettingsLeaveGuard.Provider>
  );
  const { rerender } = render(tree());
  // The page again with new props (a reload, a ⌘K link).
  const update = (more) => rerender(tree(more));
  return { dashApi, setDirty, update, ...handlers };
}

const list = () => screen.getByRole("list", { name: "Dashboards" });
const detail = () => screen.getByTestId("dashboard-detail");
const rowNames = () =>
  within(list())
    .queryAllByTestId("dashboard-row")
    .map((r) => r.querySelector("[data-name]").textContent);
const pickDash = (name) =>
  fireEvent.click(
    within(list())
      .getAllByTestId("dashboard-row")
      .find((r) => r.querySelector("[data-name]").textContent === name)
      .querySelector("button"),
  );
const pickFolder = (name) =>
  fireEvent.click(
    within(list()).getByRole("button", { name: new RegExp(`^${name} folder`) }),
  );
const footer = () => screen.getByTestId("dashboards-save-bar");
const saveBtn = () => within(footer()).getByRole("button", { name: "Save" });
const discardBtn = () =>
  within(footer()).getByRole("button", { name: "Discard" });
const openMenu = () =>
  fireEvent.click(
    within(detail()).getByRole("button", { name: "More actions" }),
  );
const menuItem = (name) => within(detail()).getByRole("menuitem", { name });

// A drag's dataTransfer, as the browser hands it over.
function dataTransfer() {
  const data = {};
  return {
    types: [],
    setData(k, v) {
      data[k] = v;
      this.types = Object.keys(data);
    },
    getData: (k) => data[k],
    effectAllowed: "",
  };
}
function drag(name, onto) {
  const dt = dataTransfer();
  const row = within(list())
    .getAllByTestId("dashboard-row")
    .find((r) => r.querySelector("[data-name]").textContent === name);
  fireEvent.dragStart(row, { dataTransfer: dt });
  fireEvent.dragOver(onto, { dataTransfer: dt });
  fireEvent.drop(onto, { dataTransfer: dt });
}

afterEach(() => {
  mockProfiles.hasProfiles = false;
  mockProfiles.active = null;
  delete window.mainApi;
});

describe("DashboardsPage — list column", () => {
  it("has its heading, + New dashboard, search and All / Needs attention", () => {
    const h = setup();
    expect(
      screen.getByRole("heading", { name: "Dashboards" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+ New dashboard" }));
    expect(h.onNewDashboard).toHaveBeenCalled();
    expect(
      screen.getByPlaceholderText("Search dashboards"),
    ).toBeInTheDocument();
    const show = screen.getByRole("radiogroup", { name: "Show" });
    expect(
      within(show)
        .getAllByRole("radio")
        .map((b) => b.textContent),
    ).toEqual(["All", "Needs attention"]);
  });

  it("folders are group rows A–Z with a count, their dashboards under them, then Uncategorized", () => {
    setup();
    const groups = screen.getAllByTestId("dashboards-folder-group");
    expect(
      groups.map((g) => g.querySelector("[data-name]").textContent),
    ).toEqual(["Experiments", "Work"]);
    expect(groups[0]).toHaveTextContent("1 dashboard");
    expect(within(groups[1]).getAllByTestId("dashboard-row")).toHaveLength(1);
    expect(groups[1]).toHaveTextContent("Kitchen Sink");
    expect(screen.getByTestId("not-in-a-folder")).toHaveTextContent(
      "Uncategorized",
    );
    expect(rowNames()).toEqual(["Sales", "Kitchen Sink", "Loose"]);
  });

  it("a dashboard that needs attention shows how many things", () => {
    setup();
    // Gmail has no provider, and one bot approval is waiting.
    const badges = within(list()).getAllByTestId("dashboard-attention");
    expect(badges).toHaveLength(1);
    expect(badges[0]).toHaveTextContent("2");
    expect(
      within(list()).getByRole("button", {
        name: "Kitchen Sink: 2 things need attention",
      }),
    ).toBeInTheDocument();
  });

  it("Needs attention shows only those, under their folder", () => {
    setup();
    fireEvent.click(screen.getByRole("radio", { name: "Needs attention" }));
    expect(rowNames()).toEqual(["Kitchen Sink"]);
    expect(
      screen
        .getAllByTestId("dashboards-folder-group")
        .map((g) => g.querySelector("[data-name]").textContent),
    ).toEqual(["Work"]);
  });

  it("search matches dashboard, widget and folder names", () => {
    setup();
    const search = screen.getByPlaceholderText("Search dashboards");
    fireEvent.change(search, { target: { value: "gmail" } });
    expect(rowNames()).toEqual(["Kitchen Sink"]);
    fireEvent.change(search, { target: { value: "experiments" } });
    expect(rowNames()).toEqual(["Sales"]);
    fireEvent.change(search, { target: { value: "nothing like it" } });
    expect(screen.getByTestId("list-empty")).toHaveTextContent(
      "No dashboards match.",
    );
  });

  it("dragging a dashboard onto a folder moves it; onto Uncategorized takes it out", async () => {
    const h = setup();
    drag("Loose", screen.getByTestId("folder-1"));
    await waitFor(() =>
      expect(h.dashApi.saveWorkspace.mock.calls[0][1]).toMatchObject({
        id: 9,
        menuId: 1,
      }),
    );
    drag("Sales", screen.getByTestId("folder-none"));
    await waitFor(() =>
      expect(h.dashApi.saveWorkspace.mock.calls[1][1]).toMatchObject({
        id: 8,
        menuId: null,
      }),
    );
    // Onto its own folder: nothing.
    drag("Kitchen Sink", screen.getByTestId("folder-1"));
    expect(h.dashApi.saveWorkspace).toHaveBeenCalledTimes(2);
  });
});

describe("DashboardsPage — dashboard detail", () => {
  it("opens on the first dashboard: kicker, name in place, Open and ···", () => {
    const h = setup();
    const header = within(detail()).getByTestId("dashboard-header");
    expect(header).toHaveTextContent("Dashboard · in Experiments");
    expect(within(header).getByLabelText("Dashboard name")).toHaveValue(
      "Sales",
    );
    fireEvent.click(within(header).getByRole("button", { name: "Open" }));
    expect(h.onOpenWorkspace).toHaveBeenCalledWith(sales);
  });

  it("Not ready, Basics, Team and Widgets for a dashboard that needs attention", () => {
    const h = setup();
    pickDash("Kitchen Sink");
    const notReady = within(detail()).getByTestId("dashboard-not-ready");
    expect(notReady).toHaveTextContent("Not ready");
    expect(notReady).toHaveTextContent("has no Gmail connection");
    expect(notReady).toHaveTextContent("1 bot needs your approval");
    // The text sends you to Dashboard settings: it's right there.
    fireEvent.click(
      within(notReady).getByRole("button", { name: "Dashboard settings" }),
    );
    expect(h.onOpenDashboardConfig).toHaveBeenCalledWith(ks);

    const basics = within(detail()).getByTestId("dashboard-basics");
    expect(within(basics).getByLabelText("Folder")).toHaveValue("1");
    expect(within(basics).getByLabelText("Theme")).toHaveValue("aurora");

    const team = within(detail()).getByTestId("dashboard-team");
    expect(team).toHaveTextContent("Kitchen Sink Lead and 1 bot.");
    expect(team).toHaveTextContent("1 thing needs you.");
    fireEvent.click(within(team).getByRole("button", { name: "Open in Bots" }));
    expect(h.onOpenBotsView).toHaveBeenCalledWith(ks);

    const widgets = within(detail()).getByTestId("dashboard-widgets");
    const statuses = within(widgets)
      .getAllByTestId("dashboard-widget-row")
      .map((r) => r.textContent);
    expect(statuses).toHaveLength(3);
    expect(statuses.filter((t) => t.endsWith("Ready"))).toHaveLength(2);
    expect(statuses.some((t) => t.endsWith("Needs a Gmail connection"))).toBe(
      true,
    );
    expect(widgets).toHaveTextContent(
      "Change the layout from the dashboard itself (Edit layout).",
    );
  });

  it("a ready dashboard has no Not ready section, and says where it isn't filed", () => {
    setup();
    pickDash("Loose");
    expect(
      within(detail()).queryByTestId("dashboard-not-ready"),
    ).not.toBeInTheDocument();
    expect(within(detail()).getByTestId("dashboard-header")).toHaveTextContent(
      "Dashboard · Uncategorized",
    );
    expect(within(detail()).getByTestId("dashboard-team")).toHaveTextContent(
      "No bots yet.",
    );
    expect(within(detail()).getByTestId("dashboard-widgets")).toHaveTextContent(
      "No widgets yet.",
    );
  });

  it("renaming in place, then Save, saves the name; Discard puts it back", async () => {
    const h = setup();
    expect(screen.getByTestId("dashboards-changes")).toHaveTextContent(
      "No unsaved changes",
    );
    expect(saveBtn()).toBeDisabled();
    fireEvent.change(within(detail()).getByLabelText("Dashboard name"), {
      target: { value: "Sales 2" },
    });
    expect(screen.getByTestId("dashboards-changes")).toHaveTextContent(
      "Unsaved changes",
    );
    expect(h.setDirty).toHaveBeenLastCalledWith(true);
    fireEvent.click(discardBtn());
    expect(within(detail()).getByLabelText("Dashboard name")).toHaveValue(
      "Sales",
    );
    fireEvent.change(within(detail()).getByLabelText("Dashboard name"), {
      target: { value: "Sales 2" },
    });
    fireEvent.click(saveBtn());
    await waitFor(() =>
      expect(h.dashApi.saveWorkspace.mock.calls[0][1].name).toBe("Sales 2"),
    );
    await waitFor(() => expect(h.onReloadWorkspaces).toHaveBeenCalled());
    await waitFor(() => expect(h.setDirty).toHaveBeenLastCalledWith(false));
  });

  it("Folder and Theme wait for Save, then save together", async () => {
    const h = setup();
    pickDash("Kitchen Sink");
    fireEvent.change(within(detail()).getByLabelText("Folder"), {
      target: { value: "" },
    });
    fireEvent.change(within(detail()).getByLabelText("Theme"), {
      target: { value: "" },
    });
    expect(h.dashApi.saveWorkspace).not.toHaveBeenCalled();
    fireEvent.click(saveBtn());
    await waitFor(() =>
      expect(h.dashApi.saveWorkspace.mock.calls[0][1]).toMatchObject({
        id: 7,
        menuId: null,
        themeKey: null,
      }),
    );
  });

  it("··· has Duplicate and Export ZIP (with and without bots), Publish…, Dashboard settings… and Delete dashboard… in red", () => {
    setup();
    pickDash("Kitchen Sink");
    openMenu();
    expect(
      within(detail())
        .getAllByRole("menuitem")
        .map((m) => m.textContent),
    ).toEqual([
      "Duplicate",
      "Duplicate without bots",
      "Export ZIP with bots",
      "Export ZIP without bots",
      "Publish…",
      "Dashboard settings…",
      "Delete dashboard…",
    ]);
    expect(menuItem("Delete dashboard…").querySelector("span")).toHaveClass(
      "text-red-400",
    );
    expect(menuItem("Duplicate").querySelector("span")).not.toHaveClass(
      "text-red-400",
    );
  });

  it("Export ZIP needs a sign-in, and stops at a connection only here", async () => {
    const exportDashboardConfig = jest.fn(async () => ({
      success: false,
      connectionProblems: [{ name: "Orders", text: "Only on your Mac." }],
    }));
    window.mainApi = { dashboardConfig: { exportDashboardConfig } };
    setup();
    pickDash("Kitchen Sink");
    mockEnsureAuthed.mockResolvedValueOnce(false);
    openMenu();
    fireEvent.click(menuItem("Export ZIP with bots"));
    await waitFor(() => expect(mockEnsureAuthed).toHaveBeenCalled());
    expect(exportDashboardConfig).not.toHaveBeenCalled();

    openMenu();
    fireEvent.click(menuItem("Export ZIP with bots"));
    expect(
      await screen.findByText("This dashboard can't be exported yet"),
    ).toBeInTheDocument();
    expect(screen.getByText("Only on your Mac.")).toBeInTheDocument();
  });

  it("Duplicate brings the bots; Duplicate without bots doesn't", async () => {
    const save = jest.fn(async (b) => ({ id: "copy1", ...b }));
    window.mainApi = {
      bots: {
        save,
        list: async () => [
          { id: "b1", name: "Digest", workspaceId: 7, instructions: "x" },
        ],
      },
    };
    const h = setup();
    pickDash("Kitchen Sink");
    openMenu();
    fireEvent.click(menuItem("Duplicate"));
    await waitFor(() => expect(h.dashApi.saveWorkspace).toHaveBeenCalled());
    const copy = h.dashApi.saveWorkspace.mock.calls[0][1];
    expect(copy.name).toBe("Kitchen Sink (Copy)");
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Digest", workspaceId: String(copy.id) }),
    );

    save.mockClear();
    openMenu();
    fireEvent.click(menuItem("Duplicate without bots"));
    await waitFor(() =>
      expect(h.dashApi.saveWorkspace).toHaveBeenCalledTimes(2),
    );
    expect(save).not.toHaveBeenCalled();
  });

  it("every ··· action works", async () => {
    const exportDashboardConfig = jest.fn(async () => ({ success: true }));
    window.mainApi = { dashboardConfig: { exportDashboardConfig } };
    const h = setup();
    pickDash("Kitchen Sink");
    openMenu();
    fireEvent.click(menuItem("Export ZIP with bots"));
    await waitFor(() =>
      expect(exportDashboardConfig).toHaveBeenCalledWith("app", 7, {
        includeBots: true,
      }),
    );
    openMenu();
    fireEvent.click(menuItem("Export ZIP without bots"));
    await waitFor(() =>
      expect(exportDashboardConfig).toHaveBeenLastCalledWith("app", 7, {
        includeBots: false,
      }),
    );
    openMenu();
    fireEvent.click(menuItem("Publish…"));
    expect(screen.getByTestId("publish")).toBeInTheDocument();
    openMenu();
    fireEvent.click(menuItem("Dashboard settings…"));
    expect(h.onOpenDashboardConfig).toHaveBeenCalledWith(ks);

    pickDash("Sales");
    openMenu();
    // No bots: one Export ZIP.
    expect(
      within(detail()).queryByRole("menuitem", {
        name: "Export ZIP without bots",
      }),
    ).not.toBeInTheDocument();
    fireEvent.click(menuItem("Duplicate"));
    await waitFor(() =>
      expect(h.dashApi.saveWorkspace.mock.calls[0][1].name).toBe(
        "Sales (Copy)",
      ),
    );
    // The copy isn't the registry package the original came from.
    expect(
      h.dashApi.saveWorkspace.mock.calls[0][1].registryRef,
    ).toBeUndefined();

    openMenu();
    fireEvent.click(menuItem("Delete dashboard…"));
    const confirm = screen.getByTestId("confirmation-modal");
    expect(confirm).toHaveTextContent('Delete "Sales"?');
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(h.dashApi.deleteWorkspace).toHaveBeenCalledWith(
        "app",
        8,
        expect.any(Function),
        expect.any(Function),
      ),
    );
  });

  it("with profiles, ··· has Remove from <profile>", async () => {
    mockProfiles.hasProfiles = true;
    mockProfiles.active = { name: "Work" };
    setup();
    openMenu();
    fireEvent.click(menuItem("Remove from Work"));
    const confirm = screen.getByTestId("confirmation-modal");
    fireEvent.click(within(confirm).getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(mockProfiles.removeFromActive).toHaveBeenCalledWith(
        "dashboards",
        8,
      ),
    );
  });

  it("a registry dashboard says where it came from, with its rating", () => {
    setup();
    expect(within(detail()).getByTestId("dashboard-basics")).toHaveTextContent(
      "Imported from the registry: sales",
    );
    expect(within(detail()).getByTestId("rating")).toBeInTheDocument();
  });
});

describe("DashboardsPage — folder detail", () => {
  it("+ New folder at the foot of the list opens a new folder", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "+ New folder" }));
    expect(within(detail()).getByTestId("folder-header")).toHaveTextContent(
      "New folder",
    );
  });

  it("a folder: kicker, name in place, its dashboards with Open, a trash icon", () => {
    const h = setup();
    pickFolder("Work");
    const header = within(detail()).getByTestId("folder-header");
    expect(header).toHaveTextContent("Folder");
    expect(within(header).getByLabelText("Folder name")).toHaveValue("Work");
    const rows = within(detail()).getAllByTestId("folder-dashboard-row");
    expect(rows.map((r) => r.textContent)).toEqual(["Kitchen SinkOpen"]);
    fireEvent.click(
      within(detail()).getByRole("button", { name: "Open Kitchen Sink" }),
    );
    expect(h.onOpenWorkspace).toHaveBeenCalledWith(ks);
    expect(detail()).toHaveTextContent(
      "Deleting a folder keeps its dashboards; they move to Uncategorized.",
    );
  });

  it("renaming a folder in place, and its icon, saves with Save", async () => {
    const h = setup();
    pickFolder("Work");
    fireEvent.change(within(detail()).getByLabelText("Folder name"), {
      target: { value: "Office" },
    });
    fireEvent.click(
      within(detail()).getByRole("button", { name: "Change icon" }),
    );
    fireEvent.click(
      within(detail()).getByRole("button", { name: "pick house" }),
    );
    expect(h.dashApi.saveMenuItem).not.toHaveBeenCalled();
    fireEvent.click(saveBtn());
    await waitFor(() =>
      expect(h.dashApi.saveMenuItem.mock.calls[0][1]).toEqual({
        id: 1,
        name: "Office",
        icon: "house",
      }),
    );
    await waitFor(() => expect(h.onReloadMenuItems).toHaveBeenCalled());
  });

  it("Delete folder confirms; its dashboards stay (they move to Uncategorized)", async () => {
    const h = setup();
    pickFolder("Work");
    fireEvent.click(
      within(detail()).getByRole("button", { name: "Delete folder" }),
    );
    const confirm = screen.getByTestId("confirmation-modal");
    expect(confirm).toHaveTextContent(
      "Its 1 dashboard stays — it moves to Uncategorized.",
    );
    fireEvent.click(
      within(confirm).getByRole("button", { name: "Delete folder" }),
    );
    await waitFor(() =>
      expect(h.dashApi.deleteMenuItem).toHaveBeenCalledWith(
        "app",
        1,
        expect.any(Function),
        expect.any(Function),
      ),
    );
    expect(h.dashApi.saveWorkspace).not.toHaveBeenCalled();
    expect(h.onReloadWorkspaces).toHaveBeenCalled();
  });

  it("a folder link opens on that folder", () => {
    setup({ folderLink: { folder: "2", nonce: 1 } });
    expect(within(detail()).getByLabelText("Folder name")).toHaveValue(
      "Experiments",
    );
  });

  it("a New folder link (⌘K) opens a new folder; Create saves it", async () => {
    const h = setup({ folderLink: { newFolder: true, nonce: 1 } });
    expect(within(detail()).getByTestId("folder-header")).toHaveTextContent(
      "New folder",
    );
    const create = within(footer()).getByRole("button", { name: "Create" });
    expect(create).toBeDisabled();
    fireEvent.change(within(detail()).getByLabelText("Folder name"), {
      target: { value: "Home" },
    });
    fireEvent.click(create);
    await waitFor(() =>
      expect(h.dashApi.saveMenuItem.mock.calls[0][1]).toMatchObject({
        name: "Home",
        icon: "folder",
      }),
    );
  });
});

describe("DashboardsPage — unsaved changes", () => {
  const edit = () =>
    fireEvent.change(within(detail()).getByLabelText("Dashboard name"), {
      target: { value: "Sales 2" },
    });

  it("picking another item asks first; Cancel keeps the edit, Discard moves on", () => {
    setup();
    edit();
    pickDash("Loose");
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Discard unsaved changes?");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(within(detail()).getByLabelText("Dashboard name")).toHaveValue(
      "Sales 2",
    );
    pickFolder("Work");
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByRole("button", {
        name: "Discard",
      }),
    );
    expect(within(detail()).getByLabelText("Folder name")).toHaveValue("Work");
  });

  it("the search and the filter ask first too", () => {
    setup();
    edit();
    fireEvent.change(screen.getByPlaceholderText("Search dashboards"), {
      target: { value: "loo" },
    });
    expect(screen.getByTestId("confirmation-modal")).toHaveTextContent(
      "Discard unsaved changes?",
    );
    expect(rowNames()).toHaveLength(3);
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByRole("button", {
        name: "Discard",
      }),
    );
    expect(rowNames()).toEqual(["Loose"]);
    fireEvent.change(within(detail()).getByLabelText("Dashboard name"), {
      target: { value: "Loose 2" },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Needs attention" }));
    expect(screen.getByTestId("confirmation-modal")).toHaveTextContent(
      "Discard unsaved changes?",
    );
  });

  it("⌘K New folder asks first; Cancel keeps the edit, Discard opens it", () => {
    const h = setup();
    edit();
    h.update({ folderLink: { newFolder: true, nonce: 2 } });
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Discard unsaved changes?");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(within(detail()).getByLabelText("Dashboard name")).toHaveValue(
      "Sales 2",
    );
    h.update({ folderLink: { newFolder: true, nonce: 3 } });
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByRole("button", {
        name: "Discard",
      }),
    );
    expect(within(detail()).getByTestId("folder-header")).toHaveTextContent(
      "New folder",
    );
  });

  it("dragging a dashboard while there are edits asks first and moves nothing on Cancel", () => {
    const h = setup();
    edit();
    drag("Loose", screen.getByTestId("folder-1"));
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Discard unsaved changes?");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(h.dashApi.saveWorkspace).not.toHaveBeenCalled();
    expect(within(detail()).getByLabelText("Dashboard name")).toHaveValue(
      "Sales 2",
    );
  });

  it("the first edit pins the shown dashboard: a list that reorders keeps it and its edits", () => {
    const h = setup();
    // Nothing clicked: the detail shows the list's first dashboard.
    edit();
    // A newer dashboard arrives in the same folder and sorts first.
    const newer = {
      id: 10,
      name: "Newer",
      menuId: 2,
      pages: [],
      layout: [],
      updatedAt: "2999-01-01T00:00:00Z",
    };
    h.update({ workspaces: [newer, sales, ks, loose] });
    expect(rowNames()[0]).toBe("Newer");
    expect(within(detail()).getByLabelText("Dashboard name")).toHaveValue(
      "Sales 2",
    );
  });

  it("tells the Settings window, so closing Settings asks first", () => {
    const h = setup();
    edit();
    expect(h.setDirty).toHaveBeenLastCalledWith(true);
  });
});
