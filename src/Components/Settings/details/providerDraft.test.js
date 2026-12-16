/**
 * providerDraft — what the Providers detail edits in place (DASH-298), with
 * DASH-342's additions: the service's default account (screen map 40) and
 * How it connects' rows edited in place by Edit… (41).
 */
import {
  KIND_LABEL,
  applyConnection,
  connectionDraftOf,
  connectionRows,
  draftChanges,
  draftOf,
  isDirty,
  splitCommandLine,
  transportOf,
} from "./providerDraft";

const stdio = {
  providerClass: "mcp",
  type: "github",
  isDefaultForType: true,
  mcpConfig: {
    transport: "stdio",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-github"],
    envMapping: { GITHUB_PERSONAL_ACCESS_TOKEN: "token" },
  },
  credentials: { token: "t" },
};
const hosted = {
  providerClass: "mcp",
  type: "algolia",
  mcpConfig: {
    transport: "streamable_http",
    url: "https://mcp.algolia.com/1/mcp",
    headerTemplate: { Authorization: "Bearer {{apiKey}}" },
  },
};
const socket = {
  providerClass: "websocket",
  type: "websocket",
  wsConfig: { url: "wss://echo", headers: { "X-Key": "{{key}}" } },
};

describe("38: an LLM connector", () => {
  it("is labelled LLM connector and connects through the main LLM", () => {
    expect(KIND_LABEL.connector).toBe("LLM connector");
    const rows = connectionRows({
      providerClass: "connector",
      mcpConfig: { server: "claude.ai Gmail" },
    });
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ["Through", "Claude's connectors (the main LLM)"],
      ["Server", "claude.ai Gmail"],
    ]);
    // Nothing of a connector's is edited in place.
    expect(connectionDraftOf({ providerClass: "connector" })).toBeNull();
  });
});

describe("40: the service's default account", () => {
  it("is part of the draft, and changing it is an unsaved change", () => {
    const saved = draftOf("trops", stdio);
    expect(saved.isDefault).toBe(true);
    const off = { ...saved, isDefault: false };
    expect(draftChanges(off, saved).isDefault).toBe(true);
    expect(isDirty(off, saved)).toBe(true);
    expect(isDirty(draftOf("trops", stdio), saved)).toBe(false);
  });
});

describe("41: How it connects, edited in place", () => {
  it("a stdio server: what it runs, its transport and its env vars are fields", () => {
    expect(connectionDraftOf(stdio)).toEqual({
      transport: "stdio",
      runs: "npx -y @modelcontextprotocol/server-github",
      envVars: "GITHUB_PERSONAL_ACCESS_TOKEN",
      endpoint: "",
      headers: "",
    });
    const rows = connectionRows(stdio);
    expect(rows.map((r) => [r.label, r.field || null])).toEqual([
      ["Runs", "runs"],
      ["Transport", "transport"],
      ["Env vars", "envVars"],
    ]);
  });

  it("a hosted server's Runs says what it is: not a field (nothing to store)", () => {
    expect(
      connectionRows(hosted).map((r) => [r.label, r.field || null]),
    ).toEqual([
      ["Runs", null],
      ["Transport", "transport"],
      ["Endpoint", "endpoint"],
      ["Headers", "headers"],
    ]);
  });

  it("Transport switches the rows shown, and saves as the engine's transport", () => {
    const conn = { ...connectionDraftOf(stdio), transport: "Streamable HTTP" };
    expect(
      connectionRows(stdio, { editing: true, connection: conn }).map(
        (r) => r.label,
      ),
    ).toEqual(["Runs", "Transport", "Endpoint", "Headers"]);
    const { mcpConfig } = applyConnection(stdio, {
      ...conn,
      endpoint: "https://x/mcp",
    });
    expect(mcpConfig.transport).toBe("streamable_http");
    expect(mcpConfig.url).toBe("https://x/mcp");
    // Back to stdio; something unknown keeps what's saved.
    expect(transportOf("stdio", "streamable_http")).toBe("stdio");
    expect(transportOf("sse", "stdio")).toBe("stdio");
    expect(transportOf("http")).toBe("streamable_http");
  });

  it("while editing, an empty editable row is listed; a draft's values show before Save", () => {
    const bare = { providerClass: "mcp", mcpConfig: { transport: "stdio" } };
    expect(connectionRows(bare).map((r) => r.label)).toEqual(["Transport"]);
    expect(connectionRows(bare, { editing: true }).map((r) => r.label)).toEqual(
      ["Runs", "Transport", "Env vars"],
    );
    expect(
      connectionRows(bare, { connection: { runs: "uvx x", envVars: "" } }).map(
        (r) => [r.label, r.value],
      ),
    ).toEqual([
      ["Runs", "uvx x"],
      ["Transport", "stdio"],
    ]);
  });

  it("a changed command line is split into its command and arguments", () => {
    const { mcpConfig } = applyConnection(stdio, {
      ...connectionDraftOf(stdio),
      runs: 'node "/my server/index.js" --port 3',
    });
    expect(mcpConfig.command).toBe("node");
    expect(mcpConfig.args).toEqual(["/my server/index.js", "--port", "3"]);
    expect(mcpConfig.envMapping).toEqual(stdio.mcpConfig.envMapping);
  });

  it("an unchanged row stays exactly as saved", () => {
    const quoted = {
      ...stdio,
      mcpConfig: { ...stdio.mcpConfig, args: ["a b"] },
    };
    const { mcpConfig } = applyConnection(quoted, connectionDraftOf(quoted));
    expect(mcpConfig).toEqual(quoted.mcpConfig);
  });

  it("env vars and headers kept keep what they map to; a new one maps to its own name", () => {
    expect(
      applyConnection(stdio, {
        runs: connectionDraftOf(stdio).runs,
        envVars: "GITHUB_PERSONAL_ACCESS_TOKEN, GITHUB_HOST",
      }).mcpConfig.envMapping,
    ).toEqual({
      GITHUB_PERSONAL_ACCESS_TOKEN: "token",
      GITHUB_HOST: "GITHUB_HOST",
    });
    const { mcpConfig } = applyConnection(hosted, {
      endpoint: "https://mcp.algolia.com/2/mcp",
      headers: "Authorization, X-Index",
    });
    expect(mcpConfig.url).toBe("https://mcp.algolia.com/2/mcp");
    expect(mcpConfig.headerTemplate).toEqual({
      Authorization: "Bearer {{apiKey}}",
      "X-Index": "{{X-Index}}",
    });
  });

  it("a socket: its address, headers and subprotocols", () => {
    const { wsConfig } = applyConnection(socket, {
      endpoint: "wss://echo2",
      headers: "",
      subprotocols: "graphql-ws, json",
    });
    expect(wsConfig).toEqual({
      url: "wss://echo2",
      headers: {},
      subprotocols: ["graphql-ws", "json"],
    });
  });

  it("an API key, or a server built into Dash, has nothing to edit", () => {
    expect(connectionDraftOf({ type: "openai" })).toBeNull();
    expect(applyConnection({ type: "openai" }, { runs: "x" })).toEqual({});
  });

  it("a changed connection is an unsaved change", () => {
    const saved = draftOf("trops", stdio);
    const edited = {
      ...saved,
      connection: { ...saved.connection, runs: "uvx other" },
    };
    expect(draftChanges(edited, saved).connection).toBe(true);
  });

  it("splitCommandLine keeps quoted words together", () => {
    expect(splitCommandLine(`npx -y 'a b' "c d" e`)).toEqual([
      "npx",
      "-y",
      "a b",
      "c d",
      "e",
    ]);
  });
});
