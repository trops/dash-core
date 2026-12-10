/**
 * teamTasks.test.js — tasks via MCP (bot-teams TEAM-016): give_task,
 * confirm_task, get_task_status and list_tasks, with the real task store and
 * injected bots. A team starts only on the user's passphrase, only if it takes
 * tasks, and the lead's run may then run its bots (via "mcp-task").
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const { makeTeamToolHandlers } = require("./teamTools");
const { createMcpTasks } = require("../bots/mcpTasks");

const workspaces = [
  { id: 7, name: "Room Design" },
  { id: 8, name: "Home Projects" },
  { id: 9, name: "Inbox" },
];
const bots = [
  { id: "lead_7", role: "lead", workspaceId: "7", name: "Room Design Lead" },
  { id: "b7", workspaceId: "7", name: "Designer" },
  { id: "lead_8", role: "lead", workspaceId: "8", name: "Home Projects Lead" },
  { id: "lead_9", role: "lead", workspaceId: "9", name: "Inbox Lead" },
];

function setup(over = {}) {
  const state = { tasks: null, lock: null };
  let t = Date.parse("2026-11-01T09:14:00.000Z");
  let n = 0;
  const tasks = createMcpTasks({
    store: {
      loadTasks: () => state.tasks,
      saveTasks: (l) => {
        state.tasks = l;
      },
      getPassphrase: () =>
        "passphrase" in over ? over.passphrase : "purple otter",
      getLock: () => state.lock,
      saveLock: (l) => {
        state.lock = l;
      },
    },
    now: () => t,
    newId: () => `task_${++n}`,
  });
  const calls = [];
  const routed = [];
  const takes = new Set(over.takes || ["7", "8"]);
  // Teams that ask for the passphrase first (the rest start right away).
  const asks = new Set(over.asks || ["7", "8"]);
  const handlers = makeTeamToolHandlers({
    getWorkspaces: () => workspaces,
    taskWaitMs: over.taskWaitMs || 1000,
    bots: {
      list: () => bots,
      getRuns: () => [],
      leadAvailability: over.leadAvailability || (() => ({})),
      askLead:
        over.askLead ||
        (async (id, q, opts) => {
          calls.push({ id, q, opts });
          return {
            status: "completed",
            output: "Designed the guest bedroom: 3 looks, 12 images.",
          };
        }),
      takesMcpTasks: (id) => takes.has(String(id)),
      asksTaskPassphrase: (id) => asks.has(String(id)),
      tasks: () => tasks,
      takeTaskNotes: over.takeTaskNotes,
      // Jobs (DASH-28): left out, a task follows only the lead's run.
      startTaskJob: over.startTaskJob,
      waitForJob: over.waitForJob,
      jobOutcome: over.jobOutcome,
      getJob: over.getJob,
      abandonJob: over.abandonJob,
      // One job at a time (DASH-81).
      jobQueue: over.jobQueue,
      waitForJobStart: over.waitForJobStart,
      teamQueueFull: over.teamQueueFull,
      // A workflow that only runs on its schedule (DASH-321).
      scheduleOnlyReason: over.scheduleOnlyReason,
      routeTask: async (task, teams, opts) => {
        routed.push({ task, teams: teams.map((x) => x.name) });
        if (opts && opts.from) routed.from = opts.from;
        return over.route ? over.route(teams) : { ambiguous: teams };
      },
    },
  });
  return {
    handlers,
    calls,
    routed,
    tasks,
    takes,
    advance: (ms) => {
      t += ms;
    },
  };
}
const body = (r) => JSON.parse(r.content[0].text);

describe("give_task", () => {
  it("a task over the limit is refused, saying so — never cut (DASH-23)", async () => {
    const { handlers, calls, tasks } = setup();
    const long = "Plan the shop. ".repeat(1500);
    const r = body(
      await handlers.give_task({ task: long, team: "room design" }),
    );
    assert.equal(r.status, "invalid");
    assert.match(r.message, /the limit is 20,000/);
    assert.match(r.message, /nothing was cut or started/);
    assert.equal(calls.length, 0);
    assert.equal((tasks.list ? tasks.list() : []).length, 0);
  });

  it("list_tasks trims each task, saying where the whole of it is", async () => {
    const { handlers } = setup();
    await handlers.give_task({
      task: "y".repeat(5000),
      team: "room design",
      from: "ha-bridge",
    });
    const r = body(await handlers.list_tasks({}));
    assert.ok(r.tasks[0].task.length < 600);
    assert.match(r.tasks[0].task, /get_task_status has all of it/);
  });

  it("a long task under the limit is kept whole", async () => {
    const { handlers } = setup();
    const long = "x".repeat(5389);
    const r = body(
      await handlers.give_task({
        task: long,
        team: "room design",
        from: "ha-bridge",
      }),
    );
    assert.equal(r.task.length, 5389);
  });

  it("waits for the passphrase, naming the team", async () => {
    const { handlers, calls } = setup();
    const r = body(
      await handlers.give_task({
        task: "Design the guest bedroom, boho",
        team: "room design",
        from: "ha-bridge",
      }),
    );
    assert.equal(r.status, "waiting");
    assert.equal(r.team, "Room Design");
    assert.match(r.message, /Room Design will do/);
    assert.match(r.message, /confirm_task/);
    assert.equal(calls.length, 0);
  });

  it("with the passphrase, starts the lead — allowed to run its bots", async () => {
    const { handlers, calls } = setup();
    const r = body(
      await handlers.give_task({
        task: "Design the guest bedroom",
        team: "7",
        passphrase: "Purple, otter.",
        from: "ha-bridge",
      }),
    );
    assert.equal(r.status, "done");
    assert.match(r.summary, /3 looks/);
    assert.equal(calls[0].id, "lead_7");
    assert.equal(calls[0].opts.via, "mcp-task:ha-bridge");
    assert.match(calls[0].q, /^Design the guest bedroom/);
    assert.match(calls[0].q, /confirmed it with their task passphrase/);
    assert.doesNotMatch(calls[0].q, /otter/);
  });

  it("no team named: the Dash team picks from the teams that take tasks", async () => {
    const { handlers, routed, calls } = setup({
      route: (teams) => ({ team: teams[0] }),
    });
    const r = body(
      await handlers.give_task({
        task: "Design the guest bedroom",
        from: "ha-bridge",
      }),
    );
    assert.equal(routed.from, "ha-bridge"); // for the routing log
    assert.deepEqual(
      [...routed],
      [
        {
          task: "Design the guest bedroom",
          teams: ["Room Design", "Home Projects"],
        },
      ],
    );
    assert.equal(r.status, "waiting");
    assert.equal(r.team, "Room Design");
    assert.equal(r.routedBy, "dash-team");
    assert.match(r.message, /^The Dash team picked Room Design\. /);
    assert.equal(calls.length, 0);
  });

  it("the Dash team can't tell: asks which, naming only those", async () => {
    const { handlers, tasks } = setup();
    const r = body(await handlers.give_task({ task: "x" }));
    assert.equal(r.status, "needs-team");
    assert.match(
      r.message,
      /Which team: Room Design \(id 7\) or Home Projects \(id 8\)\?/,
    );
    assert.doesNotMatch(r.message, /Inbox/);
    assert.equal(tasks.list().length, 0);
  });

  it("no team fits: says so, and makes nothing", async () => {
    const { handlers, tasks } = setup({ route: () => ({ none: true }) });
    const r = body(await handlers.give_task({ task: "Order groceries" }));
    assert.equal(r.status, "no-team");
    assert.match(r.message, /None of the user's teams does that kind of work/);
    assert.equal(tasks.list().length, 0);
  });

  it("the Dash Lead busy: asks the user for the team", async () => {
    const { handlers } = setup({
      route: () => ({ error: "The Dash Lead is busy with another request." }),
    });
    const r = body(await handlers.give_task({ task: "x" }));
    assert.equal(r.status, "needs-team");
    assert.match(r.message, /busy.*Ask the user which team: Room Design/);
  });

  it("routed, with the passphrase: starts straight away", async () => {
    const { handlers, calls } = setup({
      route: (teams) => ({ team: teams[1] }),
    });
    const r = body(
      await handlers.give_task({
        task: "Fix the fence",
        passphrase: "purple otter",
      }),
    );
    assert.equal(r.status, "done");
    assert.equal(calls[0].id, "lead_8");
  });

  it("a team that doesn't take tasks isn't found", async () => {
    const { handlers, tasks } = setup();
    const r = body(await handlers.give_task({ task: "x", team: "Inbox" }));
    assert.equal(r.status, "needs-team");
    assert.equal(tasks.list().length, 0);
  });

  it("says when no team takes tasks yet", async () => {
    const { handlers } = setup({ takes: [] });
    const r = body(await handlers.give_task({ task: "x" }));
    assert.match(r.message, /No team takes tasks via MCP yet/);
  });

  it("a paused or over-budget team says so, and no task is made", async () => {
    for (const [avail, re] of [
      [{ paused: true }, /paused/],
      [{ overBudget: true }, /over its budget/],
    ]) {
      const { handlers, tasks } = setup({ leadAvailability: () => avail });
      const r = body(await handlers.give_task({ task: "x", team: "7" }));
      assert.equal(r.status, "blocked");
      assert.match(r.message, re);
      assert.equal(tasks.list().length, 0);
    }
  });

  it("a workflow that only runs on its schedule refuses the task, saying so (DASH-321)", async () => {
    const asked = [];
    const { handlers, tasks, calls } = setup({
      asks: [],
      scheduleOnlyReason: (id, { opts }) => {
        asked.push([String(id), opts.trigger]);
        return String(id) === "7"
          ? "This workflow only runs on its schedule"
          : null;
      },
    });
    const r = body(await handlers.give_task({ task: "x", team: "7" }));
    assert.equal(r.status, "blocked");
    assert.match(
      r.message,
      /Room Design: This workflow only runs on its schedule/,
    );
    assert.equal(tasks.list().length, 0);
    assert.equal(calls.length, 0);
    assert.deepEqual(asked[0], ["7", "ask"]);
  });

  it("needs a task", async () => {
    const { handlers } = setup();
    assert.equal((await handlers.give_task({})).isError, true);
  });

  it("a team that doesn't ask for a passphrase starts right away", async () => {
    const { handlers, calls, tasks } = setup({ asks: [] });
    const r = body(
      await handlers.give_task({
        task: "Design the guest bedroom",
        team: "7",
        from: "voice-assistant",
      }),
    );
    assert.equal(r.status, "done");
    assert.match(r.message, /Room Design finished/);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].opts.via, "mcp-task:voice-assistant");
    // The lead isn't told the user confirmed it with a passphrase.
    assert.doesNotMatch(calls[0].q, /passphrase/);
    assert.equal(tasks.get(r.taskId).needsPassphrase, false);
  });

  it("gives the lead the work item in its prompt", async () => {
    const { handlers, calls } = setup({ asks: [] });
    await handlers.give_task({
      task: "Fix the login bug",
      team: "7",
      item: {
        id: "DASH-98",
        title: "Login fails on retry",
        url: "https://example.atlassian.net/browse/DASH-98",
        source: "jira",
      },
    });
    await new Promise((res) => setImmediate(res));
    assert.match(calls[0].q, /^Fix the login bug/);
    assert.match(calls[0].q, /DASH-98/);
    assert.match(calls[0].q, /Login fails on retry/);
    assert.match(
      calls[0].q,
      /https:\/\/example\.atlassian\.net\/browse\/DASH-98/,
    );
    assert.match(calls[0].q, /jira/);
  });

  it("leaves the work item block out without an item", async () => {
    const { handlers, calls } = setup({ asks: [] });
    await handlers.give_task({ task: "Fix the login bug", team: "7" });
    await new Promise((res) => setImmediate(res));
    assert.match(calls[0].q, /^Fix the login bug/);
    assert.doesNotMatch(calls[0].q, /Work item/);
    assert.match(calls[0].q, /A task given via MCP/);
  });

  it("names its job's number in get_task_status and list_tasks (DASH-170)", async () => {
    const job = {
      id: "job_1",
      number: 42,
      status: "running",
      steps: [{ botName: "Lead", status: "running", why: { kind: "task" } }],
    };
    const { handlers } = setup({
      asks: [],
      taskWaitMs: 20,
      startTaskJob: () => "job_1",
      getJob: () => job,
      waitForJob: () => new Promise(() => {}),
    });
    const r = body(
      await handlers.give_task({ task: "Fix it", team: "7", from: "slack" }),
    );
    const s = body(await handlers.get_task_status({ taskId: r.taskId }));
    assert.equal(s.jobId, "job_1");
    assert.equal(s.jobNumber, 42);
    const l = body(await handlers.list_tasks());
    assert.equal(l.tasks[0].jobNumber, 42);
  });

  it("runs until its whole job is done — hand-ons included — and lists the steps (DASH-28)", async () => {
    let finish;
    const ended = new Promise((resolve) => {
      finish = resolve;
    });
    const job = {
      id: "job_1",
      status: "running",
      steps: [
        {
          botName: "Room Design Lead",
          status: "done",
          why: { kind: "task", label: "slack" },
          summary: "Asked the Designer.",
        },
        {
          botName: "Designer",
          status: "done",
          why: { kind: "asked", by: "Room Design Lead" },
          summary: "3 looks.",
        },
        {
          botName: "Drafter",
          status: "running",
          why: { kind: "handon", by: "Designer", label: "Completed" },
        },
      ],
    };
    const { handlers, calls, tasks } = setup({
      asks: [],
      taskWaitMs: 20,
      startTaskJob: () => "job_1",
      getJob: () => job,
      waitForJob: () => ended,
    });
    const r = body(
      await handlers.give_task({
        task: "Design the guest bedroom",
        team: "7",
        from: "slack",
      }),
    );
    assert.equal(r.status, "running");
    assert.equal(calls[0].opts.jobId, "job_1");
    assert.equal(tasks.get(r.taskId).jobId, "job_1");
    const s = body(await handlers.get_task_status({ taskId: r.taskId }));
    assert.equal(s.status, "running");
    assert.equal(s.jobId, "job_1");
    assert.deepEqual(
      s.steps.map((x) => [x.bot, x.status, x.startedBy]),
      [
        ["Room Design Lead", "done", "Task from slack"],
        ["Designer", "done", "Asked by Room Design Lead"],
        ["Drafter", "running", "Started by Designer › Completed"],
      ],
    );
    assert.match(s.message, /Still going: Drafter\./);
    // The Drafter finishes: now the task is done, with what it said.
    job.status = "done";
    job.steps[2] = {
      ...job.steps[2],
      status: "done",
      summary: "Drawn: 3 sheets.",
    };
    finish(job);
    await new Promise((res) => setImmediate(res));
    const after = tasks.get(r.taskId);
    assert.equal(after.status, "done");
    // The lead's answer stays exactly as it gave it; the Drafter's is apart
    // (DASH-33).
    assert.equal(
      after.summary,
      "Designed the guest bedroom: 3 looks, 12 images.",
    );
    assert.deepEqual(after.handOns, [
      { bot: "Drafter", summary: "Drawn: 3 sheets." },
    ]);
    const done = body(await handlers.get_task_status({ taskId: r.taskId }));
    assert.deepEqual(done.handOns, after.handOns);
    assert.match(done.message, /12 images\.\n\nDrafter: Drawn: 3 sheets\.$/);
  });

  // DASH-33: seen live, a lead's last "FILES:" line got the Drafter's answer
  // glued on, so the bridge waited for a file that didn't exist.
  it("a lead answer ending in a FILES: line stays exactly its answer (DASH-33)", async () => {
    const lead = [
      "Pine Step Stool is ready.",
      "FILES: /x/Pine Step Stool - Cut List.csv",
      "FILES: /x/y.shz",
    ].join("\n");
    const job = {
      id: "job_9",
      status: "done",
      steps: [
        {
          botName: "Woodworking Lead",
          status: "done",
          why: { kind: "task", label: "slack" },
          summary: lead,
        },
        {
          botName: "Drafter",
          status: "done",
          why: { kind: "handon", by: "Woodworking Lead", label: "Completed" },
          summary: "I wrote the cut list.\n\n**Files written:**\n- `a.pdf`",
        },
      ],
    };
    const { handlers, tasks } = setup({
      asks: [],
      askLead: async () => ({ status: "completed", output: lead }),
      startTaskJob: () => "job_9",
      getJob: () => job,
      waitForJob: async () => job,
    });
    const r = body(
      await handlers.give_task({ task: "Pine step stool", team: "7" }),
    );
    await new Promise((res) => setImmediate(res));
    const t = tasks.get(r.taskId);
    assert.equal(t.status, "done");
    assert.equal(t.summary, lead);
    assert.equal(t.summary.split("\n").pop(), "FILES: /x/y.shz");
    assert.equal(t.handOns[0].bot, "Drafter");
    assert.match(t.handOns[0].summary, /\*\*Files written:\*\*\n- `a\.pdf`/);
  });

  it("a finished job's summary says how it ended, not the lead's early answer (DASH-142)", async () => {
    const lead =
      "I've started it. I haven't confirmed the other bots have run.";
    const job = {
      id: "job_10",
      status: "done",
      steps: [
        {
          botName: "Triage",
          status: "done",
          why: { kind: "task" },
          summary: lead,
        },
        {
          botName: "Coder",
          status: "done",
          why: { kind: "handon", by: "Triage" },
          summary: "Fixed and tested.",
        },
      ],
    };
    const { handlers, tasks } = setup({
      asks: [],
      askLead: async () => ({ status: "completed", output: lead }),
      startTaskJob: () => "job_10",
      getJob: () => job,
      waitForJob: async () => job,
      jobOutcome: () => ({
        summary:
          "Fixed and tested.\n\nThen its teardown ran: push, pr. https://github.com/o/r/pull/6",
      }),
    });
    const r = body(
      await handlers.give_task({ task: "Next ticket", team: "7" }),
    );
    await new Promise((res) => setImmediate(res));
    const t = tasks.get(r.taskId);
    assert.equal(t.status, "done");
    assert.equal(
      t.summary,
      "Coder: Fixed and tested.\n\nThen its teardown ran: push, pr. https://github.com/o/r/pull/6",
    );
    assert.equal(t.leadAnswer, lead);
    const st = body(await handlers.get_task_status({ taskId: r.taskId }));
    assert.equal(st.leadAnswer, lead);
    assert.match(st.summary, /pull\/6/);
  });

  it("no hand-ons: the summary is the lead's answer and there's no handOns (DASH-33)", async () => {
    const { handlers, tasks } = setup({ asks: [] });
    const r = body(await handlers.give_task({ task: "Design it", team: "7" }));
    await new Promise((res) => setImmediate(res));
    const s = body(await handlers.get_task_status({ taskId: r.taskId }));
    assert.equal(s.status, "done");
    assert.equal(s.summary, "Designed the guest bedroom: 3 looks, 12 images.");
    assert.equal(s.handOns, undefined);
    assert.equal(tasks.get(r.taskId).handOns, undefined);
  });

  it("a job that ends with no hand-ons: no handOns either (DASH-33)", async () => {
    const job = {
      id: "job_7",
      status: "done",
      steps: [
        {
          botName: "Room Design Lead",
          status: "done",
          why: { kind: "task" },
          summary: "Done.",
        },
        {
          botName: "Designer",
          status: "done",
          why: { kind: "asked", by: "Room Design Lead" },
          summary: "3 looks.",
        },
      ],
    };
    const { handlers, tasks } = setup({
      asks: [],
      startTaskJob: () => "job_7",
      getJob: () => job,
      waitForJob: async () => job,
    });
    const r = body(await handlers.give_task({ task: "Design it", team: "7" }));
    await new Promise((res) => setImmediate(res));
    const t = tasks.get(r.taskId);
    assert.equal(t.status, "done");
    assert.equal(t.summary, "Designed the guest bedroom: 3 looks, 12 images.");
    assert.equal(t.handOns, undefined);
  });

  it("list_tasks trims long hand-on answers too (DASH-33)", async () => {
    const job = {
      id: "job_8",
      status: "done",
      steps: [
        {
          botName: "Drafter",
          status: "done",
          why: { kind: "handon", by: "Lead" },
          summary: "x".repeat(900),
        },
      ],
    };
    const { handlers } = setup({
      asks: [],
      startTaskJob: () => "job_8",
      getJob: () => job,
      waitForJob: async () => job,
    });
    await handlers.give_task({ task: "Draw it", team: "7" });
    await new Promise((res) => setImmediate(res));
    const list = body(await handlers.list_tasks());
    const h = list.tasks[0].handOns[0];
    assert.equal(h.bot, "Drafter");
    assert.match(h.summary, /^x{500}… \(get_task_status has all of it\)$/);
  });

  it("a job that fails fails the task, naming the bot (DASH-28)", async () => {
    const job = {
      id: "job_2",
      status: "failed",
      steps: [
        { botName: "Room Design Lead", status: "done" },
        {
          botName: "Drafter",
          status: "failed",
          summary: "The PDF couldn't be written.",
        },
      ],
    };
    const { handlers, tasks } = setup({
      asks: [],
      startTaskJob: () => "job_2",
      getJob: () => job,
      waitForJob: async () => job,
    });
    const r = body(await handlers.give_task({ task: "Draw it", team: "7" }));
    assert.equal(r.status, "failed");
    assert.match(
      tasks.get(r.taskId).error,
      /^Drafter failed: The PDF couldn't be written\./,
    );
  });

  it("the lead never started: its job is stopped too (DASH-28)", async () => {
    const abandoned = [];
    const { handlers } = setup({
      asks: [],
      startTaskJob: () => "job_3",
      abandonJob: (id, why) => abandoned.push([id, why]),
      askLead: async () => ({ skipped: true, reason: "this bot is paused" }),
    });
    const r = body(await handlers.give_task({ task: "Draw it", team: "7" }));
    assert.equal(r.status, "failed");
    assert.deepEqual(abandoned, [
      ["job_3", "The team lead didn't start: this bot is paused."],
    ]);
  });

  it("routed to a team that doesn't ask: says which, and starts", async () => {
    const { handlers, calls } = setup({
      asks: [],
      route: (teams) => ({ team: teams[1] }),
    });
    const r = body(await handlers.give_task({ task: "Fix the squeaky door" }));
    assert.match(r.message, /^The Dash team picked Home Projects\. /);
    assert.equal(r.status, "done");
    assert.equal(calls[0].id, "lead_8");
  });

  it("the lock after wrong passphrases doesn't stop a team that doesn't ask", async () => {
    const { handlers, tasks } = setup({ asks: ["7"] });
    for (let i = 0; i < 5; i++) tasks.verify("wrong");
    assert.ok(tasks.lockedUntil());
    const r8 = body(await handlers.give_task({ task: "Fix it", team: "8" }));
    assert.equal(r8.status, "done");
    const r7 = body(await handlers.give_task({ task: "Design it", team: "7" }));
    assert.equal(r7.status, "locked");
  });

  it("list_teams says which teams ask for a passphrase", async () => {
    const { handlers } = setup({ asks: ["7"] });
    const r = JSON.parse((await handlers.list_teams()).content[0].text);
    const byName = Object.fromEntries(r.teams.map((t) => [t.name, t]));
    assert.equal(byName["Room Design"].asksPassphrase, true);
    assert.equal(byName["Home Projects"].asksPassphrase, false);
    assert.equal("asksPassphrase" in byName.Inbox, false);
  });

  it("a task with the passphrase in it is refused — never kept or routed", async () => {
    const { handlers, tasks, routed } = setup();
    const r = body(
      await handlers.give_task({
        task: "Purple otter. Design the guest bedroom",
        from: "ha-bridge",
      }),
    );
    assert.equal(r.status, "invalid");
    assert.match(r.message, /separately as 'passphrase'/);
    assert.doesNotMatch(JSON.stringify(r), /otter/i);
    assert.equal(tasks.list().length, 0);
    assert.equal(routed.length, 0);
    // Words that only contain it don't count.
    assert.equal(tasks.mentionsPassphrase("purple otters everywhere"), false);
  });
});

describe("confirm_task", () => {
  const give = async (handlers) =>
    body(await handlers.give_task({ task: "Design it", team: "7" })).taskId;

  it("the right passphrase starts it; the answer comes back", async () => {
    const { handlers, calls } = setup();
    const id = await give(handlers);
    const r = body(
      await handlers.confirm_task({ taskId: id, passphrase: "purple otter" }),
    );
    assert.equal(r.status, "done");
    assert.match(r.message, /Room Design finished/);
    assert.equal(calls.length, 1);
  });

  it("a bot that didn't run (paused) leaves it needing the user", async () => {
    // Notes from an earlier run are dropped when the task starts.
    const notes = [["stale"], ["Designer didn't run: this bot is paused."]];
    const { handlers, tasks } = setup({
      takeTaskNotes: (leadId) => {
        assert.equal(leadId, "lead_7");
        return notes.shift() || [];
      },
    });
    const id = await give(handlers);
    const r = body(
      await handlers.confirm_task({ taskId: id, passphrase: "purple otter" }),
    );
    assert.equal(r.status, "done");
    assert.equal(r.needsUser, "Designer didn't run: this bot is paused.");
    assert.match(r.message, /needs the user in Dash: Designer didn't run/);
    assert.doesNotMatch(r.message, /stale/);
    assert.equal(tasks.get(id).needsYou, r.needsUser);
  });

  it("a wrong one says how many tries are left, and never repeats it", async () => {
    const { handlers, calls } = setup();
    const id = await give(handlers);
    const r = await handlers.confirm_task({
      taskId: id,
      passphrase: "blue whale",
    });
    assert.match(body(r).message, /isn't right\. 4 tries left/);
    assert.doesNotMatch(r.content[0].text, /whale|otter/);
    assert.equal(body(r).status, "waiting");
    assert.equal(calls.length, 0);
  });

  it("5 wrong lock tasks — the right one too, and give_task", async () => {
    const { handlers, calls } = setup();
    const id = await give(handlers);
    let r;
    for (let i = 0; i < 5; i++) {
      r = body(await handlers.confirm_task({ taskId: id, passphrase: "no" }));
    }
    assert.match(r.message, /locked until/);
    r = body(
      await handlers.confirm_task({ taskId: id, passphrase: "purple otter" }),
    );
    assert.match(r.message, /5 wrong passphrases: tasks are locked/);
    r = body(await handlers.give_task({ task: "y", team: "7" }));
    assert.equal(r.status, "locked");
    assert.equal(calls.length, 0);
  });

  it("a team that asks for a passphrase, with none set: says where to set it, makes no task", async () => {
    const { handlers, tasks, calls } = setup({ passphrase: null });
    const r = body(await handlers.give_task({ task: "Design it", team: "7" }));
    assert.equal(r.status, "blocked");
    assert.match(r.message, /asks for a passphrase first, and none is set/);
    assert.match(r.message, /Settings › MCP Server/);
    assert.equal(tasks.list().length, 0);
    assert.equal(calls.length, 0);
  });

  it("removed after the task was given: confirm says where to set it", async () => {
    const state = { phrase: "purple otter" };
    const { handlers } = setup({
      get passphrase() {
        return state.phrase;
      },
    });
    const id = await give(handlers);
    state.phrase = null;
    const r = body(
      await handlers.confirm_task({ taskId: id, passphrase: "x" }),
    );
    assert.match(r.message, /Settings › MCP Server › Task passphrase/);
  });

  it("an expired task can't start", async () => {
    const { handlers, advance, calls } = setup();
    const id = await give(handlers);
    advance(10 * 60 * 1000);
    const r = body(
      await handlers.confirm_task({ taskId: id, passphrase: "purple otter" }),
    );
    assert.equal(r.status, "expired");
    assert.equal(calls.length, 0);
  });

  it("a long task is still running when the wait is up; status follows it", async () => {
    let finish;
    const { handlers } = setup({
      taskWaitMs: 10,
      askLead: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    const id = await give(handlers);
    const r = body(
      await handlers.confirm_task({ taskId: id, passphrase: "purple otter" }),
    );
    assert.equal(r.status, "running");
    assert.match(r.message, /get_task_status/);
    finish({ status: "completed", output: "All done." });
    await new Promise((res) => setImmediate(res));
    const s = body(await handlers.get_task_status({ taskId: id }));
    assert.equal(s.status, "done");
    assert.equal(s.summary, "All done.");
  });

  it("a busy lead or a failed run fails the task with why", async () => {
    for (const [result, re] of [
      [{ skipped: true }, /busy/],
      [{ status: "failed", error: "credit balance is too low" }, /credit/],
    ]) {
      const { handlers } = setup({ askLead: async () => result });
      const id = await give(handlers);
      const r = body(
        await handlers.confirm_task({ taskId: id, passphrase: "purple otter" }),
      );
      assert.equal(r.status, "failed");
      assert.match(r.message, re);
    }
  });

  it("a run stopped in Dash, cut off by Dash closing, or blocked isn't done", async () => {
    for (const [result, re] of [
      [{ status: "stopped", output: "Half a" }, /stopped in Dash/],
      [{ status: "interrupted", output: "Half a" }, /Dash closed/],
      [
        { skipped: true, reason: "all bots are paused" },
        /didn't start: all bots are paused/,
      ],
    ]) {
      const { handlers } = setup({ askLead: async () => result });
      const id = await give(handlers);
      const r = body(
        await handlers.confirm_task({ taskId: id, passphrase: "purple otter" }),
      );
      assert.equal(r.status, "failed");
      assert.match(r.message, re);
    }
  });

  it("all bots paused or another profile: refused before the passphrase", async () => {
    for (const [avail, re] of [
      [{ allPaused: true }, /All bots are paused/],
      [{ otherProfile: true }, /isn't in the profile/],
    ]) {
      const { handlers, tasks } = setup({ leadAvailability: () => avail });
      const r = body(await handlers.give_task({ task: "x", team: "7" }));
      assert.equal(r.status, "blocked");
      assert.match(r.message, re);
      assert.equal(tasks.list().length, 0);
    }
  });

  it("a team turned off after the task was given doesn't start", async () => {
    const { handlers, calls, takes } = setup();
    const id = await give(handlers);
    takes.delete("7");
    const r = body(
      await handlers.confirm_task({ taskId: id, passphrase: "purple otter" }),
    );
    assert.equal(r.status, "failed");
    assert.match(r.message, /doesn't take tasks via MCP/);
    assert.equal(calls.length, 0);
  });

  it("an unknown taskId is an error", async () => {
    const { handlers } = setup();
    assert.equal(
      (await handlers.confirm_task({ taskId: "nope", passphrase: "x" }))
        .isError,
      true,
    );
  });
});

describe("list_tasks and list_teams", () => {
  it("lists recent tasks, newest first", async () => {
    const { handlers } = setup();
    await handlers.give_task({ task: "first", team: "7" });
    await handlers.give_task({ task: "second", team: "8" });
    const r = body(await handlers.list_tasks({}));
    assert.deepEqual(
      r.tasks.map((t) => [t.task, t.team]),
      [
        ["second", "Home Projects"],
        ["first", "Room Design"],
      ],
    );
    assert.ok(!("leadId" in r.tasks[0]));
  });

  it("list_teams says which teams take tasks", async () => {
    const { handlers } = setup();
    const r = body(await handlers.list_teams({}));
    assert.deepEqual(
      r.teams.map((t) => [t.name, t.takesTasks]),
      [
        ["Room Design", true],
        ["Home Projects", true],
        ["Inbox", false],
      ],
    );
  });
});

describe("the real MCP adapter (DASH-28)", () => {
  it("hands the task tools the job functions", () => {
    const src = fs.readFileSync(require.resolve("./teamTools"), "utf8");
    for (const name of ["startTaskJob", "waitForJob", "getJob", "abandonJob"]) {
      assert.match(
        src,
        new RegExp(
          name + ": \\([^)]*\\) =>\\s*botController\\." + name + "\\(",
        ),
        name,
      );
    }
  });
});

describe("one job at a time: a task waits its turn (DASH-81)", () => {
  // The team's job before it ends when the test says.
  function queuedSetup(over = {}) {
    let letGo;
    const turn = new Promise((r) => {
      letGo = r;
    });
    const jobs = {};
    const s = setup({
      asks: [],
      startTaskJob: (task) => {
        jobs.job_q = { id: "job_q", status: "queued" };
        return "job_q";
      },
      jobQueue: (id) =>
        jobs[id] && jobs[id].status === "queued"
          ? {
              position: 1,
              waitingFor: {
                id: "job_a",
                title: "Spool holder",
                status: "running",
              },
            }
          : null,
      waitForJobStart: () => turn,
      getJob: (id) => jobs[id] || null,
      waitForJob: async () => ({ status: "done", steps: [] }),
      taskWaitMs: 30,
      ...over,
    });
    return {
      ...s,
      jobs,
      letGo: (started = true) => {
        if (jobs.job_q) jobs.job_q.status = started ? "running" : "stopped";
        letGo(started);
      },
    };
  }

  it("given while the team is busy: queued with its place, and the lead isn't asked yet", async () => {
    const { handlers, calls, letGo } = queuedSetup();
    const r = body(
      await handlers.give_task({
        task: "Print a cable clip",
        team: "room design",
      }),
    );
    assert.equal(r.status, "queued");
    assert.equal(r.position, 1);
    assert.equal(r.waitingFor, "Spool holder");
    assert.match(r.message, /doing another job first.*\(next\)/);
    assert.equal(calls.length, 0);
    const s = body(await handlers.get_task_status({ taskId: r.taskId }));
    assert.equal(s.status, "queued");
    assert.equal(s.position, 1);
    const l = body(await handlers.list_tasks({}));
    assert.equal(l.tasks[0].status, "queued");
    letGo();
  });

  it("runs when its turn comes, and ends done", async () => {
    const { handlers, calls, letGo, tasks } = queuedSetup();
    const r = body(
      await handlers.give_task({
        task: "Print a cable clip",
        team: "room design",
      }),
    );
    letGo(true);
    await new Promise((res) => setTimeout(res, 20));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].opts.jobId, "job_q");
    assert.equal(tasks.get(r.taskId).status, "done");
  });

  it("taken out of the queue: it fails, saying so, and the lead is never asked", async () => {
    const { handlers, calls, letGo, tasks } = queuedSetup();
    const r = body(
      await handlers.give_task({
        task: "Print a cable clip",
        team: "room design",
      }),
    );
    letGo(false);
    await new Promise((res) => setTimeout(res, 20));
    assert.equal(calls.length, 0);
    assert.equal(tasks.get(r.taskId).status, "failed");
    assert.match(tasks.get(r.taskId).error, /taken out of the team's queue/);
  });

  it("a full queue refuses the task, saying why", async () => {
    const { handlers, calls } = queuedSetup({ teamQueueFull: () => true });
    const r = body(
      await handlers.give_task({
        task: "Print a cable clip",
        team: "room design",
      }),
    );
    assert.equal(r.status, "blocked");
    assert.match(r.message, /20 tasks waiting/);
    assert.equal(calls.length, 0);
  });

  it("after a restart, a queued task waits on its job again and runs when it comes", async () => {
    const { handlers, calls, tasks, jobs, letGo } = queuedSetup();
    const r = body(
      await handlers.give_task({
        task: "Print a cable clip",
        team: "room design",
      }),
    );
    assert.equal(tasks.get(r.taskId).status, "queued");
    // The same tasks, read by the handlers of a Dash that just started.
    assert.equal(handlers.resumeQueued(), 1);
    letGo(true);
    await new Promise((res) => setTimeout(res, 20));
    // Its job ran once per waiter; the lead was asked for this task.
    assert.ok(calls.length >= 1);
    assert.equal(calls[0].opts.jobId, "job_q");
    assert.ok(jobs.job_q);
  });

  it("after a restart, a queued task whose job is gone fails, saying so", async () => {
    const { handlers, tasks, jobs, letGo } = queuedSetup();
    const r = body(
      await handlers.give_task({
        task: "Print a cable clip",
        team: "room design",
      }),
    );
    delete jobs.job_q;
    assert.equal(handlers.resumeQueued(), 0);
    assert.equal(tasks.get(r.taskId).status, "failed");
    letGo(false);
  });
});
