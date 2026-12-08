/**
 * ProvidersSection — the Providers Manage page (app-navigation PRD
 * NAV-007): a page-style filter bar over a list grouped by class with each
 * provider's status, a detail with status and Used by, and deep links that
 * select a provider or start the create flow. The create / edit forms are
 * mocked — their behaviour is unchanged and tested on their own.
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
import { AppContext } from "../../../Context/App/AppContext";

jest.mock("../../../ComponentManager", () => ({
  ComponentManager: {
    config: (name) =>
      name === "SlackWidget" ? { providers: [{ type: "slack" }] } : null,
  },
}));
jest.mock("../details/McpCatalogDetail", () => ({
  McpCatalogDetail: ({ initialSelectedId, onSave }) => (
    <div data-testid="mcp-catalog">
      {initialSelectedId}
      <button
        onClick={() =>
          onSave("Gmail", "gmail", { k: "v" }, { transport: "stdio" }, null)
        }
      >
        Add from catalog
      </button>
    </div>
  ),
}));
jest.mock("../../../utils/saveMcpProvider", () => ({
  saveMcpProvider: jest.fn(() => Promise.resolve()),
}));
jest.mock("../details/CustomMcpServerForm", () => ({
  CustomMcpServerForm: ({ initialName, onSave }) => (
    <div data-testid="mcp-edit">
      {initialName}
      <button
        onClick={() =>
          onSave(`${initialName} Work`, "slack", {}, { transport: "stdio" })
        }
      >
        Save renamed
      </button>
    </div>
  ),
}));
jest.mock("../details/WebSocketProviderForm", () => ({
  WebSocketProviderForm: () => <div data-testid="ws-form" />,
}));
jest.mock("../details/NewProviderPicker", () => ({
  NewProviderPicker: ({ onSelect }) => (
    <div data-testid="class-chooser">
      <button onClick={() => onSelect("connector")}>Claude connector</button>
      <button onClick={() => onSelect("credential")}>API key</button>
    </div>
  ),
}));

import { ProvidersSection } from "./ProvidersSection";
import { SettingsLeaveGuard } from "../settingsLeaveGuard";

const providers = {
  Slack: {
    type: "slack",
    providerClass: "mcp",
    isDefaultForType: true,
    mcpConfig: { transport: "stdio", envMapping: { T: "xoxbToken" } },
    credentials: { xoxbToken: "x" },
  },
  GitHub: {
    type: "github",
    providerClass: "mcp",
    mcpConfig: { transport: "stdio", envMapping: { T: "token" } },
    credentials: { token: "" },
  },
  Algolia: { type: "algolia", credentials: { apiKey: "k" } },
  Echo: {
    type: "websocket",
    providerClass: "websocket",
    wsConfig: { url: "wss://echo" },
  },
};
const workspaces = [
  {
    id: 1,
    name: "Kitchen Sink",
    layout: [{ id: 1, component: "SlackWidget", dashboardId: 1 }],
  },
];

function setup({ appProviders = providers, claudeConnectors, ...props } = {}) {
  window.mainApi = {
    bots: {
      list: jest.fn().mockResolvedValue([
        { id: "b1", name: "Digest", workspaceId: 1, mcpServers: ["Slack"] },
        { id: "b2", name: "Loose", mcpServers: ["Slack"] },
      ]),
      onListChanged: jest.fn(() => "l"),
      removeListener: jest.fn(),
      // The Claude account's connectors, read when the page opens.
      ...(claudeConnectors
        ? {
            listClaudeConnectors: jest.fn().mockResolvedValue(claudeConnectors),
          }
        : {}),
    },
  };
  const dashApi = {
    mcpGetCatalog: jest.fn((ok) => ok(null, { catalog: [] })),
    mcpGetServerStatus: jest.fn((name, ok) =>
      ok(null, { status: name === "Slack" ? "connected" : "disconnected" }),
    ),
    deleteProvider: jest.fn((appId, name, ok) => ok()),
    saveProvider: jest.fn((appId, name, data, ok) => ok()),
    mcpStartServer: jest.fn(),
    saveWorkspace: jest.fn((appId, ws, ok) => ok(null, {})),
    mcpStopServer: jest.fn(),
  };
  const onOpenWorkspace = jest.fn();
  const onOpenBotInBotsView = jest.fn();
  const utils = render(
    <AppContext.Provider
      value={{ providers: appProviders, dashApi, refreshProviders: jest.fn() }}
    >
      <ProvidersSection
        dashApi={dashApi}
        credentials={{ appId: "app" }}
        workspaces={workspaces}
        onOpenWorkspace={onOpenWorkspace}
        onOpenBotInBotsView={onOpenBotInBotsView}
        {...props}
      />
    </AppContext.Provider>,
  );
  return { ...utils, dashApi, onOpenWorkspace, onOpenBotInBotsView };
}

const list = () => screen.getByRole("list", { name: "Providers" });
const detail = () => screen.getByTestId("provider-detail");
const names = () =>
  within(list())
    .getAllByRole("button")
    .map((b) => b.querySelector("[data-name]").textContent);
// A row: its button (the name) and its short status beside it.
const rowButton = (name) =>
  within(list())
    .getAllByRole("button")
    .find((b) => b.querySelector("[data-name]").textContent === name);
const row = (name) => rowButton(name).parentElement;
// The detail's ··· (DASH-298): Rename…, Edit connection…, Delete.
const fromMenu = (label) => {
  fireEvent.click(
    within(detail()).getByRole("button", { name: "More actions" }),
  );
  fireEvent.click(screen.getByRole("menuitem", { name: label }));
};
const editConnection = () => fromMenu(/Edit connection/);

afterEach(() => {
  delete window.mainApi;
});

describe("ProvidersSection list (NAV-007 AC1)", () => {
  it("groups providers by class with each one's status", async () => {
    setup();
    const headings = within(list())
      .getAllByTestId("provider-group")
      .map((h) => h.textContent);
    expect(headings).toEqual(["Tools (MCP)", "API keys", "Live data"]);
    expect(names()).toEqual(["GitHub", "Slack", "Algolia", "Echo"]);
    await waitFor(() =>
      expect(within(row("Slack")).getByText("Connected")).toBeInTheDocument(),
    );
    // Short, in the list (the mockup): what's missing is its key.
    expect(within(row("GitHub")).getByText("Needs key")).toBeInTheDocument();
    expect(within(row("Algolia")).getByText("Saved")).toBeInTheDocument();
  });

  it("filters by Needs setup, Connected and search (DASH-298)", async () => {
    setup();
    await waitFor(() =>
      expect(within(row("Slack")).getByText("Connected")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("radio", { name: "Needs setup" }));
    expect(names()).toEqual(["GitHub"]);
    fireEvent.click(screen.getByRole("radio", { name: "Connected" }));
    expect(names()).toEqual(["Slack", "Algolia", "Echo"]);
    fireEvent.click(screen.getByRole("radio", { name: "All" }));
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "algo" },
    });
    expect(names()).toEqual(["Algolia"]);
  });

  it("each kind's label shows how many it has; they aren't buttons", () => {
    setup();
    const groups = within(list()).getAllByTestId("provider-group-items");
    expect(groups[0]).toHaveTextContent("Tools (MCP)2");
    expect(within(groups[0]).getAllByRole("button")).toHaveLength(2);
  });
});

describe("ProvidersSection detail (NAV-007)", () => {
  it("selects the first provider and shows its status and what's missing", () => {
    setup();
    expect(within(detail()).getByText("GitHub")).toBeInTheDocument();
    expect(within(detail()).getByText("Needs setup")).toBeInTheDocument();
    // DASH-298: what's missing, asked for in Finish setting it up.
    const finish = within(detail()).getByTestId("provider-finish-setup");
    expect(within(finish).getByLabelText("Token")).toBeInTheDocument();
  });

  it("shows the dashboards and bots using it, with Open", async () => {
    const { onOpenWorkspace, onOpenBotInBotsView } = setup();
    fireEvent.click(rowButton("Slack"));
    await waitFor(() =>
      expect(within(detail()).getByText("Digest")).toBeInTheDocument(),
    );
    const usedBy = within(detail()).getByTestId("provider-used-by");
    // The dashboard row (with its widget count) and the bot's team.
    expect(within(usedBy).getAllByText("Kitchen Sink")).toHaveLength(2);
    expect(within(usedBy).getByText("1 widget")).toBeInTheDocument();
    fireEvent.click(
      within(usedBy).getByRole("button", { name: "Open Kitchen Sink" }),
    );
    expect(onOpenWorkspace).toHaveBeenCalledWith(workspaces[0]);
    fireEvent.click(
      within(usedBy).getByRole("button", { name: "Open Digest" }),
    );
    expect(onOpenBotInBotsView).toHaveBeenCalledWith(workspaces[0], "b1");
    // An unassigned bot has no team view to open.
    expect(
      within(usedBy).queryByRole("button", { name: "Open Loose" }),
    ).toBeNull();
  });

  it("Edit connection… opens the provider's MCP form", () => {
    setup();
    fireEvent.click(rowButton("Slack"));
    editConnection();
    expect(screen.getByTestId("mcp-edit")).toHaveTextContent("Slack");
  });

  it("Delete asks first, then deletes", () => {
    const { dashApi } = setup();
    fireEvent.click(rowButton("Algolia"));
    fromMenu(/Delete/);
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Delete"),
    );
    expect(dashApi.deleteProvider).toHaveBeenCalledWith(
      "app",
      "Algolia",
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("Delete says nothing uses an unused provider (once the bots are loaded)", async () => {
    setup();
    fireEvent.click(rowButton("Algolia"));
    fromMenu(/Delete/);
    const modal = screen.getByTestId("confirmation-modal");
    expect(within(modal).getByText("Delete Algolia?")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(modal).getByText("Nothing uses Algolia. This can't be undone."),
      ).toBeInTheDocument(),
    );
  });

  it("before the bots load, or with no dashboards given, it doesn't say nothing uses it", async () => {
    // Clicked straight after mount: the bots list hasn't resolved yet.
    setup();
    fireEvent.click(rowButton("Algolia"));
    fromMenu(/Delete/);
    expect(
      within(screen.getByTestId("confirmation-modal")).getByText(
        /^Widgets and bots that use Algolia/,
      ),
    ).toBeInTheDocument();
  });

  // QA 2026-10-24: saving restarted every MCP server, so a sign-in
  // provider with no sign-in yet opened one on Save.
  async function saveGitHubEdit(status) {
    const { dashApi } = setup();
    dashApi.mcpGetServerStatus.mockImplementation((name, ok) =>
      ok(null, { status }),
    );
    dashApi.mcpStopServer.mockImplementation((name, ok) => ok());
    await waitFor(() => expect(window.mainApi.bots.list).toHaveBeenCalled());
    fireEvent.click(rowButton("GitHub"));
    editConnection();
    fireEvent.click(screen.getByRole("button", { name: "Save renamed" }));
    expect(dashApi.saveProvider).toHaveBeenCalled();
    return dashApi;
  }

  it("saving an edit stops a server that wasn't running and doesn't start it", async () => {
    const dashApi = await saveGitHubEdit("disconnected");
    expect(dashApi.mcpStopServer).toHaveBeenCalledWith(
      "GitHub",
      expect.any(Function),
      expect.any(Function),
    );
    expect(dashApi.mcpStartServer).not.toHaveBeenCalled();
  });

  it("a rename whose save fails keeps the old name", async () => {
    const { dashApi } = setup();
    dashApi.saveProvider.mockImplementation((appId, name, data, ok) =>
      ok(null, { error: true, message: "keychain unavailable" }),
    );
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await waitFor(() => expect(window.mainApi.bots.list).toHaveBeenCalled());
      fireEvent.click(rowButton("GitHub"));
      editConnection();
      fireEvent.click(screen.getByRole("button", { name: "Save renamed" }));
      expect(dashApi.saveProvider).toHaveBeenCalled();
      expect(dashApi.deleteProvider).not.toHaveBeenCalled();
      expect(dashApi.mcpStopServer).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("a rename saves the new name with its sign-in, then deletes the old name", async () => {
    const dashApi = await saveGitHubEdit("disconnected");
    expect(dashApi.saveProvider).toHaveBeenCalledWith(
      "app",
      "GitHub Work",
      expect.objectContaining({ renamedFrom: "GitHub" }),
      expect.any(Function),
      expect.any(Function),
    );
    expect(dashApi.deleteProvider).toHaveBeenCalledWith(
      "app",
      "GitHub",
      expect.any(Function),
      expect.any(Function),
    );
    expect(dashApi.saveProvider.mock.invocationCallOrder[0]).toBeLessThan(
      dashApi.deleteProvider.mock.invocationCallOrder[0],
    );
  });

  it("saving an edit restarts a running server with the new config", async () => {
    const dashApi = await saveGitHubEdit("connected");
    expect(dashApi.mcpStopServer.mock.calls[0][0]).toBe("GitHub");
    expect(dashApi.mcpStartServer).toHaveBeenCalledWith(
      "GitHub Work",
      { transport: "stdio" },
      {},
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("with no dashboards given (Create's Connect), a rename still asks", async () => {
    const { dashApi } = setup({ workspaces: null });
    await waitFor(() => expect(window.mainApi.bots.list).toHaveBeenCalled());
    fireEvent.click(rowButton("GitHub"));
    editConnection();
    fireEvent.click(screen.getByRole("button", { name: "Save renamed" }));
    expect(
      within(screen.getByTestId("confirmation-modal")).getByText(
        /^Widgets and bots find GitHub by name/,
      ),
    ).toBeInTheDocument();
    expect(dashApi.saveProvider).not.toHaveBeenCalled();
  });

  it("Delete names the dashboards and bots that use it (QA 2026-10-22)", async () => {
    setup();
    fireEvent.click(rowButton("Slack"));
    await waitFor(() =>
      expect(within(detail()).getByText("Digest")).toBeInTheDocument(),
    );
    fromMenu(/Delete/);
    expect(
      within(screen.getByTestId("confirmation-modal")).getByText(
        "Slack is used by 1 dashboard (Kitchen Sink) and 2 bots (Digest, Loose). Once it's deleted, they need another provider picked before they work again. This can't be undone.",
      ),
    ).toBeInTheDocument();
  });

  it("renaming a provider in use asks first; Cancel keeps it", async () => {
    const { dashApi } = setup();
    fireEvent.click(rowButton("Slack"));
    await waitFor(() =>
      expect(within(detail()).getByText("Digest")).toBeInTheDocument(),
    );
    editConnection();
    fireEvent.click(screen.getByRole("button", { name: "Save renamed" }));
    const modal = screen.getByTestId("confirmation-modal");
    expect(within(modal).getByText("Rename Slack?")).toBeInTheDocument();
    expect(
      within(modal).getByText(/until you pick Slack Work for them/),
    ).toBeInTheDocument();
    expect(dashApi.deleteProvider).not.toHaveBeenCalled();
    expect(dashApi.saveProvider).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByText("Cancel"));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(dashApi.saveProvider).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Save renamed" }));
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Rename"),
    );
    expect(dashApi.deleteProvider).toHaveBeenCalledWith(
      "app",
      "Slack",
      expect.any(Function),
      expect.any(Function),
    );
    expect(dashApi.saveProvider).toHaveBeenCalledWith(
      "app",
      "Slack Work",
      expect.objectContaining({ providerClass: "mcp" }),
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("renaming a provider nothing uses saves without asking", async () => {
    const { dashApi } = setup();
    // Usage is known once the bots are in (Slack's Used by lists them).
    fireEvent.click(rowButton("Slack"));
    await waitFor(() =>
      expect(within(detail()).getByText("Digest")).toBeInTheDocument(),
    );
    fireEvent.click(rowButton("GitHub"));
    editConnection();
    fireEvent.click(screen.getByRole("button", { name: "Save renamed" }));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(dashApi.saveProvider).toHaveBeenCalledWith(
      "app",
      "GitHub Work",
      expect.anything(),
      expect.any(Function),
      expect.any(Function),
    );
  });
});

describe("ProvidersSection Choose where to use… (NAV-015)", () => {
  it("moves a widget and a bot to this provider, saves, and reloads dashboards", async () => {
    const appProviders = {
      ...providers,
      Slack: { ...providers.Slack, isDefaultForType: false },
      "Slack Comms": {
        type: "slack",
        providerClass: "mcp",
        mcpConfig: { transport: "stdio", envMapping: { T: "xoxbToken" } },
        credentials: { xoxbToken: "y" },
      },
    };
    const boundWorkspaces = [
      {
        id: 1,
        name: "Kitchen Sink",
        layout: [
          {
            id: 1,
            component: "SlackWidget",
            dashboardId: 1,
            selectedProviders: { slack: "Slack" },
          },
        ],
      },
    ];
    const onReloadWorkspaces = jest.fn();
    const { dashApi } = setup({
      appProviders,
      workspaces: boundWorkspaces,
      onReloadWorkspaces,
    });
    window.mainApi.bots.save = jest.fn(async (d) => d);
    fireEvent.click(rowButton("Slack Comms"));
    // Bots load asynchronously; wait for them before opening the dialog.
    await waitFor(() => expect(window.mainApi.bots.list).toHaveBeenCalled());
    await waitFor(() => Promise.resolve());
    fireEvent.click(
      within(detail()).getByRole("button", { name: "Choose where to use…" }),
    );
    const modal = screen.getByTestId("modal");
    expect(within(modal).getByText("Use Slack Comms for…")).toBeInTheDocument();
    fireEvent.click(within(modal).getByLabelText("SlackWidget"));
    fireEvent.click(within(modal).getByLabelText("Digest"));
    fireEvent.click(
      within(modal).getByRole("button", { name: "Save — 2 changes" }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("provider-use-summary")).toBeInTheDocument(),
    );
    const saved = dashApi.saveWorkspace.mock.calls[0][1];
    expect(saved.layout[0].selectedProviders.slack).toBe("Slack Comms");
    expect(saved.selectedProviders["1"].slack).toBe("Slack Comms");
    expect(window.mainApi.bots.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "b1",
        mcpServers: ["Slack", "Slack Comms"],
      }),
    );
    expect(onReloadWorkspaces).toHaveBeenCalled();
  });
});

describe("ProvidersSection deep links (NAV-007 AC2)", () => {
  it("a link to a provider selects it", () => {
    setup({ initialProviderName: "Echo" });
    expect(within(detail()).getByText("Echo")).toBeInTheDocument();
  });

  it("a create link opens the create flow for that class and type", () => {
    setup({
      initialCreateRequested: true,
      initialProviderClass: "mcp",
      initialProviderType: "gmail",
    });
    expect(screen.getByTestId("mcp-catalog")).toHaveTextContent("gmail");
  });

  it("saves new MCP providers through the shared saveMcpProvider", async () => {
    // The same save (unique custom types, the dash:provider-installed
    // announcement — see saveMcpProvider.test.js) as the draft review's
    // Add/Install dialog.
    const { saveMcpProvider } = require("../../../utils/saveMcpProvider");
    setup({
      initialCreateRequested: true,
      initialProviderClass: "mcp",
      initialProviderType: "gmail",
    });
    fireEvent.click(screen.getByRole("button", { name: "Add from catalog" }));
    expect(saveMcpProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        appId: "app",
        name: "Gmail",
        type: "gmail",
        credentials: { k: "v" },
      }),
    );
  });

  it("after a create link, the header's New Provider still shows the class chooser", () => {
    const utils = setup({
      initialCreateRequested: true,
      initialProviderClass: "mcp",
      initialProviderType: "gmail",
    });
    expect(screen.getByTestId("mcp-catalog")).toBeInTheDocument();
    utils.rerender(
      <AppContext.Provider
        value={{
          providers,
          dashApi: utils.dashApi,
          refreshProviders: jest.fn(),
        }}
      >
        <ProvidersSection
          dashApi={utils.dashApi}
          credentials={{ appId: "app" }}
          workspaces={workspaces}
          initialCreateRequested={true}
          initialProviderClass="mcp"
          initialProviderType="gmail"
          createRequested={true}
        />
      </AppContext.Provider>,
    );
    expect(screen.getByTestId("class-chooser")).toBeInTheDocument();
  });

  it("the header's New Provider shows the class chooser", () => {
    const onCreateAcknowledged = jest.fn();
    setup({ createRequested: true, onCreateAcknowledged });
    expect(screen.getByTestId("class-chooser")).toBeInTheDocument();
    expect(onCreateAcknowledged).toHaveBeenCalled();
  });
});

describe("ProvidersSection empty state (design audit)", () => {
  it("with no providers at all: one empty state with New provider, no search or filters", () => {
    setup({ appProviders: {} });
    const empty = screen.getByTestId("providers-empty");
    expect(empty).toHaveTextContent("No providers yet");
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByTestId("provider-detail")).toBeNull();
    fireEvent.click(
      within(empty).getByRole("button", { name: "New provider" }),
    );
    // The class chooser opens in the detail pane.
    expect(screen.getByTestId("provider-detail")).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
  });

  it("filtered to nothing: keeps the filters and says no matches", () => {
    setup();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "zzz" },
    });
    expect(
      within(list()).getByText("No providers match these filters."),
    ).toBeTruthy();
    expect(screen.queryByTestId("providers-empty")).toBeNull();
  });
});

describe("ProvidersSection — Claude connectors", () => {
  const CALENDAR = {
    server: "claude.ai Google Calendar",
    name: "Google Calendar",
    status: "connected",
    tools: [{ name: "list_events", readOnly: true }, { name: "create_event" }],
  };

  it("New › Claude connector lists the account's connectors; Add opens its setup, Add provider saves it", async () => {
    const utils = setup({ createRequested: true });
    window.mainApi.bots.listClaudeConnectors = jest
      .fn()
      .mockResolvedValue({ state: "ready", connectors: [CALENDAR] });
    fireEvent.click(screen.getByText("Claude connector"));
    fireEvent.click(
      await screen.findByRole("button", { name: "Add Google Calendar" }),
    );
    expect(window.mainApi.bots.listClaudeConnectors).toHaveBeenCalledWith({
      refresh: true,
    });
    // Nothing saved yet: its tools first.
    expect(utils.dashApi.saveProvider).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Name")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add provider" }));
    const [appId, name, data] = utils.dashApi.saveProvider.mock.calls[0];
    expect(appId).toBe("app");
    expect(name).toBe("Google Calendar");
    expect(data).toEqual({
      providerType: "claude-connector",
      credentials: {},
      providerClass: "connector",
      mcpConfig: {
        transport: "claude-connector",
        server: "claude.ai Google Calendar",
      },
      // Read-only tools on to begin with.
      allowedTools: ["list_events"],
    });
  });

  it("Back from a connector's setup returns to the list without saving", async () => {
    const utils = setup({ createRequested: true });
    window.mainApi.bots.listClaudeConnectors = jest
      .fn()
      .mockResolvedValue({ state: "ready", connectors: [CALENDAR] });
    fireEvent.click(screen.getByText("Claude connector"));
    fireEvent.click(
      await screen.findByRole("button", { name: "Add Google Calendar" }),
    );
    // No tools ticked: nothing to add.
    fireEvent.click(screen.getByLabelText("list_events"));
    expect(screen.getByRole("button", { name: "Add provider" })).toBeDisabled();
    fireEvent.click(screen.getAllByRole("button", { name: "Back" })[0]);
    expect(
      await screen.findByRole("button", { name: "Add Google Calendar" }),
    ).toBeInTheDocument();
    expect(utils.dashApi.saveProvider).not.toHaveBeenCalled();
  });

  it("an added one shows under Claude connectors with its account status", async () => {
    setup({
      appProviders: {
        ...providers,
        "Google Calendar": {
          type: "claude-connector",
          providerClass: "connector",
          credentials: {},
          mcpConfig: {
            transport: "claude-connector",
            server: "claude.ai Google Calendar",
          },
          allowedTools: ["list_events"],
        },
      },
    });
    window.mainApi.bots.listClaudeConnectors = jest
      .fn()
      .mockResolvedValue({ state: "ready", connectors: [CALENDAR] });
    expect(
      screen.getAllByTestId("provider-group").map((g) => g.textContent),
    ).toContain("Claude connectors");
    fireEvent.click(rowButton("Google Calendar"));
    // DASH-298: the same flat detail, as a Claude connector.
    expect(
      within(detail()).getAllByText("Claude connector").length,
    ).toBeGreaterThan(0);
    expect(
      within(detail()).getByTestId("provider-connection"),
    ).toHaveTextContent("claude.ai Google Calendar");
  });

  it("named apart from another provider, it still shows as the connector, with its chip; a failed save says so", async () => {
    const utils = setup({
      appProviders: {
        ...providers,
        "Google Calendar (Claude connector)": {
          type: "claude-connector",
          providerClass: "connector",
          credentials: {},
          mcpConfig: {
            transport: "claude-connector",
            server: "claude.ai Google Calendar",
          },
          allowedTools: ["list_events"],
        },
      },
      claudeConnectors: { state: "ready", connectors: [CALENDAR] },
    });
    fireEvent.click(rowButton("Google Calendar"));
    expect(
      within(detail()).getAllByText("Claude connector").length,
    ).toBeGreaterThan(0);
    utils.dashApi.saveProvider.mockImplementation((appId, name, data, ok) =>
      ok(null, { error: true, message: "disk full" }),
    );
    await waitFor(() =>
      expect(within(detail()).getByTestId("provider-tools")).toHaveTextContent(
        "1 of 2 tools allowed.",
      ),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Change allowed tools" }),
    );
    fireEvent.click(await screen.findByLabelText("create_event"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("Couldn't save its tools: disk full"),
    ).toBeInTheDocument();
    // Removing it names the connector, not its provider key.
    fromMenu(/Remove from Dash/);
    expect(
      await screen.findByText("Remove Google Calendar from Dash?"),
    ).toBeInTheDocument();
  });
});

describe("ProvidersSection — edited in place (DASH-298)", () => {
  it("an API key's credential is saved in place under its name", async () => {
    const { dashApi } = setup();
    fireEvent.click(rowButton("Algolia"));
    fireEvent.change(within(detail()).getByLabelText("API Key"), {
      target: { value: "k2" },
    });
    fireEvent.click(within(detail()).getByRole("button", { name: "Save" }));
    expect(dashApi.saveProvider).toHaveBeenCalledWith(
      "app",
      "Algolia",
      {
        providerType: "algolia",
        credentials: { apiKey: "k2" },
        providerClass: "credential",
        mcpConfig: null,
        renamedFrom: null,
      },
      expect.any(Function),
      expect.any(Function),
    );
    expect(dashApi.deleteProvider).not.toHaveBeenCalled();
  });

  it("an MCP provider's missing key: Connect saves it with its config and restarts nothing that wasn't running", async () => {
    const { dashApi } = setup();
    dashApi.mcpStopServer.mockImplementation((name, ok) => ok());
    dashApi.mcpStartServer.mockImplementation((n, c, cr, ok) =>
      ok(null, { tools: [] }),
    );
    fireEvent.click(rowButton("GitHub"));
    const finish = within(detail()).getByTestId("provider-finish-setup");
    fireEvent.change(within(finish).getByLabelText("Token"), {
      target: { value: "fake-value" },
    });
    fireEvent.click(within(finish).getByRole("button", { name: "Connect" }));
    await waitFor(() =>
      expect(dashApi.saveProvider).toHaveBeenCalledWith(
        "app",
        "GitHub",
        expect.objectContaining({
          providerClass: "mcp",
          credentials: { token: "fake-value" },
          mcpConfig: providers.GitHub.mcpConfig,
          renamedFrom: null,
        }),
        expect.any(Function),
        expect.any(Function),
      ),
    );
    expect(dashApi.mcpStopServer.mock.calls[0][0]).toBe("GitHub");
  });

  it("leaving unsaved edits asks first; Cancel stays, Discard leaves", () => {
    const setDirty = jest.fn();
    window.mainApi = {
      bots: {
        list: jest.fn().mockResolvedValue([]),
        onListChanged: jest.fn(() => "l"),
        removeListener: jest.fn(),
      },
    };
    const dashApi = {
      mcpGetCatalog: jest.fn((ok) => ok(null, { catalog: [] })),
      mcpGetServerStatus: jest.fn(),
      saveProvider: jest.fn(),
    };
    render(
      <AppContext.Provider value={{ providers, dashApi }}>
        <SettingsLeaveGuard.Provider value={{ setDirty }}>
          <ProvidersSection
            dashApi={dashApi}
            credentials={{ appId: "app" }}
            workspaces={workspaces}
          />
        </SettingsLeaveGuard.Provider>
      </AppContext.Provider>,
    );
    fireEvent.click(rowButton("Algolia"));
    fireEvent.change(within(detail()).getByLabelText("API Key"), {
      target: { value: "changed" },
    });
    // Closing Settings, or another section, asks too.
    expect(setDirty).toHaveBeenLastCalledWith(true);
    fireEvent.click(rowButton("Echo"));
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Discard unsaved changes?");
    fireEvent.click(within(ask).getByText("Cancel"));
    expect(within(detail()).getByLabelText("API Key")).toHaveValue("changed");
    fireEvent.click(rowButton("Echo"));
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
    );
    expect(within(detail()).getByText("Echo")).toBeInTheDocument();
    expect(setDirty).toHaveBeenLastCalledWith(false);
    expect(dashApi.saveProvider).not.toHaveBeenCalled();
  });

  it("New provider › API key: the detail's new state; Create saves it", () => {
    const { dashApi } = setup();
    fireEvent.click(screen.getByRole("button", { name: "+ New provider" }));
    fireEvent.click(screen.getByRole("button", { name: "API key" }));
    const fresh = screen.getByTestId("new-provider");
    expect(
      within(fresh).getByRole("button", { name: "Create" }),
    ).toBeDisabled();
    fireEvent.change(within(fresh).getByLabelText("Provider name"), {
      target: { value: "OpenAI" },
    });
    fireEvent.change(within(fresh).getByLabelText("Provider type"), {
      target: { value: "openai" },
    });
    fireEvent.change(within(fresh).getByLabelText("apiKey value"), {
      target: { value: "fake-key" },
    });
    expect(within(fresh).getByLabelText("apiKey value")).toHaveAttribute(
      "type",
      "password",
    );
    fireEvent.click(within(fresh).getByRole("button", { name: "Create" }));
    expect(dashApi.saveProvider).toHaveBeenCalledWith(
      "app",
      "OpenAI",
      { providerType: "openai", credentials: { apiKey: "fake-key" } },
      expect.any(Function),
      expect.any(Function),
    );
    // Back to the chooser from it.
    expect(screen.queryByTestId("new-provider")).toBeNull();
  });

  it("a create link for an API key fills its type", () => {
    setup({
      initialCreateRequested: true,
      initialProviderClass: "credential",
      initialProviderType: "algolia",
    });
    expect(screen.getByLabelText("Provider type")).toHaveValue("algolia");
  });
});

describe("ProvidersSection — edits survive search and the filter (DASH-298 review)", () => {
  it("a dirty draft stays when Search or the filter would show another provider", () => {
    setup();
    // GitHub is shown first without being picked.
    const finish = within(detail()).getByTestId("provider-finish-setup");
    fireEvent.change(within(finish).getByLabelText("Token"), {
      target: { value: "typed" },
    });
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "algo" },
    });
    expect(within(detail()).getByText("GitHub")).toBeInTheDocument();
    expect(within(detail()).getByLabelText("Token")).toHaveValue("typed");
    fireEvent.click(screen.getByRole("radio", { name: "Connected" }));
    expect(within(detail()).getByLabelText("Token")).toHaveValue("typed");
    expect(screen.getByTestId("provider-changes")).toHaveTextContent(
      "Unsaved changes",
    );
  });
});
