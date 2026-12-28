import {
  accountChanges,
  botOptions,
  botAccountsToSave,
  botPickChanges,
  buildConnections,
  canPick,
  connectorService,
  runsOnKey,
  widgetOptions,
} from "./connections";

// The board's Code Factory (DashboardSettings.js, CONNECTIONS).
const providers = {
  trops: { type: "github", providerClass: "mcp", isDefaultForType: true },
  "trops-reviewer": { type: "github", providerClass: "mcp" },
  databake: { type: "jira", providerClass: "mcp" },
  Atlassian: {
    type: "claude-connector",
    providerClass: "connector",
    mcpConfig: { transport: "claude-connector", server: "claude.ai Atlassian" },
  },
};
const workspace = { id: 7, name: "Code Factory" };
const bindings = [
  {
    widgetId: "w-1",
    label: "Pull requests",
    providerType: "github",
    required: true,
    ownProviderName: null,
  },
  {
    widgetId: "w-2",
    label: "Open tickets",
    providerType: "jira",
    required: true,
    ownProviderName: null,
  },
];
const bots = [
  { id: "lead", name: "Lead", role: "lead", workspaceId: 7, mcpServers: [] },
  { id: "coder", name: "Coder", workspaceId: 7, mcpServers: ["trops"] },
  {
    id: "rev",
    name: "Reviewer",
    workspaceId: 7,
    mcpServers: ["trops-reviewer"],
    toolSelections: { "trops-reviewer": ["get_pr"] },
  },
  {
    id: "triage",
    name: "Triage",
    workspaceId: 7,
    provider: "anthropic",
    mcpServers: ["databake"],
  },
  { id: "other", name: "Elsewhere", workspaceId: 9, mcpServers: ["trops"] },
];
const build = (extra = {}) =>
  buildConnections({
    workspace,
    bindings,
    bots,
    appProviders: providers,
    ...extra,
  });

describe("Connections (DASH-335)", () => {
  it("lists every service the widgets and the team's bots use (33, 35)", () => {
    const list = build();
    expect(list.map((s) => s.label)).toEqual(["GitHub", "Jira"]);
    const gh = list[0];
    expect(gh.widgets.map((w) => w.label)).toEqual(["Pull requests"]);
    // The lead and other dashboards' bots aren't listed.
    expect(gh.bots.map((b) => b.name)).toEqual(["Coder", "Reviewer"]);
  });

  it("a bot on the dashboard's account follows it; one on another picked it (34, 35)", () => {
    const gh = build()[0];
    expect(gh.dashboard).toBe("trops");
    const [coder, rev] = gh.bots;
    expect(coder.value).toBe("");
    expect(coder.resolved).toBe("trops");
    expect(rev.value).toBe("trops-reviewer");
  });

  it("changing Default for this dashboard records each listed bot's own picks; followers follow at run time (AC-C6)", () => {
    const list = build({ accounts: { github: "trops-reviewer" } });
    expect(accountChanges(list, { github: "trops-reviewer" })).toEqual({
      github: "trops-reviewer",
    });
    // Saved on the dashboard: Coder follows it when it runs, Reviewer
    // keeps its own pick, now recorded; nobody's providers change.
    expect(botAccountsToSave(list)).toEqual({
      coder: {},
      rev: { github: "trops-reviewer" },
      // No Jira account on the dashboard: Triage keeps the one it names.
      triage: { jira: "databake" },
    });
  });

  it("a bot's own pick is saved for this dashboard only; a connector by its name", () => {
    const picks = { coder: { github: "trops-reviewer" }, triage: { jira: "" } };
    const list = build({ botPicks: picks });
    expect(botPickChanges(list, picks)).toEqual([
      { id: "coder", type: "github" },
      { id: "triage", type: "jira" },
    ]);
    const saved = botAccountsToSave(list);
    expect(saved.coder).toEqual({ github: "trops-reviewer" });
    expect(saved.triage).toEqual({});
    const viaConnector = build({
      botPicks: { triage: { jira: "c:Atlassian" } },
    });
    expect(botAccountsToSave(viaConnector).triage).toEqual({
      jira: "Atlassian",
    });
  });

  it("a managed bot's own pick comes from the dashboard's botAccounts", () => {
    const one = [
      { id: "rev", name: "Reviewer", workspaceId: 7, mcpServers: ["trops"] },
    ];
    const gh = build({
      bots: one,
      workspace: {
        ...workspace,
        botAccounts: { rev: { github: "trops-reviewer" } },
      },
    })[0];
    expect(gh.bots[0]).toMatchObject({
      value: "trops-reviewer",
      resolved: "trops-reviewer",
    });
    // Managed with no pick: it follows the dashboard.
    const follows = build({
      bots: [{ ...one[0], mcpServers: ["trops-reviewer"] }],
      workspace: { ...workspace, botAccounts: { rev: {} } },
    })[0];
    expect(follows.bots[0]).toMatchObject({ value: "", resolved: "trops" });
  });

  it("a service a bot's package needs with no account is listed, Required, with a dot", () => {
    const withNeed = bots.map((b) =>
      b.id === "triage" ? { ...b, providers: [{ type: "slack" }] } : b,
    );
    const list = build({ bots: withNeed });
    expect(list.map((s) => s.label)).toEqual(["GitHub", "Jira", "Slack"]);
    const slack = list[2];
    expect(slack.accounts).toEqual([]);
    expect(slack.dashboard).toBe("");
    expect(slack.bots[0]).toMatchObject({
      name: "Triage",
      value: "",
      needs: true,
    });
    expect(slack.missing).toBe(true);
    // Connecting one (it becomes the dashboard's) clears Required.
    const fixed = build({
      bots: withNeed,
      appProviders: { ...providers, work: { type: "slack" } },
      accounts: { slack: "work" },
    })[2];
    expect(fixed.bots[0]).toMatchObject({ resolved: "work", needs: false });
    expect(fixed.missing).toBe(false);
  });

  it("lists a bot on several teams on each of them (DASH-347)", () => {
    const multi = [
      {
        id: "shared",
        name: "Shared",
        workspaceId: 9,
        teams: ["9", "7"],
        mcpServers: ["trops"],
      },
    ];
    expect(build({ bots: multi })[0].bots.map((b) => b.name)).toEqual([
      "Shared",
    ]);
  });

  it("LLM connectors are for bots only, under the service, named for their LLM (37)", () => {
    expect(connectorService(providers.Atlassian, ["github", "jira"])).toBe(
      "jira",
    );
    const jira = build()[1];
    expect(jira.connectors.map((c) => c.label)).toEqual(["Atlassian (Claude)"]);
    const triage = jira.bots[0];
    const opt = botOptions(jira, triage).find((o) => o.group);
    expect(opt).toMatchObject({
      group: "LLM connectors",
      label: "Atlassian (Claude)",
      muted: true,
      description: "Triage runs on an API key, which has no connectors",
    });
    expect(canPick(jira, triage, "c:Atlassian")).toBe(false);
  });

  it("a bot set to a connector on an API key Won't run, and its service gets a dot", () => {
    const list = buildConnections({
      workspace,
      bindings: [],
      bots: [
        {
          id: "ms",
          name: "Mail summarizer",
          workspaceId: 7,
          mcpServers: ["Gmail"],
        },
      ],
      appProviders: {
        Gmail: {
          type: "claude-connector",
          providerClass: "connector",
          mcpConfig: { server: "claude.ai Gmail" },
        },
        personal: { type: "gmail", providerClass: "mcp" },
      },
      ai: { backend: "api" },
    });
    expect(list[0].label).toBe("Gmail");
    expect(list[0].bots[0]).toMatchObject({ value: "c:Gmail", wontRun: true });
    expect(list[0].missing).toBe(true);
    // On the subscription it runs.
    expect(runsOnKey({ provider: null }, { backend: "subscription" })).toBe(
      false,
    );
  });

  it("a widget with no account says Required; Default for this dashboard fixes it", () => {
    const none = buildConnections({
      workspace,
      bindings: [bindings[0]],
      appProviders: { "trops-reviewer": { type: "github" } },
    });
    expect(none[0].widgets[0].needs).toBe(true);
    expect(none[0].missing).toBe(true);
    const fixed = buildConnections({
      workspace,
      bindings: [bindings[0]],
      appProviders: { "trops-reviewer": { type: "github" } },
      accounts: { github: "trops-reviewer" },
    });
    expect(fixed[0].widgets[0].needs).toBe(false);
  });

  it("a widget is offered only the kind of account it was written for", () => {
    const algolia = {
      Key: { type: "algolia", providerClass: "credential" },
      Tools: { type: "algolia", providerClass: "mcp" },
    };
    const row = (ownProviderName, accounts = {}) => {
      const [svc] = buildConnections({
        workspace,
        bindings: [
          {
            widgetId: "w-3",
            label: "Indices",
            providerType: "algolia",
            providerClass: "credential",
            required: true,
            ownProviderName,
          },
        ],
        appProviders: algolia,
        accounts,
      });
      return { svc, r: svc.widgets[0] };
    };
    const names = ({ svc, r }) =>
      widgetOptions(svc, r).map((o) =>
        /work with/.test(o.description || "")
          ? `${o.label}: ${o.description}`
          : o.label,
      );
    expect(names(row("Key"))).toEqual(["Dashboard default (none)", "Key"]);
    // Picked before: still shown, said plainly, and Required.
    expect(names(row("Tools"))).toEqual([
      "Dashboard default (none)",
      "Key",
      "Tools: Doesn't work with this widget",
    ]);
    expect(row("Tools").r.needs).toBe(true);
    // The dashboard's own account doesn't fit it either.
    expect(row(null, { algolia: "Tools" }).r.needs).toBe(true);
    expect(row(null, { algolia: "Key" }).r.needs).toBe(false);
    // The dashboard can still take both.
    expect(row("Key").svc.accounts).toHaveLength(2);
  });
});

it("a bot's service knows how the connection it came with is set up", () => {
  const setup = { id: "@trops/orders", name: "Orders" };
  const [svc] = buildConnections({
    workspace: { id: 1 },
    bots: [
      {
        id: "b1",
        name: "Clerk",
        workspaceId: 1,
        mcpServers: [],
        providers: [{ type: "orders", setup }],
      },
    ],
    appProviders: {},
  });
  expect(svc).toMatchObject({ type: "orders", missing: true, setup });
});
