/**
 * setupNeeds.test.js — what each bot needs, each thing checked (DASH-337,
 * the Workflow's Setup panel): Check setup's `needs`, bot by bot, with the
 * problems put on the bot they're about.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { preflight } = require("./preflight");
const { setupNeeds } = require("./setupNeeds");

const home = "/h";
const team = {
  declared: [
    { name: "workRoot", label: "Work folder", type: "folder" },
    {
      name: "repo",
      label: "Repos",
      type: "table",
      columns: [{ name: "url", label: "Repository", type: "url" }],
    },
  ],
  values: {
    workRoot: "/h/Code",
    repo: [{ key: "app", url: "https://github.com/you/app" }],
  },
};
const triage = {
  id: "t",
  name: "Triage",
  instructions: "Read tickets.",
  mcpServers: ["Jira"],
  settings: [
    { name: "tickets", label: "Where tickets come from", type: "tracker" },
    { name: "slack", label: "Slack account", type: "text", required: true },
  ],
  settingValues: { tickets: { source: "jira", project: "DASH" } },
};
const coder = {
  id: "c",
  name: "Coder",
  instructions: "Work in {workRoot} on {repo.url}, then git push.",
  mcpServers: ["GitHub"],
};

const items = (r, id) => r.needs.bots.find((b) => String(b.botId) === id).items;
const byKey = (list, key) => list.find((i) => i.key === key);

describe("setupNeeds through preflight", () => {
  it("lists each thing a bot needs, ✓ or ✗, with the problem on its bot", async () => {
    const r = await preflight(
      { bots: [triage, coder], team, home },
      {
        providerFailures: async (b) =>
          b.id === "c" ? [{ serverName: "GitHub", message: "bad token" }] : [],
        trackerStatus: () => ({ connected: false, granted: false }),
        aiLogin: async () => ({ ok: true }),
        aiProviderOf: () => "claude-code",
        fetch: async () => ({
          status: 200,
          ok: true,
          json: async () => ({ permissions: { push: false } }),
        }),
        gitState: null,
        exists: () => false,
      },
    );
    const t = items(r, "t");
    assert.equal(byKey(t, "ai").ok, true);
    assert.equal(byKey(t, "provider:Jira").ok, true);
    const tr = byKey(t, "tracker:tickets");
    assert.equal(tr.ok, false);
    assert.equal(tr.need, "connect:atlassian");
    assert.equal(tr.todo, "connect Jira");
    const slack = byKey(t, "setting:slack");
    assert.equal(slack.ok, false);
    assert.equal(slack.owner, "bot");
    assert.equal(slack.need, "set:t:slack");

    const c = items(r, "c");
    const gh = byKey(c, "provider:GitHub");
    assert.equal(gh.ok, false);
    assert.match(gh.text, /bad token/);
    // The team's work folder, used by Coder, isn't there.
    const wf = byKey(c, "setting:workRoot");
    assert.equal(wf.ok, false);
    assert.equal(wf.owner, "team");
    assert.equal(wf.text, "~/Code isn't there");
    assert.equal(wf.need, "set:team:workRoot");
    // Coder pushes: it can read the repo, but not push to it.
    const repo = byKey(c, "repo:you/app");
    assert.equal(repo.ok, false);
    assert.equal(repo.text, "Can read it, but can't push to it");
    // Triage doesn't use the repo.
    assert.equal(byKey(t, "repo:you/app"), undefined);
    assert.deepEqual(r.needs.team, []);
  });

  it("a passing bot keeps its rows, each saying what was found", () => {
    const n = setupNeeds({
      bots: [
        { ...triage, settingValues: { ...triage.settingValues, slack: "U1" } },
      ],
      team,
      home,
      problems: [],
      trackersOf: () => [
        { name: "tickets", label: "Where tickets come from", source: "jira" },
      ],
    });
    const t = n.bots[0].items;
    assert.ok(t.every((i) => i.ok));
    assert.equal(byKey(t, "setting:slack").text, "U1");
    // What it does with Jira, from its ticket source (the board's "· read, move").
    assert.equal(byKey(t, "provider:Jira").text, "Connected · read, move");
  });

  it("package commands that are off, and problems no item claims", () => {
    const n = setupNeeds({
      bots: [coder],
      team: null,
      problems: [
        { kind: "provider", bot: "Coder", provider: "Slack", message: "x" },
        { kind: "repo-read", repo: "a/b", message: "no read" },
      ],
      off: [{ botId: "c", command: "npm test" }],
    });
    const c = n.bots[0].items;
    assert.equal(byKey(c, "commands").text, "Off: npm test");
    assert.equal(byKey(c, "commands").need, "commands");
    // Slack isn't one of its providers: kept under it all the same.
    assert.ok(c.some((i) => i.text === "x" && !i.ok));
    // No one bot's: the team's.
    assert.equal(n.team.length, 1);
    assert.equal(n.team[0].text, "no read");
  });

  it("a helper's off commands show on the step that does its job", () => {
    const n = setupNeeds({
      bots: [
        {
          id: "s1",
          name: "Version control",
          doesJob: { bot: "vc", job: "copy" },
        },
        coder,
      ],
      team: null,
      problems: [],
      off: [
        { botId: "vc", command: "git worktree add" },
        { botId: "vc", command: "npm ci" },
      ],
    });
    const row = byKey(n.bots[0].items, "commands");
    assert.equal(row.ok, false);
    assert.equal(row.owner, "vc");
    assert.deepEqual(row.commands, ["git worktree add", "npm ci"]);
    assert.equal(byKey(n.bots[1].items, "commands"), undefined);
  });

  it("a repo no bot can read without a GitHub provider: Connect GitHub", () => {
    const n = setupNeeds({
      bots: [coder],
      team,
      problems: [
        { kind: "repo-read", repo: "you/app", code: 404, message: "m" },
      ],
      repos: [{ slug: "you/app", table: "repo" }],
      noToken: true,
      pushes: () => true,
    });
    const repo = byKey(n.bots[0].items, "repo:you/app");
    assert.equal(repo.ok, false);
    assert.equal(repo.connect, "github");
    assert.equal(repo.todo, "connect GitHub");
    // The same need as connecting GitHub: counted once in Setup · N to fix.
    assert.equal(repo.need, "connect:github");
  });
});

// The Setup board's provider rows (DASH-337, mark 82): the service's name,
// and which provider it is.
it("a provider row names its service and says which provider", () => {
  const out = setupNeeds({
    bots: [{ id: "t", name: "Triage", mcpServers: ["databake", "odd"] }],
    sources: [{ name: "databake", type: "jira" }],
  });
  const items = out.bots[0].items.filter((i) => i.kind === "provider");
  assert.deepEqual(
    items.map((i) => [i.label, i.text]),
    [
      ["Jira", "Connected as databake"],
      // Not in this Dash at all: not connected.
      ["odd", "Not connected. Triage uses it."],
    ],
  );
});

// One "Repo access" row while every repo can be reached (the Setup board,
// mark 82); a row per repo that can't.
it("repo access is one row when all repos answer, a row per one that fails", () => {
  const repos = [
    { slug: "trops/a", repo: "a", table: "repos" },
    { slug: "trops/b", repo: "b", table: "repos" },
  ];
  const bot = {
    id: "c",
    name: "Coder",
    instructions: "Work in {repos}.",
  };
  const ok = setupNeeds({ bots: [bot], repos });
  const rows = (o) =>
    o.bots[0].items
      .filter((i) => i.kind === "repo")
      .map((i) => [i.label, i.text]);
  assert.deepEqual(rows(ok), [["Repo access", "Can read all 2 repos"]]);
  const bad = setupNeeds({
    bots: [bot],
    repos,
    problems: [{ kind: "repo-read", repo: "trops/b", code: 404, message: "x" }],
  });
  assert.deepEqual(rows(bad), [
    ["Repo access: trops/b", "Can't read it (HTTP 404)"],
  ]);
});

it("a provider named for a service that isn't in Dash says Connect it", () => {
  const out = setupNeeds({
    bots: [{ id: "t", name: "Triage", mcpServers: ["Jira"] }],
    sources: [],
  });
  const it0 = out.bots[0].items.find((i) => i.kind === "provider");
  assert.equal(it0.ok, false);
  assert.equal(it0.connect, "atlassian");
  assert.equal(it0.todo, "connect Jira");
});

// What a bot does with a provider comes only from what Dash knows: a ticket
// source on it (read, move), the team's repos (read, and push when it
// pushes). Nothing else is said (DASH-337, mark 82).
it("a provider row says what the bot does with it, from its tickets and repos", () => {
  const out = setupNeeds({
    bots: [{ id: "c", name: "Coder", mcpServers: ["gh", "GitHub", "Slack"] }],
    sources: [{ name: "gh", type: "github" }],
    repos: [{ slug: "you/app", table: "repo" }],
    pushes: () => true,
  });
  const items = out.bots[0].items.filter((i) => i.kind === "provider");
  assert.deepEqual(
    items.map((i) => [i.label, i.text]),
    [
      ["GitHub", "Connected as gh · read, push"],
      ["GitHub", "Not connected. Coder uses it to read, push."],
      ["Slack", "Not connected. Coder uses it."],
    ],
  );
});

// An empty Work folder says who works there (the Setup board, DASH-337),
// and "on the code" only for a bot that works on the team's repos.
it("an empty folder names the bot that works in it", () => {
  const empty = {
    declared: team.declared,
    values: { ...team.values, workRoot: "" },
  };
  const out = setupNeeds({
    bots: [
      coder,
      { id: "m", name: "Mail", instructions: "Save to {workRoot}." },
    ],
    team: empty,
    problems: [
      { kind: "setting", botId: "c", setting: "workRoot", message: "m" },
      { kind: "setting", botId: "m", setting: "workRoot", message: "m" },
    ],
    repos: [{ slug: "you/app", table: "repo" }],
    pushes: (b) => b.id === "c",
  });
  const wf = (id) =>
    out.bots
      .find((b) => b.botId === id)
      .items.find((i) => i.key === "setting:workRoot");
  assert.equal(wf("c").text, "Empty. Coder works on the code there.");
  assert.equal(wf("m").text, "Empty. Mail works there.");
});

// A provider with no ticket source or repos: what its allowed tools do.
it("a provider row says read from the bot's allowed tools, send when one sends", () => {
  const out = setupNeeds({
    bots: [
      {
        id: "t",
        name: "Triage",
        mcpServers: ["Slack", "Mail"],
        allowedTools: ["slack_get_channel_history", "send_email", "read_email"],
      },
    ],
    sources: [
      {
        name: "Slack",
        type: "slack",
        tools: ["slack_get_channel_history", "slack_post_message"],
      },
      { name: "Mail", type: "gmail", tools: ["read_email", "send_email"] },
    ],
  });
  const items = out.bots[0].items.filter((i) => i.kind === "provider");
  assert.deepEqual(
    items.map((i) => i.text),
    ["Connected · read", "Connected as Mail · read, send"],
  );
});
