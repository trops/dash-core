/**
 * botSteps.test.js — a bot's setup, teardown and always (DASH-221): fixed
 * steps, each one tool call, command or check, run in order.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  cleanSteps,
  stepsError,
  botStepsError,
  fillValues,
  whenTrue,
  isEmptyResult,
  runSteps,
  setupPromptSection,
  toolOf,
  shellQuote,
} = require("./botSteps");
const { execFileSync } = require("child_process");

/** Deps that record every call; tools answer from `answers`. */
function fakeDeps(over = {}) {
  const calls = [];
  const lines = [];
  const contexts = [];
  return {
    calls,
    lines,
    contexts,
    deps: {
      which: "setup",
      scope: {},
      callTool: async (provider, tool, args) => {
        calls.push({ provider, tool, args });
        const a = (over.answers || {})[tool];
        return typeof a === "function" ? a(args) : a || { text: "{}" };
      },
      runCommand: async (command, opts) => {
        calls.push({ command, ...opts });
        const r = (over.commands || {})[command];
        return r || { code: 0, stdout: "" };
      },
      runCheck: over.runCheck,
      setContext: (c) => contexts.push(c),
      log: (e) => lines.push(e),
      ...over.deps,
    },
  };
}

describe("checking a bot's steps when it's saved", () => {
  it("takes a good list", () => {
    assert.equal(
      stepsError(
        [
          {
            name: "ticket",
            tool: "Jira › searchJiraIssuesUsingJql",
            args: { jql: "x" },
            ifEmpty: "end",
          },
          { name: "install", run: "npm ci", in: "{workspace.dir}" },
        ],
        "setup",
      ),
      null,
    );
  });

  it("refuses a step with no name, two kinds, a chained command, or a bad tool", () => {
    assert.match(stepsError([{ run: "npm ci" }], "setup"), /needs a name/);
    assert.match(
      stepsError([{ name: "a", run: "x", tool: "P › t" }], "setup"),
      /exactly one of tool, run or check/,
    );
    assert.match(
      stepsError([{ name: "a", run: "npm ci && npm test" }], "setup"),
      /more than one command/,
    );
    assert.match(
      stepsError([{ name: "a", tool: "just_a_tool" }], "setup"),
      /connection/,
    );
    assert.match(
      stepsError(
        [
          { name: "a", run: "x" },
          { name: "a", run: "y" },
        ],
        "teardown",
      ),
      /two steps named "a"/,
    );
  });

  it("lets setup and teardown run a check, and only setup end the job quietly", () => {
    assert.match(
      stepsError(
        [{ name: "ci", check: { kind: "command", command: "x" } }],
        "always",
      ),
      /only setup and teardown/,
    );
    assert.equal(
      stepsError(
        [{ name: "ci", check: { kind: "command", command: "x" } }],
        "setup",
      ),
      null,
    );
    assert.equal(
      stepsError(
        [{ name: "ci", check: { kind: "command", command: "x" } }],
        "teardown",
      ),
      null,
    );
    assert.match(
      stepsError([{ name: "a", run: "x", ifEmpty: "end" }], "teardown"),
      /only setup/,
    );
  });

  it("checks all three lists of a bot", () => {
    assert.equal(botStepsError({}), null);
    assert.match(
      botStepsError({ always: [{ name: "1bad", run: "x" }] }),
      /Always step 1/,
    );
  });

  it("reads a provider and its tool", () => {
    assert.deepEqual(toolOf("GitHub Dash Code Factory › create_pull_request"), {
      provider: "GitHub Dash Code Factory",
      tool: "create_pull_request",
    });
    assert.deepEqual(toolOf("Atlassian MCP > getJiraIssue"), {
      provider: "Atlassian MCP",
      tool: "getJiraIssue",
    });
  });
});

describe("filling in values", () => {
  const scope = {
    setup: {
      found: {
        issues: [
          {
            key: "DASH-234",
            fields: { summary: "formatBytes(1024) shows 1024 B" },
          },
        ],
      },
    },
    item: { id: "DASH-234", title: "Fix formatBytes at 1024!" },
    answer: { pr: 12 },
  };

  it("fills paths into lists and objects, keeping a lone value's type", () => {
    const r = fillValues(
      {
        key: "{setup.found.issues.0.key}",
        n: "{answer.pr}",
        t: "PR #{answer.pr} for {item.id}",
      },
      scope,
    );
    assert.deepEqual(r.value, {
      key: "DASH-234",
      n: 12,
      t: "PR #12 for DASH-234",
    });
    assert.deepEqual(r.missing, []);
  });

  it("slugs a title for a branch name", () => {
    assert.equal(
      fillValues("fix/{item.id|lower}-{item.title|slug}", scope).value,
      "fix/dash-234-fix-formatbytes-at-1024",
    );
  });

  it("names a value that isn't there", () => {
    const r = fillValues("{setup.found.issues.3.key}", scope);
    assert.deepEqual(r.missing, ["{setup.found.issues.3.key}"]);
  });

  it("leaves team settings and other braces alone", () => {
    assert.equal(
      fillValues("{workRoot}/x ${HOME}", scope).value,
      "{workRoot}/x ${HOME}",
    );
  });

  it("reads a when", () => {
    assert.equal(whenTrue("true"), true);
    assert.equal(whenTrue("yes"), true);
    assert.equal(whenTrue("no"), false);
    assert.equal(whenTrue("false"), false);
    assert.equal(whenTrue(""), false);
    assert.equal(whenTrue("!no"), true);
    assert.equal(whenTrue("{setup.x}"), false);
  });

  it("knows an empty result", () => {
    assert.equal(isEmptyResult(null), true);
    assert.equal(isEmptyResult(""), true);
    assert.equal(isEmptyResult([]), true);
    assert.equal(isEmptyResult({ issues: [], total: 0 }), true);
    assert.equal(isEmptyResult('{"issues":[]}'), true);
    assert.equal(isEmptyResult({ issues: [{ key: "A-1" }] }), false);
    assert.equal(isEmptyResult({ total: 0 }), false);
    // Providers wrap their answers (Atlassian's MCP: { data: { issues } }).
    assert.equal(
      isEmptyResult({ data: { issues: [], isLast: true, nextPageToken: "x" } }),
      true,
    );
    assert.equal(
      isEmptyResult('{"data":{"issues":[{"key":"DASH-234"}]}}'),
      false,
    );
    assert.equal(isEmptyResult({ data: { isLast: true } }), false);
  });
});

describe("running steps", () => {
  it("passes each step's result to the next and to the prompt", async () => {
    const { deps, calls } = fakeDeps({
      answers: {
        searchJiraIssuesUsingJql: {
          text: JSON.stringify({ issues: [{ key: "DASH-234" }] }),
        },
        getJiraIssue: (args) => ({
          text: JSON.stringify({
            key: args.issueIdOrKey,
            fields: { summary: "Fix it" },
          }),
        }),
      },
    });
    const r = await runSteps(
      [
        {
          name: "found",
          tool: "Jira › searchJiraIssuesUsingJql",
          args: { jql: "project = DASH" },
        },
        {
          name: "ticket",
          tool: "Jira › getJiraIssue",
          args: { issueIdOrKey: "{setup.found.issues.0.key}" },
        },
      ],
      deps,
    );
    assert.equal(r.status, "ok");
    assert.equal(calls[1].args.issueIdOrKey, "DASH-234");
    assert.equal(r.values.ticket.fields.summary, "Fix it");
    assert.match(setupPromptSection(r.values), /"summary": "Fix it"/);
  });

  it("ends quietly when a step with ifEmpty end finds nothing, running nothing after", async () => {
    const { deps, calls } = fakeDeps({
      answers: {
        searchJiraIssuesUsingJql: { text: JSON.stringify({ issues: [] }) },
      },
    });
    const r = await runSteps(
      [
        {
          name: "found",
          tool: "Jira › searchJiraIssuesUsingJql",
          ifEmpty: "end",
        },
        { name: "start", tool: "Jira › transitionJiraIssue" },
      ],
      deps,
    );
    assert.equal(r.status, "end");
    assert.match(r.reason, /Nothing to do/);
    assert.equal(calls.length, 1);
  });

  it("skips a step whose when is off", async () => {
    const { deps, calls, lines } = fakeDeps();
    const r = await runSteps(
      [{ name: "merge", tool: "GitHub › merge_pull_request", when: "no" }],
      { ...deps, which: "teardown" },
    );
    assert.equal(r.status, "ok");
    assert.equal(calls.length, 0);
    assert.equal(lines[0].type, "skip");
  });

  it("reuses what already exists with ifExists reuse", async () => {
    const { deps } = fakeDeps({
      answers: {
        create_pull_request: {
          text: "Validation Failed: A pull request already exists for trops:fix/x.",
          isError: true,
        },
      },
    });
    const ok = await runSteps(
      [{ name: "pr", tool: "GitHub › create_pull_request", ifExists: "reuse" }],
      { ...deps, which: "teardown" },
    );
    assert.equal(ok.status, "ok");
    const failed = await runSteps(
      [{ name: "pr", tool: "GitHub › create_pull_request" }],
      { ...deps, which: "teardown" },
    );
    assert.equal(failed.status, "failed");
  });

  it("stops at a failed step, naming it and its error", async () => {
    const { deps, calls } = fakeDeps({
      commands: {
        "npm ci": { code: 1, stdout: "", stderr: "npm ERR! missing lockfile" },
      },
    });
    const r = await runSteps(
      [
        { name: "install", run: "npm ci" },
        { name: "after", run: "echo never" },
      ],
      deps,
    );
    assert.equal(r.status, "failed");
    assert.equal(r.step, "install");
    assert.match(
      r.reason,
      /Setup › install: `npm ci` failed \(exit 1\):\nnpm ERR! missing lockfile/,
    );
    assert.equal(calls.length, 1);
  });

  it("says a missing command is the computer's, not the work's (exit 127)", async () => {
    const { deps } = fakeDeps({
      commands: {
        "no-such-tool install": {
          code: 127,
          stdout: "",
          stderr: "command not found",
        },
      },
    });
    const r = await runSteps(
      [{ name: "install", run: "no-such-tool install" }],
      deps,
    );
    assert.equal(r.status, "failed");
    assert.equal(r.environment, true);
    assert.match(r.reason, /isn't installed/);
  });

  it("fails a step whose value isn't there, before calling anything", async () => {
    const { deps, calls } = fakeDeps();
    const r = await runSteps(
      [
        {
          name: "pr",
          tool: "GitHub › create_pull_request",
          args: { head: "{workspace.branch}" },
        },
      ],
      { ...deps, which: "teardown" },
    );
    assert.equal(r.status, "failed");
    assert.match(r.reason, /\{workspace\.branch\} has no value/);
    assert.equal(calls.length, 0);
  });

  it("names the job's item and folder from a step (sets)", async () => {
    const { deps, contexts, calls } = fakeDeps({
      answers: {
        getJiraIssue: {
          text: JSON.stringify({
            key: "DASH-234",
            fields: { summary: "Fix formatBytes" },
          }),
        },
      },
    });
    const r = await runSteps(
      [
        {
          name: "ticket",
          tool: "Jira › getJiraIssue",
          sets: {
            item: {
              id: "{setup.ticket.key}",
              title: "{setup.ticket.fields.summary}",
            },
          },
        },
        {
          name: "worktree",
          run: "git worktree add -B fix/{item.id|lower}-{item.title|slug} /w/{item.id} origin/main",
        },
      ],
      deps,
    );
    assert.equal(r.status, "ok");
    assert.deepEqual(contexts[0], {
      item: { id: "DASH-234", title: "Fix formatBytes" },
    });
    assert.equal(
      calls[1].command,
      "git worktree add -B fix/dash-234-fix-formatbytes /w/DASH-234 origin/main",
    );
  });

  it("stops teardown at a failed check", async () => {
    const { deps, calls } = fakeDeps({
      runCheck: async () => ({
        pass: false,
        reason: "CI failed: test (failure)",
      }),
    });
    const r = await runSteps(
      [
        { name: "ci", check: { kind: "pr-ci" } },
        { name: "merge", tool: "GitHub › merge_pull_request" },
      ],
      { ...deps, which: "teardown" },
    );
    assert.equal(r.status, "failed");
    assert.match(r.reason, /Teardown › ci: CI failed/);
    assert.equal(calls.length, 0);
  });

  it("shows a skipped (self-test) step as skipped, and goes on", async () => {
    const { deps, lines } = fakeDeps({
      answers: {
        create_pull_request: { text: "Skipped in a test: …", skipped: true },
      },
    });
    const r = await runSteps(
      [{ name: "pr", tool: "GitHub › create_pull_request" }],
      { ...deps, which: "teardown" },
    );
    assert.equal(r.status, "ok");
    const end = lines.find((l) => l.type === "end");
    assert.equal(end.skipped, true);
  });

  it("reads a command's last JSON line as its value", async () => {
    const { deps } = fakeDeps({
      commands: {
        "node head.js": { code: 0, stdout: 'working…\n{"sha":"abc"}\n' },
      },
    });
    const r = await runSteps([{ name: "head", run: "node head.js" }], deps);
    assert.deepEqual(r.values.head, { sha: "abc" });
  });
});

describe("a command's values (found testing in Dash)", () => {
  it("lets a value's filter through the one-command rule", () => {
    assert.equal(
      stepsError(
        [
          {
            name: "tree",
            run: "git worktree add -B fix/{item.id|lower}-{item.title|slug} x",
          },
        ],
        "setup",
      ),
      null,
    );
    assert.match(
      stepsError([{ name: "two", run: "npm ci | tee log" }], "setup"),
      /more than one command/,
    );
  });

  it("quotes values for the shell, so a title is never more of the command", async () => {
    const title = 'formatBytes(1024) shows "1024 B"; touch /tmp/pwned $(id)';
    const { deps, calls } = fakeDeps({
      deps: { scope: { item: { id: "DASH-234", title } } },
    });
    await runSteps(
      [{ name: "note", run: "git commit -m {item.id}:{item.title}" }],
      deps,
    );
    assert.equal(calls[0].command, `git commit -m DASH-234:'${title}'`);
    // The shell reads the quoted title back as one plain word.
    const echoed = execFileSync("/bin/sh", [
      "-c",
      `printf %s ${shellQuote(title)}`,
    ]).toString();
    assert.equal(echoed, title);
    assert.equal(
      execFileSync("/bin/sh", [
        "-c",
        `printf %s ${shellQuote("it's")}`,
      ]).toString(),
      "it's",
    );
  });

  it("leaves plain values bare and tool args unquoted", async () => {
    const { deps, calls } = fakeDeps({
      deps: { scope: { item: { id: "DASH-234", title: "a b" } } },
    });
    await runSteps(
      [
        { name: "cd", run: "git push -u origin fix/{item.id}" },
        {
          name: "t",
          tool: "Jira › addOrEditJiraIssueComment",
          args: { body: "{item.title}" },
        },
      ],
      deps,
    );
    assert.equal(calls[0].command, "git push -u origin fix/DASH-234");
    assert.equal(calls[1].args.body, "a b");
  });
});

describe("a step that may fail (ifFails continue)", () => {
  const move = {
    name: "move",
    tool: "Jira › transitionJiraIssue",
    ifFails: "continue",
  };
  it("notes the failure and goes on, leaving no value", async () => {
    const { deps, calls, lines } = fakeDeps({
      answers: {
        transitionJiraIssue: { text: "No such status", isError: true },
      },
    });
    const r = await runSteps(
      [
        move,
        { name: "ifMoved", run: "echo moved", when: "{setup.move}" },
        { name: "after", run: "echo after" },
      ],
      deps,
    );
    assert.equal(r.status, "ok");
    assert.equal("move" in r.values, false);
    assert.equal("ifMoved" in r.values, false);
    assert.equal(calls.length, 2);
    const end = lines.find((l) => l.type === "end" && l.step === "move");
    assert.equal(end.carriedOn, true);
    assert.match(end.reason, /went on without it.*No such status/);
  });

  it("goes on when a value it needs isn't there", async () => {
    const { deps, calls } = fakeDeps();
    const r = await runSteps([{ ...move, args: { id: "{item.id}" } }], deps);
    assert.equal(r.status, "ok");
    assert.equal(calls.length, 0);
  });

  it("keeps its value when it works", async () => {
    const { deps } = fakeDeps({
      answers: { transitionJiraIssue: { text: '{"ok":true}' } },
    });
    const r = await runSteps([move], deps);
    assert.deepEqual(r.values.move, { ok: true });
  });

  it("is only continue, and not with sets, each or ifEmpty", () => {
    assert.equal(stepsError([move], "setup"), null);
    assert.equal(cleanSteps([move])[0].ifFails, "continue");
    assert.match(stepsError([{ ...move, ifFails: "x" }], "setup"), /ifFails/);
    assert.match(
      stepsError([{ ...move, sets: { item: {} } }], "setup"),
      /can't have sets/,
    );
  });
});

describe("a rerun finds what an earlier try made (found testing in Dash)", () => {
  it("reuses a command's worktree that's already there, with ifExists reuse", async () => {
    const run = "git worktree add -B fix/x /w/DASH-234 origin/main";
    const { deps } = fakeDeps({
      commands: {
        [run]: {
          code: 128,
          stderr: "fatal: 'fix/x' is already used by worktree at '/w/DASH-234'",
        },
      },
    });
    const r = await runSteps(
      [
        {
          name: "tree",
          run,
          ifExists: "reuse",
          sets: { workspace: { dir: "/w/DASH-234", branch: "fix/x" } },
        },
      ],
      deps,
    );
    assert.equal(r.status, "ok");
  });

  it("still fails a command that's already there without ifExists reuse", async () => {
    const run = "git worktree add x";
    const { deps } = fakeDeps({
      commands: { [run]: { code: 128, stderr: "fatal: 'x' already exists" } },
    });
    const r = await runSteps([{ name: "tree", run }], deps);
    assert.equal(r.status, "failed");
  });
});

describe("~ in a step's folder (DASH-242)", () => {
  const os = require("os");
  const { expandHome } = require("./botSteps");
  it("expands ~ and ~/ to the home folder, and leaves the rest", () => {
    assert.equal(expandHome("~"), os.homedir());
    assert.equal(
      expandHome("~/DashFactoryTest/_repos/x"),
      `${os.homedir()}/DashFactoryTest/_repos/x`,
    );
    assert.equal(expandHome("/abs/~/x"), "/abs/~/x");
    assert.equal(expandHome("~other/x"), "~other/x");
    assert.equal(expandHome(null), null);
  });
  it("a quoted value keeps a leading ~/ where the shell expands it", () => {
    assert.equal(shellQuote("~/a b"), "~/'a b'");
    assert.equal(shellQuote("~/plain"), "~/plain");
    assert.equal(
      execFileSync("bash", [
        "-c",
        `printf %s ${shellQuote("~/a b")}`,
      ]).toString(),
      `${os.homedir()}/a b`,
    );
  });
  it("a command step runs in ~/… expanded", async () => {
    let got = null;
    await runSteps([{ name: "here", run: "pwd", in: "~/somewhere" }], {
      which: "setup",
      scope: {},
      runCommand: async (_c, { cwd }) => {
        got = cwd;
        return { code: 0, stdout: "" };
      },
      callTool: async () => ({}),
      log: () => {},
    });
    assert.equal(got, `${os.homedir()}/somewhere`);
  });
});

describe("a step with each (DASH-248)", () => {
  // The factory's merge sweep: open tickets → a merged PR for each → close
  // the ones that have one, all in one run.
  const sweep = [
    {
      name: "stale",
      tool: "Jira › searchJiraIssuesUsingJql",
      args: { jql: "status = 'In Progress'" },
    },
    {
      name: "merged",
      tool: "GitHub › search_issues",
      args: { q: "is:pr is:merged {each.key} in:title" },
      each: "{setup.stale.issues}",
    },
    {
      name: "close",
      tool: "Jira › transitionJiraIssue",
      args: { issueIdOrKey: "{each.item.key}", transitionName: "Done" },
      each: "{setup.merged}",
      when: "{each.value.total_count}",
    },
  ];

  it("runs once per item, checks when per item, and keeps { item, value }", async () => {
    const { deps, calls, lines } = fakeDeps({
      answers: {
        searchJiraIssuesUsingJql: {
          text: JSON.stringify({
            issues: [
              { key: "DASH-235" },
              { key: "DASH-236" },
              { key: "DASH-246" },
            ],
          }),
        },
        search_issues: (args) => ({
          text: JSON.stringify({
            total_count: /DASH-236/.test(args.q) ? 0 : 1,
          }),
        }),
        transitionJiraIssue: { text: JSON.stringify({ ok: true }) },
      },
    });
    const r = await runSteps(sweep, deps);
    assert.equal(r.status, "ok");
    const closed = calls
      .filter((c) => c.tool === "transitionJiraIssue")
      .map((c) => c.args.issueIdOrKey);
    assert.deepEqual(closed, ["DASH-235", "DASH-246"]);
    assert.deepEqual(
      r.values.merged.map((m) => [m.item.key, m.value.total_count]),
      [
        ["DASH-235", 1],
        ["DASH-236", 0],
        ["DASH-246", 1],
      ],
    );
    assert.deepEqual(
      r.values.close.map((c) => [c.item.item.key, c.value && c.value.ok]),
      [
        ["DASH-235", true],
        ["DASH-236", null],
        ["DASH-246", true],
      ],
    );
    const skips = lines.filter((l) => l.type === "skip").map((l) => l.label);
    assert.deepEqual(skips, ["Setup › close [DASH-236]"]);
    assert.ok(
      lines.some(
        (l) => l.type === "end" && l.label === "Setup › merged [DASH-235]",
      ),
    );
  });

  it("goes through nothing for an empty list", async () => {
    const { deps, calls } = fakeDeps({
      answers: {
        searchJiraIssuesUsingJql: { text: JSON.stringify({ issues: [] }) },
      },
    });
    const r = await runSteps(sweep, deps);
    assert.equal(r.status, "ok");
    assert.deepEqual(r.values.merged, []);
    assert.equal(calls.length, 1);
  });

  it("fails, naming the step, when its list isn't there or isn't a list", async () => {
    const { deps } = fakeDeps({
      answers: {
        searchJiraIssuesUsingJql: { text: JSON.stringify({ total: 0 }) },
      },
    });
    const r = await runSteps(sweep, deps);
    assert.equal(r.status, "failed");
    assert.equal(r.step, "merged");
    assert.match(
      r.reason,
      /^Setup › merged: \{setup\.stale\.issues\} has no value/,
    );
    const notList = fakeDeps({
      answers: {
        searchJiraIssuesUsingJql: { text: JSON.stringify({ issues: 3 }) },
      },
    });
    const r2 = await runSteps(sweep, notList.deps);
    assert.match(r2.reason, /isn't a list/);
  });

  it("stops at an item that fails", async () => {
    const { deps } = fakeDeps({
      answers: {
        searchJiraIssuesUsingJql: {
          text: JSON.stringify({
            issues: [{ key: "DASH-1" }, { key: "DASH-2" }],
          }),
        },
        search_issues: { isError: true, text: "rate limited" },
      },
    });
    const r = await runSteps(sweep, deps);
    assert.equal(r.status, "failed");
    assert.equal(r.step, "merged");
    assert.match(
      r.reason,
      /Setup › merged \[DASH-1\]: GitHub › search_issues failed: rate limited/,
    );
  });

  it("a big early result is cut in the prompt, not the steps after it (found in Dash Test job #11)", () => {
    const huge = { items: [{ body: "x".repeat(40000) }] };
    const text = setupPromptSection({
      merged: [{ item: { key: "DASH-235" }, value: huge }],
      found: { issues: [{ key: "DASH-251" }] },
    });
    assert.match(text, /\{setup\.found\}:\n```json\n[\s\S]*"DASH-251"/);
    assert.match(text, /… \(cut\)/);
    assert.ok(text.length < 13000);
  });

  it("is checked when saved: one value, and no sets or ifEmpty", () => {
    const step = { name: "x", tool: "A › b" };
    assert.equal(
      stepsError([{ ...step, each: "{setup.found.issues}" }], "setup"),
      null,
    );
    assert.match(
      stepsError([{ ...step, each: "issues" }], "setup"),
      /each is one value/,
    );
    assert.match(
      stepsError([{ ...step, each: "{setup.a}", ifEmpty: "end" }], "setup"),
      /can't have sets or ifEmpty/,
    );
  });
});
