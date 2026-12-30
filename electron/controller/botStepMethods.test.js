/**
 * botStepMethods.test.js — a bot's setup, teardown and always (DASH-221)
 * as the controller runs them: its own providers only, its job's item and
 * folder, its step's log, a self-test's skips, and once per job try.
 */
"use strict";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { __setLoginLookupForTest } = require("../bots/runEnv");
const {
  setupThenRun,
  teardownAfter,
  alwaysAtEnd,
  jobScope,
} = require("./botStepMethods");

before(() => __setLoginLookupForTest(() => process.env.PATH || ""));
after(() => __setLoginLookupForTest(null));

const node = JSON.stringify(process.execPath);

function fakeCtl({ bot, job = {}, answers = {} }) {
  const calls = [];
  const logs = [];
  const skipped = [];
  const state = { id: "job1", try: 1, steps: [], ...job };
  const ctl = {
    _store: { get: (id) => (id === bot.id ? bot : null) },
    resolvedBot: (id) => (id === bot.id ? bot : null),
    _resolveTools: async () => ({ gitToken: null }),
    _runContext: () => ({
      item: state.item || null,
      workspace: state.workspace || null,
    }),
    _jobs: {
      get: () => state,
      noteSkipped: (_id, n) => skipped.push(n),
      setItem: (_id, item) => (state.item = { ...(state.item || {}), ...item }),
      setWorkspace: (_id, ws) => (state.workspace = ws),
      contextOf: () => ({
        item: state.item || null,
        workspace: state.workspace || null,
      }),
    },
    _callTool: async (provider, tool, args) => {
      calls.push({ provider, tool, args });
      const a = answers[tool];
      return typeof a === "function" ? a(args) : a || { text: "{}" };
    },
    _stepCheckLog: (_where, c) => ({
      start: () => logs.push({ type: "start", name: c.name }),
      output: () => {},
      end: (r) => logs.push({ type: "end", name: c.name, ...r }),
    }),
  };
  return { ctl, calls, logs, skipped, state };
}

const ticketAnswers = {
  searchJiraIssuesUsingJql: {
    text: JSON.stringify({
      issues: [
        {
          key: "DASH-234",
          fields: { summary: "formatBytes(1024) shows 1024 B" },
        },
      ],
    }),
  },
};

describe("setup before the AI", () => {
  it("runs its steps, names the job's item, and tells the AI what it found", async () => {
    const bot = {
      id: "triage",
      name: "Triage",
      mcpServers: ["Atlassian"],
      setup: [
        {
          name: "found",
          tool: "Atlassian › searchJiraIssuesUsingJql",
          args: { jql: "project = DASH" },
          ifEmpty: "end",
          sets: {
            item: {
              id: "{setup.found.issues.0.key}",
              title: "{setup.found.issues.0.fields.summary}",
            },
          },
        },
        {
          name: "start",
          tool: "Atlassian › transitionJiraIssue",
          args: { issueIdOrKey: "{item.id}", transitionName: "In Progress" },
        },
      ],
    };
    const { ctl, calls, logs, state } = fakeCtl({
      bot,
      answers: ticketAnswers,
    });
    let ranWith = null;
    const out = await setupThenRun(ctl, {
      botId: "triage",
      jobId: "job1",
      where: { jobId: "job1", stepId: "s1" },
      runOpts: { prompt: "Plan the ticket" },
      selfTest: false,
      run: async (o) => {
        ranWith = o;
        return { status: "completed", output: "planned" };
      },
    });
    assert.equal(out.output, "planned");
    assert.equal(state.item.id, "DASH-234");
    assert.equal(calls[1].args.issueIdOrKey, "DASH-234");
    assert.match(
      ranWith.prompt,
      /^Plan the ticket\n\n## What your setup found/,
    );
    assert.match(ranWith.prompt, /"key": "DASH-234"/);
    assert.deepEqual(
      logs.map((l) => l.type),
      ["start", "end", "start", "end"],
    );
    assert.match(
      logs[0].name,
      /^Setup › found: Atlassian › searchJiraIssuesUsingJql$/,
    );
  });

  it("ends the job quietly with nothing to do, and the AI never runs", async () => {
    const bot = {
      id: "triage",
      name: "Triage",
      mcpServers: ["Atlassian"],
      setup: [
        {
          name: "found",
          tool: "Atlassian › searchJiraIssuesUsingJql",
          ifEmpty: "end",
        },
      ],
    };
    const { ctl } = fakeCtl({
      bot,
      answers: { searchJiraIssuesUsingJql: { text: '{"issues":[]}' } },
    });
    let ran = false;
    const out = await setupThenRun(ctl, {
      botId: "triage",
      jobId: "job1",
      runOpts: { prompt: "" },
      run: async () => {
        ran = true;
      },
    });
    assert.equal(ran, false);
    assert.equal(out.setupEnded, true);
    assert.equal(out.status, "completed");
    assert.match(out.nothing, /Nothing to do: found found nothing/);
  });

  it("fails the run, naming the step and its error, when a command fails", async () => {
    const bot = {
      id: "coder",
      name: "Coder",
      setup: [
        {
          name: "install",
          run: `${node} -e "process.stderr.write('lockfile is missing'); process.exit(3)"`,
        },
      ],
    };
    const { ctl } = fakeCtl({ bot });
    let ran = false;
    const out = await setupThenRun(ctl, {
      botId: "coder",
      jobId: "job1",
      runOpts: { prompt: "" },
      run: async () => {
        ran = true;
      },
    });
    assert.equal(ran, false);
    assert.equal(out.status, "failed");
    assert.match(
      out.error,
      /Setup › install: .* failed \(exit 3\):\nlockfile is missing/,
    );
  });

  it("says a missing command is the computer's problem (exit 127)", async () => {
    const bot = {
      id: "coder",
      name: "Coder",
      setup: [{ name: "install", run: "no-such-tool-dash221 install" }],
    };
    const { ctl } = fakeCtl({ bot });
    const out = await setupThenRun(ctl, {
      botId: "coder",
      jobId: "job1",
      runOpts: { prompt: "" },
      run: async () => ({}),
    });
    assert.equal(out.status, "failed");
    assert.equal(out.environment, true);
    assert.match(out.error, /isn't installed or isn't on the PATH/);
  });

  it("is held to what its connection allows, not to its AI's tools", async () => {
    const { checkToolCall } = require("../bots/toolSources");
    const bot = {
      id: "reviewer",
      name: "Reviewer",
      mcpServers: ["GitHub"],
      toolSelections: { GitHub: [] },
      setup: [{ name: "merge", tool: "GitHub › merge_pull_request" }],
    };
    const { ctl } = fakeCtl({ bot });
    // The controller's rule: a step's own limits, else the bot's AI's.
    ctl._callTool = async (provider, tool, _args, opts) => {
      const ok = checkToolCall(
        opts.stepLimits || { GitHub: [] },
        provider,
        tool,
      );
      return ok.ok ? { text: "{}" } : { text: ok.message, isError: true };
    };
    const go = () =>
      setupThenRun(ctl, {
        botId: "reviewer",
        jobId: "job1",
        runOpts: { prompt: "" },
        run: async () => ({ status: "completed" }),
      });
    ctl._providerToolLimits = () => ({ GitHub: null });
    assert.equal((await go()).status, "completed");
    // Turned off on the connection itself: off for its steps too.
    ctl._providerToolLimits = () => ({ GitHub: ["list_pull_requests"] });
    assert.match((await go()).error, /not allowed/);
  });

  it("calls only the bot's own providers", async () => {
    const bot = {
      id: "triage",
      name: "Triage",
      mcpServers: ["Atlassian"],
      setup: [{ name: "x", tool: "Someone Else's GitHub › get_me" }],
    };
    const { ctl, calls } = fakeCtl({ bot });
    const out = await setupThenRun(ctl, {
      botId: "triage",
      jobId: "job1",
      runOpts: { prompt: "" },
      run: async () => ({}),
    });
    assert.equal(calls.length, 0);
    assert.equal(out.status, "failed");
    assert.match(out.error, /isn't one of Triage's connections/);
  });
});

describe("setup that makes the workspace (found testing in Dash)", () => {
  it("hands the run the workspace setup just named, not the job as it was before", async () => {
    const bot = {
      id: "planner",
      name: "Planner",
      setup: [
        {
          name: "tree",
          run: `${node} -e "1"`,
          sets: { workspace: { dir: "/w/DASH-234", branch: "fix/dash-234" } },
        },
      ],
    };
    const { ctl, state } = fakeCtl({ bot, job: { item: { id: "DASH-234" } } });
    let ranWith = null;
    await setupThenRun(ctl, {
      botId: "planner",
      jobId: "job1",
      runOpts: {
        prompt: "",
        teamContext: { item: { id: "DASH-234" }, workspace: null },
      },
      run: async (o) => {
        ranWith = o;
        return { status: "completed" };
      },
    });
    assert.equal(state.workspace.dir, "/w/DASH-234");
    assert.deepEqual(ranWith.teamContext.workspace, {
      dir: "/w/DASH-234",
      branch: "fix/dash-234",
    });
    assert.equal(ranWith.teamContext.item.id, "DASH-234");
  });
});

describe("a self-test", () => {
  it("skips outward tools and commands, says so, and still reads", async () => {
    const bot = {
      id: "coder",
      name: "Coder",
      mcpServers: ["GitHub", "Atlassian"],
      teardown: [
        { name: "push", run: "git push -u origin fix/x" },
        {
          name: "pr",
          tool: "GitHub › create_pull_request",
          args: { title: "x" },
        },
        {
          name: "read",
          tool: "Atlassian › getJiraIssue",
          args: { issueIdOrKey: "DASH-1" },
        },
      ],
    };
    const { ctl, calls, skipped, logs } = fakeCtl({ bot });
    const r = await teardownAfter(ctl, {
      botId: "coder",
      jobId: "job1",
      where: { jobId: "job1", stepId: "s1" },
      answer: "",
      selfTest: true,
    });
    assert.equal(r.ok, true);
    assert.deepEqual(
      calls.map((c) => c.tool),
      ["getJiraIssue"],
    );
    assert.equal(skipped.length, 2);
    const ends = logs.filter((l) => l.type === "end");
    assert.match(ends[0].reason, /^Skipped: Skipped in a test/);
    assert.match(ends[1].reason, /^Skipped: Skipped in a test/);
  });
});

describe("teardown after the work passed", () => {
  it("uses the bot's handoff and what its setup found", async () => {
    const bot = {
      id: "coder",
      name: "Coder",
      mcpServers: ["GitHub", "Atlassian"],
      setup: [{ name: "found", tool: "Atlassian › searchJiraIssuesUsingJql" }],
      teardown: [
        {
          name: "pr",
          tool: "GitHub › create_pull_request",
          args: {
            title: "{setup.found.issues.0.key}: fix",
            body: "{answer.prBody}",
          },
        },
      ],
    };
    const { ctl, calls } = fakeCtl({ bot, answers: ticketAnswers });
    await setupThenRun(ctl, {
      botId: "coder",
      jobId: "job1",
      runOpts: { prompt: "" },
      run: async () => ({ status: "completed" }),
    });
    const r = await teardownAfter(ctl, {
      botId: "coder",
      jobId: "job1",
      answer: 'Done.\n```json\n{"prBody":"Fixes the 1024 edge"}\n```',
      selfTest: false,
    });
    assert.equal(r.ok, true);
    const pr = calls.find((c) => c.tool === "create_pull_request");
    assert.deepEqual(pr.args, {
      title: "DASH-234: fix",
      body: "Fixes the 1024 edge",
    });
  });

  it("fails with the step's name and the provider's error", async () => {
    const bot = {
      id: "coder",
      name: "Coder",
      mcpServers: ["GitHub"],
      teardown: [{ name: "merge", tool: "GitHub › merge_pull_request" }],
    };
    const { ctl } = fakeCtl({
      bot,
      answers: {
        merge_pull_request: {
          text: "Pull Request is not mergeable",
          isError: true,
        },
      },
    });
    const r = await teardownAfter(ctl, {
      botId: "coder",
      jobId: "job1",
      answer: "",
    });
    assert.equal(r.ok, false);
    assert.match(
      r.error,
      /^Teardown › merge: GitHub › merge_pull_request failed: Pull Request is not mergeable/,
    );
  });
});

describe("always, once a job ended", () => {
  it("runs each bot's always once per try, told how the job ended", async () => {
    const bot = {
      id: "coder",
      name: "Coder",
      mcpServers: ["Atlassian"],
      always: [
        {
          name: "comment",
          tool: "Atlassian › addOrEditJiraIssueComment",
          args: { issueIdOrKey: "DASH-234", commentBody: "{job.summary}" },
        },
      ],
    };
    const { ctl, calls } = fakeCtl({ bot });
    const job = {
      id: "job1",
      try: 1,
      status: "failed",
      steps: [
        {
          id: "s1",
          botId: "coder",
          botName: "Coder",
          status: "failed",
          failed: "Teardown › merge: not mergeable",
        },
      ],
    };
    assert.equal(
      alwaysAtEnd(ctl, { ...job, status: "running" }),
      null,
      "not while it runs",
    );
    await alwaysAtEnd(ctl, job);
    assert.equal(alwaysAtEnd(ctl, job), null, "once per try");
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0].args.commentBody,
      "Coder failed: Teardown › merge: not mergeable",
    );
    await alwaysAtEnd(ctl, { ...job, try: 2 });
    assert.equal(calls.length, 2, "again for the next try");
  });

  it("says what teardown did, with its links (DASH-245)", async () => {
    const bot = {
      id: "triage",
      name: "Triage",
      mcpServers: ["Atlassian"],
      always: [
        {
          name: "comment",
          tool: "Atlassian › addOrEditJiraIssueComment",
          args: {
            issueIdOrKey: "DASH-234",
            commentBody: "{job.summary} PR: {job.teardown.pr.html_url}",
          },
        },
      ],
    };
    const { ctl, calls } = fakeCtl({ bot });
    ctl._stepValues = new Map([
      [
        "job2:1:coder",
        {
          teardown: {
            push: { output: "" },
            pr: { number: 5, html_url: "https://github.com/o/r/pull/5" },
          },
        },
      ],
    ]);
    const job = {
      id: "job2",
      try: 1,
      status: "done",
      steps: [
        { id: "s1", botId: "triage", botName: "Triage", status: "done" },
        {
          id: "s2",
          botId: "coder",
          botName: "Coder",
          status: "done",
          summary: "Fixed it. Committed, not pushed.",
        },
      ],
    };
    await alwaysAtEnd(ctl, job);
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0].args.commentBody,
      "Fixed it. Committed, not pushed.\n\nThen its teardown ran: push, pr. https://github.com/o/r/pull/5 PR: https://github.com/o/r/pull/5",
    );
  });

  it("jobScope: no teardown, no change; links found in nested results", () => {
    const job = {
      id: "j",
      status: "done",
      steps: [{ botId: "b", status: "done", summary: "Done." }],
    };
    const plain = jobScope(job);
    assert.equal(plain.summary, "Done.");
    assert.equal(plain.links, "");
    assert.deepEqual(plain.teardown, {});
    const nested = jobScope(job, [
      {
        botName: "B",
        values: {
          pr: {
            data: {
              webUrl: "https://example.test/mr/1",
              url: "https://api.x/1",
            },
          },
        },
      },
    ]);
    assert.equal(nested.links, "https://example.test/mr/1");
    const withChecks = jobScope({
      ...job,
      steps: [
        {
          botName: "PR Bot",
          status: "done",
          summary: "Opened.",
          checks: [{ checkId: "ci", name: "CI passes", pass: true }],
        },
      ],
    });
    assert.equal(withChecks.checks, "PR Bot: ✓ CI passes");
    assert.match(nested.summary, /^Done\.\n\nThen its teardown ran: pr\./);
  });

  it("jobScope: a PR's own link, not its user's or repo's (DASH-249)", () => {
    const job = { id: "j", status: "done", steps: [] };
    const s = jobScope(job, [
      {
        botName: "Coder",
        values: {
          push: { stdout: "" },
          pr: {
            html_url: "https://github.com/o/r/pull/8",
            user: { html_url: "https://github.com/o" },
            head: { repo: { html_url: "https://github.com/o/r" } },
          },
        },
      },
    ]);
    assert.equal(s.links, "https://github.com/o/r/pull/8");
    assert.equal(
      s.summary,
      "Then its teardown ran: push, pr. https://github.com/o/r/pull/8",
    );
  });
});

describe("a check in setup (CHK-009)", () => {
  const { setupPictures, setupPicturesOf } = require("./botStepMethods");
  const { methods } = require("./pictureMethods");
  const flowController = require("./flowController");
  const goalController = require("./goalController");
  const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
  const bot = {
    id: "tester",
    name: "Tester",
    mcpServers: [],
    setup: [
      { name: "shots", check: { kind: "command", command: "npm run shots" } },
    ],
  };
  const go = async (t, result) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-setup-"));
    fs.writeFileSync(path.join(dir, "after.png"), PNG);
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    let asked = null;
    t.mock.method(flowController, "recheck", async (o) => {
      asked = o;
      return [result];
    });
    t.mock.method(goalController, "store", () => ({ getGoal: () => null }));
    const f = fakeCtl({
      bot,
      job: {
        steps: [
          {
            botId: "designer",
            botName: "Designer",
            handoff: { screen: { name: "Permissions" } },
            ledger: {
              read: "ok",
              handoff: { screen: { name: "Permissions" } },
            },
          },
          {
            botId: "coder",
            botName: "Coder",
            handoff: { branch: "fix/1" },
            ledger: { read: "ok", handoff: { branch: "fix/1", files: ["a"] } },
          },
          { botId: "tester", status: "running" },
        ],
      },
    });
    f.ctl._jobs.workspaceOf = () => ({ dir });
    let prompt = null;
    const out = await setupThenRun(f.ctl, {
      botId: "tester",
      jobId: "job1",
      where: null,
      runOpts: { prompt: "Compare" },
      selfTest: false,
      run: async (o) => {
        prompt = o.prompt;
        return { status: "completed", output: "same" };
      },
    });
    return { ...f, out, prompt, asked };
  };

  it("keeps the pictures it took, and shows them to its bot while it works", async (t) => {
    const { ctl, state, out, asked } = await go(t, {
      pass: true,
      reason: "Opened it",
      pictures: [{ label: "After", path: "after.png" }],
    });
    assert.equal(out.output, "same");
    // It's told what was handed on, and what the whole job said.
    const { handedOn } = asked.jobContext;
    assert.equal(handedOn.from, "Coder");
    assert.deepEqual(handedOn.handoff.files, ["a"]);
    assert.equal(
      handedOn.job.entries.find((e) => e.handoff.screen).botName,
      "Designer",
    );
    assert.equal(setupPictures(ctl, "job1", "tester")[0].label, "After");
    ctl._jobs.jobForGoal = () => "job1";
    assert.equal(setupPicturesOf(ctl)(null, "g1", "tester").length, 1);
    assert.deepEqual(setupPictures(ctl, "job1", "coder"), []);
    const seen = methods._picturesOfJob.call(ctl, "job1", null, "tester");
    assert.equal(seen[0].by, "Tester");
    assert.equal(seen[0].read().data, PNG.toString("base64"));
    assert.deepEqual(methods._picturesOfJob.call(ctl, "job1"), []);
    // Kept with its work by now: not shown twice.
    state.steps[2].goalId = "g1";
    assert.deepEqual(
      methods._picturesOfJob.call(ctl, "job1", null, "tester"),
      [],
    );
  });

  it("a reused step's pictures are still the job's", (t) => {
    const goals = {
      g1: {
        id: "g1",
        tasks: [
          {
            history: [
              {
                stepId: "step_work",
                botName: "Designer",
                pictures: [{ file: "a.png", label: "Drawing" }],
              },
            ],
          },
        ],
      },
    };
    t.mock.method(goalController, "store", () => ({
      getGoal: (id) => goals[id] || null,
    }));
    const { ctl } = fakeCtl({
      bot,
      job: { steps: [{ botId: "designer", reused: { goalId: "g1" } }] },
    });
    const [p] = methods._picturesOfJob.call(ctl, "job1");
    assert.equal(p.label, "Drawing");
    assert.equal(p.goalId, "g1");
  });

  it("runs in its bot's folder when the job has no workspace", async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-setup-"));
    fs.writeFileSync(path.join(dir, "after.png"), PNG);
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const say = JSON.stringify({
      reason: "Opened it",
      pictures: [{ label: "After", path: "after.png" }],
    });
    fs.writeFileSync(
      path.join(dir, "shots.js"),
      `console.log(${JSON.stringify(say)})`,
    );
    const { ctl } = fakeCtl({
      bot: {
        ...bot,
        projects: [dir],
        setup: [
          {
            name: "shots",
            check: { kind: "command", command: `${node} shots.js` },
          },
        ],
      },
    });
    const out = await setupThenRun(ctl, {
      botId: "tester",
      jobId: "job1",
      where: null,
      runOpts: { prompt: "Compare" },
      selfTest: false,
      run: async () => ({ status: "completed", output: "same" }),
    });
    assert.equal(out.error, undefined);
    assert.equal(out.output, "same");
    assert.equal(setupPictures(ctl, "job1", "tester")[0].path, "after.png");
  });

  it("stops the bot before its AI when it fails", async (t) => {
    const { out, prompt } = await go(t, { pass: false, reason: "No branch" });
    assert.equal(out.status, "failed");
    assert.match(out.error, /No branch/);
    assert.equal(prompt, null);
  });
});

describe("a step whose connection drops (AC41)", () => {
  const bot = {
    id: "b1",
    name: "Tickets",
    mcpServers: ["Jira"],
    jobs: undefined,
    setup: [
      { name: "find", tool: "Jira › get_issue", args: { key: "{item.id}" } },
      {
        name: "say",
        tool: "Jira › get_note",
        args: { a: "{before.answer}", b: "{before.pr}" },
      },
    ],
  };
  it("tries again, says so on its log, and reads what came before", async () => {
    let n = 0;
    const said = [];
    const { ctl, calls, logs } = fakeCtl({
      bot,
      job: {
        item: { id: "D-1" },
        steps: [
          {
            id: "s0",
            botId: "b0",
            botName: "Coder",
            status: "done",
            summary: "Fixed the button",
            handoff: { pr: 7 },
          },
          { id: "s1", botId: "b1", status: "running" },
        ],
      },
      answers: {
        get_issue: () =>
          n++ ? { text: '{"ok":1}' } : { text: "fetch failed", isError: true },
      },
    });
    ctl._retrySleep = async () => {};
    const log = ctl._stepCheckLog;
    ctl._stepCheckLog = (w, c) => ({
      ...log(w, c),
      output: (t) => said.push(t),
    });
    await setupThenRun(ctl, {
      botId: "b1",
      jobId: "job1",
      where: { jobId: "job1", stepId: "s1" },
      runOpts: {},
      run: async () => ({ status: "completed" }),
    });
    assert.equal(calls.filter((c) => c.tool === "get_issue").length, 2);
    assert.equal(said[0], "Connection dropped, trying again (2 of 3)\n");
    assert.deepEqual(calls.at(-1).args, { a: "Fixed the button", b: 7 });
    assert.ok(logs.filter((l) => l.type === "end").every((l) => l.pass));
  });
});

describe("setupForReuse (Run again goes on where it failed)", () => {
  const { setupForReuse } = require("./botStepMethods");
  const push = { name: "push", run: "git push" };

  it("only a setup this try needs: it names the folder or item, or closing steps read it", () => {
    assert.equal(setupForReuse({}), false);
    assert.equal(setupForReuse({ setup: [push] }), false);
    assert.equal(
      setupForReuse({ setup: [{ ...push, sets: { item: { id: "x" } } }] }),
      true,
    );
    const teardown = [{ name: "tell", run: "echo {setup.push}" }];
    assert.equal(setupForReuse({ setup: [push], teardown }), true);
    assert.equal(
      setupForReuse({ setup: [push], teardown: [{ name: "x", run: "ls" }] }),
      false,
    );
  });
});
