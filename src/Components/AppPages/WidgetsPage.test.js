/**
 * WidgetsPage — Settings › Widgets (DASH-345; before it DASH-317, DASH-300
 * and NAV-008): Install, Build a widget and Browse registry; one list of
 * every widget in Dash, A–Z, with its package id under its name and the
 * dashboard Add panel's filters; a row opens that widget in place, and its
 * header links to its package.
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
      widgets: mockWidgetsFilter
        ? mockWidgets().filter(mockWidgetsFilter)
        : mockWidgets(),
      isLoading: false,
      error: null,
      uninstallWidget: mockUninstall,
      refresh: mockRefresh,
    }),
  };
});
let mockSlackChecks = { ok: true, problems: [] };
let mockWidgetsFilter = null;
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
let mockPackagesWithUpdates = [{ packageName: "@trops/slack" }];
jest.mock("../../hooks/useWidgetUpdates", () => ({
  useWidgetUpdates: () => ({
    updates: new Map([["trops.slack.Channels", { latestVersion: "1.3.0" }]]),
    packagesWithUpdates: mockPackagesWithUpdates,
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
jest.mock("../Settings/details/DiscoverWidgetsDetail", () => ({
  // A registry package opens inside it; the page hides its own back then.
  DiscoverWidgetsDetail: ({ onPackageOpenChange }) => (
    <div data-testid="discover">
      <button onClick={() => onPackageOpenChange(true)}>
        open-registry-pkg
      </button>
      <button onClick={() => onPackageOpenChange(false)}>
        close-registry-pkg
      </button>
    </div>
  ),
}));
// The install window: what it lists, and its Done.
jest.mock("../Settings/details/InstallProgressModal", () => ({
  InstallProgressModal: ({ isOpen, widgets, onDone }) =>
    isOpen ? (
      <div data-testid="install-progress">
        {widgets.map((w) => (
          <span key={w.packageName}>{w.displayName}</span>
        ))}
        <button onClick={onDone}>Done</button>
      </div>
    ) : null,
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
const mockLoadFolder = jest.fn().mockResolvedValue();
const mockCloseProgress = jest.fn();
const CLOSED_PROGRESS = { open: false, complete: false, widgets: [] };
let mockProgress = CLOSED_PROGRESS;
jest.mock("./useWidgetInstall", () => ({
  useWidgetInstall: () => ({
    replace: mockReplace,
    confirmReplace: mockConfirmReplace,
    cancelReplace: mockCancelReplace,
    progress: mockProgress,
    installFromZip: mockInstallFromZip,
    loadFolder: mockLoadFolder,
    closeProgress: mockCloseProgress,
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

const widgetList = () => screen.getByRole("list", { name: "Widgets" });
const detail = () => screen.getByTestId("widget-detail");
const listRows = () =>
  within(widgetList())
    .queryAllByTestId("widget-row")
    .map((r) => r.getAttribute("data-name"));
const rowOf = (title) =>
  within(widgetList())
    .getAllByTestId("widget-row")
    .find((r) => r.getAttribute("data-name") === title);
const backToPage = () => {
  const back = screen.queryByRole("button", { name: "\u2190 Widgets" });
  if (back) fireEvent.click(back);
};
// A row opens that widget (DASH-345, 47).
const openWidget = (title) => {
  backToPage();
  fireEvent.click(
    within(widgetList()).getByRole("button", { name: `Open ${title}` }),
  );
};
// A package opens from one of its widgets: the widget's header link.
const PKG_WIDGET = {
  "@trops/slack": "Slack Channels",
  "@acme/charts": "Bar Chart",
  "Thing (draft)": "Thing",
  "QaDraft (draft)": "QaDraft",
  "Dash Samples": "Notepad",
};
const openPkg = (label) => {
  openWidget(PKG_WIDGET[label]);
  fireEvent.click(
    within(detail()).getByRole("button", { name: `Open the ${label} package` }),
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
  mockProgress = CLOSED_PROGRESS;
  mockSignedInAs("trops", { "@trops/slack": "1.2.0" });
});
afterEach(() => {
  delete window.mainApi;
});

describe("WidgetsPage — one list of every widget (DASH-345)", () => {
  it("'Widgets' with Install, Build a widget and Browse registry; no ⋯", () => {
    setup();
    expect(
      screen.getByRole("heading", { name: "Widgets", level: 2 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Install a widget from a file or a folder",
      }),
    ).toHaveTextContent("Install");
    expect(
      screen.getByRole("button", { name: "Build a widget" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Browse registry" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "More ways to add a widget" }),
    ).toBeNull();
    // Nothing is open until a widget is picked.
    expect(screen.queryByTestId("widget-detail")).toBeNull();
  });

  it("every widget in Dash once, A–Z, built-ins and drafts included", () => {
    setup();
    expect(listRows()).toEqual([
      "Bar Chart",
      "Channel Messages",
      "Notepad",
      "Slack Channels",
      "Thing",
    ]);
    // No separate Built into Dash cards.
    expect(screen.queryByRole("list", { name: "Built into Dash" })).toBeNull();
  });

  it("each row: its package id under its name (none for a draft), providers, where it's used and one tag", () => {
    setup();
    expect(rowOf("Channel Messages")).toHaveTextContent("@trops/slack");
    expect(rowOf("Channel Messages")).toHaveTextContent("on Kitchen Sink");
    expect(rowOf("Slack Channels")).toHaveTextContent(
      "Slack · not on a dashboard",
    );
    expect(rowOf("Notepad")).toHaveTextContent("Dash Samples");
    expect(rowOf("Thing")).not.toHaveTextContent("@ai-built");
    expect(
      within(rowOf("Slack Channels")).getByTestId("package-update"),
    ).toHaveTextContent("Update");
    expect(
      within(rowOf("Bar Chart")).getByTestId("package-checks-failed"),
    ).toHaveTextContent("Fix");
    expect(rowOf("Thing")).toHaveTextContent("Draft");
  });

  it("a built-in Dash widget's subtitle is its @dash/<package> id", () => {
    mockExtraWidgets = [
      {
        name: "dash.bots.JobRun",
        displayName: "Job run",
        package: "Bots (built in)",
        source: "builtin",
        kind: "installed",
        providers: [],
        componentNames: ["dash.bots.JobRun"],
      },
    ];
    setup();
    expect(rowOf("Job run")).toHaveTextContent("@dash/bots");
    mockExtraWidgets = [];
  });

  it("filters as the Add panel does: search, Show, Packages, Providers, with N of M and Clear", () => {
    setup();
    const count = () => screen.getByTestId("widget-count");
    const clear = () => screen.getByRole("button", { name: "Clear" });
    expect(count()).toHaveTextContent("5 widgets");
    expect(clear()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Search widgets..."), {
      target: { value: "channel" },
    });
    expect(listRows()).toEqual(["Channel Messages", "Slack Channels"]);
    expect(count()).toHaveTextContent("2 of 5 widgets");
    fireEvent.change(screen.getByLabelText("Connections"), {
      target: { value: "slack" },
    });
    expect(listRows()).toEqual(["Slack Channels"]);
    fireEvent.click(clear());
    expect(listRows()).toHaveLength(5);
    fireEvent.change(screen.getByLabelText("Packages"), {
      target: { value: "@acme/charts" },
    });
    expect(listRows()).toEqual(["Bar Chart"]);
    fireEvent.change(screen.getByLabelText("Packages"), {
      target: { value: "Other" },
    });
    expect(listRows()).toEqual(["Thing"]);
    fireEvent.click(clear());
    fireEvent.change(screen.getByLabelText("Show"), {
      target: { value: "mine" },
    });
    // Signed in as trops: @trops packages are mine, and the AI-built draft.
    expect(listRows()).toEqual(["Channel Messages", "Slack Channels", "Thing"]);
    // The same six filters as the Add panel.
    expect(
      within(screen.getByRole("group", { name: "Filters" }))
        .getAllByRole("combobox")
        .map((c) => c.getAttribute("aria-label")),
    ).toEqual(["Show", "Packages", "Connections", "Events", "Handlers"]);
  });

  it("nothing matches: says so, with Clear filters", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Search widgets..."), {
      target: { value: "zzz" },
    });
    expect(screen.getByText("No widgets match")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(listRows()).toHaveLength(5);
  });

  it("a row opens that widget, not its package; ← Widgets goes back", () => {
    setup();
    openWidget("Channel Messages");
    expect(header()).toHaveTextContent("Widget · from @trops/slack");
    expect(header()).toHaveTextContent("Channel Messages");
    expect(screen.queryByTestId("package-detail")).toBeNull();
    expect(screen.queryByRole("list", { name: "Widgets" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "\u2190 Widgets" }));
    expect(screen.queryByTestId("widget-detail")).toBeNull();
    expect(listRows()).toContain("Channel Messages");
  });

  it("the widget's header links to its package", () => {
    setup();
    openWidget("Channel Messages");
    fireEvent.click(
      within(header()).getByRole("button", {
        name: "Open the @trops/slack package",
      }),
    );
    expect(header()).toHaveTextContent("Package · v1.2.0 · yours · published");
    expect(screen.getByTestId("package-detail")).toBeInTheDocument();
  });

  it("app-wide: no Add to <dashboard>, no Just built, even with a dashboard in front", () => {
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
    setup({ currentWorkspaceId: 1, currentWorkspaceName: "Kitchen Sink" });
    expect(screen.queryByRole("button", { name: /^Add to/ })).toBeNull();
    expect(screen.queryByTestId("just-built")).toBeNull();
    expect(screen.queryByText("Just built")).toBeNull();
    expect(listRows()).toContain("Release checklist");
    mockExtraWidgets = [];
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

describe("WidgetsPage — Install, Build a widget, Browse registry", () => {
  const build = (label) => {
    fireEvent.click(screen.getByRole("button", { name: "Build a widget" }));
    fireEvent.click(screen.getByRole("menuitem", { name: label }));
  };
  const installFrom = (label) => {
    fireEvent.click(
      screen.getByRole("button", {
        name: "Install a widget from a file or a folder",
      }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: label }));
  };

  it("Install: From a .zip file…, From a folder…", () => {
    setup();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Install a widget from a file or a folder",
      }),
    );
    expect(
      within(screen.getByTestId("install-widget-menu"))
        .getAllByRole("menuitem")
        .map((m) => m.textContent),
    ).toEqual(["From a .zip file…", "From a folder…"]);
  });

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

  it("one back at a time: a registry package hides ← Widgets (it has ← Browse registry)", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Browse registry" }));
    expect(
      screen.getByRole("button", { name: "\u2190 Widgets" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("open-registry-pkg"));
    expect(screen.queryByRole("button", { name: "\u2190 Widgets" })).toBeNull();
    fireEvent.click(screen.getByText("close-registry-pkg"));
    expect(
      screen.getByRole("button", { name: "\u2190 Widgets" }),
    ).toBeInTheDocument();
  });

  it("Make with AI opens a Dash Lead conversation about a widget (6c)", () => {
    setup();
    const details = [];
    const onEvent = (e) => details.push(e.detail);
    window.addEventListener("dash:open-workspace", onEvent);
    build("Make with AI");
    window.removeEventListener("dash:open-workspace", onEvent);
    expect(details).toEqual([
      // Straight to Ask AI in the Create window (release 8).
      {
        key: "role:dashlead",
        making: { kind: "widget", from: "widgets" },
        way: "ai",
      },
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

  it("Install › From a .zip file… and From a folder… run the install", async () => {
    setup();
    installFrom("From a .zip file…");
    await waitFor(() => expect(mockInstallFromZip).toHaveBeenCalled());
    installFrom("From a folder…");
    await waitFor(() => expect(mockLoadFolder).toHaveBeenCalled());
  });

  it("a cancelled picker leaves the page as it was: no chooser, no result page", async () => {
    setup();
    openWidget("Channel Messages");
    backToPage();
    installFrom("From a .zip file…");
    await waitFor(() => expect(mockInstallFromZip).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByTestId("widget-detail")).toBeNull();
    expect(screen.queryByTestId("install-picker")).toBeNull();
    expect(screen.queryByText("Install another")).toBeNull();
    expect(listRows()).toHaveLength(5);
  });

  it("the install window lists what was installed; Done closes it onto the list, refreshed", async () => {
    const { rerender } = setup();
    // Somewhere else on the page when the install finishes.
    openWidget("Slack Channels");
    mockExtraWidgets = [
      {
        name: "zz.weather.Forecast",
        displayName: "Forecast",
        packageId: "@zz/weather",
        source: "installed",
        kind: "installed",
        providers: [],
        componentNames: ["zz.weather.Forecast"],
      },
    ];
    mockProgress = {
      open: true,
      complete: true,
      widgets: [
        {
          packageName: "@zz/weather",
          displayName: "@zz/weather",
          status: "installed",
        },
      ],
    };
    rerender(
      <AppContext.Provider value={{ providers: mockProviders }}>
        <WidgetsPage workspaces={workspaces} />
      </AppContext.Provider>,
    );
    const win = screen.getByTestId("install-progress");
    expect(win).toHaveTextContent("@zz/weather");
    fireEvent.click(within(win).getByRole("button", { name: "Done" }));
    expect(mockCloseProgress).toHaveBeenCalled();
    expect(screen.queryByTestId("widget-detail")).toBeNull();
    expect(listRows()).toContain("Forecast");
    expect(screen.queryByText("Install another")).toBeNull();
    mockExtraWidgets = [];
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
    expect(perms).toHaveTextContent("Reaches slack through its connection.");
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
    // Nothing to do: Up to date, off (a registry package always has it).
    expect(
      within(header()).getByRole("button", { name: "Up to date" }),
    ).toBeDisabled();
    expect(
      within(header()).queryByRole("button", {
        name: /^(Update to|Publish|Resume)/,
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
    await waitFor(() =>
      expect(mockUninstall).toHaveBeenCalledWith("ai-built.draft-x.Thing"),
    );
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
    expect(flagged).toHaveTextContent("Checks");
    expect(flagged).toHaveTextContent(
      "Didn't pass its checks. It still works, but these need fixing:",
    );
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

  it("a package that passed still shows Checks: Passed its checks (DASH-345, 49)", () => {
    setup();
    openPkg("@trops/slack");
    const checks = within(detail()).getByTestId("package-checks");
    expect(checks).toHaveTextContent("Passed its checks.");
    expect(
      within(checks).queryByRole("button", { name: "Fix with AI" }),
    ).toBeNull();
  });

  it("a built-in or a draft has no Checks (it isn't installed)", () => {
    setup();
    openPkg("Dash Samples");
    expect(within(detail()).queryByTestId("package-checks")).toBeNull();
    openPkg("Thing (draft)");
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

  it("the widget's title is the one its list row shows (its registered display name)", () => {
    const { ComponentManager } = require("../../ComponentManager");
    const config = { displayName: "Recent messages" };
    ComponentManager.map = () => ({ "trops.slack.Messages": config });
    ComponentManager.config = (n) =>
      n === "trops.slack.Messages" ? config : null;
    setup();
    expect(listRows()).toContain("Recent messages");
    openWidget("Recent messages");
    expect(
      within(header()).getByRole("heading", { level: 1 }),
    ).toHaveTextContent("Recent messages");
    delete ComponentManager.map;
    delete ComponentManager.config;
  });

  it("Used on: each dashboard has Open, off when it can't be opened from here", () => {
    setup({ onOpenWorkspace: null });
    openWidget("Channel Messages");
    const open = within(
      within(detail()).getByTestId("widget-used-on"),
    ).getByRole("button", { name: "Open Kitchen Sink" });
    expect(open).toBeDisabled();
  });

  it("a widget not on a dashboard says so", () => {
    setup();
    openWidget("Slack Channels");
    expect(within(detail()).getByTestId("widget-used-on")).toHaveTextContent(
      "Not on a dashboard yet.",
    );
  });

  it("··· holds Change with AI, Edit the code yourself and Uninstall package…", () => {
    setup();
    const ai = [];
    const code = [];
    const onAi = (e) => ai.push(e.detail);
    const onCode = (e) => code.push(e.detail);
    window.addEventListener("dash:edit-widget-with-ai", onAi);
    window.addEventListener("dash:edit-widget-code", onCode);
    openWidget("Channel Messages");
    openMenu();
    expect(menuItems()).toEqual([
      "Change with AI",
      "Edit the code yourself",
      "Uninstall package…",
    ]);
    const choose = (name) =>
      fireEvent.click(within(detail()).getByRole("menuitem", { name }));
    choose("Change with AI");
    openMenu();
    choose("Edit the code yourself");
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

  it("Uninstall from a widget names the others that go, then removes the package", async () => {
    setup();
    openWidget("Channel Messages");
    openMenu();
    fireEvent.click(
      within(detail()).getByRole("menuitem", { name: "Uninstall package…" }),
    );
    const modal = screen.getByTestId("confirmation-modal");
    expect(within(modal).getByTestId("uninstall-copy")).toHaveTextContent(
      "Channel Messages comes with 1 other widget in the slack package. Uninstalling removes all 2:",
    );
    fireEvent.click(within(modal).getByText("Uninstall"));
    await waitFor(() =>
      expect(mockUninstall).toHaveBeenCalledWith("trops.slack.Channels"),
    );
  });

  it("a built-in widget can't be changed (only its package link)", () => {
    setup();
    openWidget("Notepad");
    expect(
      within(header())
        .queryAllByRole("button")
        .map((b) => b.getAttribute("aria-label")),
    ).toEqual(["Open the Dash Samples package"]);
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
  it("Update all and Clean up drafts are always there, off with nothing to do (DASH-345, 48)", () => {
    mockPackagesWithUpdates = [];
    mockWidgetsFilter = (w) => w.kind !== "draft";
    setup();
    const updateAll = screen.getByRole("button", { name: "Update all" });
    expect(updateAll).toBeDisabled();
    expect(updateAll).toHaveAttribute("title", "Every package is up to date");
    const cleanUp = screen.getByRole("button", { name: "Clean up drafts" });
    expect(cleanUp).toBeDisabled();
    expect(cleanUp).toHaveAttribute("title", "No drafts to clean up");
    mockPackagesWithUpdates = [{ packageName: "@trops/slack" }];
    mockWidgetsFilter = null;
  });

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
    // A built draft is a registered package too: it leaves the registry,
    // so the list stops showing it.
    await waitFor(() =>
      expect(mockUninstall).toHaveBeenCalledWith("ai-built.draft-x.Thing"),
    );
  });

  it("a draft saved before its first build is only deleted, not uninstalled", async () => {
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
    mockWidgetsFilter = (w) => w.source === "draft";
    const { drafts } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Clean up 1 draft" }));
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText(
        "Delete 1 draft",
      ),
    );
    await waitFor(() => expect(drafts.delete).toHaveBeenCalledWith("draft-q1"));
    expect(mockUninstall).not.toHaveBeenCalled();
    mockExtraWidgets = [];
    mockWidgetsFilter = null;
  });

  it("an install request from the Create screen runs that install (CRE-008)", async () => {
    setup({ installRequest: { action: "zip", nonce: 1 } });
    await waitFor(() => expect(mockInstallFromZip).toHaveBeenCalled());
    // No result page: the install's own window says what it did.
    expect(screen.queryByTestId("widget-detail")).toBeNull();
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
