"use strict";

const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const BotStore = require("./BotStore");
const PauseController = require("./PauseController");
const programEngine = require("./engines/programEngine");
const { jobsError, jobSays, passedOn, runStepsOf } = require("./botJobs");

const roots = [];
after(() =>
  roots.forEach((r) => fs.rmSync(r, { recursive: true, force: true })),
);
function store() {
  const botsRoot = fs.mkdtempSync(path.join(os.tmpdir(), "botjobs-"));
  roots.push(botsRoot);
  let blob = { bots: {}, runs: {} };
  return new BotStore({
    persistence: {
      read: () => blob,
      write: (o) => (blob = JSON.parse(JSON.stringify(o))),
    },
    paths: { botsRoot },
  });
}
const MOVE = {
  id: "move",
  name: "Move the ticket to…",
  says: "Moves the ticket to {with.status}",
  params: [
    { key: "status", label: "Status", options: ["In Progress", "Done"] },
  ],
  steps: [
    {
      name: "move",
      tool: "Jira › transition",
      args: { id: "{item.id}", targetStatus: { name: "{with.status}" } },
      when: "{moveTickets}",
    },
  ],
};
const tickets = { name: "Tickets", mcpServers: ["Jira"], jobs: [MOVE] };

describe("a helper's jobs (botJobs.js)", () => {
  it("needs no instructions, and says what's wrong with a job", () => {
    assert.equal(store().create(tickets).name, "Tickets");
    assert.match(jobsError([{ id: "a", name: "A" }]), /"A" has no steps/);
    assert.match(jobsError([MOVE, MOVE]), /Two jobs/);
    assert.throws(() => store().create({ name: "X" }), /instructions/);
  });

  it("each step on a line is its own bot, written from the helper", () => {
    const s = store();
    const helper = s.create(tickets);
    const place = (status) =>
      s.create({
        name: "x",
        doesJob: { bot: helper.id, job: "move", with: { status } },
      });
    const [first, last] = [place("In Progress"), place("Done")];
    assert.notEqual(first.id, last.id);
    assert.equal(last.name, "Tickets");
    assert.equal(last.says, "Moves the ticket to Done");
    assert.deepEqual(last.mcpServers, ["Jira"]);
    assert.deepEqual(last.setup[0].args.targetStatus, { name: "Done" });
    assert.equal(last.setup[0].args.id, "{item.id}");
    assert.equal(first.setup[0].args.targetStatus.name, "In Progress");
  });

  it("changing the helper changes its steps, and nothing else of theirs", () => {
    const s = store();
    const helper = s.create(tickets);
    const step = s.create({
      name: "x",
      doesJob: { bot: helper.id, job: "move", with: { status: "Done" } },
      after: { pass: [{ do: "lead" }], fail: [] },
    });
    s.update(helper.id, { name: "Issues", mcpServers: ["Linear"] });
    const now = s.get(step.id);
    assert.equal(now.name, "Issues");
    assert.deepEqual(now.mcpServers, ["Linear"]);
    assert.deepEqual(now.after.pass, [{ do: "lead" }]);
    // Its helper gone: it still runs what it ran.
    s.delete(helper.id);
    assert.equal(
      s.update(step.id, { subscriptions: [] }).setup[0].name,
      "move",
    );
  });

  it("On failure › Carry on: noted, the rest left out, and on it goes", async () => {
    const steps = ["one", "two"].map((name) => ({
      ...{ name, tool: "Jira › do", args: {} },
      ...(name === "one" ? { ifEmpty: "fail" } : {}),
    }));
    const run = async (ifFails) => {
      const seen = [];
      const called = [];
      const r = await runStepsOf(
        { doesJob: { bot: "h", job: "j", ifFails } },
        steps,
        {
          which: "setup",
          scope: {},
          callTool: async () => {
            called.push(1);
            return { isError: true, text: "no" };
          },
          log: (e) => seen.push(e),
        },
      );
      const { status, undone } = r;
      return { status, undone, calls: called.length, end: seen.pop() };
    };
    const on = await run("continue");
    assert.deepEqual([on.status, on.calls], ["ok", 1]);
    assert.equal(on.end.carriedOn, true);
    assert.match(on.undone, /Didn't work/);
    assert.equal((await run()).status, "failed");
    // All of it off: it says it did nothing.
    const off = await runStepsOf(
      { doesJob: { bot: "h", job: "j" } },
      [{ name: "one", tool: "Jira › do", when: "{setup.none}" }],
      { which: "setup", scope: {}, callTool: async () => ({ text: "{}" }) },
    );
    assert.equal(off.undone, "Not done, it's turned off");
    // It can be saved whatever the job's steps say.
    const s = store();
    const helper = s.create({
      ...tickets,
      jobs: [{ id: "j", name: "J", steps }],
    });
    const doesJob = { bot: helper.id, job: "j", ifFails: "continue" };
    assert.ok(s.create({ name: "x", doesJob }).id);
  });

  it("a choice not made is the job's first", () => {
    assert.equal(jobSays(MOVE, {}), "Moves the ticket to In Progress");
  });

  it("is paused with its helper", () => {
    const p = new PauseController({
      helperOf: (id) => (id === "s" ? "h" : null),
    });
    assert.equal(p.isPaused("s"), false);
    p.pauseBot("h");
    assert.equal(p.isPaused("s"), true);
  });

  it("passes on what it was handed, with what the job adds", () => {
    const gives = { prUrl: "{setup.pr.0.url}", gone: "{setup.no.x}" };
    assert.deepEqual(
      passedOn({ files: "a.js" }, gives, { pr: [{ url: "http://p" }] }),
      { files: "a.js", prUrl: "http://p" },
    );
  });

  it("runs with no AI and ends with one sentence and the handoff", async () => {
    const out = [];
    for await (const e of programEngine.run({
      step: { use: "dash.job", with: { says: "Opens the pull request" } },
      handedOn: { handoff: { files: "a.js", summary: "Coded it" } },
    })) {
      out.push(e);
    }
    assert.equal(out.at(-1).type, "done");
    assert.match(out[0].text, /^Opens the pull request\./);
    const json = JSON.parse(out[0].text.match(/```json\n([\s\S]*)\n```/)[1]);
    assert.deepEqual(json, {
      files: "a.js",
      summary: "Opens the pull request",
      status: "ok",
    });
  });

  it("says so when it didn't do its job", async () => {
    const run = programEngine.run({
      step: { use: "dash.job", with: { says: "Moves the ticket to Done" } },
      handedOn: { undone: "Not done, it's turned off" },
    });
    const { value } = await run[Symbol.asyncIterator]().next();
    assert.match(value.text, /^Not done, it's turned off: Moves the ticket/);
  });
});

describe("a helper's jobs in a team file (teamSteps.js)", () => {
  const {
    exportBotSteps,
    importBotSteps,
    installBotSteps,
    helperPatch,
  } = require("./teamSteps");
  const helper = {
    id: "h1",
    ...tickets,
    icon: "ticket",
    jobs: [
      { ...MOVE, steps: [...MOVE.steps, { name: "say", run: "echo hi" }] },
    ],
  };
  const step = {
    id: "s1",
    name: "Tickets",
    says: "Moves the ticket to Done",
    step: { use: "dash.job", with: { says: "Moves the ticket to Done" } },
    setup: MOVE.steps,
    doesJob: { bot: "h1", job: "move", with: { status: "Done" } },
  };
  const roleOf = new Map([
    ["h1", "tickets"],
    ["s1", "tickets-2"],
  ]);
  const file = (b) => exportBotSteps(b, () => "jira", [], roleOf);

  it("travels by role and connection type, and is one bot's again installed", () => {
    const roles = new Set(["tickets", "tickets-2"]);
    const h = importBotSteps(file(helper), "h", roles);
    const s = importBotSteps(file(step), "s", roles);
    assert.deepEqual([...h.errors, ...s.errors], []);
    assert.equal(h.fields.jobs[0].steps[0].tool, "@jira › transition");
    assert.deepEqual(file(step).providers, []);
    assert.equal(file(step).setup, undefined);

    const st = store();
    const made = (f, name) =>
      st.create({ name, ...installBotSteps(f, () => "My Jira") });
    const created = {
      tickets: made(h.fields, "Tickets"),
      "tickets-2": made(s.fields, "Tickets"),
    };
    // A command that came with a file is off until it's turned on.
    assert.equal(created.tickets.jobs[0].steps[1].held, true);
    const now = st.update(
      created["tickets-2"].id,
      helperPatch(created["tickets-2"], created),
    );
    assert.equal(now.doesJob.bot, created.tickets.id);
    assert.equal(now.setup[0].tool, "My Jira › transition");
    assert.equal(now.setup[0].args.targetStatus.name, "Done");
  });

  it("a step whose helper isn't in the file is an error", () => {
    const s = importBotSteps(file(step), "s", new Set(["tickets-2"]));
    assert.match(s.errors[0], /isn't on the team/);
  });
});

describe("deleting a helper", () => {
  const { helperDeleteRefusal } = require("./botJobs");
  const helper = { id: "h1", name: "Tickets", jobs: [] };
  const step = { id: "s1", doesJob: { bot: "h1", job: "m" } };
  const next = {
    id: "n1",
    subscriptions: [{ eventType: "bot:local/tickets[s1].completed" }],
  };
  it("is refused while a workflow uses it, and not after", () => {
    assert.match(
      helperDeleteRefusal(helper, [helper, step, next]),
      /Take them/,
    );
    assert.equal(helperDeleteRefusal(helper, [helper, step]), null);
    assert.equal(helperDeleteRefusal(next, [helper, step, next]), null);
  });
});
