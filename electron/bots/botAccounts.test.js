"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { withAccounts, runnerWorkspaceDeps } = require("./botAccounts");

// A bot's run resolves each provider like a widget does (DASH-335, AC-C6):
// its own pick, the dashboard's account, the app default, else as named.
const providers = [
  { name: "trops", type: "github", isDefaultForType: true },
  { name: "trops-reviewer", type: "github" },
  { name: "trops-bot", type: "github" },
  { name: "databake", type: "jira" },
  {
    name: "Gmail",
    type: "claude-connector",
    providerClass: "connector",
    mcpConfig: { server: "claude.ai Gmail" },
  },
];
// A bot's own picks are kept on its team's dashboard (botAccounts, by bot
// id): a bot can be on several teams (DASH-347).
const run = ({ accountPicks, ...bot }, serviceAccounts = {}) =>
  withAccounts(
    { id: "b1", workspaceId: "w", ...bot },
    {
      serviceAccounts,
      botAccounts: accountPicks ? { b1: accountPicks } : {},
      providers,
    },
  ).mcpServers;

describe("withAccounts", () => {
  it("moves its fixed steps' tools to the account too", () => {
    const pr = { name: "pr", tool: "trops › create_pull_request" };
    const other = { name: "say", run: "git status" };
    const bot = withAccounts(
      { id: "b1", workspaceId: "w", mcpServers: ["trops"], setup: [pr, other] },
      { serviceAccounts: { github: "trops-bot" }, providers },
    );
    assert.equal(bot.setup[0].tool, "trops-bot › create_pull_request");
    assert.deepEqual(bot.setup[1], other);
  });

  it("its own pick comes first", () => {
    assert.deepEqual(
      run(
        { mcpServers: ["trops"], accountPicks: { github: "trops-reviewer" } },
        { github: "trops-bot" },
      ),
      ["trops-reviewer"],
    );
  });

  it("then the dashboard's account, even for a bot added later", () => {
    assert.deepEqual(
      run({ mcpServers: ["trops-reviewer"] }, { github: "trops-bot" }),
      ["trops-bot"],
    );
    assert.deepEqual(
      run({ mcpServers: ["trops"], accountPicks: {} }, { github: "trops-bot" }),
      ["trops-bot"],
    );
  });

  it("then the app default, for a bot Connections manages", () => {
    assert.deepEqual(
      run({ mcpServers: ["trops-reviewer"], accountPicks: {} }),
      ["trops"],
    );
  });

  it("an older bot with no dashboard account keeps the provider it names", () => {
    assert.deepEqual(run({ mcpServers: ["trops-reviewer", "databake"] }), [
      "trops-reviewer",
      "databake",
    ]);
  });

  it("a pick on another dashboard doesn't count here", () => {
    assert.deepEqual(
      withAccounts(
        { id: "b1", workspaceId: "w", mcpServers: ["trops"] },
        {
          serviceAccounts: { github: "trops-bot" },
          botAccounts: { other: { github: "trops-reviewer" } },
          providers,
        },
      ).mcpServers,
      ["trops-bot"],
    );
  });

  it("an LLM connector a managed bot picked, or the dashboard's account in its place", () => {
    assert.deepEqual(
      run({ mcpServers: ["trops"], accountPicks: { github: "trops" } }),
      ["trops"],
    );
    assert.deepEqual(
      run({
        mcpServers: ["trops", "personal"],
        accountPicks: { gmail: "Gmail" },
      }),
      ["trops", "personal"],
      "an unknown provider is left as named",
    );
    const gmail = { name: "personal", type: "gmail" };
    const with2 = (bot, ctx) =>
      withAccounts(
        { id: "b1", ...bot },
        { providers: [...providers, gmail], ...ctx },
      ).mcpServers;
    assert.deepEqual(
      with2(
        { mcpServers: ["personal"] },
        { botAccounts: { b1: { gmail: "Gmail" } } },
      ),
      ["Gmail"],
    );
    assert.deepEqual(
      with2(
        { mcpServers: ["Gmail"] },
        { serviceAccounts: { gmail: "personal" }, botAccounts: { b1: {} } },
      ),
      ["personal"],
    );
  });

  it("a service its package declared gets the dashboard's account, once there is one", () => {
    const slack = { name: "work", type: "slack" };
    const declared = {
      id: "b1",
      mcpServers: ["databake"],
      providers: [{ type: "slack" }],
    };
    assert.deepEqual(
      withAccounts(declared, { providers }).mcpServers,
      ["databake"],
      "no Slack account yet",
    );
    assert.deepEqual(
      withAccounts(declared, {
        providers: [...providers, slack],
        serviceAccounts: { slack: "work" },
      }).mcpServers,
      ["databake", "work"],
    );
    assert.deepEqual(
      withAccounts(
        { ...declared, mcpServers: [] },
        {
          providers: [...providers, slack, { name: "home", type: "slack" }],
          serviceAccounts: { slack: "work" },
          botAccounts: { b1: { slack: "home" } },
        },
      ).mcpServers,
      ["home"],
    );
  });

  it("keeps LLM connectors, and skips a pick or account that's gone", () => {
    assert.deepEqual(
      run(
        { mcpServers: ["Gmail", "trops"], accountPicks: { github: "gone" } },
        { github: "also-gone", gmail: "trops" },
      ),
      ["Gmail", "trops"],
    );
  });

  it("moves the tools picked for a provider, and changes nothing when nothing resolves differently", () => {
    const bot = {
      mcpServers: ["trops"],
      toolSelections: { trops: ["get_pr"] },
    };
    const next = withAccounts(bot, {
      serviceAccounts: { github: "trops-bot" },
      providers,
    });
    assert.deepEqual(next.toolSelections, { "trops-bot": ["get_pr"] });
    assert.deepEqual(bot.mcpServers, ["trops"], "the input isn't changed");
    assert.equal(withAccounts(bot, { providers }), bot);
    assert.equal(withAccounts(bot, {}), bot);
  });
});

describe("runnerWorkspaceDeps", () => {
  it("reads a bot's dashboard accounts and the providers; none off a dashboard", () => {
    const deps = runnerWorkspaceDeps({
      _loadWorkspace: (id) =>
        id === "w"
          ? {
              id: "w",
              serviceAccounts: { github: "trops" },
              botAccounts: { b1: { github: "trops-bot" } },
            }
          : null,
      _providerList: () => providers,
    });
    assert.deepEqual(deps.accountsFor("w").serviceAccounts, {
      github: "trops",
    });
    assert.deepEqual(deps.accountsFor("w").botAccounts, {
      b1: { github: "trops-bot" },
    });
    assert.equal(deps.accountsFor("w").providers, providers);
    assert.deepEqual(deps.accountsFor(null).serviceAccounts, {});
    assert.equal(deps.briefFor(null), null);
  });
});
