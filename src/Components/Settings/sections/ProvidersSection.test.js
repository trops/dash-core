/**
 * ProvidersSection — Settings › Providers & tools (the Library board,
 * DASH-317; before it app-navigation NAV-007): a row per provider with its
 * service and status chip and Finish setup, a detail opened in place
 * (status, Used by, the default switch, How it connects' Edit…) with
 * "← Providers & tools" back, and deep links that select a provider or
 * start the create flow (DASH-342: screen map 38–41). The create / edit forms are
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
      <button onClick={() => onSelect("connector")}>LLM connector</button>
      <button onClick={() => onSelect("credential")}>API key</button>
    </div>
  ),
}));

import { ProvidersSection } from "./ProvidersSection";
import { SettingsLeaveGuard } from "../settingsLeaveGuard";
import { configLink } from "../../Dashboard/configLink";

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
  const onOpenDashboardConfig = jest.fn();
  const utils = render(
    <AppContext.Provider
      value={{ providers: appProviders, dashApi, refreshProviders: jest.fn() }}
    >
      <ProvidersSection
        dashApi={dashApi}
        credentials={{ appId: "app" }}
        workspaces={workspaces}
        onOpenDashboardConfig={onOpenDashboardConfig}
        {...props}
      />
    </AppContext.Provider>,
  );
  return { ...utils, dashApi, onOpenDashboardConfig };
}

const list = () => screen.getByRole("list", { name: "Connections" });
const detail = () => screen.getByTestId("provider-detail");
// A card (Settings › Connections): one button with its app, name and status.
const nameButtons = () => within(list()).queryAllByTestId("provider-row");
const nameOf = (b) => b.getAttribute("aria-label").split(": ")[0];
const names = () => nameButtons().map(nameOf);
const rowButton = (name) => nameButtons().find((b) => nameOf(b) === name);
const row = rowButton;
// Back from an open provider to the page's rows.
const back = () =>
  fireEvent.click(screen.getByRole("button", { name: "\u2190 Connections" }));
// The header's icon buttons (Delete provider, Remove from Dash).
const fromMenu = (label) =>
  fireEvent.click(within(detail()).getByRole("button", { name: label }));
// Rename in place (click the name) and Save (DASH-298).
const renameAndSave = (from, to = `${from} Work`) => {
  fireEvent.click(
    within(detail()).getByRole("button", { name: `Rename ${from}` }),
  );
  fireEvent.change(within(detail()).getByLabelText("Connection name"), {
    target: { value: to },
  });
  fireEvent.click(within(detail()).getByRole("button", { name: "Save" }));
};
// Slack's Used by, once the bots are in: Kitchen Sink is its account.
const slackUsedBy = async () => {
  fireEvent.click(rowButton("Slack"));
  await waitFor(() =>
    expect(within(detail()).getByText("Loose")).toBeInTheDocument(),
  );
  return within(detail()).getByTestId("provider-used-by");
};

afterEach(() => {
  delete window.mainApi;
});

describe("ProvidersSection rows (the Library board, DASH-317)", () => {
  it("a row per provider, in its kind's order, with its status as a chip", async () => {
    setup();
    expect(
      screen.getByRole("heading", { name: "Connections" }),
    ).toBeInTheDocument();
    expect(names()).toEqual(["GitHub", "Slack", "Algolia", "Echo"]);
    // Working: who uses it.
    await waitFor(() =>
      expect(within(row("Slack")).getByText(/^Used by/)).toBeInTheDocument(),
    );
    // Short (the board): what's missing is its key.
    expect(within(row("GitHub")).getByText("Needs key")).toBeInTheDocument();
    expect(within(row("Algolia")).getByText("Ready")).toBeInTheDocument();
    expect(screen.queryByTestId("provider-group")).toBeNull();
    // Nothing is open until one is picked.
    expect(screen.queryByTestId("provider-detail")).toBeNull();
  });

  it("Fix shows on a card that needs setup, and opens it", () => {
    setup();
    expect(within(row("Algolia")).queryByText("Fix")).toBeNull();
    fireEvent.click(within(row("GitHub")).getByText("Fix"));
    const finish = within(detail()).getByTestId("provider-finish-setup");
    expect(within(finish).getByLabelText("Token")).toBeInTheDocument();
    back();
    expect(screen.queryByTestId("provider-detail")).toBeNull();
    expect(names()).toContain("GitHub");
  });
});

describe("ProvidersSection detail (NAV-007)", () => {
  it("opens a provider and shows its status and what's missing", () => {
    setup();
    fireEvent.click(rowButton("GitHub"));
    expect(within(detail()).getByText("GitHub")).toBeInTheDocument();
    expect(within(detail()).getByText("Needs setup")).toBeInTheDocument();
    // DASH-298: what's missing, asked for in Finish setting it up.
    const finish = within(detail()).getByTestId("provider-finish-setup");
    expect(within(finish).getByLabelText("Token")).toBeInTheDocument();
  });

  it("Used by (39): the dashboard it's the account of, and each bot that picked it, with Open", async () => {
    const { onOpenDashboardConfig } = setup();
    const opened = jest.fn();
    window.addEventListener("dash:open-bot", opened);
    try {
      const usedBy = await slackUsedBy();
      // Kitchen Sink's one Slack widget uses it: its account, and Digest
      // (on Kitchen Sink) is counted there, not on a row of its own.
      expect(
        within(usedBy).getByText("Its Slack account · 1 widget, 1 bot"),
      ).toBeInTheDocument();
      expect(within(usedBy).queryByText("Digest")).toBeNull();
      expect(
        within(usedBy).getByText("Not on a dashboard · uses the default"),
      ).toBeInTheDocument();
      // A dashboard's Open: its settings at this service.
      fireEvent.click(
        within(usedBy).getByRole("button", { name: "Open Kitchen Sink" }),
      );
      // Dashboard settings opens at Providers, at this service (configLink,
      // taken by the window when it opens).
      expect(onOpenDashboardConfig).toHaveBeenCalledWith(workspaces[0]);
      expect(configLink).toEqual({ tab: "providers", providerType: "slack" });
      configLink.tab = null;
      configLink.providerType = null;
      // A bot's Open: its window, even off every dashboard.
      fireEvent.click(
        within(usedBy).getByRole("button", { name: "Open Loose" }),
      );
      expect(opened).toHaveBeenCalledTimes(1);
      expect(opened.mock.calls[0][0].detail).toEqual({
        botId: "b2",
        tab: "settings",
      });
      // NAV-015 is gone (John, 2026-12-11).
      expect(
        within(usedBy).queryByRole("button", { name: /Choose where to use/ }),
      ).toBeNull();
    } finally {
      window.removeEventListener("dash:open-bot", opened);
    }
  });

  it("the default switch (40) is saved with Save, as its type's default", async () => {
    const { dashApi } = setup();
    fireEvent.click(rowButton("GitHub"));
    const usedBy = within(detail()).getByTestId("provider-used-by");
    const toggle = within(usedBy).getByLabelText(
      "Make this your default GitHub connection",
    );
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    expect(dashApi.saveProvider).not.toHaveBeenCalled();
    fireEvent.click(within(detail()).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(dashApi.saveProvider).toHaveBeenCalledWith(
        "app",
        "GitHub",
        expect.objectContaining({ isDefaultForType: true }),
        expect.any(Function),
        expect.any(Function),
      ),
    );
  });

  it("Edit… on How it connects edits its rows in place (41), and Save applies them", async () => {
    const { dashApi } = setup();
    dashApi.mcpGetServerStatus.mockImplementation((name, ok) =>
      ok(null, { status: "disconnected" }),
    );
    dashApi.mcpStopServer.mockImplementation((name, ok) => ok());
    fireEvent.click(rowButton("Slack"));
    // No plug: Edit… reaches every field the old form had (41, John
    // 2026-12-16).
    expect(
      within(detail()).queryByRole("button", { name: "Edit connection" }),
    ).toBeNull();
    const conn = within(detail()).getByTestId("provider-connection");
    fireEvent.click(
      within(conn).getByRole("button", { name: "Edit how it connects" }),
    );
    fireEvent.change(within(conn).getByLabelText("Runs"), {
      target: { value: "npx -y slack-mcp-server" },
    });
    fireEvent.click(
      within(conn).getByRole("button", { name: "+ Add env var" }),
    );
    fireEvent.change(within(conn).getByLabelText("ENV_VAR_NAME 2"), {
      target: { value: "SLACK_TEAM" },
    });
    fireEvent.change(within(conn).getByLabelText("SLACK_TEAM takes"), {
      target: { value: "xoxbToken" },
    });
    fireEvent.click(
      within(conn).getByRole("button", {
        name: "Done editing how it connects",
      }),
    );
    expect(conn).toHaveTextContent("npx -y slack-mcp-server");
    expect(dashApi.saveProvider).not.toHaveBeenCalled();
    fireEvent.click(within(detail()).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(dashApi.saveProvider).toHaveBeenCalledWith(
        "app",
        "Slack",
        expect.objectContaining({
          mcpConfig: {
            transport: "stdio",
            command: "npx",
            args: ["-y", "slack-mcp-server"],
            // T keeps its credential; the new one takes the field picked.
            envMapping: { T: "xoxbToken", SLACK_TEAM: "xoxbToken" },
          },
        }),
        expect.any(Function),
        expect.any(Function),
      ),
    );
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
    renameAndSave("GitHub");
    await waitFor(() => expect(dashApi.saveProvider).toHaveBeenCalled());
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
      renameAndSave("GitHub");
      await waitFor(() => expect(dashApi.saveProvider).toHaveBeenCalled());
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
      { transport: "stdio", envMapping: { T: "token" } },
      { token: "" },
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("with no dashboards given (Create's Connect), a rename still asks", async () => {
    const { dashApi } = setup({ workspaces: null });
    await waitFor(() => expect(window.mainApi.bots.list).toHaveBeenCalled());
    fireEvent.click(rowButton("GitHub"));
    renameAndSave("GitHub");
    expect(
      await within(screen.getByTestId("confirmation-modal")).findByText(
        /^Widgets and bots find GitHub by name/,
      ),
    ).toBeInTheDocument();
    expect(dashApi.saveProvider).not.toHaveBeenCalled();
  });

  it("Delete names the dashboards and bots that use it (QA 2026-10-22)", async () => {
    setup();
    await slackUsedBy();
    fromMenu(/Delete/);
    expect(
      within(screen.getByTestId("confirmation-modal")).getByText(
        "Slack is used by Kitchen Sink and Loose. Once it's deleted, they need another connection picked before they work again. This can't be undone.",
      ),
    ).toBeInTheDocument();
  });

  it("renaming a provider in use asks first; Cancel keeps it", async () => {
    const { dashApi } = setup();
    await slackUsedBy();
    renameAndSave("Slack");
    const modal = await screen.findByTestId("confirmation-modal");
    expect(within(modal).getByText("Rename Slack?")).toBeInTheDocument();
    expect(
      within(modal).getByText(/until you pick Slack Work for them/),
    ).toBeInTheDocument();
    expect(dashApi.deleteProvider).not.toHaveBeenCalled();
    expect(dashApi.saveProvider).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByText("Cancel"));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(dashApi.saveProvider).not.toHaveBeenCalled();

    // Save again once the first try has settled.
    fireEvent.click(
      await within(detail()).findByRole("button", { name: "Save" }),
    );
    fireEvent.click(
      within(await screen.findByTestId("confirmation-modal")).getByText(
        "Rename",
      ),
    );
    await waitFor(() => expect(dashApi.deleteProvider).toHaveBeenCalled());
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
    await slackUsedBy();
    back();
    fireEvent.click(rowButton("GitHub"));
    renameAndSave("GitHub");
    await waitFor(() => expect(dashApi.saveProvider).toHaveBeenCalled());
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

  it("a create link for an app you sign in to opens its connect window", () => {
    setup({
      initialCreateRequested: true,
      initialProviderClass: "mcp",
      initialProviderType: "atlassian",
    });
    expect(screen.queryByTestId("mcp-catalog")).toBeNull();
    expect(
      screen.getByRole("dialog", { name: /Connect Atlassian/ }),
    ).toBeInTheDocument();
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
  it("with no connections at all: the ways to add one", () => {
    setup({ appProviders: {} });
    expect(screen.queryByRole("list", { name: "Connections" })).toBeNull();
    expect(screen.queryByTestId("provider-detail")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "API key" }));
    // Its form opens in place.
    expect(screen.getByTestId("provider-detail")).toBeInTheDocument();
  });
});

describe("ProvidersSection — LLM connectors (38)", () => {
  const CALENDAR = {
    server: "claude.ai Google Calendar",
    name: "Google Calendar",
    status: "connected",
    tools: [{ name: "list_events", readOnly: true }, { name: "create_event" }],
  };

  it("New › LLM connector lists the account's connectors; Add opens its setup, Add provider saves it, named for its LLM", async () => {
    const utils = setup({ createRequested: true });
    window.mainApi.bots.listClaudeConnectors = jest
      .fn()
      .mockResolvedValue({ state: "ready", connectors: [CALENDAR] });
    fireEvent.click(screen.getByText("LLM connector"));
    fireEvent.click(
      await screen.findByRole("button", { name: "Add Google Calendar" }),
    );
    expect(window.mainApi.bots.listClaudeConnectors).toHaveBeenCalledWith({
      refresh: true,
    });
    // Nothing saved yet: its tools first.
    expect(utils.dashApi.saveProvider).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Name")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add connection" }));
    const [appId, name, data] = utils.dashApi.saveProvider.mock.calls[0];
    expect(appId).toBe("app");
    expect(name).toBe("Google Calendar (Claude)");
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
    fireEvent.click(screen.getByText("LLM connector"));
    fireEvent.click(
      await screen.findByRole("button", { name: "Add Google Calendar" }),
    );
    // No tools ticked: nothing to add.
    fireEvent.click(screen.getByLabelText("list_events"));
    expect(
      screen.getByRole("button", { name: "Add connection" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      await screen.findByRole("button", { name: "Add Google Calendar" }),
    ).toBeInTheDocument();
    expect(utils.dashApi.saveProvider).not.toHaveBeenCalled();
  });

  it("an added one is listed named for its LLM, as an LLM connector", async () => {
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
    expect(names()).toContain("Google Calendar (Claude)");
    expect(row("Google Calendar (Claude)")).toHaveAttribute(
      "aria-label",
      "Google Calendar (Claude): LLM connector",
    );
    fireEvent.click(rowButton("Google Calendar (Claude)"));
    // DASH-298: the same flat detail, as an LLM connector.
    expect(
      within(detail()).getAllByText("LLM connector").length,
    ).toBeGreaterThan(0);
    // No default switch for a connector (40), no Edit… (41).
    expect(within(detail()).queryByRole("switch")).toBeNull();
    expect(
      within(detail()).queryByRole("button", { name: "Edit how it connects" }),
    ).toBeNull();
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
    fireEvent.click(rowButton("Google Calendar (Claude)"));
    expect(
      within(detail()).getAllByText("LLM connector").length,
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
      await screen.findByText("Remove Google Calendar (Claude) from Dash?"),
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
        // Its default switch (40), as it was.
        isDefaultForType: false,
        renamedFrom: null,
      },
      expect.any(Function),
      expect.any(Function),
    );
    expect(dashApi.deleteProvider).not.toHaveBeenCalled();
  });

  it("an MCP provider's missing key: Test connection tries what's typed on its own and saves nothing; Save saves it with its config", async () => {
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
    fireEvent.click(
      within(detail()).getByRole("button", { name: "Test connection" }),
    );
    // Its own connection, never the one a dashboard may be using.
    expect(dashApi.mcpStartServer).toHaveBeenCalledWith(
      "GitHub",
      providers.GitHub.mcpConfig,
      { token: "fake-value" },
      expect.any(Function),
      expect.any(Function),
      "connection-test",
    );
    expect(dashApi.mcpStopServer.mock.calls[0][0]).toBe("GitHub");
    expect(dashApi.mcpStopServer.mock.calls[0][3]).toBe("connection-test");
    expect(dashApi.saveProvider).not.toHaveBeenCalled();
    fireEvent.click(within(detail()).getByRole("button", { name: "Save" }));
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
    back();
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Discard unsaved changes?");
    fireEvent.click(within(ask).getByText("Cancel"));
    expect(within(detail()).getByLabelText("API Key")).toHaveValue("changed");
    back();
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
    );
    fireEvent.click(rowButton("Echo"));
    expect(within(detail()).getByText("Echo")).toBeInTheDocument();
    expect(setDirty).toHaveBeenLastCalledWith(false);
    expect(dashApi.saveProvider).not.toHaveBeenCalled();
  });

  it("API key: the detail's new state; Create saves it", () => {
    const { dashApi } = setup();
    fireEvent.click(screen.getByRole("button", { name: "API key" }));
    const fresh = screen.getByTestId("new-provider");
    expect(
      within(fresh).getByRole("button", { name: "Create" }),
    ).toBeDisabled();
    fireEvent.change(within(fresh).getByLabelText("Connection name"), {
      target: { value: "OpenAI" },
    });
    fireEvent.change(within(fresh).getByLabelText("Connection type"), {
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
    expect(screen.getByLabelText("Connection type")).toHaveValue("algolia");
  });
});
