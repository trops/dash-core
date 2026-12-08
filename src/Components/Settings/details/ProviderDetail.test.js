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
    onToggleDefaultForType: jest.fn(),
    onChooseWhereToUse: jest.fn(),
    onOpenWorkspace: jest.fn(),
    onOpenBotInBotsView: jest.fn(),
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
const openMenu = () =>
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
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
    expect(
      await screen.findByText("Connected! Found 2 tools."),
    ).toBeInTheDocument();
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
    expect(
      await screen.findByText("Connected! Found 2 tools."),
    ).toBeInTheDocument();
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

  it("Rename… edits the name in place and Save sends it", async () => {
    const { onSave } = setup();
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: /Rename/ }));
    fireEvent.change(screen.getByLabelText("Name"), {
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

  it("shows what waits on it and the missing field; Connect saves it", async () => {
    const { onSave } = setup(needs);
    const finish = section("provider-finish-setup");
    expect(finish).toHaveTextContent("Finish setting it up");
    expect(finish).toHaveTextContent("Triage waits on this.");
    expect(
      within(finish).getByRole("button", { name: "Connect" }),
    ).toBeDisabled();
    fireEvent.change(within(finish).getByLabelText("Token"), {
      target: { value: "fake-value" },
    });
    // The missing field isn't asked for twice.
    expect(
      within(section("provider-sign-in")).queryByLabelText("Token"),
    ).toBeNull();
    await act(async () => {
      fireEvent.click(within(finish).getByRole("button", { name: "Connect" }));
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
  it("··· holds Rename…, Edit connection… and Delete", () => {
    const { onEditConnection, onDelete } = setup();
    openMenu();
    expect(
      screen.getByRole("menuitem", { name: /Rename/ }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: /Edit connection/ }));
    expect(onEditConnection).toHaveBeenCalledWith("Filesystem");
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: /Delete/ }));
    expect(onDelete).toHaveBeenCalledWith("Filesystem");
  });

  it("Authorize runs its sign-in command", () => {
    const { dashApi } = setup({ catalogAuthCommand: { command: "npx" } });
    fireEvent.click(screen.getByRole("button", { name: "Authorize" }));
    expect(dashApi.mcpRunAuth).toHaveBeenCalled();
  });

  it("Used by: Open, Choose where to use… and default for its type", () => {
    const ws = { id: 1, name: "Kitchen Sink" };
    const h = setup({
      workspaces: [ws],
      usage: {
        dashboards: [
          { workspaceId: 1, workspaceName: "Kitchen Sink", widgets: 2 },
        ],
        bots: [{ id: "b1", name: "Digest", workspaceId: 1 }],
        count: 2,
      },
    });
    const used = section("provider-used-by");
    expect(used).toHaveTextContent("2 widgets");
    fireEvent.click(
      within(used).getByRole("button", { name: "Open Kitchen Sink" }),
    );
    expect(h.onOpenWorkspace).toHaveBeenCalledWith(ws);
    fireEvent.click(within(used).getByRole("button", { name: "Open Digest" }));
    expect(h.onOpenBotInBotsView).toHaveBeenCalledWith(ws, "b1");
    fireEvent.click(
      within(used).getByRole("button", { name: "Choose where to use…" }),
    );
    expect(h.onChooseWhereToUse).toHaveBeenCalledWith("Filesystem");
    fireEvent.click(within(used).getByRole("switch"));
    expect(h.onToggleDefaultForType).toHaveBeenCalledWith(
      "Filesystem",
      provider,
      true,
    );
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

  it("with only one thing in ···, it's an icon button", () => {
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
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Rename/ }));
    fireEvent.change(screen.getByLabelText("Name"), {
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
    await screen.findByText("Connected! Found 2 tools.");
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
