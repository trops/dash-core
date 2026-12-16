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
import { buildMcpConfig } from "../../../utils/buildMcpConfig";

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

describe("41: How it connects at Edit… (every field the old Edit connection form had)", () => {
  it("a stdio server: transport, what it runs, and each env var with the sign-in field it takes", () => {
    expect(connectionDraftOf(stdio)).toEqual({
      transport: "stdio",
      runs: "npx -y @modelcontextprotocol/server-github",
      env: [["GITHUB_PERSONAL_ACCESS_TOKEN", "token"]],
      endpoint: "",
      auth: "none",
      headers: [],
      scopes: "",
      clientId: "",
      clientSecret: "",
    });
    expect(connectionRows(stdio).map((r) => [r.label, r.value])).toEqual([
      ["Runs", "npx -y @modelcontextprotocol/server-github"],
      ["Transport", "stdio"],
      ["Env vars", "GITHUB_PERSONAL_ACCESS_TOKEN → token"],
    ]);
  });

  it("a remote server: endpoint, its sign-in and its header templates", () => {
    expect(connectionDraftOf(hosted)).toMatchObject({
      transport: "Streamable HTTP",
      endpoint: "https://mcp.algolia.com/1/mcp",
      auth: "apiKey",
      headers: [["Authorization", "Bearer {{apiKey}}"]],
    });
    expect(connectionRows(hosted).map((r) => [r.label, r.value])).toEqual([
      ["Runs", "Remote hosted server"],
      ["Transport", "Streamable HTTP"],
      ["Endpoint", "https://mcp.algolia.com/1/mcp"],
      ["Sign-in", "API key (headers)"],
      ["Headers", "Authorization: Bearer {{apiKey}}"],
    ]);
  });

  it("nothing changed: nothing to save, and an unchanged command line stays exactly as saved", () => {
    expect(applyConnection(stdio, connectionDraftOf(stdio))).toEqual({});
    const quoted = {
      ...stdio,
      mcpConfig: { ...stdio.mcpConfig, args: ["a b"] },
    };
    const { mcpConfig } = applyConnection(quoted, {
      ...connectionDraftOf(quoted),
      env: [["GITHUB_PERSONAL_ACCESS_TOKEN", "pat"]],
    });
    expect(mcpConfig.args).toEqual(["a b"]);
  });

  it("saves what CustomMcpServerForm saved: a stdio server's command, args and env var mapping", () => {
    const conn = {
      ...connectionDraftOf(stdio),
      runs: "npx -y @modelcontextprotocol/server-github --read-only",
      env: [
        ["GITHUB_PERSONAL_ACCESS_TOKEN", "token"],
        ["GITHUB_HOST", "host"],
        ["", "ignored"],
      ],
    };
    const { mcpConfig } = applyConnection(stdio, conn);
    expect(mcpConfig).toEqual(
      buildMcpConfig(
        "stdio",
        {
          command: "npx",
          args: "-y @modelcontextprotocol/server-github --read-only",
          envMappingRows: [
            { envVar: "GITHUB_PERSONAL_ACCESS_TOKEN", credField: "token" },
            { envVar: "GITHUB_HOST", credField: "host" },
          ],
        },
        stdio.mcpConfig,
      ),
    );
    expect(mcpConfig.envMapping).toEqual({
      GITHUB_PERSONAL_ACCESS_TOKEN: "token",
      GITHUB_HOST: "host",
    });
    // And reads back the same.
    expect(connectionDraftOf({ ...stdio, mcpConfig }).env).toEqual([
      ["GITHUB_PERSONAL_ACCESS_TOKEN", "token"],
      ["GITHUB_HOST", "host"],
    ]);
  });

  it("a changed command line keeps quoted words together", () => {
    const { mcpConfig } = applyConnection(stdio, {
      ...connectionDraftOf(stdio),
      runs: 'node "/my server/index.js" --port 3',
    });
    expect(mcpConfig.command).toBe("node");
    expect(mcpConfig.args).toEqual(["/my server/index.js", "--port", "3"]);
  });

  it("saves what CustomMcpServerForm saved: header value templates (API key)", () => {
    const conn = {
      ...connectionDraftOf(hosted),
      headers: [
        ["Authorization", "Token {{apiKey}}"],
        ["X-Index", "{{index}}"],
      ],
    };
    const { mcpConfig } = applyConnection(hosted, conn);
    expect(mcpConfig).toEqual(
      buildMcpConfig(
        "streamable_http",
        {
          url: "https://mcp.algolia.com/1/mcp",
          headerRows: [
            { headerName: "Authorization", headerValue: "Token {{apiKey}}" },
            { headerName: "X-Index", headerValue: "{{index}}" },
          ],
          authType: "apiKey",
        },
        hosted.mcpConfig,
      ),
    );
    expect(mcpConfig.headerTemplate).toEqual({
      Authorization: "Token {{apiKey}}",
      "X-Index": "{{index}}",
    });
    expect(connectionDraftOf({ ...hosted, mcpConfig }).headers).toEqual([
      ["Authorization", "Token {{apiKey}}"],
      ["X-Index", "{{index}}"],
    ]);
  });

  it("saves what CustomMcpServerForm saved: OAuth 2.0 with scopes, client ID and secret; None clears it", () => {
    const conn = {
      ...connectionDraftOf(hosted),
      endpoint: "https://mcp.linear.app/mcp",
      auth: "oauth",
      scopes: "read write",
      clientId: "cid",
      clientSecret: "secret",
    };
    const { mcpConfig } = applyConnection(hosted, conn);
    expect(mcpConfig).toEqual({
      transport: "streamable_http",
      url: "https://mcp.linear.app/mcp",
      auth: "oauth",
      oauth: { scopes: "read write", clientId: "cid", clientSecret: "secret" },
    });
    const back = connectionDraftOf({ ...hosted, mcpConfig });
    expect(back).toMatchObject({
      auth: "oauth",
      scopes: "read write",
      clientId: "cid",
      clientSecret: "secret",
    });
    const none = applyConnection(
      { ...hosted, mcpConfig },
      { ...back, auth: "none" },
    ).mcpConfig;
    expect(none).toEqual({
      transport: "streamable_http",
      url: "https://mcp.linear.app/mcp",
    });
  });

  it("Transport switches the fields, and saves as the engine's transport", () => {
    const { mcpConfig } = applyConnection(stdio, {
      ...connectionDraftOf(stdio),
      transport: "Streamable HTTP",
      endpoint: "https://x/mcp",
    });
    expect(mcpConfig.transport).toBe("streamable_http");
    expect(mcpConfig.url).toBe("https://x/mcp");
    expect(transportOf("stdio", "streamable_http")).toBe("stdio");
    expect(transportOf("sse", "stdio")).toBe("stdio");
    expect(transportOf("http")).toBe("streamable_http");
  });

  it("a socket: saves what WebSocketProviderForm saved (url, header templates, subprotocols)", () => {
    expect(connectionDraftOf(socket)).toEqual({
      endpoint: "wss://echo",
      headers: [["X-Key", "{{key}}"]],
      subprotocols: "",
    });
    const { wsConfig } = applyConnection(socket, {
      endpoint: "wss://echo2 ",
      headers: [
        ["X-Key", "Bearer {{key}}"],
        ["", "dropped"],
      ],
      subprotocols: "graphql-ws, json",
    });
    expect(wsConfig).toEqual({
      url: "wss://echo2",
      headers: { "X-Key": "Bearer {{key}}" },
      subprotocols: ["graphql-ws", "json"],
    });
    expect(
      applyConnection(socket, {
        ...connectionDraftOf(socket),
        headers: [],
      }).wsConfig,
    ).toEqual({ url: "wss://echo", headers: null, subprotocols: null });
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
