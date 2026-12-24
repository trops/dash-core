/**
 * ProviderDetail — one provider on Settings › Providers (DASH-298): flat
 * sections edited in place under one Save / Discard; Finish setting it up
 * only while something's missing; every action still reachable. Test
 * Connection never stops a server your dashboards are using.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
  act,
} from "@testing-library/react";
import { ProviderDetail } from "./ProviderDetail";
import { AppContext } from "../../../Context/App/AppContext";

const provider = {
  providerClass: "mcp",
  type: "filesystem",
  mcpConfig: {
    transport: "stdio",
    command: "npx",
    args: ["x"],
    envMapping: { ROOT: "root" },
  },
  credentials: { root: "/tmp" },
};
const TOOLS = [{ name: "read_file" }, { name: "write_file" }];

function makeApi({ status, statusFails = false, start } = {}) {
  return {
    mcpGetServerStatus: jest.fn((name, onSuccess, onError) => {
      if (statusFails) onError("err", new Error("no status"));
      else onSuccess("ok", status || { status: "disconnected" });
      return true;
    }),
    mcpStartServer: jest.fn((name, cfg, creds, onSuccess) => {
      onSuccess("ok", start || { tools: TOOLS });
      return true;
    }),
    mcpStopServer: jest.fn(() => true),
    mcpRunAuth: jest.fn((cfg, creds, cmd, ok) => ok(null, {})),
  };
}

function setup(props = {}, apiOpts = {}) {
  const dashApi = makeApi(apiOpts);
  const handlers = {
    onSave: jest.fn().mockResolvedValue(true),
    onDelete: jest.fn(),
    onEditConnection: jest.fn(),
    onOpenDashboard: jest.fn(),
    onApproveRun: jest.fn().mockResolvedValue(null),
    onDirtyChange: jest.fn(),
  };
  const utils = render(
    <AppContext.Provider value={{ dashApi }}>
      <ProviderDetail
        providerName="Filesystem"
        provider={provider}
        status={{ key: "ready", label: "Starts when used", missing: [] }}
        usage={{ dashboards: [], bots: [], count: 0 }}
        {...handlers}
        {...props}
      />
    </AppContext.Provider>,
  );
  return { ...utils, dashApi, ...handlers, ...props };
}

const clickTest = () =>
  fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
const section = (id) => screen.getByTestId(id);
// Rename: click the name, it becomes its field.
const startRename = (name = "Filesystem") =>
  fireEvent.click(screen.getByRole("button", { name: `Rename ${name}` }));
const changes = () => screen.getByTestId("provider-changes");

describe("ProviderDetail — Test connection", () => {
  it("a connected provider is reported as is: no start, no stop", async () => {
    const { dashApi } = setup(
      {},
      { status: { status: "connected", tools: TOOLS } },
    );
    clickTest();
    expect(
      await screen.findByText("Connected and in use. Found 2 tools."),
    ).toBeInTheDocument();
    expect(dashApi.mcpStartServer).not.toHaveBeenCalled();
    expect(dashApi.mcpStopServer).not.toHaveBeenCalled();
  });

  it("a provider that isn't running is started for the test, then stopped", async () => {
    const { dashApi } = setup();
    clickTest();
    expect(await screen.findByText("Connected. 2 tools.")).toBeInTheDocument();
    expect(dashApi.mcpStartServer).toHaveBeenCalledWith(
      "Filesystem",
      provider.mcpConfig,
      provider.credentials,
      expect.any(Function),
      expect.any(Function),
    );
    await waitFor(() => expect(dashApi.mcpStopServer).toHaveBeenCalled());
  });

  it("a failed start shows the error and stops nothing", async () => {
    const { dashApi } = setup(
      {},
      { start: { error: true, message: "Filesystem couldn't start: boom" } },
    );
    clickTest();
    expect(
      await screen.findByText("Filesystem couldn't start: boom"),
    ).toBeInTheDocument();
    expect(dashApi.mcpStopServer).not.toHaveBeenCalled();
  });

  it("falls back to start + stop when the status can't be read", async () => {
    const { dashApi } = setup({}, { statusFails: true });
    clickTest();
    expect(await screen.findByText("Connected. 2 tools.")).toBeInTheDocument();
    expect(dashApi.mcpStopServer).toHaveBeenCalled();
  });
});

describe("ProviderDetail — edited in place (DASH-298)", () => {
  it("a credential is edited in Sign-in; Save sends the draft, Discard puts it back", async () => {
    const { onSave, onDirtyChange } = setup();
    const signIn = section("provider-sign-in");
    expect(within(signIn).getByLabelText("Root")).toHaveValue("/tmp");
    expect(changes()).toHaveTextContent("No unsaved changes");
    fireEvent.change(within(signIn).getByLabelText("Root"), {
      target: { value: "/data" },
    });
    expect(changes()).toHaveTextContent("Unsaved changes");
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(within(signIn).getByLabelText("Root")).toHaveValue("/tmp");
    expect(changes()).toHaveTextContent("No unsaved changes");

    fireEvent.change(within(signIn).getByLabelText("Root"), {
      target: { value: "/data" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Filesystem",
        credentials: { root: "/data" },
      }),
    );
    expect(changes()).toHaveTextContent("No unsaved changes");
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("a secret is masked, with Show / Hide", () => {
    setup({
      provider: {
        ...provider,
        mcpConfig: { transport: "stdio", envMapping: { T: "apiToken" } },
        credentials: { apiToken: "s3cret" },
      },
      catalogCredentialSchema: {
        apiToken: { displayName: "API token", secret: true },
      },
    });
    expect(screen.getByLabelText("API token")).toHaveAttribute(
      "type",
      "password",
    );
    fireEvent.click(screen.getByRole("button", { name: "Show API token" }));
    expect(screen.getByLabelText("API token")).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide API token" }));
    expect(screen.getByLabelText("API token")).toHaveAttribute(
      "type",
      "password",
    );
  });

  it("clicking the name renames it in place; Save sends it", async () => {
    const { onSave } = setup();
    startRename();
    fireEvent.change(screen.getByLabelText("Connection name"), {
      target: { value: "Files" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Files" }),
    );
  });

  it("a save that fails keeps the edits unsaved", async () => {
    const { onSave } = setup({ onSave: jest.fn().mockResolvedValue(false) });
    fireEvent.change(screen.getByLabelText("Root"), {
      target: { value: "/x" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(onSave).toHaveBeenCalled();
    expect(changes()).toHaveTextContent("Unsaved changes");
  });

  it("Change… finds its tools and picks them; Save sends the limit", async () => {
    const { onSave } = setup();
    const tools = section("provider-tools");
    expect(tools).toHaveTextContent("Every tool it has is allowed.");
    fireEvent.click(
      within(tools).getByRole("button", { name: "Change allowed tools" }),
    );
    await screen.findByText("write_file");
    fireEvent.click(screen.getByText("write_file"));
    expect(changes()).toHaveTextContent("Unsaved changes");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ allowedTools: ["read_file"] }),
    );
  });
});

describe("ProviderDetail — Finish setting it up (DASH-298)", () => {
  const needs = {
    providerName: "GitHub",
    provider: {
      providerClass: "mcp",
      type: "github",
      mcpConfig: { transport: "stdio", envMapping: { T: "token" } },
      credentials: { token: "" },
    },
    status: { key: "needsSetup", label: "Needs setup", missing: ["Token"] },
    usage: {
      dashboards: [],
      bots: [{ id: "b1", name: "Triage", mcpServers: ["GitHub"] }],
      count: 1,
    },
  };

  it("shows what waits on it and the missing field; Save saves it, with no Connect", async () => {
    const { onSave } = setup(needs);
    const finish = section("provider-finish-setup");
    expect(finish).toHaveTextContent("Finish setting it up");
    expect(finish).toHaveTextContent("Triage waits on this.");
    expect(
      within(finish).queryByRole("button", { name: "Connect" }),
    ).toBeNull();
    fireEvent.change(within(finish).getByLabelText("Token"), {
      target: { value: "fake-value" },
    });
    // The missing field isn't asked for twice.
    expect(
      within(section("provider-sign-in")).queryByLabelText("Token"),
    ).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ credentials: { token: "fake-value" } }),
    );
  });

  it("isn't there once it's set up", () => {
    setup();
    expect(screen.queryByTestId("provider-finish-setup")).toBeNull();
  });

  it("a program from a profile waits for Allow", async () => {
    const { onApproveRun } = setup({
      status: {
        key: "needsSetup",
        label: "Needs your OK to run",
        missing: [],
        runApproval: true,
      },
    });
    const finish = section("provider-finish-setup");
    expect(within(finish).getByText("npx x")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(finish).getByRole("button", { name: "Allow" }));
    });
    expect(onApproveRun).toHaveBeenCalledWith("Filesystem");
  });

  it("couldn't start: the error and Reconnect", () => {
    setup({
      status: {
        key: "problem",
        label: "Couldn't start",
        detail: "spawn npx ENOENT",
        missing: [],
      },
    });
    const finish = section("provider-finish-setup");
    expect(finish).toHaveTextContent("Couldn't start");
    expect(finish).toHaveTextContent("spawn npx ENOENT");
    expect(
      within(finish).getByRole("button", { name: "Reconnect" }),
    ).toBeInTheDocument();
  });
});

describe("ProviderDetail — every action is still reachable (DASH-298)", () => {
  it("no ···: Delete provider is an icon button; Edit connection went to How it connects' Edit… (41, John 2026-12-16)", () => {
    const { onEditConnection, onDelete } = setup();
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Edit connection" }),
    ).toBeNull();
    expect(onEditConnection).not.toHaveBeenCalled();
    expect(
      within(section("provider-connection")).getByRole("button", {
        name: "Edit how it connects",
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete connection" }));
    expect(onDelete).toHaveBeenCalledWith("Filesystem");
  });

  it("Authorize runs its sign-in command", () => {
    const { dashApi } = setup({ catalogAuthCommand: { command: "npx" } });
    fireEvent.click(screen.getByRole("button", { name: "Authorize" }));
    expect(dashApi.mcpRunAuth).toHaveBeenCalled();
  });

  it("Used by (39): the dashboard it's the account of, a bot that picked it, and Open", () => {
    const ws = { id: 1, name: "Kitchen Sink" };
    const other = { id: 2, name: "Probe" };
    const opened = jest.fn();
    window.addEventListener("dash:open-bot", opened);
    try {
      const h = setup({
        service: "Filesystem",
        workspaces: [ws, other],
        usage: {
          dashboards: [
            {
              workspaceId: 1,
              workspaceName: "Kitchen Sink",
              widgets: 2,
              ofType: 2,
            },
          ],
          bots: [
            { id: "b1", name: "Digest", workspaceId: 1 },
            { id: "b2", name: "Reviewer", workspaceId: 2 },
          ],
          count: 3,
        },
      });
      const used = section("provider-used-by");
      expect(used).toHaveTextContent(
        "Its Filesystem account · 2 widgets, 1 bot",
      );
      expect(used).toHaveTextContent("Picked on Probe");
      fireEvent.click(
        within(used).getByRole("button", { name: "Open Kitchen Sink" }),
      );
      expect(h.onOpenDashboard).toHaveBeenCalledWith(ws, "filesystem");
      fireEvent.click(
        within(used).getByRole("button", { name: "Open Reviewer" }),
      );
      expect(opened.mock.calls[0][0].detail).toEqual({
        botId: "b2",
        tab: "settings",
      });
      // NAV-015 is gone (John, 2026-12-11).
      expect(
        within(used).queryByRole("button", { name: "Choose where to use…" }),
      ).toBeNull();
    } finally {
      window.removeEventListener("dash:open-bot", opened);
    }
  });

  it("the default switch (40) is edited in place and saved with Save", async () => {
    const { onSave } = setup({ service: "Filesystem" });
    const toggle = within(section("provider-used-by")).getByLabelText(
      "Make this your default Filesystem connection",
    );
    fireEvent.click(toggle);
    expect(changes()).toHaveTextContent(/unsaved/i);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ isDefault: true }),
    );
  });

  it("Edit… on How it connects (41): its rows become fields, Done ends it, Discard drops the edit", async () => {
    const { onSave } = setup();
    const conn = section("provider-connection");
    fireEvent.click(
      within(conn).getByRole("button", { name: "Edit how it connects" }),
    );
    fireEvent.change(within(conn).getByLabelText("Runs"), {
      target: { value: "npx y" },
    });
    // Transport is a field too (stdio / Streamable HTTP).
    expect(within(conn).getByLabelText("Transport")).toHaveValue("stdio");
    fireEvent.click(
      within(conn).getByRole("button", {
        name: "Done editing how it connects",
      }),
    );
    expect(conn).toHaveTextContent("npx y");
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(conn).toHaveTextContent("npx x");
    fireEvent.click(
      within(conn).getByRole("button", { name: "Edit how it connects" }),
    );
    fireEvent.change(within(conn).getByLabelText("Runs"), {
      target: { value: "npx z" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        connection: expect.objectContaining({
          transport: "stdio",
          runs: "npx z",
          env: [["ROOT", "root"]],
        }),
      }),
    );
  });

  it("Edit… (41): an env var takes a sign-in field from a picker; + Add env var adds one", async () => {
    const { onSave } = setup();
    const conn = section("provider-connection");
    fireEvent.click(
      within(conn).getByRole("button", { name: "Edit how it connects" }),
    );
    expect(within(conn).getByLabelText("ROOT takes")).toHaveValue("root");
    fireEvent.click(
      within(conn).getByRole("button", { name: "+ Add env var" }),
    );
    fireEvent.change(within(conn).getByLabelText("ENV_VAR_NAME 2"), {
      target: { value: "HOME_DIR" },
    });
    fireEvent.change(within(conn).getByLabelText("HOME_DIR takes"), {
      target: { value: "root" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        connection: expect.objectContaining({
          env: [
            ["ROOT", "root"],
            ["HOME_DIR", "root"],
          ],
        }),
      }),
    );
  });

  it("Edit… (41): a remote server's sign-in: OAuth 2.0 shows scopes, client ID and secret; API key shows header templates", () => {
    setup({
      provider: {
        providerClass: "mcp",
        type: "algolia",
        mcpConfig: {
          transport: "streamable_http",
          url: "https://x/mcp",
          headerTemplate: { Authorization: "Bearer {{apiKey}}" },
        },
        credentials: { apiKey: "k" },
      },
    });
    const conn = section("provider-connection");
    fireEvent.click(
      within(conn).getByRole("button", { name: "Edit how it connects" }),
    );
    expect(within(conn).getByLabelText("Header 1 value")).toHaveValue(
      "Bearer {{apiKey}}",
    );
    fireEvent.change(within(conn).getByLabelText("Sign-in"), {
      target: { value: "oauth" },
    });
    expect(within(conn).getByLabelText("Scopes")).toBeInTheDocument();
    expect(within(conn).getByLabelText("Client ID")).toBeInTheDocument();
    expect(within(conn).getByLabelText("Client secret")).toBeInTheDocument();
    expect(within(conn).queryByLabelText("Header 1 value")).toBeNull();
  });

  it("How it connects: what it runs, its transport and env vars", () => {
    setup();
    const conn = section("provider-connection");
    expect(conn).toHaveTextContent("npx x");
    expect(conn).toHaveTextContent("stdio");
    expect(conn).toHaveTextContent("ROOT");
  });

  it("a WebSocket provider: Test connection on its own socket, and its endpoint", async () => {
    const wsApi = {
      connect: jest.fn().mockResolvedValue({}),
      disconnect: jest.fn().mockResolvedValue({}),
    };
    render(
      <AppContext.Provider value={{ dashApi: { api: { webSocket: wsApi } } }}>
        <ProviderDetail
          providerName="Echo"
          provider={{
            providerClass: "websocket",
            type: "websocket",
            wsConfig: { url: "wss://echo", subprotocols: ["v1"] },
          }}
          onSave={jest.fn()}
          onDelete={jest.fn()}
        />
      </AppContext.Provider>,
    );
    expect(section("provider-connection")).toHaveTextContent("wss://echo");
    expect(section("provider-connection")).toHaveTextContent("v1");
    clickTest();
    await screen.findByText(/^Connected in/);
    expect(wsApi.connect).toHaveBeenCalledWith(
      "Echo (connection test)",
      expect.objectContaining({ url: "wss://echo" }),
    );
  });

  it("a connector: Remove from Dash is an icon button, no ···", () => {
    render(
      <AppContext.Provider value={{ dashApi: {} }}>
        <ProviderDetail
          providerName="Gmail"
          provider={{
            providerClass: "connector",
            mcpConfig: { transport: "claude-connector", server: "gmail" },
          }}
          onSave={jest.fn()}
          onDelete={jest.fn()}
        />
      </AppContext.Provider>,
    );
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Remove from Dash" }),
    ).toBeInTheDocument();
  });
});

describe("ProviderDetail — built-in provider (bot-capabilities CAP-002)", () => {
  it("shows 'Built into Dash', not stdio or a command", () => {
    render(
      <AppContext.Provider value={{ dashApi: {} }}>
        <ProviderDetail
          providerName="Web Fetch"
          provider={{
            providerClass: "mcp",
            type: "web-fetch",
            mcpConfig: { transport: "in_process", builtin: "web-fetch" },
            credentials: {},
          }}
        />
      </AppContext.Provider>,
    );
    expect(screen.getByText("Built into Dash")).toBeInTheDocument();
    expect(
      screen.getByText("Inside Dash — nothing to install"),
    ).toBeInTheDocument();
    expect(screen.queryByText("stdio")).toBeNull();
  });
});

describe("ProviderDetail — review fixes (DASH-298)", () => {
  const secretProvider = {
    ...provider,
    mcpConfig: {
      transport: "stdio",
      command: "npx",
      envMapping: { T: "apiToken" },
    },
    credentials: { apiToken: "s3cret-saved-value" },
  };
  const schema = { apiToken: { displayName: "API token", secret: true } };

  it("a saved secret isn't in the page until Show; untouched, Save keeps it", async () => {
    const { container, onSave } = setup({
      provider: secretProvider,
      catalogCredentialSchema: schema,
    });
    expect(container.innerHTML).not.toContain("s3cret-saved-value");
    const field = screen.getByLabelText("API token");
    expect(field).toHaveValue("");
    expect(field).toHaveAttribute("placeholder", "Saved · type to replace");
    expect(changes()).toHaveTextContent("No unsaved changes");
    // Typing then emptying it again keeps what's saved.
    fireEvent.change(field, { target: { value: "x" } });
    fireEvent.change(screen.getByLabelText("API token"), {
      target: { value: "" },
    });
    expect(changes()).toHaveTextContent("No unsaved changes");
    fireEvent.click(screen.getByRole("button", { name: "Show API token" }));
    expect(screen.getByLabelText("API token")).toHaveValue(
      "s3cret-saved-value",
    );
    startRename();
    fireEvent.change(screen.getByLabelText("Connection name"), {
      target: { value: "F2" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        credentials: { apiToken: "s3cret-saved-value" },
      }),
    );
  });

  it("Test connection and Authorize use what's typed, not only what's saved", async () => {
    const { dashApi } = setup({
      provider: secretProvider,
      catalogCredentialSchema: schema,
      catalogAuthCommand: { command: "npx" },
    });
    fireEvent.change(screen.getByLabelText("API token"), {
      target: { value: "typed-new" },
    });
    clickTest();
    await screen.findByText("Connected. 2 tools.");
    expect(dashApi.mcpStartServer.mock.calls[0][2]).toEqual({
      apiToken: "typed-new",
    });
    fireEvent.click(screen.getByRole("button", { name: "Authorize" }));
    expect(dashApi.mcpRunAuth.mock.calls[0][1]).toEqual({
      apiToken: "typed-new",
    });
  });

  it("a connected connector whose bot call was refused shows why, with Reconnect", () => {
    const claude = {
      result: { state: "ready", connectors: [] },
      statusOf: () => "connected",
      refresh: jest.fn(),
      loading: false,
    };
    render(
      <AppContext.Provider value={{ dashApi: {} }}>
        <ProviderDetail
          providerName="Gmail"
          provider={{
            providerClass: "connector",
            mcpConfig: { transport: "claude-connector", server: "gmail" },
          }}
          status={{ key: "connected", label: "Connected", missing: [] }}
          claude={claude}
          signInIssue={{
            id: "i1",
            cause: "sign-in",
            message: "401",
            lastAt: new Date().toISOString(),
            related: { provider: "Gmail" },
          }}
          onSave={jest.fn()}
          onDelete={jest.fn()}
        />
      </AppContext.Provider>,
    );
    const finish = screen.getByTestId("provider-finish-setup");
    expect(finish).toHaveTextContent("Bots couldn't sign in");
    expect(
      within(finish).getAllByRole("button", { name: /Reconnect/ }).length,
    ).toBeGreaterThan(0);
  });
});

describe("ProviderDetail — its initials, as the board draws them (DASH-342)", () => {
  it("first letters of its words, two at most, without its LLM", () => {
    const { providerInitials } = require("./ProviderDetail");
    expect(providerInitials("trops")).toBe("T");
    expect(providerInitials("trops-reviewer")).toBe("TR");
    expect(providerInitials("Gmail (Claude)")).toBe("G");
    expect(providerInitials("Atlassian (Claude)")).toBe("A");
    expect(providerInitials("")).toBe("?");
  });
});

describe("ProviderDetail — Needs your key with an optional key (DASH-342, the board's Algolia)", () => {
  it("puts its empty secret in Finish setting it up", () => {
    setup({
      providerName: "Algolia",
      provider: {
        type: "algolia",
        providerClass: "mcp",
        credentials: { url: "https://mcp.example/mcp", apiKey: "" },
        mcpConfig: {
          transport: "streamable_http",
          url: "{{url}}",
          headerTemplate: { Authorization: "Bearer {{apiKey}}" },
        },
      },
      catalogCredentialSchema: {
        url: { type: "text", displayName: "MCP Server URL" },
        apiKey: { type: "text", displayName: "API Key", secret: true },
      },
      status: { key: "needsSetup", label: "Needs your key", missing: [] },
    });
    const finish = section("provider-finish-setup");
    expect(within(finish).getByLabelText("API Key")).toBeInTheDocument();
    expect(
      within(section("provider-sign-in")).queryByLabelText("API Key"),
    ).toBeNull();
  });
});

describe("an app connected through its API (OpenConnector)", () => {
  const app = {
    providerClass: "mcp",
    type: "algolia",
    mcpConfig: {
      transport: "openconnector",
      service: "algolia",
      connectionId: "c1",
      connectionName: "n1",
    },
    allowedTools: ["search_index_algolia"],
    credentials: {},
  };
  const ALL = [
    { name: "search_index_algolia" },
    { name: "delete_records_by_filter_algolia" },
  ];
  const was = window.mainApi;
  afterEach(() => {
    window.mainApi = was;
  });
  const open = (answer, props = {}) => {
    window.mainApi = {
      ...was,
      connectors: { actions: jest.fn().mockResolvedValue(answer) },
    };
    return setup({ providerName: "Algolia", provider: app, ...props });
  };
  const SCHEMA = {
    apiKey: { displayName: "API Key", required: true, secret: true },
    applicationId: {
      displayName: "Application ID",
      required: true,
      secret: false,
    },
  };

  it("says API, not MCP, and has no connection to edit", () => {
    open({ ok: true, tools: ALL });
    expect(screen.getByTestId("provider-header")).toHaveTextContent("API");
    const page = screen.getByTestId("provider-settings");
    expect(page).not.toHaveTextContent("MCP");
    expect(page).not.toHaveTextContent("stdio");
    expect(page).toHaveTextContent("Signed in with the key you gave it.");
    expect(
      screen.queryByRole("button", { name: "Edit how it connects" }),
    ).toBeNull();
  });

  it("an unticked tool stays in the list and can be ticked again", async () => {
    const { onSave, dashApi } = open({ ok: true, tools: ALL });
    fireEvent.click(screen.getByRole("button", { name: /Change/ }));
    const gone = await screen.findByText("delete_records_by_filter_algolia");
    expect(dashApi.mcpStartServer).not.toHaveBeenCalled();
    expect(screen.getByTestId("provider-settings")).toHaveTextContent(
      "1 of 2 tools allowed.",
    );
    fireEvent.click(gone);
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(JSON.stringify(onSave.mock.calls[0])).toContain(
      "delete_records_by_filter_algolia",
    );
  });

  it("says why when its tools can't be read", async () => {
    open({ ok: false, error: "it isn't running" });
    fireEvent.click(screen.getByRole("button", { name: /Change/ }));
    expect(
      await screen.findByText("Couldn't read its tools: it isn't running"),
    ).toBeInTheDocument();
  });

  it("changes the key and what else it asked for, all at once", async () => {
    const onSave = jest
      .fn()
      .mockResolvedValueOnce({ error: "Algolia refused that key." })
      .mockResolvedValueOnce(true);
    open({ ok: true, tools: ALL }, { catalogCredentialSchema: SCHEMA, onSave });
    const [key, id] = screen.getAllByPlaceholderText("Saved · type to replace");
    expect(screen.queryByRole("button", { name: /Show API Key/ })).toBeNull();
    fireEvent.change(key, { target: { value: "new-key" } });
    const save = () => screen.getByRole("button", { name: /^Save/ });
    expect(save()).toBeDisabled();
    fireEvent.change(id, { target: { value: "APP2" } });
    expect(save()).toBeEnabled();

    fireEvent.click(save());
    expect(
      await screen.findByText("Algolia refused that key."),
    ).toBeInTheDocument();
    expect(key).toHaveValue("new-key");

    fireEvent.click(save());
    await waitFor(() =>
      expect(
        screen.getAllByPlaceholderText("Saved · type to replace"),
      ).toHaveLength(2),
    );
    expect(onSave.mock.calls[1][0].credentials).toEqual({
      apiKey: "new-key",
      applicationId: "APP2",
    });
    expect(screen.queryByText("Algolia refused that key.")).toBeNull();
  });
});
