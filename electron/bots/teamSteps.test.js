/**
 * teamSteps.test.js — a team file carries its bots' programs and their
 * setup, teardown and always steps (DASH-239): exported, checked and
 * installed, with providers by type and commands held until turned on.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  buildTeamManifest,
  validateTeamManifest,
  planTeamInstall,
} = require("./teamManifest");
const { runSteps } = require("./botSteps");

const PROVIDERS_HERE = [
  { name: "GitHub Dash Test", type: "github" },
  { name: "Atlassian Official MCP V2", type: "atlassian-official-mcp-v2" },
];
const PROVIDERS_THERE = [
  { name: "GitHub (work)", type: "github" },
  { name: "Jira", type: "atlassian-official-mcp-v2" },
];

const BOTS = [
  {
    id: "rc",
    name: "Repo Check",
    instructions: "",
    step: { use: "repo-check" },
    workspaceId: "ws1",
  },
  {
    id: "tri",
    name: "Triage",
    instructions: "Plan the ticket.",
    workspaceId: "ws1",
    mcpServers: ["Atlassian Official MCP V2"],
    toolSelections: {
      "Atlassian Official MCP V2": [
        "searchJiraIssuesUsingJql",
        "transitionJiraIssue",
      ],
    },
    setup: [
      {
        name: "found",
        tool: "Atlassian Official MCP V2 › searchJiraIssuesUsingJql",
        args: { jql: "{ticketQuery}" },
        ifEmpty: "end",
      },
    ],
  },
  {
    id: "cod",
    name: "Coder",
    instructions: "Code it.",
    workspaceId: "ws1",
    mcpServers: ["GitHub Dash Test"],
    toolSelections: { "GitHub Dash Test": ["create_pull_request"] },
    teardown: [
      {
        name: "push",
        run: "git push -u origin {workspace.branch}",
        in: "{workspace.dir}",
      },
      {
        name: "pr",
        tool: "GitHub Dash Test › create_pull_request",
        args: { title: "{item.id}" },
        ifExists: "reuse",
      },
    ],
  },
];

const exported = () =>
  buildTeamManifest({
    name: "Factory",
    bots: BOTS,
    providers: PROVIDERS_HERE,
    settings: [{ name: "ticketQuery", label: "Query", type: "text" }],
  });

describe("a team file carries programs and steps (DASH-239)", () => {
  it("exports a program bot's program, and steps with providers by type", () => {
    const { manifest } = exported();
    const by = (role) => manifest.members.find((m) => m.role === role).embedded;
    assert.deepEqual(by("repo-check").step, { use: "repo-check" });
    assert.equal(
      by("triage").setup[0].tool,
      "@atlassian-official-mcp-v2 › searchJiraIssuesUsingJql",
    );
    assert.equal(by("coder").teardown[1].tool, "@github › create_pull_request");
    assert.equal(
      by("coder").teardown[0].run,
      "git push -u origin {workspace.branch}",
    );
  });

  it("reads back the file Dash wrote, program bot included (it used to refuse it)", () => {
    const { manifest } = exported();
    const r = validateTeamManifest(JSON.parse(JSON.stringify(manifest)));
    assert.deepEqual(r.errors, []);
    assert.equal(r.valid, true);
  });

  it("installs on another computer: its providers, and commands held (off)", () => {
    const { manifest } = exported();
    const { manifest: clean } = validateTeamManifest(manifest);
    const plan = planTeamInstall(clean, {
      workspaceId: "ws9",
      providers: PROVIDERS_THERE,
    });
    const def = (role) => plan.members.find((m) => m.role === role).definition;
    assert.deepEqual(def("repo-check").step, { use: "repo-check" });
    assert.equal(
      def("triage").setup[0].tool,
      "Jira › searchJiraIssuesUsingJql",
    );
    assert.equal(
      def("coder").teardown[1].tool,
      "GitHub (work) › create_pull_request",
    );
    assert.equal(def("coder").teardown[0].held, true, "a command comes in off");
    assert.equal(
      def("coder").teardown[1].held,
      undefined,
      "a tool step doesn't",
    );
  });

  it("refuses a step that names a provider by this computer's name", () => {
    const { manifest } = exported();
    const m = JSON.parse(JSON.stringify(manifest));
    m.members.find((x) => x.role === "coder").embedded.teardown[1].tool =
      "GitHub Dash Test › create_pull_request";
    const r = validateTeamManifest(m);
    assert.equal(r.valid, false);
    assert.match(r.errors.join(" "), /must name its connection by type/);
  });

  it("still needs instructions for a bot that isn't a program", () => {
    const { manifest } = exported();
    const m = JSON.parse(JSON.stringify(manifest));
    m.members.find((x) => x.role === "triage").embedded.instructions = "";
    assert.match(
      validateTeamManifest(m).errors.join(" "),
      /instructions are required/,
    );
  });
});

describe("a held command doesn't run until it's turned on", () => {
  it("stops the step and says how to turn it on", async () => {
    const ran = [];
    const r = await runSteps([{ name: "push", run: "git push", held: true }], {
      which: "teardown",
      scope: {},
      callTool: async () => ({ text: "{}" }),
      runCommand: async (c) => {
        ran.push(c);
        return { code: 0, stdout: "" };
      },
    });
    assert.equal(r.status, "failed");
    assert.deepEqual(ran, []);
    assert.match(
      r.reason,
      /came with the team file and is off: turn it on in Check setup/,
    );
  });
});
