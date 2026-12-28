"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { handleTeamTool } = require("./teamTools");
const { leadInstructions } = require("./teamLeads");

const done = (id, ref) => ({
  eventType: `bot:${ref}[${id}].completed`,
  source: { kind: "bot", ref, instanceId: id, event: "completed" },
  label: `${ref} › Completed`,
});
const bots = [
  { id: "lead", name: "Factory Lead", role: "lead", workspaceId: "1" },
  {
    id: "triage",
    ref: "local/triage",
    name: "Triage",
    workspaceId: "1",
    subscriptions: [{ eventType: "w", label: "Tickets › Work requested" }],
  },
  {
    id: "planner",
    ref: "local/planner",
    name: "Planner",
    workspaceId: "1",
    subscriptions: [done("triage", "local/triage")],
    checks: { steps: [{ kind: "you", name: "You approve the plan" }] },
  },
  {
    id: "coder",
    ref: "local/coder",
    name: "Coder",
    workspaceId: "1",
    subscriptions: [done("planner", "local/planner")],
    projects: ["{workRoot}/dash-core"],
    commands: { allowed: ["npm test"], blocked: ["git push"] },
    checks: { steps: [{ kind: "check", name: "Lint passes" }] },
  },
  { id: "tester", name: "Tester", workspaceId: "1" },
  { id: "x", name: "Elsewhere", workspaceId: "2" },
];
const jobs = {
  1: [
    {
      id: "j3",
      number: 28,
      status: "done",
      leadId: "lead",
      startedBy: { kind: "you" },
      title: "What changed?",
      steps: [{ botId: "lead", botName: "Factory Lead", status: "done" }],
    },
    {
      id: "j2",
      number: 27,
      status: "needs-you",
      item: { id: "DASH-266", title: "Deny looks inviting" },
      steps: [
        { botId: "triage", botName: "Triage", status: "done" },
        { botId: "planner", botName: "Planner", status: "needs-you" },
      ],
    },
    {
      id: "j1",
      number: 26,
      status: "failed",
      title: "Fix it",
      createdAt: new Date(2026, 11, 27, 14, 24).toISOString(),
      workspace: { branch: "fix/DASH-295", folder: "/w" },
      steps: [
        {
          botId: "coder",
          botName: "Coder",
          status: "failed",
          summary: "I changed one line.",
          error: "2 tests failed",
          handoff: { files: ["src/a.js"] },
          checks: [{ name: "Lint passes", pass: false, reason: "no-undef" }],
        },
      ],
    },
  ],
  2: [{ id: "o", number: 9, status: "done", title: "SECRET", steps: [] }],
};
const settings = {
  workflowName: "Fix DASH bugs",
  declared: [
    { name: "workRoot", label: "Work folder", type: "folder" },
    {
      name: "repo",
      label: "Repos",
      type: "table",
      columns: [{ name: "url", type: "url" }],
    },
    { name: "docs", label: "Docs folder", type: "folder" },
  ],
  values: {
    workRoot: "/Users/me/factory",
    repo: [{ key: "dash-core", url: "https://example.test/dash-core" }],
  },
};
const deps = (over = {}) => ({
  store: { list: () => bots, getRuns: () => [] },
  isPaused: (id) => id === "tester",
  isRunning: () => false,
  listJobs: (ws) => jobs[ws] || [],
  getTeamSettings: () => settings,
  listApprovals: () => [],
  ...over,
});
const ask = (tool, args, d = deps()) => {
  const r = handleTeamTool(d, { workspaceId: "1", botId: "lead" }, tool, args);
  assert.equal(r.isError, false, r.text);
  assert.match(r.text, /<team_data>/);
  return r.text;
};

describe("a lead knows its own dashboard (TEAM-002 AC11)", () => {
  it("lists its jobs and what waits for the user; no questions, no other dashboard's", () => {
    const text = ask("team_jobs");
    assert.match(text, /Job #27 · DASH-266 Deny looks inviting/);
    assert.match(text, /Triage \(done\) → Planner \(waiting for the user\)/);
    assert.match(
      text,
      /Planner waits for the user's approval \("You approve the plan"\)/,
    );
    assert.match(text, /Job #26/);
    assert.doesNotMatch(text, /#28|SECRET/);
    assert.doesNotMatch(ask("team_jobs", { open: true }), /#26/);
    assert.match(ask("team_jobs", { limit: 1 }), /1 older not shown/);
  });

  it("gives one job in full, by its number", () => {
    const text = ask("team_jobs", { job: 26 });
    assert.match(text, /Started: Dec 27, 2026, 2:24\sPM/);
    assert.match(text, /Branch: fix\/DASH-295/);
    assert.match(text, /Said: I changed one line\./);
    assert.match(text, /Error: 2 tests failed/);
    assert.match(text, /Files: src\/a\.js/);
    assert.match(text, /"Lint passes": didn't pass \(no-undef\)/);
    assert.match(ask("team_jobs", { job: 9 }), /no job #9 on this dashboard/);
  });

  it("says when a bot waits for a tool to be allowed", () => {
    const running = {
      1: [
        {
          number: 5,
          status: "running",
          title: "t",
          steps: [{ botId: "coder", botName: "Coder", status: "running" }],
        },
      ],
    };
    const text = ask(
      "team_jobs",
      {},
      deps({
        listJobs: (ws) => running[ws],
        listApprovals: () => [{ botId: "coder", toolName: "Bash" }],
      }),
    );
    assert.match(text, /Coder waits for the user to allow Bash/);
  });

  it("gives the workflow in order, its start, checks and approvals", () => {
    const text = ask("team_workflow");
    assert.match(text, /Workflow: Fix DASH bugs/);
    assert.match(
      text,
      /1\. Triage\n {3}Starts on: Tickets › Work requested\n {3}Works in: no folder of its own\n2\. Planner\n {3}Works in: no folder of its own\n {3}The user approves: You approve the plan\n3\. Coder\n {3}Works in: \/Users\/me\/factory\/dash-core\n {3}May run without asking: npm test\n {3}Never runs: git push\n {3}Its checks: Lint passes/,
    );
    assert.match(text, /Not in the workflow:\n- Tester \(paused\)/);
    assert.doesNotMatch(text, /Factory Lead|Elsewhere/);
    assert.match(
      ask("team_get_bot", { name: "Coder" }),
      /Works in: \/Users\/me\/factory\/dash-core/,
    );
  });

  it("gives the team settings, and what isn't set", () => {
    const text = ask("team_settings");
    assert.match(text, /Work folder: \/Users\/me\/factory/);
    assert.match(text, /- dash-core: https:\/\/example\.test\/dash-core/);
    assert.match(text, /Docs folder: not set/);
  });

  it("is told to look there first and never guess", () => {
    const text = leadInstructions("Factory");
    assert.match(text, /team_jobs/);
    assert.match(text, /never ask a bot about a job/);
    assert.match(text, /Never guess what happened in a job/);
  });
});
