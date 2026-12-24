import {
  classOf,
  missingFields,
  providerStatus,
  providerHealth,
  providerUsage,
  providerUsedByRows,
  providerServiceName,
  defaultAccountLabel,
  groupProviders,
  providerDeleteMessage,
  providerRenameMessage,
  providerUsedByShort,
} from "./providerSummary";

const slack = {
  type: "slack",
  providerClass: "mcp",
  mcpConfig: {
    transport: "stdio",
    command: "npx",
    envMapping: { SLACK_BOT_TOKEN: "xoxbToken", SLACK_TEAM_ID: "teamId" },
  },
  credentials: { xoxbToken: "", teamId: "T1" },
};
const github = {
  type: "github",
  providerClass: "mcp",
  mcpConfig: { transport: "stdio", envMapping: { GH_TOKEN: "token" } },
  credentials: { token: "ghp_x" },
};
const hosted = {
  type: "algolia",
  providerClass: "mcp",
  mcpConfig: {
    transport: "streamable_http",
    url: "https://x/{{appId}}",
    headerTemplate: { Authorization: "Bearer {{apiKey}}" },
  },
  credentials: { appId: "A", apiKey: "" },
};
const noFields = {
  type: "filesystem",
  providerClass: "mcp",
  mcpConfig: { transport: "stdio", command: "npx", args: ["fs"] },
  credentials: {},
};
const algolia = { type: "algolia", credentials: { appId: "A", apiKey: "k" } };
const emptyCreds = { type: "openai", credentials: { apiKey: "" } };
const ws = {
  type: "websocket",
  providerClass: "websocket",
  wsConfig: { url: "wss://echo" },
};
const wsNoUrl = { type: "websocket", providerClass: "websocket", wsConfig: {} };

describe("classOf", () => {
  it("defaults to credentials", () => {
    expect(classOf(algolia)).toBe("credential");
    expect(classOf(slack)).toBe("mcp");
    expect(classOf(ws)).toBe("websocket");
  });
});

describe("missingFields (app-navigation NAV-007)", () => {
  it("MCP: fields the server config uses that are empty", () => {
    expect(missingFields(slack)).toEqual(["Xoxb Token"]);
    expect(missingFields(github)).toEqual([]);
    expect(missingFields(hosted)).toEqual(["API Key"]);
    expect(missingFields(noFields)).toEqual([]);
  });

  it("MCP: also catalog fields marked required (with their display names)", () => {
    const schema = {
      xoxbToken: { displayName: "Bot Token (xoxb-)", required: true },
      extra: { displayName: "Optional thing" },
      region: { displayName: "Region", required: true },
    };
    expect(missingFields(slack, schema)).toEqual([
      "Bot Token (xoxb-)",
      "Region",
    ]);
  });

  it("credentials: nothing saved", () => {
    expect(missingFields(algolia)).toEqual([]);
    expect(missingFields(emptyCreds)).toEqual(["Credentials"]);
    expect(missingFields({ type: "x" })).toEqual(["Credentials"]);
  });

  it("WebSocket: no URL", () => {
    expect(missingFields(ws)).toEqual([]);
    expect(missingFields(wsNoUrl)).toEqual(["URL"]);
  });
});

describe("missingFields — 'one of these' credential options", () => {
  // Slack: any ONE of bot token, user token, or browser token + cookie.
  const realSlack = (credentials) => ({
    type: "slack",
    providerClass: "mcp",
    mcpConfig: {
      transport: "stdio",
      command: "npx",
      envMapping: {
        SLACK_MCP_XOXB_TOKEN: "xoxbToken",
        SLACK_MCP_XOXP_TOKEN: "xoxpToken",
        SLACK_MCP_XOXC_TOKEN: "xoxcToken",
        SLACK_MCP_XOXD_TOKEN: "xoxdToken",
      },
    },
    credentials,
  });
  const schema = {
    xoxbToken: { displayName: "Bot Token (xoxb-)" },
    xoxpToken: { displayName: "User OAuth Token (xoxp-)" },
    xoxcToken: { displayName: "Browser Session Token (xoxc-)" },
    xoxdToken: { displayName: "Browser Session Cookie (xoxd-)" },
  };
  const options = [["xoxbToken"], ["xoxpToken"], ["xoxcToken", "xoxdToken"]];

  it("any one complete option is enough", () => {
    expect(
      missingFields(realSlack({ xoxbToken: "xoxb-1" }), schema, options),
    ).toEqual([]);
    expect(
      missingFields(realSlack({ xoxpToken: "xoxp-1" }), schema, options),
    ).toEqual([]);
    expect(
      missingFields(
        realSlack({ xoxcToken: "xoxc-1", xoxdToken: "xoxd-1" }),
        schema,
        options,
      ),
    ).toEqual([]);
  });

  it("nothing filled → one plain 'One of' line", () => {
    expect(missingFields(realSlack({}), schema, options)).toEqual([
      "One of: Bot Token (xoxb-), User OAuth Token (xoxp-), or Browser Session Token (xoxc-) + Browser Session Cookie (xoxd-)",
    ]);
  });

  it("half an option (token without its cookie) doesn't count", () => {
    expect(
      missingFields(realSlack({ xoxcToken: "xoxc-1" }), schema, options),
    ).toHaveLength(1);
  });

  it("fields outside the options are still checked as before", () => {
    const p = realSlack({ xoxbToken: "xoxb-1" });
    p.mcpConfig.envMapping.SLACK_TEAM = "teamId";
    expect(
      missingFields(p, { ...schema, teamId: { displayName: "Team" } }, options),
    ).toEqual(["Team"]);
  });

  it("providerStatus passes the options through", () => {
    expect(
      providerStatus(realSlack({ xoxbToken: "xoxb-1" }), {
        credentialSchema: schema,
        credentialOptions: options,
      }).key,
    ).toBe("ready");
  });
});

describe("missingFields — fields the server works without", () => {
  // Algolia's hosted MCP endpoint: the URL is needed; the API key only when
  // the endpoint asks for one (the header template still references it).
  const algolia = (credentials) => ({
    type: "algolia",
    providerClass: "mcp",
    mcpConfig: {
      transport: "streamable_http",
      url: "{{url}}",
      headerTemplate: { Authorization: "Bearer {{apiKey}}" },
    },
    credentials,
  });
  const schema = {
    url: { displayName: "MCP Server URL" },
    apiKey: { displayName: "API Key", worksWithout: true },
  };

  it("an empty worksWithout field isn't missing", () => {
    expect(missingFields(algolia({ url: "https://mcp" }), schema)).toEqual([]);
    expect(
      providerStatus(algolia({ url: "https://mcp" }), {
        credentialSchema: schema,
      }).key,
    ).toBe("ready");
  });

  it("the other referenced fields are still needed", () => {
    expect(missingFields(algolia({}), schema)).toEqual(["MCP Server URL"]);
  });

  it("without the flag the key is still counted (unchanged)", () => {
    expect(
      missingFields(algolia({ url: "https://mcp" }), {
        ...schema,
        apiKey: { displayName: "API Key" },
      }),
    ).toEqual(["API Key"]);
  });
});

describe("providerStatus", () => {
  it("needs setup > connected > ready", () => {
    expect(providerStatus(slack, { running: true })).toEqual({
      key: "needsSetup",
      label: "Needs setup",
      missing: ["Xoxb Token"],
    });
    expect(providerStatus(github, { running: true }).key).toBe("connected");
    expect(providerStatus(github, { running: false })).toEqual({
      key: "ready",
      label: "Starts when used",
      missing: [],
    });
    expect(providerStatus(algolia).label).toBe("Saved");
    expect(providerStatus(ws).label).toBe("Ready");
  });
});

describe("providerUsage", () => {
  const workspaces = [
    {
      id: 1,
      name: "Kitchen Sink",
      layout: [
        { id: 1, component: "SlackWidget", selectedProviders: {} },
        { id: 2, component: "SlackWidget2", selectedProviders: {} },
      ],
    },
    { id: 2, name: "Mail", layout: [{ id: 3, component: "Other" }] },
  ];
  const bindingsFor = jest.fn((ws) =>
    ws.id === 1
      ? [
          { resolvedProviderName: "Slack" },
          { resolvedProviderName: "Slack" },
          { resolvedProviderName: "GitHub" },
        ]
      : [{ resolvedProviderName: null }],
  );
  const bots = [
    { id: "b1", name: "Digest", workspaceId: 1, mcpServers: ["Slack"] },
    { id: "b2", name: "Other", mcpServers: ["GitHub"] },
    { id: "lead", name: "Lead", role: "lead", mcpServers: ["Slack"] },
  ];

  it("lists the dashboards whose widgets use it, and the bots granted it", () => {
    const usage = providerUsage("Slack", { workspaces, bots, bindingsFor });
    expect(usage.dashboards).toEqual([
      // ofType: its widgets of the same service (it's the dashboard's
      // account when they all use it — Used by, DASH-342).
      { workspaceId: 1, workspaceName: "Kitchen Sink", widgets: 2, ofType: 3 },
    ]);
    // A team lead uses the connections it's given (TEAM-002 AC4).
    expect(usage.bots.map((b) => b.id)).toEqual(["b1", "lead"]);
    expect(usage.count).toBe(3);
  });

  it("is empty when nothing uses it", () => {
    expect(providerUsage("Nope", { workspaces, bots, bindingsFor })).toEqual({
      dashboards: [],
      bots: [],
      count: 0,
    });
  });
});

describe("groupProviders", () => {
  const providers = {
    Slack: slack,
    GitHub: github,
    Algolia: algolia,
    Echo: ws,
    "OpenAI Key": emptyCreds,
  };
  const statusOf = (name) =>
    ["Slack", "OpenAI Key"].includes(name) ? "needsSetup" : "ready";
  const names = (groups) =>
    groups.map((g) => [g.label, g.items.map((i) => i.name)]);

  it("groups by class (MCP, Credentials, WebSocket), A-Z", () => {
    expect(names(groupProviders(providers, { statusOf }))).toEqual([
      ["Tools (MCP)", ["GitHub", "Slack"]],
      ["API keys", ["Algolia", "OpenAI Key"]],
      ["Live data", ["Echo"]],
    ]);
  });

  it("filters by class, search (name or type) and needs setup", () => {
    expect(names(groupProviders(providers, { statusOf, cls: "mcp" }))).toEqual([
      ["Tools (MCP)", ["GitHub", "Slack"]],
    ]);
    expect(
      names(groupProviders(providers, { statusOf, query: "ALGO" })),
    ).toEqual([["API keys", ["Algolia"]]]);
    expect(
      names(groupProviders(providers, { statusOf, needsSetupOnly: true })),
    ).toEqual([
      ["Tools (MCP)", ["Slack"]],
      ["API keys", ["OpenAI Key"]],
    ]);
  });
});

describe("delete / rename confirm messages", () => {
  const dash = (n) => ({ workspaceId: n, workspaceName: `D${n}`, widgets: 1 });
  const bot = (n) => ({ id: `b${n}`, name: `Bot${n}` });

  it("says nothing uses an unused provider", () => {
    const usage = { dashboards: [], bots: [], count: 0 };
    expect(providerDeleteMessage("Slack", usage)).toBe(
      "Nothing uses Slack. This can't be undone.",
    );
    expect(providerRenameMessage("Slack", "Slack 2", usage)).toBeNull();
  });

  it("names what uses it, as Used by lists it (the board's words, DASH-342)", () => {
    expect(
      providerDeleteMessage("Slack", {
        dashboards: [dash(1)],
        bots: [bot(1), bot(2)],
        count: 3,
      }),
    ).toBe(
      "Slack is used by D1, Bot1 and 1 more. Once it's deleted, they need another connection picked before they work again. This can't be undone.",
    );
    expect(
      providerDeleteMessage("Slack", {
        dashboards: [],
        bots: [bot(1)],
        count: 1,
      }),
    ).toBe(
      "Slack is used by Bot1. Once it's deleted, they need another connection picked before they work again. This can't be undone.",
    );
  });

  it("an LLM connector is removed, and stays in the Claude account", () => {
    expect(
      providerDeleteMessage(
        "Gmail (Claude)",
        { dashboards: [], bots: [bot(1)], count: 1 },
        { connector: true },
      ),
    ).toBe(
      "Gmail (Claude) is used by Bot1. Once it's removed, they need another connection picked before they work again. It stays in your Claude account.",
    );
    expect(
      providerDeleteMessage(
        "Gmail (Claude)",
        { dashboards: [], bots: [], count: 0 },
        { connector: true },
      ),
    ).toBe("Nothing uses Gmail (Claude). It stays in your Claude account.");
  });

  it("shortens a long list", () => {
    const usage = {
      dashboards: [dash(1), dash(2), dash(3), dash(4), dash(5)],
      bots: [],
      count: 5,
    };
    expect(providerDeleteMessage("Slack", usage)).toContain(
      "used by D1, D2 and 3 more.",
    );
  });

  it("doesn't claim nothing uses it when usage isn't known", () => {
    expect(providerDeleteMessage("Slack", null)).toBe(
      "Widgets and bots that use Slack will need another connection picked before they work again. This can't be undone.",
    );
    expect(providerRenameMessage("Slack", "Slack 2", null)).toMatch(
      /^Widgets and bots find Slack by name/,
    );
  });

  it("warns that a rename leaves them without it", () => {
    expect(
      providerRenameMessage("Slack", "Slack Work", {
        dashboards: [dash(1)],
        bots: [],
        count: 1,
      }),
    ).toBe(
      "Slack is used by D1. They find connections by name, so after the rename to Slack Work they won't work until you pick Slack Work for them.",
    );
    expect(
      providerRenameMessage("Slack", "Slack Work", {
        dashboards: [dash(1)],
        bots: [bot(1)],
        count: 2,
      }),
    ).toBe(
      "Slack is used by D1 and Bot1. They find connections by name, so after the rename to Slack Work they won't work until you pick Slack Work for them.",
    );
  });
});

// Salesforce (live test 2026-10-24): an empty callback port means 38000.
describe("missingFields — Salesforce", () => {
  const entry =
    require("../../../electron/mcp/mcpServerCatalog.json").servers.find(
      (x) => x.id === "salesforce",
    );
  const provider = (credentials) => ({
    type: "salesforce",
    providerClass: "mcp",
    mcpConfig: entry.mcpConfig,
    credentials,
  });

  test("URL and Consumer Key filled, port empty: nothing missing", () => {
    expect(
      missingFields(
        provider({ serverUrl: "https://api.salesforce.com/x", clientId: "k" }),
        entry.credentialSchema,
      ),
    ).toEqual([]);
  });

  test("no Consumer Key: it's missing", () => {
    expect(
      missingFields(
        provider({ serverUrl: "https://api.salesforce.com/x" }),
        entry.credentialSchema,
      ),
    ).toEqual(["Consumer Key"]);
  });
});

describe("providerStatus — from a loaded profile (dash-profiles)", () => {
  test("no key yet, a sign-in, or a program waiting for the OK", () => {
    expect(
      providerStatus({
        type: "algolia",
        credentials: {},
        needsSetup: true,
        fromProfile: "Work",
      }),
    ).toMatchObject({
      key: "needsSetup",
      label: "Needs your key",
      fromProfile: "Work",
    });
    expect(
      providerStatus({
        type: "google-drive",
        providerClass: "mcp",
        credentials: {},
        needsSetup: true,
        needsSignIn: true,
      }),
    ).toMatchObject({ label: "Sign in on this Mac" });
    expect(
      providerStatus({
        type: "filesystem",
        providerClass: "mcp",
        credentials: { a: 1 },
        needsRunApproval: true,
      }),
    ).toMatchObject({
      key: "needsSetup",
      label: "Needs your OK to run",
      runApproval: true,
    });
  });
});

describe("providerHealth / providerStatus with an open issue (issues PRD)", () => {
  const mcp = {
    type: "notes",
    providerClass: "mcp",
    mcpConfig: { transport: "stdio", command: "notes" },
    credentials: {},
  };
  it("couldn't start: the error line and Reconnect", () => {
    const issue = {
      status: "open",
      title: "Notes MCP couldn't start",
      message: "spawn notes ENOENT",
    };
    expect(providerStatus(mcp, { issue })).toMatchObject({
      key: "problem",
      label: "Couldn't start",
      detail: "spawn notes ENOENT",
      action: "Reconnect",
      signIn: false,
    });
  });
  it("sign-in expired: Sign in", () => {
    const h = providerHealth({
      status: "open",
      title: "Home Assistant MCP: sign-in expired",
      message: "",
    });
    expect(h).toMatchObject({ label: "Sign-in expired", action: "Sign in" });
  });
  it("sign-in comes from the issue's cause, not from its text", () => {
    expect(
      providerHealth({ status: "open", cause: "sign-in", title: "x" }).signIn,
    ).toBe(true);
    // A start failure whose error mentions 401 / expired is still that.
    expect(
      providerHealth({
        status: "open",
        cause: "start",
        title: "GitHub couldn't start",
        message: "401 Unauthorized: token expired",
      }).label,
    ).toBe("Couldn't start");
    // Older issues (no cause): only the sign-in title counts.
    expect(
      providerHealth({
        status: "open",
        title: "GitHub couldn't start",
        message: "token expired",
      }).signIn,
    ).toBe(false);
  });
  it("drops the error's \"Check its settings on the Providers page\" — it's shown there", () => {
    expect(
      providerHealth({
        status: "open",
        cause: "start",
        title: "Slack couldn't start",
        message:
          "Slack couldn't start: Authentication required. Check its settings on the Connections page.",
      }).detail,
    ).toBe("Slack couldn't start: Authentication required.");
  });
  it("no issue, or a resolved one: the usual status", () => {
    expect(providerStatus(mcp, {}).key).toBe("ready");
    expect(providerHealth({ status: "resolved", title: "x" })).toBeNull();
  });
  it("setup still comes first", () => {
    const needs = {
      ...mcp,
      mcpConfig: { transport: "stdio", envMapping: { T: "token" } },
      credentials: { token: "" },
    };
    expect(
      providerStatus(needs, {
        issue: { status: "open", title: "x couldn't start" },
      }).key,
    ).toBe("needsSetup");
  });
});

describe("providerUsedByShort — the list row names what uses it", () => {
  it("one, several, none", () => {
    expect(
      providerUsedByShort({
        dashboards: [{ workspaceName: "Shopping List" }],
        bots: [],
      }),
    ).toBe("used by Shopping List");
    expect(
      providerUsedByShort({
        dashboards: [{ workspaceName: "Shopping List" }],
        bots: [{ name: "Digest" }],
      }),
    ).toBe("used by Shopping List and 1 more");
    expect(providerUsedByShort({ dashboards: [], bots: [] })).toBe("");
    expect(providerUsedByShort(null)).toBe("");
  });
});

describe("Used by rows (DASH-342, screen map 39–40)", () => {
  const workspaces = [
    { id: 1, name: "Code Factory" },
    { id: 2, name: "Probe" },
  ];

  it("a dashboard it's the account of counts its widgets and its bots that use it", () => {
    const rows = providerUsedByRows(
      {
        dashboards: [
          {
            workspaceId: 1,
            workspaceName: "Code Factory",
            widgets: 1,
            ofType: 1,
          },
        ],
        bots: [
          { id: "a", name: "Coder", workspaceId: 1 },
          { id: "b", name: "Planner", workspaceId: 1 },
          { id: "c", name: "Reviewer", workspaceId: 1 },
        ],
      },
      { service: "GitHub", workspaces },
    );
    expect(rows).toEqual([
      {
        key: "d-1",
        kind: "Dashboard",
        name: "Code Factory",
        meta: "Its GitHub account · 1 widget, 3 bots",
        workspaceId: 1,
      },
    ]);
  });

  it("a bot that picked it on another dashboard, or off every dashboard, has its own row", () => {
    const rows = providerUsedByRows(
      {
        dashboards: [],
        bots: [
          { id: "r", name: "Reviewer", workspaceId: 1 },
          { id: "d", name: "Docs helper" },
        ],
      },
      { service: "GitHub", workspaces },
    );
    expect(rows.map((r) => [r.kind, r.name, r.meta, r.botId])).toEqual([
      ["Bot", "Reviewer", "Picked on Code Factory", "r"],
      ["Bot", "Docs helper", "Not on a dashboard", "d"],
    ]);
  });

  it("the default account: a dashboard whose bots use it is its account, and a bot off every dashboard uses the default (the board's trops)", () => {
    const rows = providerUsedByRows(
      {
        dashboards: [
          {
            workspaceId: 1,
            workspaceName: "Code Factory",
            widgets: 1,
            ofType: 1,
          },
        ],
        bots: [
          { id: "a", name: "Coder", workspaceId: 1 },
          { id: "p", name: "Probe helper", workspaceId: 2 },
          { id: "d", name: "Docs helper" },
        ],
      },
      { service: "GitHub", workspaces, isDefault: true },
    );
    expect(rows.map((r) => [r.kind, r.name, r.meta])).toEqual([
      ["Dashboard", "Code Factory", "Its GitHub account · 1 widget, 1 bot"],
      ["Dashboard", "Probe", "Its GitHub account · 1 bot"],
      ["Bot", "Docs helper", "Not on a dashboard · uses the default"],
    ]);
  });

  it("a dashboard where only some widgets picked it isn't its account", () => {
    const rows = providerUsedByRows(
      {
        dashboards: [
          { workspaceId: 2, workspaceName: "Probe", widgets: 1, ofType: 3 },
        ],
        bots: [{ id: "x", name: "Tester", workspaceId: 2 }],
      },
      { service: "GitHub", workspaces },
    );
    expect(rows.map((r) => r.meta)).toEqual([
      "1 widget picked it",
      "Picked on Probe",
    ]);
  });

  it("null usage (not known yet) has no rows", () => {
    expect(providerUsedByRows(null)).toEqual([]);
  });

  it("the default switch is worded for its service", () => {
    expect(defaultAccountLabel("GitHub")).toBe(
      "Make this your default GitHub connection",
    );
    expect(defaultAccountLabel("Algolia")).toBe(
      "Make this your default Algolia connection",
    );
  });

  it("a provider's service: its catalog name, its type, or its connector", () => {
    expect(
      providerServiceName(
        { providerClass: "mcp", type: "github" },
        {
          name: "GitHub",
        },
      ),
    ).toBe("GitHub");
    expect(providerServiceName({ type: "algolia" })).toBe("algolia");
    expect(
      providerServiceName({ providerClass: "websocket", type: "websocket" }),
    ).toBe("WebSocket");
    expect(
      providerServiceName({
        providerClass: "connector",
        mcpConfig: { server: "claude.ai Gmail" },
      }),
    ).toBe("Gmail");
  });
});
