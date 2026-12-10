/**
 * WidgetsPage — Settings › Widgets as the Library board draws it
 * (DASH-317; before it DASH-300 and NAV-008): Build a widget and Browse
 * registry, the widget just built, "Built into Dash" cards and the
 * installed widgets as rows, each with "Add to <dashboard>"; a row opens
 * its package's detail in place (and a widget's from there).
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

jest.mock("../../ComponentManager", () => ({ ComponentManager: {} }));

const mockUninstall = jest.fn().mockResolvedValue(true);
const mockRefresh = jest.fn().mockResolvedValue();
jest.mock("../../hooks/useInstalledWidgets", () => {
  const actual = jest.requireActual("../../hooks/useInstalledWidgets");
  return {
    ...actual,
    useInstalledWidgets: () => ({
      widgets: mockWidgets(),
      isLoading: false,
      error: null,
      uninstallWidget: mockUninstall,
      refresh: mockRefresh,
    }),
  };
});
let mockSlackChecks = { ok: true, problems: [] };
let mockExtraWidgets = [];
function mockWidgets() {
  return [
    ...mockExtraWidgets,
    {
      name: "trops.slack.Channels",
      displayName: "Slack Channels",
      packageId: "@trops/slack",
      version: "1.2.0",
      source: "installed",
      kind: "installed",
      path: "/w/slack",
      build: "developer",
      checks: mockSlackChecks,
      providers: [
        { type: "slack", requiredTools: ["list_channels"], required: true },
      ],
      componentNames: ["trops.slack.Channels"],
    },
    {
      name: "trops.slack.Messages",
      displayName: "Channel Messages",
      description: "Recent messages in a channel",
      packageId: "@trops/slack",
      version: "1.2.0",
      source: "installed",
      kind: "installed",
      providers: [],
      componentNames: ["trops.slack.Messages"],
    },
    {
      name: "acme.chart.Bar",
      displayName: "Bar Chart",
      packageId: "@acme/charts",
      version: "0.3.1",
      source: "installed",
      kind: "installed",
      build: "dash",
      checks: {
        ok: false,
        problems: ["Bar: line 3: <Modal> isn't allowed in a widget"],
      },
      providers: [],
      componentNames: ["acme.chart.Bar"],
    },
    {
      name: "ai-built.draft-x.Thing",
      displayName: "Thing",
      packageId: "@ai-built/draft-x",
      source: "installed",
      kind: "draft",
      draftId: "x",
      providers: [],
      componentNames: ["ai-built.draft-x.Thing"],
    },
    {
      name: "Notepad",
      displayName: "Notepad",
      package: "Dash Samples",
      source: "builtin",
      kind: "installed",
      providers: [],
      componentNames: ["Notepad"],
    },
  ];
}

const mockUpdateWidget = jest.fn().mockResolvedValue(true);
const mockUpdatePackages = jest.fn();
// The update in progress (a widget name) and its error, per test.
let mockIsUpdating = null;
let mockUpdateError = null;
let mockUpdateAllConfirm = null;
jest.mock("../../hooks/useWidgetUpdates", () => ({
  useWidgetUpdates: () => ({
    updates: new Map([["trops.slack.Channels", { latestVersion: "1.3.0" }]]),
    packagesWithUpdates: [{ packageName: "@trops/slack" }],
    isChecking: false,
    updateWidget: mockUpdateWidget,
    updatePackages: mockUpdatePackages,
    batchStatus: {},
    isBatchUpdating: false,
    isUpdating: mockIsUpdating,
    updateError: mockUpdateError,
    pendingPreflight: null,
    resolvePreflight: jest.fn(),
  }),
}));
const mockEnsureAuthed = jest.fn().mockResolvedValue(true);
jest.mock("../../hooks/useRegistryAuthGate", () => ({
  isRegistryAuthError: jest.requireActual("../../hooks/useRegistryAuthGate")
    .isRegistryAuthError,
  useRegistryAuthGate: () => ({
    ensureAuthed: mockEnsureAuthed,
    authGate: null,
  }),
}));
jest.mock("../Settings/details/InstallWidgetPicker", () => ({
  InstallWidgetPicker: ({ onSelect }) => (
    <div data-testid="install-picker">
      <button onClick={() => onSelect("zip")}>pick-zip</button>
      <button onClick={() => onSelect("dash-team")}>pick-dash-team</button>
      <button onClick={() => onSelect("builder")}>pick-builder</button>
      <button onClick={() => onSelect("discover")}>pick-discover</button>
    </div>
  ),
}));
jest.mock("../Settings/details/DiscoverWidgetsDetail", () => ({
  DiscoverWidgetsDetail: () => <div data-testid="discover" />,
}));
jest.mock("../Settings/details/InstallProgressModal", () => ({
  InstallProgressModal: () => null,
}));
jest.mock("../Settings/details/PublishWidgetModal", () => ({
  PublishWidgetModal: ({ isOpen, widget }) =>
    isOpen ? <div data-testid="publish">{widget.packageId}</div> : null,
}));
jest.mock("../Settings/sections/UpdateAllWidgetsModal", () => ({
  UpdateAllWidgetsModal: ({ isOpen, onConfirm }) => {
    mockUpdateAllConfirm = onConfirm;
    return isOpen ? <div data-testid="update-all" /> : null;
  },
}));
jest.mock("../WidgetPreflightReview", () => ({
  WidgetPreflightReview: () => null,
}));
const mockInstallFromZip = jest.fn().mockResolvedValue();
// Signed in as "trops", who has published @trops/slack v1.2.0.
let mockIdentity = null;
jest.mock("./useRegistryIdentity", () => ({
  useRegistryIdentity: () => mockIdentity,
}));
function mockSignedInAs(username, published = {}) {
  mockIdentity = {
    username,
    signedIn: !!username,
    publishedVersion: (id) => published[id] || null,
    refresh: () => {},
  };
}
// The live preview has its own tests; here it just reports its props.
jest.mock("./WidgetPreview", () => ({
  WidgetPreview: ({ widget, onSetUpProvider }) => (
    <div data-testid="widget-preview">
      {widget.name}
      <button onClick={() => onSetUpProvider("slack", "mcp")}>
        preview-setup
      </button>
    </div>
  ),
}));
let mockReplace = null;
const mockConfirmReplace = jest.fn();
const mockCancelReplace = jest.fn();
jest.mock("./useWidgetInstall", () => ({
  useWidgetInstall: () => ({
    replace: mockReplace,
    confirmReplace: mockConfirmReplace,
    cancelReplace: mockCancelReplace,
    progress: { open: false, complete: false, widgets: [] },
    result: { status: "success", message: 'Widget "weather" installed.' },
    installFromZip: mockInstallFromZip,
    loadFolder: jest.fn(),
    closeProgress: jest.fn(),
    clearResult: jest.fn(),
  }),
}));

import { WidgetsPage } from "./WidgetsPage";
import { AppContext } from "../../Context/App/AppContext";
import { SettingsFooterSlot } from "../Settings/SettingsSaveBar";

// The app's providers: a Slack one that starts when used.
let mockProviders = {
  "Slack Work": { type: "slack", providerClass: "mcp", mcpConfig: {} },
};

const workspaces = [
  {
    id: 1,
    name: "Kitchen Sink",
    layout: [{ component: "trops.slack.Messages" }, { component: "Notepad" }],
  },
];

function setup(props = {}) {
  const drafts = { delete: jest.fn().mockResolvedValue(true) };
  window.mainApi = { drafts, shell: { openPath: jest.fn() } };
  const onOpenWorkspace = jest.fn();
  const onOpenPrivacySettings = jest.fn();
  const onOpenAppSettings = jest.fn();
  const utils = render(
    <AppContext.Provider value={{ providers: mockProviders }}>
      <WidgetsPage
        workspaces={workspaces}
        credentials={{ appId: "app" }}
        onOpenWorkspace={onOpenWorkspace}
        onOpenPrivacySettings={onOpenPrivacySettings}
        onOpenAppSettings={onOpenAppSettings}
        {...props}
      />
    </AppContext.Provider>,
  );
  return {
    ...utils,
    drafts,
    onOpenWorkspace,
    onOpenPrivacySettings,
    onOpenAppSettings,
  };
}

const installedList = () =>
  screen.getByRole("list", { name: "Installed widgets" });
const detail = () => screen.getByTestId("widget-detail");
const installedRows = () =>
  within(installedList())
    .queryAllByTestId("widget-row")
    .map((r) => r.querySelector("[data-name]").textContent);
const rowOf = (title) =>
  within(installedList())
    .getAllByTestId("widget-row")
    .find((r) => r.querySelector("[data-name]").textContent === title);
// A package opens from one of its widgets (a row, or a built-in card).
const PKG_WIDGET = {
  "@trops/slack": "Slack Channels",
  "@acme/charts": "Bar Chart",
  "Thing (draft)": "Thing",
  "QaDraft (draft)": "QaDraft",
  "Dash Samples": "Notepad",
};
const backToPage = () => {
  const back = screen.queryByRole("button", { name: "\u2190 Widgets" });
  if (back) fireEvent.click(back);
};
const openPkg = (label) => {
  backToPage();
  fireEvent.click(
    screen.getByRole("button", {
      name: `${PKG_WIDGET[label]}: open its package`,
    }),
  );
};
// A widget's detail: its package, then Open on it.
const PKG_OF = {
  "Slack Channels": "@trops/slack",
  "Channel Messages": "@trops/slack",
  Notepad: "Dash Samples",
};
const openWidget = (title) => {
  openPkg(PKG_OF[title]);
  fireEvent.click(
    within(detail()).getByRole("button", { name: `Open ${title}` }),
  );
};
const header = () => within(detail()).getByTestId("widgets-detail-header");
const openMenu = () =>
  fireEvent.click(
    within(header()).getByRole("button", { name: "More actions" }),
  );
const menuItems = () =>
  within(detail())
    .queryAllByRole("menuitem")
    .map((m) => m.textContent);

beforeEach(() => {
  jest.clearAllMocks();
  mockSignedInAs("trops", { "@trops/slack": "1.2.0" });
});
afterEach(() => {
  delete window.mainApi;
});

describe("WidgetsPage — the Library board (DASH-317)", () => {
  it("'Widgets' with Build a widget and Browse registry; no search or filters", () => {
    setup();
    expect(
      screen.getByRole("heading", { name: "Widgets", level: 2 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Build a widget" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Browse registry" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    // Nothing is open until a widget is picked.
    expect(screen.queryByTestId("widget-detail")).toBeNull();
  });

  it("Built into Dash: the built-in widgets as cards", () => {
    setup();
    const cards = within(
      screen.getByRole("list", { name: "Built into Dash" }),
    ).getAllByTestId("builtin-widget-card");
    expect(cards.map((c) => c.textContent)).toEqual(["Notepad"]);
  });

  it("Installed: a row per widget, with its providers, where it's used and its tags", () => {
    setup();
    expect(installedRows()).toEqual([
      "Bar Chart",
      "Channel Messages",
      "Slack Channels",
      "Thing",
    ]);
    expect(rowOf("Channel Messages")).toHaveTextContent("on Kitchen Sink");
    expect(rowOf("Slack Channels")).toHaveTextContent(
      "Slack · not on a dashboard",
    );
    expect(
      within(rowOf("Slack Channels")).getByTestId("package-update"),
    ).toHaveTextContent("Update");
    expect(
      within(rowOf("Bar Chart")).getByTestId("package-checks-failed"),
    ).toHaveTextContent("Fix");
    expect(rowOf("Thing")).toHaveTextContent("Draft");
  });

  it("Add to <dashboard> adds the widget to the dashboard in front; not a draft", () => {
    const onAddWidget = jest.fn();
    setup({
      currentWorkspaceId: 1,
      currentWorkspaceName: "Kitchen Sink",
      onAddWidget,
    });
    fireEvent.click(
      within(rowOf("Channel Messages")).getByRole("button", {
        name: "Add to Kitchen Sink",
      }),
    );
    expect(onAddWidget).toHaveBeenCalledWith("trops.slack.Messages");
    fireEvent.click(
      within(screen.getByTestId("builtin-widget-card")).getByRole("button", {
        name: "Add to Kitchen Sink",
      }),
    );
    expect(onAddWidget).toHaveBeenLastCalledWith("Notepad");
    expect(
      within(rowOf("Thing")).queryByRole("button", { name: /^Add to/ }),
    ).toBeNull();
  });

  it("no dashboard in front: no Add buttons", () => {
    setup();
    expect(screen.queryByRole("button", { name: /^Add to/ })).toBeNull();
  });

  it("Just built: the newest widget Dash built today, not on this dashboard yet", () => {
    mockExtraWidgets = [
      {
        name: "ai-built.release.Checklist",
        displayName: "Release checklist",
        packageId: "@ai-built/release",
        version: "1.0.0",
        builtAt: new Date().toISOString(),
        source: "installed",
        kind: "installed",
        providers: [],
        componentNames: ["ai-built.release.Checklist"],
      },
    ];
    const onAddWidget = jest.fn();
    setup({
      currentWorkspaceId: 1,
      currentWorkspaceName: "Kitchen Sink",
      onAddWidget,
    });
    const fresh = screen.getByTestId("just-built");
    expect(fresh).toHaveTextContent("Just built");
    expect(fresh).toHaveTextContent("Release checklist");
    fireEvent.click(
      within(fresh).getByRole("button", { name: "Add to Kitchen Sink" }),
    );
    expect(onAddWidget).toHaveBeenCalledWith("ai-built.release.Checklist");
    fireEvent.click(within(fresh).getByRole("button", { name: "Preview" }));
    expect(header()).toHaveTextContent("Widget · from @ai-built/release");
    mockExtraWidgets = [];
  });

  it("a row opens its package in place; ← Widgets goes back", () => {
    setup();
    openPkg("@trops/slack");
    expect(header()).toHaveTextContent("Package · v1.2.0 · yours · published");
    expect(header()).toHaveTextContent("@trops/slack");
    expect(
      screen.queryByRole("list", { name: "Installed widgets" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "\u2190 Widgets" }));
    expect(screen.queryByTestId("widget-detail")).toBeNull();
    expect(installedRows()).toContain("Slack Channels");
  });

  it("no footer note (the board has no footer)", () => {
    const note = document.createElement("div");
    const drafts = { delete: jest.fn() };
    window.mainApi = { drafts, shell: { openPath: jest.fn() } };
    render(
      <SettingsFooterSlot.Provider value={{ note, actions: null }}>
        <WidgetsPage workspaces={workspaces} />
      </SettingsFooterSlot.Provider>,
    );
    expect(note).toBeEmptyDOMElement();
    expect(screen.queryByTestId("settings-save-bar")).toBeNull();
  });
});

describe("WidgetsPage — Build a widget, Browse registry, ⋯", () => {
  const build = (label) => {
    fireEvent.click(screen.getByRole("button", { name: "Build a widget" }));
    fireEvent.click(screen.getByRole("menuitem", { name: label }));
  };

  it("Build a widget: with AI, or by hand", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Build a widget" }));
    expect(
      within(screen.getByTestId("build-widget-menu"))
        .getAllByRole("menuitem")
        .map((m) => m.textContent),
    ).toEqual(["Make with AI", "Build it by hand"]);
  });

  it("Browse registry opens the registry search; ← Widgets goes back", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Browse registry" }));
    expect(screen.getByTestId("discover")).toBeInTheDocument();
    backToPage();
    expect(screen.queryByTestId("discover")).toBeNull();
  });

  it("Make with AI opens a Dash Lead conversation about a widget (6c)", () => {
    setup();
    const details = [];
    const onEvent = (e) => details.push(e.detail);
    window.addEventListener("dash:open-workspace", onEvent);
    build("Make with AI");
    window.removeEventListener("dash:open-workspace", onEvent);
    expect(details).toEqual([
      { key: "role:dashlead", making: { kind: "widget", from: "widgets" } },
    ]);
  });

  it("Build it by hand opens the Widget Builder", () => {
    setup();
    let fired = false;
    const onEvent = () => {
      fired = true;
    };
    window.addEventListener("dash:open-widget-builder", onEvent);
    build("Build it by hand");
    window.removeEventListener("dash:open-widget-builder", onEvent);
    expect(fired).toBe(true);
  });

  it("⋯ › Install from a file installs, then says what it did", async () => {
    setup();
    fireEvent.click(
      screen.getByRole("button", { name: "More ways to add a widget" }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Install from a file/ }),
    );
    await waitFor(() => expect(mockInstallFromZip).toHaveBeenCalled());
    expect(
      await screen.findByText('Widget "weather" installed.'),
    ).toBeInTheDocument();
    // Install another: every way in, in place.
    fireEvent.click(screen.getByText("Install another"));
    expect(screen.getByTestId("install-picker")).toBeInTheDocument();
  });
});

describe("WidgetsPage package detail (DASH-300)", () => {
  it("flat sections: About, Widgets in it, Needs providers (with status), Permissions", () => {
    const { onOpenAppSettings, onOpenPrivacySettings } = setup();
    openPkg("@trops/slack");
    const d = detail();
    expect(within(d).getByTestId("package-about")).toHaveTextContent(
      "Recent messages in a channel",
    );
    expect(
      within(within(d).getByTestId("package-widgets"))
        .getAllByTestId("package-widget")
        .map((r) => r.textContent),
    ).toEqual(["Slack ChannelsNot usedOpen", "Channel MessagesOn 1Open"]);
    // Open on a widget: its detail.
    fireEvent.click(
      within(d).getByRole("button", { name: "Open Channel Messages" }),
    );
    expect(header()).toHaveTextContent("Widget · from @trops/slack");
    openPkg("@trops/slack");
    const needs = within(detail()).getByTestId("needs-providers");
    expect(needs).toHaveTextContent("slackStarts when used");
    fireEvent.click(
      within(needs).getByRole("button", { name: "Open Slack Work" }),
    );
    expect(onOpenAppSettings).toHaveBeenCalledWith("providers", "Slack Work");
    const perms = within(detail()).getByTestId("package-permissions");
    expect(perms).toHaveTextContent("Reaches slack through its provider.");
    fireEvent.click(
      within(perms).getByRole("button", {
        name: "Manage in Permissions & approvals",
      }),
    );
    expect(onOpenPrivacySettings).toHaveBeenCalled();
  });

  it("a provider that isn't set up says so, with Set up", () => {
    mockProviders = {};
    setup();
    openPkg("@trops/slack");
    const events = [];
    const onEvent = (e) => events.push(e.detail);
    window.addEventListener("dash:open-settings-create-provider", onEvent);
    const needs = within(detail()).getByTestId("needs-providers");
    expect(needs).toHaveTextContent("slackNot set up");
    fireEvent.click(
      within(needs).getByRole("button", { name: "Set up slack" }),
    );
    window.removeEventListener("dash:open-settings-create-provider", onEvent);
    expect(events).toEqual([{ type: "slack", providerClass: null }]);
    mockProviders = {
      "Slack Work": { type: "slack", providerClass: "mcp", mcpConfig: {} },
    };
  });

  it("an update is the main button, and updates without asking to sign in", async () => {
    setup();
    openPkg("@trops/slack");
    fireEvent.click(
      within(header()).getByRole("button", { name: "Update to v1.3.0" }),
    );
    await waitFor(() =>
      expect(mockUpdateWidget).toHaveBeenCalledWith("trops.slack.Channels", {
        throwOnError: true,
      }),
    );
    expect(mockEnsureAuthed).not.toHaveBeenCalled();
  });

  it("when the registry asks for a sign-in, asks and updates again", async () => {
    mockUpdateWidget.mockRejectedValueOnce(
      new Error("Sign in to the Dash registry to install this."),
    );
    setup();
    openPkg("@trops/slack");
    fireEvent.click(
      within(header()).getByRole("button", { name: "Update to v1.3.0" }),
    );
    await waitFor(() => expect(mockUpdateWidget).toHaveBeenCalledTimes(2));
    expect(mockEnsureAuthed).toHaveBeenCalled();
    expect(mockUpdateWidget).toHaveBeenLastCalledWith("trops.slack.Channels");
  });

  it("while it updates, the main button says Updating… and is off", () => {
    mockIsUpdating = "trops.slack.Messages";
    setup();
    openPkg("@trops/slack");
    expect(
      within(header()).getByRole("button", { name: "Updating…" }),
    ).toBeDisabled();
    mockIsUpdating = null;
  });

  it("an update that failed says why, under the header", () => {
    mockUpdateError = "The registry couldn't be reached.";
    setup();
    openPkg("@trops/slack");
    expect(
      within(detail()).getByText("The registry couldn't be reached."),
    ).toBeInTheDocument();
    // Only on the package with the update.
    openPkg("@acme/charts");
    expect(
      within(detail()).queryByText("The registry couldn't be reached."),
    ).toBeNull();
    mockUpdateError = null;
  });

  it("··· holds View code, Open in Finder, Publish new version… and Uninstall package…", () => {
    setup();
    openPkg("@trops/slack");
    openMenu();
    expect(menuItems()).toEqual([
      "View code",
      "Open in Finder",
      "Publish new version…",
      "Uninstall package…",
    ]);
    // Uninstall is in the error colour, under a line.
    const items = within(detail()).getByRole("menu").children;
    expect(items[items.length - 2]).toHaveAttribute("role", "separator");
    expect(
      within(detail())
        .getByRole("menuitem", { name: "Uninstall package…" })
        .querySelector("span"),
    ).toHaveClass("text-red-400");
    fireEvent.click(
      within(detail()).getByRole("menuitem", { name: "Open in Finder" }),
    );
    expect(window.mainApi.shell.openPath).toHaveBeenCalledWith("/w/slack");
    openMenu();
    fireEvent.click(
      within(detail()).getByRole("menuitem", { name: "Publish new version…" }),
    );
    expect(screen.getByTestId("publish")).toHaveTextContent("@trops/slack");
    expect(within(detail()).getByTestId("package-about")).toHaveTextContent(
      "Published v1.2.0 · installed v1.2.0",
    );
  });

  it("View code opens the code it runs", () => {
    setup();
    openPkg("@trops/slack");
    openMenu();
    fireEvent.click(
      within(detail()).getByRole("menuitem", { name: "View code" }),
    );
    expect(
      screen.getByRole("dialog", { name: "slack code" }),
    ).toBeInTheDocument();
  });

  it("Uninstall package… asks first (naming the dashboards), then removes it", async () => {
    setup();
    openPkg("@trops/slack");
    openMenu();
    fireEvent.click(
      within(detail()).getByRole("menuitem", { name: "Uninstall package…" }),
    );
    const modal = screen.getByTestId("confirmation-modal");
    expect(within(modal).getByText("Uninstall slack?")).toBeInTheDocument();
    const copy = within(modal).getByTestId("uninstall-copy");
    expect(copy).toHaveTextContent("This removes its 2 widgets:");
    expect(copy).toHaveTextContent("Channel Messages · on Kitchen Sink");
    fireEvent.click(within(modal).getByText("Uninstall"));
    await waitFor(() =>
      expect(mockUninstall).toHaveBeenCalledWith("trops.slack.Channels"),
    );
  });

  it("two secondary actions are icon buttons, not a ··· (someone else's package)", () => {
    setup();
    openPkg("@acme/charts");
    expect(
      within(header()).queryByRole("button", { name: "More actions" }),
    ).toBeNull();
    // Nothing to do: no main button.
    expect(
      within(header()).queryByRole("button", {
        name: /^(Update|Publish|Resume)/,
      }),
    ).toBeNull();
    expect(
      within(header()).getByRole("button", { name: "View code" }),
    ).toBeInTheDocument();
    fireEvent.click(
      within(header()).getByRole("button", { name: "Uninstall package…" }),
    );
    expect(
      within(screen.getByTestId("confirmation-modal")).getByText(
        "Uninstall charts?",
      ),
    ).toBeInTheDocument();
  });

  it("a draft: Resume is the main button; Publish… and Delete package…", async () => {
    const { drafts } = setup();
    const events = [];
    const onEvent = (e) => events.push(e.detail);
    window.addEventListener("dash:open-widget-builder", onEvent);
    openPkg("Thing (draft)");
    expect(header()).toHaveTextContent("Package · draft");
    fireEvent.click(within(header()).getByRole("button", { name: "Resume" }));
    expect(events).toEqual([{ resumeDraftId: "x" }]);
    window.removeEventListener("dash:open-widget-builder", onEvent);
    expect(within(detail()).getByTestId("package-about")).toHaveTextContent(
      "Not published yet",
    );
    fireEvent.click(within(header()).getByRole("button", { name: "Publish…" }));
    expect(screen.getByTestId("publish")).toHaveTextContent(
      "@ai-built/draft-x",
    );
    fireEvent.click(
      within(header()).getByRole("button", { name: "Delete package…" }),
    );
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Delete"),
    );
    await waitFor(() => expect(drafts.delete).toHaveBeenCalledWith("x"));
  });

  it("a draft saved before its first build can be resumed, not published", () => {
    mockExtraWidgets = [
      {
        name: "draft:draft-q1",
        displayName: "QaDraft",
        packageId: "@ai-built/draft-q1",
        source: "draft",
        kind: "draft",
        draftId: "draft-q1",
        providers: [],
        componentNames: [],
      },
    ];
    setup();
    openPkg("QaDraft (draft)");
    expect(
      within(header()).getByRole("button", { name: "Resume" }),
    ).toBeInTheDocument();
    expect(
      within(detail()).queryByRole("button", { name: /^Publish/ }),
    ).toBeNull();
    expect(within(detail()).queryByText("Not published yet")).toBeNull();
    mockExtraWidgets = [];
  });

  it("signed out: a registry package can't be published; an AI-built one says to sign in", () => {
    mockSignedInAs(null);
    setup();
    openPkg("@trops/slack");
    openMenu();
    expect(menuItems()).not.toContain("Publish new version…");
    openPkg("Thing (draft)");
    expect(within(detail()).getByTestId("package-about")).toHaveTextContent(
      "Sign in to the registry to publish.",
    );
  });

  it("built-in: nothing to update, publish or uninstall; no permissions", () => {
    setup();
    openPkg("Dash Samples");
    expect(header()).toHaveTextContent("Package · built-in");
    expect(within(header()).queryAllByRole("button")).toHaveLength(0);
    expect(within(detail()).queryByTestId("package-permissions")).toBeNull();
  });
});

// What was checked (consolidation Phase 1a-2).
describe("WidgetsPage checks", () => {
  it("a package that didn't pass: Didn't pass its checks, why, and Fix with AI", () => {
    setup();
    openPkg("@acme/charts");
    const flagged = within(detail()).getByTestId("package-checks");
    expect(flagged).toHaveTextContent("Didn't pass its checks");
    expect(flagged).toHaveTextContent("It still works, but these need fixing:");
    expect(flagged).toHaveTextContent(
      "Bar: line 3: <Modal> isn't allowed in a widget",
    );
    const events = [];
    const onEvent = (e) => events.push(e.detail);
    window.addEventListener("dash:edit-widget-with-ai", onEvent);
    fireEvent.click(
      within(flagged).getByRole("button", { name: "Fix with AI" }),
    );
    window.removeEventListener("dash:edit-widget-with-ai", onEvent);
    expect(events).toEqual([
      {
        widgetComponentName: "acme.chart.Bar",
        sourcePackage: "@acme/charts",
        widgetId: "@acme/charts/acme.chart.Bar",
        error:
          "It didn't pass its checks:\nBar: line 3: <Modal> isn't allowed in a widget",
      },
    ]);
  });

  it("Fix with AI goes to the widget a problem names, not just the first", () => {
    mockExtraWidgets = [
      {
        name: "acme.chart.Area",
        displayName: "Area Chart",
        packageId: "@acme/charts",
        version: "0.3.1",
        source: "installed",
        kind: "installed",
        providers: [],
        componentNames: ["acme.chart.Area"],
      },
    ];
    setup();
    openPkg("@acme/charts");
    const events = [];
    const onEvent = (e) => events.push(e.detail);
    window.addEventListener("dash:edit-widget-with-ai", onEvent);
    fireEvent.click(
      within(within(detail()).getByTestId("package-checks")).getByRole(
        "button",
        { name: "Fix with AI" },
      ),
    );
    window.removeEventListener("dash:edit-widget-with-ai", onEvent);
    // "Bar: line 3: …" names Bar, though Area is listed first.
    expect(events[0].widgetComponentName).toBe("acme.chart.Bar");
    mockExtraWidgets = [];
  });

  it("a package that passed has no checks section", () => {
    setup();
    openPkg("@trops/slack");
    expect(within(detail()).queryByTestId("package-checks")).toBeNull();
  });

  it("a package that ships its own build says Dash checked its source (About)", () => {
    setup();
    openPkg("@trops/slack");
    expect(within(detail()).getByTestId("package-about")).toHaveTextContent(
      "Runs the code its developer packaged — Dash checked the source that came with it.",
    );
    openPkg("@acme/charts");
    expect(within(detail()).queryByText(/its developer packaged/)).toBeNull();
  });

  it("a registry package Dash couldn't build here says why", () => {
    mockSlackChecks = {
      ok: true,
      problems: [],
      rebuildError:
        'This widget needs the library "mustache", which this app doesn\'t include.',
    };
    setup();
    openPkg("@trops/slack");
    expect(
      within(detail()).getByText(
        /Why: This widget needs the library "mustache"/,
      ),
    ).toBeInTheDocument();
    mockSlackChecks = { ok: true, problems: [] };
  });

  it("installing a ZIP over an installed package asks first", () => {
    mockReplace = { name: "@trops/slack", filepath: "/tmp/slack.zip" };
    setup();
    expect(
      screen.getByText(/@trops\/slack is already installed/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Replace it" }));
    expect(mockConfirmReplace).toHaveBeenCalled();
    mockReplace = null;
  });
});

describe("WidgetsPage widget detail (DASH-300)", () => {
  it("'Widget · from <package>', the preview, Used on with Open, Settings it takes", () => {
    const { onOpenWorkspace } = setup();
    openWidget("Channel Messages");
    expect(header()).toHaveTextContent("Widget · from @trops/slack");
    expect(header()).toHaveTextContent("Channel Messages");
    expect(within(detail()).getByTestId("widget-preview")).toHaveTextContent(
      "trops.slack.Messages",
    );
    const used = within(detail()).getByTestId("widget-used-on");
    fireEvent.click(
      within(used).getByRole("button", { name: "Open Kitchen Sink" }),
    );
    expect(onOpenWorkspace).toHaveBeenCalledWith(workspaces[0]);
    expect(within(detail()).getByTestId("widget-settings")).toHaveTextContent(
      "None",
    );
    // No Add to a dashboard: there's no such flow from Settings yet.
    expect(
      within(header()).queryByRole("button", { name: "Add to a dashboard" }),
    ).toBeNull();
  });

  it("a widget not on a dashboard says so", () => {
    setup();
    openWidget("Slack Channels");
    expect(within(detail()).getByTestId("widget-used-on")).toHaveTextContent(
      "Not on a dashboard yet.",
    );
  });

  it("Change with AI and Edit the code yourself are icon buttons", () => {
    setup();
    const ai = [];
    const code = [];
    const onAi = (e) => ai.push(e.detail);
    const onCode = (e) => code.push(e.detail);
    window.addEventListener("dash:edit-widget-with-ai", onAi);
    window.addEventListener("dash:edit-widget-code", onCode);
    openWidget("Channel Messages");
    const change = within(header()).getByRole("button", {
      name: "Change with AI",
    });
    fireEvent.click(change);
    fireEvent.click(
      within(header()).getByRole("button", { name: "Edit the code yourself" }),
    );
    window.removeEventListener("dash:edit-widget-with-ai", onAi);
    window.removeEventListener("dash:edit-widget-code", onCode);
    const detailOf = {
      widgetComponentName: "trops.slack.Messages",
      sourcePackage: "@trops/slack",
      widgetId: "@trops/slack/trops.slack.Messages",
    };
    expect(ai).toEqual([detailOf]);
    expect(code).toEqual([detailOf]);
  });

  it("a built-in widget can't be changed", () => {
    setup();
    openWidget("Notepad");
    expect(within(header()).queryAllByRole("button")).toHaveLength(0);
  });

  it("the preview's Set up starts the provider create flow", () => {
    const events = [];
    const onEvent = (e) => events.push(e.detail);
    window.addEventListener("dash:open-settings-create-provider", onEvent);
    setup();
    openWidget("Slack Channels");
    fireEvent.click(screen.getByText("preview-setup"));
    window.removeEventListener("dash:open-settings-create-provider", onEvent);
    expect(events).toEqual([{ type: "slack", providerClass: "mcp" }]);
  });
});

describe("WidgetsPage page actions", () => {
  it("Update all (under the list) opens the update modal", () => {
    setup();
    fireEvent.click(
      screen.getByRole("button", { name: "1 update · Update all" }),
    );
    expect(screen.getByTestId("update-all")).toBeInTheDocument();
  });

  it("Update all: rows the registry refused are retried after signing in, the rest kept", async () => {
    mockEnsureAuthed.mockClear();
    mockUpdatePackages
      .mockResolvedValueOnce({
        succeeded: ["@trops/a"],
        failed: ["@trops/b", "@trops/c"],
        failedDetails: [
          {
            name: "@trops/b",
            error: "Sign in to the Dash registry to install this.",
          },
          { name: "@trops/c", error: "network blip" },
        ],
      })
      .mockResolvedValueOnce({
        succeeded: ["@trops/b"],
        failed: [],
        failedDetails: [],
      });
    setup();
    const result = await mockUpdateAllConfirm([
      "@trops/a",
      "@trops/b",
      "@trops/c",
    ]);
    expect(mockEnsureAuthed).toHaveBeenCalled();
    expect(mockUpdatePackages).toHaveBeenLastCalledWith(["@trops/b"], {
      keepStatus: true,
    });
    expect(result).toEqual({
      succeeded: ["@trops/a", "@trops/b"],
      failed: ["@trops/c"],
      failedDetails: [{ name: "@trops/c", error: "network blip" }],
    });
  });

  it("cleans up drafts after confirming", async () => {
    const { drafts } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Clean up 1 draft" }));
    const modal = screen.getByTestId("confirmation-modal");
    fireEvent.click(within(modal).getByText("Delete 1 draft"));
    await waitFor(() => expect(drafts.delete).toHaveBeenCalledWith("x"));
  });

  it("an install request from the Create screen runs that install (CRE-008)", async () => {
    setup({ installRequest: { action: "zip", nonce: 1 } });
    await waitFor(() => expect(mockInstallFromZip).toHaveBeenCalled());
    expect(
      await screen.findByText('Widget "weather" installed.'),
    ).toBeInTheDocument();
  });

  it("runs a Create install request once, not again on each visit", async () => {
    const request = { action: "zip", nonce: 4242 };
    const first = setup({ installRequest: request });
    await waitFor(() => expect(mockInstallFromZip).toHaveBeenCalledTimes(1));
    first.unmount();
    setup({ installRequest: request });
    await new Promise((r) => setTimeout(r, 0));
    expect(mockInstallFromZip).toHaveBeenCalledTimes(1);
  });

  // Found in Phase 1a-2: the request ran again when the widget list
  // changed — i.e. right after the install — opening the file picker twice.
  it("an install request runs once, even when the install changes the widget list", async () => {
    const props = {
      workspaces,
      credentials: { appId: "app" },
      installRequest: { action: "zip", nonce: 7 },
    };
    window.mainApi = { drafts: {}, shell: { openPath: jest.fn() } };
    const { rerender } = render(<WidgetsPage {...props} />);
    await waitFor(() => expect(mockInstallFromZip).toHaveBeenCalledTimes(1));
    mockExtraWidgets = [
      {
        name: "zz.new.Thing",
        displayName: "Thing",
        packageId: "@zz/new",
        source: "installed",
        kind: "installed",
        providers: [],
        componentNames: ["zz.new.Thing"],
      },
    ];
    rerender(<WidgetsPage {...props} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(mockInstallFromZip).toHaveBeenCalledTimes(1);
    mockExtraWidgets = [];
  });

  it("a browse request from the Create screen opens the registry search", () => {
    setup({ installRequest: { action: "discover", nonce: 2 } });
    expect(screen.getByTestId("discover")).toBeInTheDocument();
  });

  it("a select request opens that package", () => {
    setup({
      installRequest: { action: "select", package: "@trops/slack", nonce: 3 },
    });
    expect(header()).toHaveTextContent("@trops/slack");
  });
});
