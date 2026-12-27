/**
 * jobLogView.test.js — a job read like the Build log (DASH-150, DASH-168):
 * every check of the try with its state, a step's log as feed lines, the
 * job's steps as rows with the bots to come, and its top line.
 */
import { providerDisplayName } from "../../utils/toolNames";
import {
  repoCopyRows,
  inputSummary,
  checkList,
  diffLines,
  feedLines,
  skipLine,
  feedNow,
  foldChecks,
  jobLogHead,
  jobLogRows,
  latestLine,
  logText,
  failedWhy,
  stepOutcome,
  reviewLines,
  checkOutputs,
  stepLine,
  tailLines,
  toolLine,
  toolCount,
  tryHeader,
  tryLine,
} from "./jobLogView";

const T0 = Date.parse("2026-11-28T10:27:00");
const at = (s) => T0 + s * 1000;

const flow = {
  kind: "bot-checks",
  maxRounds: 3,
  steps: [
    { id: "step_work", kind: "bot", name: "Coder" },
    { id: "handoff", kind: "check", name: "Handoff" },
    { id: "files", kind: "check", name: "Planned files only" },
    { id: "lock", kind: "check", name: "Lockfile" },
    { id: "validate", kind: "check", name: "Validate passes" },
    { id: "review", kind: "bot", name: "Reviewer approves", botId: "rev" },
    { id: "you", kind: "you", name: "You approve" },
  ],
};
const goalWith = (task, extra = {}) => ({
  id: "g1",
  flow,
  tasks: [{ maxRounds: 3, ...task }],
  ...extra,
});
const passed = (stepId, s, ms = 1000) => ({
  stepId,
  status: "passed",
  round: 1,
  at: at(s),
  ms,
});

describe("checkList (DASH-150)", () => {
  it("lists every check of the try from the start, the running one with its time", () => {
    const goal = goalWith({
      status: "checking",
      stepId: "validate",
      round: 1,
      history: [
        { stepId: "step_work", status: "built", round: 1, at: at(0) },
        passed("handoff", 1),
        passed("files", 2),
        passed("lock", 3, 2000),
      ],
    });
    const list = checkList(goal, { now: at(3 + 112) });
    expect(list.round).toBe(1);
    expect(list.of).toBe(3);
    expect(list.rows.map((r) => [r.name, r.state, r.side])).toEqual([
      ["Handoff", "done", "passed · 1s"],
      ["Planned files only", "done", "passed · 1s"],
      ["Lockfile", "done", "passed · 2s"],
      ["Validate passes", "running", "running 1m 52s"],
      ["Reviewer approves", "next", "next"],
      ["You approve", "waiting", "waiting"],
    ]);
    // Passed ones in a row fold into one.
    const folded = foldChecks(list.rows);
    expect(folded[0]).toMatchObject({
      name: "3 checks passed",
      names: "handoff, planned files only, lockfile",
      side: "4s",
      state: "done",
    });
    expect(folded).toHaveLength(4);
  });

  it("a failed check sent back: its earlier try, then this try's checks waiting", () => {
    const goal = goalWith({
      status: "new",
      stepId: "step_work",
      round: 2,
      history: [
        { stepId: "step_work", status: "built", round: 1, at: at(0) },
        passed("handoff", 1),
        {
          stepId: "validate",
          status: "failed",
          round: 1,
          summary: "2 tests fail",
          evidence: [
            { label: "exit code", value: "1" },
            { label: "output", value: "FAIL a.test.js" },
          ],
          to: "new",
          at: at(5),
        },
      ],
    });
    const list = checkList(goal, { now: at(6) });
    expect(list.round).toBe(2);
    expect(list.working).toBe(true);
    expect(list.earlier).toEqual([
      expect.objectContaining({
        round: 1,
        name: "Validate passes",
        reason: "2 tests fail",
        output: "FAIL a.test.js",
        exitCode: "1",
        then: "back",
      }),
    ]);
    expect(list.rows.every((r) => r.state === "waiting")).toBe(true);
  });

  it("a reviewer's verdict, a check that waits for your look, a finished job", () => {
    const goal = goalWith({
      status: "ready",
      stepId: "you",
      round: 1,
      history: [
        { stepId: "step_work", status: "built", at: at(0) },
        passed("handoff", 1),
        passed("files", 1),
        passed("lock", 1),
        passed("validate", 100, 99000),
        {
          stepId: "review",
          status: "passed",
          botName: "Reviewer",
          summary: "Looks right",
          at: at(160),
        },
      ],
    });
    const rows = checkList(goal).rows;
    expect(rows[4]).toMatchObject({
      reviewer: "Reviewer",
      said: "Looks right",
    });
    expect(rows[5]).toMatchObject({
      state: "you",
      side: "waits for your look",
    });
    const done = checkList({ ...goal, closed: true });
    expect(done.rows[5]).toMatchObject({ state: "off", side: "not run" });
  });

  it("counts tries from the bot's answers when records have no round", () => {
    const goal = goalWith({
      status: "closed",
      stepId: "step_work",
      history: [
        { stepId: "step_work", status: "built", at: 1 },
        { stepId: "validate", status: "failed", summary: "a", at: 1 },
        { stepId: "step_work", status: "built", at: 1 },
        { stepId: "validate", status: "failed", summary: "b", at: 1 },
      ],
    });
    const list = checkList(goal);
    expect(list.round).toBe(2);
    expect(list.earlier[0].reason).toBe("a");
    expect(list.rows.find((r) => r.id === "validate")).toMatchObject({
      state: "bad",
      reason: "b",
    });
  });

  it("nothing for a goal that isn't a bot's checks", () => {
    expect(checkList(null)).toBeNull();
    expect(checkList({ flow: { kind: "other" } })).toBeNull();
  });
});

describe("checkList: a stop you approved", () => {
  const stop = {
    kind: "bot-checks",
    maxRounds: 3,
    steps: [
      { id: "step_work", kind: "bot", name: "Planner" },
      { id: "step_c1", kind: "you", name: "You approve the plan" },
    ],
  };
  const goal = (history, task) => ({
    ...goalWith({ round: 1, maxRounds: 3, ...task, history }),
    flow: { ...flow, ...stop },
  });
  const work = passed("step_work", 0);
  const you = (status) => ({ by: "you", status, stepId: "step_c1", at: at(9) });

  it("says approved, not that it didn't run", () => {
    const g = goal([work, you("done")], { status: "done", stepId: null });
    expect(checkList(g).rows).toMatchObject([
      { name: "You approve the plan", state: "done", side: "approved" },
    ]);
  });

  it("still says it didn't run when you closed the job", () => {
    const g = goal([work, you("close")], { status: "closed", stepId: null });
    expect(checkList(g).rows).toMatchObject([{ state: "off" }]);
  });
});

describe("feedLines (DASH-168)", () => {
  const events = [
    {
      n: 1,
      at: at(0),
      type: "start",
      who: "Coder",
      role: "work",
      told: "Fix DASH-142\nmore",
    },
    {
      n: 2,
      at: at(1),
      type: "tool",
      who: "Coder",
      id: "a",
      name: "Read",
      input: { file_path: "electron/mcp/teamTools.js" },
    },
    {
      n: 3,
      at: at(2),
      type: "result",
      who: "Coder",
      id: "a",
      ok: true,
      output: "1\n2\n3",
    },
    {
      n: 4,
      at: at(60),
      type: "tool",
      who: "Coder",
      id: "b",
      name: "Edit",
      input: { file_path: "x.js", old_string: "a", new_string: "b\nc" },
    },
    {
      n: 5,
      at: at(61),
      type: "result",
      who: "Coder",
      id: "b",
      ok: true,
      output: "ok",
    },
    {
      n: 6,
      at: at(62),
      type: "refused",
      who: "Coder",
      refusal: {
        what: "npx prettier --write src/",
        why: "it isn't in the bot's allowed commands",
        fix: "Add it",
      },
    },
    {
      n: 7,
      at: at(63),
      type: "tool",
      who: "Coder",
      id: "c",
      name: "Bash",
      input: { command: "npm run ci" },
    },
    { n: 8, at: at(64), type: "text", who: "Coder", text: "All " },
    { n: 9, at: at(64), type: "text", who: "Coder", text: "green." },
    {
      n: 10,
      at: at(65),
      type: "tool",
      who: "Coder",
      id: "d",
      name: "mcp__jira__getJiraIssue",
      input: { issueIdOrKey: "DASH-142" },
    },
  ];

  it("reads its told, reads, edits, refusals and commands as lines", () => {
    const lines = feedLines(events);
    expect(lines.map((l) => [l.kind, l.text])).toEqual([
      ["told", "Coder was told: Fix DASH-142"],
      ["tool", "Read electron/mcp/teamTools.js"],
      ["edit", "Edited x.js"],
      [
        "refused",
        "Refused: npx prettier --write src/ · it isn't in the bot's allowed commands",
      ],
      ["command", "$ npm run ci"],
      ["said", "Coder said: All green."],
      ["tool", "jira › getJiraIssue DASH-142"],
    ]);
    expect(lines[0].time).toBe("10:27");
    expect(lines[1]).toMatchObject({ lines: 3, running: false, ok: true });
    expect(lines[2]).toMatchObject({ plus: 2, minus: 1 });
    expect(lines[3].tone).toBe("bad");
    expect(lines[4].running).toBe(true);
    expect(feedNow(lines)).toBe("jira › getJiraIssue DASH-142");
    expect(toolCount(lines)).toBe(4);
  });

  it("joins a check's streamed output to its line and says how it ended", () => {
    const lines = feedLines([
      {
        n: 1,
        at: at(0),
        type: "check",
        checkId: "validate",
        round: 1,
        name: "Validate passes",
      },
      {
        n: 2,
        at: at(1),
        type: "check-output",
        checkId: "validate",
        round: 1,
        text: "Prettier ok\n",
      },
      {
        n: 3,
        at: at(2),
        type: "check-output",
        checkId: "validate",
        round: 1,
        text: "Jest: 12 passed\n",
      },
    ]);
    expect(lines[0]).toMatchObject({
      kind: "check",
      running: true,
      text: "Running check: Validate passes…",
    });
    expect(feedNow(lines)).toBe("running Validate passes");
    expect(checkOutputs(lines)["validate:1"]).toBe(
      "Prettier ok\nJest: 12 passed\n",
    );
    const ended = feedLines([
      {
        n: 1,
        at: at(0),
        type: "check",
        checkId: "v",
        round: 1,
        name: "Validate passes",
      },
      {
        n: 2,
        at: at(252),
        type: "check-end",
        checkId: "v",
        round: 1,
        name: "Validate passes",
        pass: true,
        ms: 252000,
        exitCode: 0,
        output: "tail",
      },
      {
        n: 3,
        at: at(253),
        type: "check",
        checkId: "r",
        round: 1,
        name: "Repo",
      },
      {
        n: 4,
        at: at(254),
        type: "check-end",
        checkId: "r",
        round: 1,
        name: "Repo",
        pass: false,
        reason: "2 tests fail",
      },
      {
        n: 5,
        at: at(255),
        type: "end",
        who: "Coder",
        status: "failed",
        error: "boom",
      },
      { n: 6, at: at(256), type: "cut", what: "log" },
    ]);
    expect(ended.map((l) => l.text)).toEqual([
      "Running check: Validate passes…",
      "✓ Validate passes passed in 4m 12s",
      "Running check: Repo…",
      "✕ Repo failed: 2 tests fail",
      "Coder failed: boom",
      "The log got too long: later output wasn't kept.",
    ]);
    // No streamed output: its kept last lines.
    expect(ended[0]).toMatchObject({
      running: false,
      output: "tail",
      exitCode: 0,
    });
  });

  it("copies as plain text with each line's change and output", () => {
    const text = logText(feedLines(events.slice(0, 5)));
    expect(text).toMatch(/^10:27 · Coder was told: Fix DASH-142/);
    expect(text).toMatch(/\+ b/);
    expect(text).toMatch(/- a/);
    expect(text).toMatch(/ {4}1\n {4}2/);
  });

  it("tool lines and diffs", () => {
    expect(toolLine("Write", { file_path: "a.md", content: "x" })).toBe(
      "Wrote a.md",
    );
    expect(toolLine("Grep", { pattern: "TODO" })).toBe("Searched for TODO");
    expect(toolLine("Glob", {})).toBe("Looked for files");
    expect(toolLine("custom_tool", { name: "x" })).toBe("custom_tool x");
    expect(diffLines({ content: "a\nb" })).toEqual([
      { sign: "+", text: "a" },
      { sign: "+", text: "b" },
    ]);
    expect(
      diffLines({ edits: [{ old_string: "x", new_string: "y" }] }),
    ).toHaveLength(2);
    expect(tailLines("a\nb\n\nc\n", 2)).toEqual(["b", "c"]);
  });
});

describe("jobLogRows and jobLogHead (DASH-168)", () => {
  const job = {
    id: "job_1",
    status: "running",
    createdAt: new Date(at(0)).toISOString(),
    steps: [
      {
        id: "s1",
        botName: "Ticket Bot",
        status: "done",
        startedAt: new Date(at(0)).toISOString(),
        endedAt: new Date(at(6)).toISOString(),
        summary: "Took **DASH-142**\n\n```json\n{}\n```",
      },
      {
        id: "s2",
        botName: "Coder",
        status: "checking",
        startedAt: new Date(at(6)).toISOString(),
      },
    ],
  };
  it("folds done bots to a line, the working one with its time, the rest next", () => {
    const rows = jobLogRows(job, {
      now: at(6 + 372),
      ahead: [
        { botId: "pr", botName: "PR Bot" },
        { botId: "m", botName: "Merge Bot" },
      ],
    });
    expect(rows.map((r) => [r.label, r.state, r.side, r.sub])).toEqual([
      ["Ticket Bot", "done", "6s", "Took DASH-142"],
      [
        "Coder",
        "running",
        "started 10:27 · 6m 12s",
        "· its checks are running",
      ],
      ["PR Bot", "next", "next", ""],
      ["Merge Bot", "next", "after PR Bot", ""],
    ]);
    expect(stepLine(job.steps[0])).toBe("Took DASH-142");
    expect(jobLogHead(job, { now: at(760), ahead: rows.slice(2) })).toEqual({
      lead: "Bot 2 of 4",
      rest: "running for 12m 40s",
      tone: "running",
    });
  });

  it("a finished, failed or run-again job's top line", () => {
    const end = new Date(at(600)).toISOString();
    expect(jobLogHead({ ...job, status: "done", endedAt: end }).lead).toBe(
      "Done",
    );
    expect(
      jobLogHead({
        ...job,
        status: "failed",
        endedAt: end,
        steps: [{ ...job.steps[1], status: "failed" }],
      }).lead,
    ).toBe("Failed at Coder");
    expect(jobLogHead({ ...job, try: 2 }, { now: at(20) }).lead).toBe(
      "Try 2 · Bot 2 of 2",
    );
    // Bots ahead only while it's going.
    expect(
      jobLogRows({ ...job, status: "done" }, { ahead: [{ botId: "x" }] }),
    ).toHaveLength(2);
  });

  it("an earlier try's line", () => {
    expect(
      tryLine({
        try: 1,
        status: "failed",
        failedAt: { botName: "Reporter" },
        endedAt: new Date(at(842)).toISOString(),
        steps: [
          { status: "done", startedAt: new Date(at(0)).toISOString() },
          { status: "failed" },
        ],
      }),
    ).toEqual({
      lead: "Try 1 · failed at Reporter",
      rest: "1 of 2 bots done · 14m 02s",
    });
  });

  it("an earlier try's folded header row (DASH-217)", () => {
    expect(
      tryHeader({
        try: 2,
        status: "failed",
        failedAt: { botName: "Reporter", summary: "2 tests fail" },
        endedAt: new Date(at(842)).toISOString(),
        steps: [
          { status: "done", startedAt: new Date(at(0)).toISOString() },
          { status: "failed" },
        ],
      }),
    ).toEqual({
      id: "try-2",
      label: "Try 2 · failed at Reporter",
      sub: "2 tests fail · 1 of 2 bots done · 14m 02s",
      state: "warn",
      oneLine: true,
    });
  });
});

describe("reviewLines (DASH-168)", () => {
  it("is the reviewer's run so far, when it's the newest", () => {
    const lines = feedLines([
      { n: 1, at: at(0), type: "start", who: "Coder", role: "work", told: "x" },
      {
        n: 2,
        at: at(1),
        type: "start",
        who: "Reviewer",
        role: "review",
        told: "y",
      },
      {
        n: 3,
        at: at(2),
        type: "tool",
        who: "Reviewer",
        id: "r",
        name: "Read",
        input: { file_path: "a.js" },
      },
    ]);
    expect(reviewLines(lines).map((l) => l.text)).toEqual([
      "Reviewer started reviewing the work",
      "Read a.js",
    ]);
    expect(reviewLines(lines.slice(0, 1))).toEqual([]);
  });
});

describe("tool calls show safe inputs and a readable provider (DASH-175)", () => {
  it("shows the ticket key, not (hidden), with the provider's name", () => {
    expect(
      toolLine("mcp__claude_ai_Atlassian_MCP__getJiraIssue", {
        cloudId: "7b4552a1-0fb9-4194-b92f-ded50fefa326",
        issueIdOrKey: "DASH-137",
      }),
    ).toBe("Atlassian MCP › getJiraIssue DASH-137");
    expect(
      toolLine("mcp__claude_ai_Atlassian_MCP__searchJiraIssuesUsingJql", {
        cloudId: "7b4552a1-0fb9-4194-b92f-ded50fefa326",
        jql: "project = DASH AND status = 'To Do'",
      }),
    ).toBe(
      "Atlassian MCP › searchJiraIssuesUsingJql project = DASH AND status = 'To Do'",
    );
  });

  it("summarises safe inputs, clipped, and never a secret", () => {
    expect(inputSummary({ path: "src/a.js" })).toBe("src/a.js");
    expect(inputSummary({ query: "x".repeat(200) })).toHaveLength(80);
    expect(inputSummary({ token: "abc", api_key: "k", key: "k" })).toBe("");
    expect(
      inputSummary({ a: "ghp_abcdefghijklmnopqrstuvwxyz0123", b: "ok" }),
    ).toBe("ok");
    expect(inputSummary({ issueIdOrKey: "(hidden)", owner: "trops" })).toBe(
      "trops",
    );
    expect(
      toolLine("mcp__x__auth", {
        password: "hunter2",
        authorization: "Bearer abcdefghijk",
      }),
    ).toBe("x › auth");
  });

  it("names a provider: its known name, else the key made readable", () => {
    expect(providerDisplayName("claude_ai_Atlassian_MCP")).toBe(
      "Atlassian MCP",
    );
    expect(providerDisplayName("claude_ai_Google_Calendar")).toBe(
      "Google Calendar",
    );
    expect(providerDisplayName("bot-mcp")).toBe("bot-mcp");
    expect(
      providerDisplayName("claude_ai_Atlassian_MCP", {
        claude_ai_Atlassian_MCP: "Atlassian",
      }),
    ).toBe("Atlassian");
    expect(
      toolLine(
        "mcp__jira__getJiraIssue",
        { issueIdOrKey: "DASH-1" },
        { providers: { jira: "Jira Cloud" } },
      ),
    ).toBe("Jira Cloud › getJiraIssue DASH-1");
  });
});

describe("a self-test's skipped tool (DASH-177)", () => {
  const told =
    "Skipped in a test: transitionJiraIssue on Atlassian MCP wasn't called (it could change something). Carry on with the rest of your task.";
  const events = [
    {
      n: 1,
      type: "tool",
      id: "t1",
      name: "mcp__claude_ai_Atlassian_MCP__transitionJiraIssue",
      input: { issueIdOrKey: "DASH-141" },
    },
    {
      n: 2,
      type: "result",
      id: "t1",
      ok: true,
      skipped: "self-test",
      output: told,
    },
  ];
  it("is muted, not failed: one line for the user, what it was told kept apart", () => {
    const [line] = feedLines(events);
    expect(line.skipped).toBe("self-test");
    expect(line.tone).toBe("");
    expect(line.ok).toBeNull();
    expect(line.output).toBeNull();
    expect(line.skipNote).toBe(
      "Not run in a self-test: it would change something in Jira",
    );
    expect(line.detail).toBe(told);
  });
  it("names the provider when the tool names no product, and a command's skip", () => {
    expect(skipLine("mcp__claude_ai_Acme_Tools__closeThing")).toBe(
      "Not run in a self-test: it would change something in Acme Tools",
    );
    expect(skipLine("Bash")).toBe(
      "Not run in a self-test: it would reach outside this computer",
    );
  });
});

describe("a bot row's line (DASH-178)", () => {
  const T = (s) => new Date(at(s)).toISOString();
  const row = (step) =>
    jobLogRows({ id: "j", status: "done", steps: [step] })[0];

  it("a done step shows its handoff's summary when its answer was JSON", () => {
    const step = {
      id: "s1",
      botName: "Ticket Bot",
      status: "done",
      startedAt: T(0),
      endedAt: T(5),
      summary:
        "Status is To Do, so I'll move it to In Progress.\n\nSkipped the move.",
      handoff: {
        status: "ok",
        summary: "Took DASH-141;\nleft it in To Do (self-test).",
      },
    };
    expect(stepOutcome(step)).toBe(
      "Took DASH-141; left it in To Do (self-test).",
    );
    expect(row(step).sub).toBe("Took DASH-141; left it in To Do (self-test).");
  });

  it("else the last thing it said, never its first line", () => {
    const step = {
      id: "s2",
      botName: "Triage",
      status: "done",
      summary:
        "I've found the cause. Next I'll post the plan comment…\n\n## Done\n\n- Posted the **plan** on `DASH-141`.",
    };
    expect(row(step).sub).toBe("Posted the plan on DASH-141.");
  });

  it("an old step's summary with its handoff JSON in it: the JSON's summary", () => {
    const step = {
      id: "s3",
      status: "done",
      summary:
        'Looking.\n\n```json\n{"status":"ok","summary":"Made the worktree"}\n```',
    };
    expect(stepOutcome(step)).toBe("Made the worktree");
  });

  it("one line, shortened", () => {
    const long = "word ".repeat(60).trim();
    const out = stepOutcome({ status: "done", handoff: { summary: long } });
    expect(out.length).toBeLessThanOrEqual(80);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/\n/);
  });

  it("a check's words on a passed step never become its line", () => {
    const step = {
      id: "s4",
      botName: "Workspace Bot",
      status: "done",
      summary: "Made the worktree at ../repo-DASH-141.",
      checksSaid: "Exists (exit 0); remove it.",
    };
    expect(row(step).sub).toBe("Made the worktree at ../repo-DASH-141.");
  });

  it("a failed step shows where and why", () => {
    const failed = {
      id: "s5",
      botName: "Coder",
      status: "failed",
      summary: "It failed.",
      failed: "Tests fail: 3 failing in jobLogView.test.js",
    };
    expect(row(failed).sub).toBe(
      "· failed: Tests fail: 3 failing in jobLogView.test.js",
    );
    expect(
      failedWhy({
        status: "failed",
        refusal: { what: "git push", why: "not allowed" },
      }),
    ).toBe("Refused: git push · not allowed");
    expect(
      failedWhy({ status: "failed", problems: [{ message: "No token" }] }),
    ).toBe("No token");
    expect(failedWhy({ status: "failed", summary: "Timed out\nmore" })).toBe(
      "Timed out",
    );
    const long = { ...failed, failed: "x ".repeat(80).trim() };
    expect(row(long).note).toBe(long.failed);
  });

  it("a running step shows its newest line, live, never a check's output", () => {
    const lines = feedLines([
      { type: "start", n: 1, at: at(0), who: "Coder", told: "Fix it" },
      { type: "text", n: 2, at: at(1), who: "Coder", text: "Looking first." },
      {
        type: "tool",
        n: 3,
        at: at(2),
        id: "t1",
        name: "Read",
        input: { file_path: "/a/b.js" },
      },
      { type: "result", n: 4, at: at(3), id: "t1", output: "x" },
      {
        type: "text",
        n: 5,
        at: at(4),
        who: "Coder",
        text: "Found it.\n\nNow editing b.js.",
      },
      { type: "check", n: 6, at: at(5), checkId: "c1", name: "Lint" },
      {
        type: "check-output",
        n: 7,
        at: at(6),
        checkId: "c1",
        text: "Exists (exit 0); remove it.",
      },
      {
        type: "check-end",
        n: 8,
        at: at(7),
        checkId: "c1",
        pass: true,
        ms: 1000,
      },
    ]);
    expect(latestLine(lines)).toBe("Now editing b.js.");
    // Something running: that.
    const going = feedLines([
      {
        type: "tool",
        n: 1,
        at: at(0),
        id: "t1",
        name: "Bash",
        input: { command: "npm test" },
      },
    ]);
    expect(latestLine(going)).toBe("running npm test");
    expect(latestLine([])).toBe("");
  });
});

describe("repoCopyRows (DASH-204)", () => {
  it("is one row per repo copy: running, done or bad", () => {
    const job = {
      repoCopies: [
        { key: "a", state: "running", text: "Updating the repo copy a" },
        { key: "b", state: "done", text: "Repo copy b up to date (abc1234)" },
        {
          key: "c",
          state: "failed",
          text: "Repo copy c couldn't be updated: git fetch failed: x. Its bots read GitHub instead",
        },
      ],
    };
    expect(repoCopyRows(job).map((r) => [r.label, r.state])).toEqual([
      ["Updating the repo copy a", "running"],
      ["Repo copy b up to date (abc1234)", "done"],
      [
        "Repo copy c couldn't be updated: git fetch failed: x. Its bots read GitHub instead",
        "bad",
      ],
    ]);
    expect(repoCopyRows({})).toEqual([]);
  });
});

describe("a skipped step (DASH-242)", () => {
  it("says skipped and why, not passed", () => {
    const lines = feedLines([
      {
        n: 1,
        at: at(0),
        type: "check",
        checkId: "setup:found",
        round: 1,
        name: "Setup › found",
      },
      {
        n: 2,
        at: at(1),
        type: "check-end",
        checkId: "setup:found",
        round: 1,
        name: "Setup › found",
        pass: true,
        skipped: true,
        reason: "Skipped: its condition is off",
      },
    ]);
    const end = lines.find((l) => l.kind === "check-end");
    expect(end.text).toBe("– Setup › found skipped: its condition is off");
    expect(end.tone).toBe("muted");
  });
});
