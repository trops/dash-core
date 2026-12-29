/**
 * stepBuilderController.test.js — making a No AI bot (TEAM-018 AC38–AC40):
 * the draft is held to what the connections can do, and a test never
 * changes anything before the user says so.
 */
"use strict";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { __setLoginLookupForTest } = require("../bots/runEnv");
const { createStepBuilder, settingsFor } = require("./stepBuilderController");

before(() => __setLoginLookupForTest(() => process.env.PATH || ""));
after(() => __setLoginLookupForTest(null));

const TOOLS = [
  {
    name: "find_free_time",
    description: "Finds the next free times. More words.",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      required: ["until"],
      properties: { until: { type: "string", format: "date-time" } },
    },
  },
  {
    name: "createEvent",
    description: "Adds an event to a calendar.",
    inputSchema: {
      type: "object",
      required: ["title", "start"],
      properties: {
        title: { type: "string" },
        start: {
          type: "object",
          required: ["dateTime"],
          properties: { dateTime: { type: "string" } },
        },
        calendar: { type: "string", enum: ["Work", "Personal"] },
      },
    },
  },
];

const JOB = {
  id: "book",
  name: "Block time",
  says: "Adds an event to your {with.calendar} calendar",
  params: [
    { key: "calendar", label: "Calendar", options: ["Work", "Personal"] },
  ],
  steps: [
    {
      name: "find",
      note: "Finds a free time",
      tool: "Calendar › find_free_time",
      args: { until: "{date.in_7_days}" },
    },
    {
      name: "add",
      note: "Adds the event",
      tool: "Calendar › createEvent",
      args: {
        title: "{item.title}",
        start: { dateTime: "{setup.find.0.start}" },
        calendar: "{with.calendar}",
      },
    },
    {
      name: "look",
      note: "Finds it",
      tool: "Calendar › find_free_time",
      args: { until: "{setup.add.start}" },
    },
  ],
};

const answer = (o) => ({
  status: "completed",
  output: `<bot>${JSON.stringify(o)}</bot>`,
});

function fake({ answers = [], results = {} } = {}) {
  const prompts = [];
  const calls = [];
  const ctl = {
    _store: {
      list: () => [
        {
          id: "lead",
          system: "dash-team",
          role: "dashlead",
          name: "Dash Lead",
        },
      ],
      getTeamSettings: () => ({
        declared: [
          {
            name: "repo",
            type: "table",
            label: "Repos",
            columns: [{ name: "url", label: "Repo URL", type: "url" }],
          },
        ],
        values: { repo: [{ key: "a", url: "https://github.com/o/r" }] },
      }),
    },
    _connectedServers: () => [],
    _providerList: () => [
      {
        name: "Calendar",
        providerClass: "mcp",
        credentials: { key: "SECRET" },
      },
      { name: "Key only", providerClass: "credential" },
    ],
    _messageServer: async () => ({ tools: TOOLS, allowed: null }),
    _useConnection: async (c, tool, args) => {
      calls.push({ c, tool, args });
      return results[tool] || { text: "{}" };
    },
    _run: async (_id, o) => {
      prompts.push(o.prompt);
      return answers.shift();
    },
  };
  return { b: createStepBuilder(ctl), prompts, calls };
}

describe("what a connection can do", () => {
  it("in plain words; only what says it only looks does", async () => {
    const { actions } = await fake().b.actions("Calendar");
    assert.deepEqual(
      actions.map((a) => [a.title, a.what, a.looks]),
      [
        ["Create event", "Adds an event to a calendar", false],
        ["Find free time", "Finds the next free times", true],
      ],
    );
    assert.match((await fake().b.actions("Nope")).error, /no connection/);
  });
});

describe("Describe it (AC38)", () => {
  it("gives the job, the connections it uses, and never a key", async () => {
    const { b, prompts } = fake({
      answers: [
        answer({ name: "Calendar", says: "Runs without AI.", job: JOB }),
      ],
    });
    const r = await b.draft({ ask: "block an hour", workspaceId: "1" });
    assert.equal(r.draft.name, "Calendar");
    assert.deepEqual(r.draft.connections, ["Calendar"]);
    assert.equal(r.draft.job.steps.length, 3);
    assert.ok(prompts[0].includes("{repo.url} (Repo URL)"));
    assert.ok(!prompts[0].includes("SECRET"));
    assert.ok(!prompts[0].includes("Key only"));
  });

  it("sends steps that can't run back once, with why", async () => {
    const bad = {
      ...JOB,
      steps: [{ ...JOB.steps[1], args: { title: "x", when: "now" } }],
    };
    const { b, prompts } = fake({
      answers: [
        answer({ name: "C", job: bad }),
        answer({ name: "C", job: { ...JOB, steps: JOB.steps.slice(0, 1) } }),
      ],
    });
    const r = await b.draft({ ask: "x" });
    assert.equal(r.draft.job.steps.length, 1);
    assert.match(prompts[1], /createEvent: it needs start/);
    // Now running: what each action takes is shown.
    assert.match(prompts[1], /start: \{ dateTime: string \}/);
  });

  it("twice wrong is said, not offered", async () => {
    const bad = {
      ...JOB,
      steps: [
        {
          ...JOB.steps[1],
          args: { title: "{setup.no.x}", start: { dateTime: "x" } },
        },
      ],
    };
    const { b } = fake({
      answers: [
        answer({ name: "C", job: bad }),
        answer({ name: "C", job: bad }),
      ],
    });
    const r = await b.draft({ ask: "x" });
    assert.match(r.error, /isn't an earlier step/);
    assert.equal(r.draft, undefined);
  });

  it("says when it needs AI every time, or something's missing", async () => {
    const { b } = fake({
      answers: [
        answer({ needsAi: "Summing up mail needs reading." }),
        answer({ question: "Connect Slack first." }),
      ],
    });
    assert.deepEqual(await b.draft({ ask: "sum up mail" }), {
      needsAi: "Summing up mail needs reading.",
    });
    assert.deepEqual(await b.draft({ ask: "post" }), {
      question: "Connect Slack first.",
    });
  });

  it("lists a team's settings, with what a GitHub link gives", () => {
    assert.deepEqual(
      settingsFor({
        declared: [
          { name: "workRoot", label: "Work folder" },
          { name: "repo", type: "table", columns: [{ name: "url" }] },
        ],
        values: { repo: [{ url: "https://github.com/o/r" }] },
      }).map((s) => s.name),
      ["workRoot", "repo.url", "repo.owner", "repo.name"],
    );
  });
});

describe("Test it (AC40)", () => {
  const values = { "item.title": "Fix the button", "with.calendar": "Work" };
  const results = {
    find_free_time: { text: '[{"start":"2026-12-30T10:00:00Z"}]' },
    createEvent: { text: '{"start":"2026-12-30T10:00:00Z"}' },
  };

  it("looks for real, and holds what changes something", async () => {
    const { b, calls } = fake({ results });
    const r = await b.test({ job: JOB, values });
    assert.deepEqual(
      r.steps.map((s) => s.status),
      ["looked", "held", "waits"],
    );
    assert.deepEqual(
      calls.map((c) => c.tool),
      ["find_free_time"],
    );
    assert.deepEqual(r.steps[1].sends.args, {
      title: "Fix the button",
      start: { dateTime: "2026-12-30T10:00:00Z" },
      calendar: "Work",
    });
  });

  it("does it for real once asked, then goes on, never twice", async () => {
    const { b, calls } = fake({ results });
    const one = await b.test({ job: JOB, values });
    const two = await b.test({
      job: JOB,
      values,
      steps: one.steps,
      real: "add",
    });
    assert.deepEqual(
      two.steps.map((s) => s.status),
      ["looked", "done", "looked"],
    );
    assert.deepEqual(
      calls.map((c) => c.tool),
      ["find_free_time", "createEvent", "find_free_time"],
    );
    await b.test({ job: JOB, values, steps: two.steps });
    assert.equal(calls.length, 3);
  });

  it("a value nobody gave is named, and nothing after it runs", async () => {
    const { b, calls } = fake({ results });
    const job = {
      ...JOB,
      steps: [{ name: "a", note: "x", run: "echo {repo.url}" }, JOB.steps[0]],
    };
    const r = await b.test({ job, values });
    assert.equal(r.steps[0].blank, "{repo.url}");
    assert.equal(r.steps[1].status, "waits");
    assert.equal(calls.length, 0);
  });

  it("a command waits, then runs", async () => {
    const { b } = fake();
    const job = {
      ...JOB,
      steps: [{ name: "hi", note: "x", run: "echo {item.title}" }],
    };
    const one = await b.test({ job, values });
    assert.equal(one.steps[0].status, "held");
    assert.equal(one.steps[0].sends.command, "echo 'Fix the button'");
    const two = await b.test({ job, values, steps: one.steps, real: "hi" });
    assert.equal(two.steps[0].status, "done");
    assert.equal(two.steps[0].found, "Fix the button");
  });
});

describe("nobody is left with a blank they can't fill", () => {
  const noOptions = {
    ...JOB,
    params: [{ key: "calendar", label: "Calendar", options: [] }],
  };
  it("a choice with no options goes back, and a question comes out", async () => {
    const { b, prompts } = fake({
      answers: [
        answer({ name: "Calendar", job: noOptions }),
        answer({ question: "Which calendar?" }),
      ],
    });
    assert.deepEqual(await b.draft({ ask: "Block an hour" }), {
      question: "Which calendar?",
    });
    assert.match(prompts[1], /"Calendar" has no options/);
  });

  it("a files connection's folders are looked up, not asked for", async () => {
    const prompts = [];
    const ctl = {
      _store: {
        list: () => [{ id: "l", system: "dash-team", role: "dashlead" }],
      },
      _connectedServers: () => [],
      _providerList: () => [
        { name: "Files", type: "filesystem", providerClass: "mcp" },
        { name: "Broken", type: "filesystem", providerClass: "mcp" },
        { name: "Chat", type: "slack", providerClass: "mcp" },
      ],
      _useConnection: async (c) => {
        assert.notEqual(c, "Chat");
        if (c === "Broken") throw new Error("didn't start");
        return { text: "Allowed directories:\n/Users/me/notes" };
      },
      _run: async (_id, o) => {
        prompts.push(o.prompt);
        return answer({ question: "?" });
      },
    };
    await createStepBuilder(ctl).draft({ ask: "Save a file" });
    assert.match(prompts[0], /### Files.*\nIts folders: \/Users\/me\/notes/);
    assert.equal(prompts[0].match(/Its folders/g).length, 1);
  });
});
