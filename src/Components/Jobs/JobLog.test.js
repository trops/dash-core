/**
 * JobLog.test.js — the live job view on the Jobs page (DASH-150,
 * DASH-168): done bots folded to a line, the working bot open with its
 * time and its live feed, every check listed with the same marks, the
 * running check's output streaming, the bots to come, an earlier try
 * folded, and the feed's follow, Show everything and Copy log.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { JobsPage } from "./JobsPage";
import {
  ActivityFeed,
  CheckList,
  OutputBox,
  RunStepLog,
  copyText,
} from "./JobLog";
import { failureLines } from "./jobLogView";

const T0 = Date.parse("2026-11-28T10:21:00");
const iso = (s) => new Date(T0 + s * 1000).toISOString();

const GOAL = {
  id: "g1",
  flow: {
    kind: "bot-checks",
    maxRounds: 3,
    steps: [
      { id: "step_work", kind: "bot", name: "Coder" },
      { id: "handoff", kind: "check", name: "Handoff" },
      { id: "lock", kind: "check", name: "Lockfile" },
      { id: "debug", kind: "check", name: "No debug lines" },
      { id: "validate", kind: "check", name: "Validate passes" },
      { id: "review", kind: "bot", name: "Reviewer approves", botId: "rev" },
    ],
  },
  tasks: [
    {
      id: "t1",
      status: "checking",
      stepId: "validate",
      round: 1,
      history: [
        { stepId: "step_work", status: "built", round: 1, at: T0 + 360000 },
        {
          stepId: "handoff",
          status: "passed",
          round: 1,
          at: T0 + 361000,
          ms: 200,
        },
        {
          stepId: "lock",
          status: "passed",
          round: 1,
          at: T0 + 362000,
          ms: 300,
        },
        {
          stepId: "debug",
          status: "passed",
          round: 1,
          at: T0 + 363000,
          ms: 400,
        },
      ],
    },
  ],
};

const JOB = {
  id: "job_1",
  number: 44,
  workspaceId: "1",
  leadId: null,
  leadName: "Ticket Bot",
  title: "Test · DASH-142",
  startedBy: { kind: "you" },
  status: "running",
  createdAt: iso(0),
  updatedAt: iso(400),
  steps: [
    {
      id: "s1",
      botId: "ticket",
      botName: "Ticket Bot",
      status: "done",
      startedAt: iso(0),
      endedAt: iso(6),
      summary: "Took DASH-142",
    },
    {
      id: "s2",
      botId: "coder",
      botName: "Coder",
      status: "checking",
      goalId: "g1",
      startedAt: iso(6),
      summary: "3 files changed, 1 commit",
    },
  ],
};

const LOG = {
  s1: [
    {
      n: 1,
      at: T0,
      type: "start",
      who: "Ticket Bot",
      role: "work",
      told: "Take a ticket",
    },
    {
      n: 2,
      at: T0 + 1000,
      type: "tool",
      who: "Ticket Bot",
      id: "a",
      name: "mcp__jira__getJiraIssue",
      input: { issueIdOrKey: "DASH-142" },
    },
  ],
  s2: [
    {
      n: 1,
      at: T0 + 6000,
      type: "start",
      who: "Coder",
      role: "work",
      told: "Fix it",
    },
    {
      n: 2,
      at: T0 + 7000,
      type: "tool",
      who: "Coder",
      id: "e",
      name: "Edit",
      input: { file_path: "x.js", old_string: "a", new_string: "b" },
    },
    {
      n: 3,
      at: T0 + 8000,
      type: "result",
      who: "Coder",
      id: "e",
      ok: true,
      output: "ok",
    },
    {
      n: 4,
      at: T0 + 9000,
      type: "refused",
      who: "Coder",
      refusal: { what: "npx prettier", why: "not allowed", fix: "Add it" },
    },
    { n: 5, at: T0 + 360000, type: "end", who: "Coder", status: "completed" },
    {
      n: 6,
      at: T0 + 363000,
      type: "check",
      checkId: "validate",
      round: 1,
      name: "Validate passes",
    },
    {
      n: 7,
      at: T0 + 364000,
      type: "check-output",
      checkId: "validate",
      round: 1,
      text: "Prettier: ok\n",
    },
  ],
};

function withApi({ job = JOB, goal = GOAL, ahead = [] } = {}) {
  const logFns = [];
  const reads = [];
  window.mainApi = {
    on: jest.fn(() => "g"),
    removeListener: jest.fn(),
    goals: { get: jest.fn(async () => goal) },
    bots: {
      listJobs: jest.fn(async () => [job]),
      getJob: jest.fn(async () => job),
      listApprovals: jest.fn(async () => []),
      jobAhead: jest.fn(async () => ahead),
      jobStepLog: jest.fn(async (jobId, stepId) => {
        reads.push(stepId);
        return { events: LOG[stepId] || [], cut: false };
      }),
      onJobLog: jest.fn((fn) => {
        logFns.push(fn);
        return String(logFns.length);
      }),
      onJobsChanged: jest.fn(() => "j"),
      onApprovalsChanged: jest.fn(() => "a"),
      removeListener: jest.fn(),
    },
  };
  return {
    reads,
    send: (stepId, events) =>
      act(() => {
        for (const fn of logFns) fn({ jobId: "job_1", stepId, events });
      }),
  };
}

afterEach(() => {
  delete window.mainApi;
  jest.useRealTimers();
});

describe("the job view (DASH-168)", () => {
  it("folds done bots, opens the working one, lists the bots to come", async () => {
    const { reads } = withApi({
      ahead: [
        { botId: "pr", botName: "PR Bot" },
        { botId: "merge", botName: "Merge Bot" },
      ],
    });
    render(<JobsPage workspaces={[{ id: 1, name: "Factory" }]} />);
    const detail = await screen.findByTestId("job-detail");
    await waitFor(() =>
      expect(within(detail).getByTestId("job-log-head")).toHaveTextContent(
        /^Bot 2 of 4 · running for /,
      ),
    );
    const [ticket, coder] = within(detail).getAllByTestId("job-step");
    // Done: one line with ✓, what it did and its time; its log isn't read.
    expect(ticket.dataset.state).toBe("done");
    expect(ticket).toHaveTextContent("Took DASH-142");
    expect(within(ticket).getByTestId("build-log-row-side")).toHaveTextContent(
      "6s",
    );
    expect(within(ticket).queryByTestId("job-step-body")).toBeNull();
    // Working: open, started at, what it's doing.
    expect(coder.dataset.state).toBe("running");
    expect(within(coder).getByTestId("build-log-row-side")).toHaveTextContent(
      /^started \d\d:\d\d · /,
    );
    await waitFor(() =>
      expect(coder).toHaveTextContent("· running Validate passes"),
    );
    expect(reads).toEqual(["s2"]);
    // Its work folds to a line while its checks run.
    expect(within(coder).getByTestId("job-step-work")).toHaveTextContent(
      "Its work · 3 files changed, 1 commit",
    );
    // The bots to come.
    const ahead = within(detail).getAllByTestId("job-step-ahead");
    expect(ahead.map((a) => a.textContent)).toEqual([
      "PR Botnext",
      "Merge Botafter PR Bot",
    ]);
    // Open a done bot: its feed, read then.
    fireEvent.click(within(ticket).getByRole("button", { name: /Ticket Bot/ }));
    await waitFor(() =>
      expect(ticket).toHaveTextContent("jira › getJiraIssue DASH-142"),
    );
    expect(reads).toEqual(["s2", "s1"]);
  });

  it("a finished job's bot rows say what each bot did (DASH-178)", async () => {
    const finished = {
      ...JOB,
      status: "done",
      endedAt: iso(60),
      steps: [
        {
          id: "s1",
          botId: "ticket",
          botName: "Ticket Bot",
          status: "done",
          startedAt: iso(0),
          endedAt: iso(6),
          summary: "Status is To Do, so I'll move it to In Progress.",
          handoff: { status: "ok", summary: "Took DASH-142; left it in To Do" },
        },
        {
          id: "s2",
          botId: "ws",
          botName: "Workspace Bot",
          status: "done",
          startedAt: iso(6),
          endedAt: iso(20),
          summary: "Checking first.\n\nMade the worktree.",
          checksSaid: "Exists (exit 0); remove it.",
        },
      ],
    };
    withApi({ job: finished });
    render(<JobsPage workspaces={[{ id: 1, name: "Factory" }]} />);
    const detail = await screen.findByTestId("job-detail");
    const subs = await waitFor(() => {
      const s = within(detail).getAllByTestId("build-log-row-sub");
      expect(s).toHaveLength(2);
      return s;
    });
    expect(subs.map((s) => s.textContent)).toEqual([
      "Took DASH-142; left it in To Do",
      "Made the worktree.",
    ]);
    expect(detail).not.toHaveTextContent("Status is To Do");
    expect(detail).not.toHaveTextContent("Exists (exit 0)");
  });

  it("lists every check with its mark, and the running one's output streams in", async () => {
    const { send } = withApi();
    render(<JobsPage workspaces={[{ id: 1, name: "Factory" }]} />);
    const list = await screen.findByTestId("job-check-list");
    expect(list).toHaveTextContent("Checks · try 1 of 3");
    const rows = within(list).getAllByTestId(/^check-row-(?!side)/);
    expect(rows.map((r) => [r.dataset.testid, r.dataset.state])).toEqual([
      ["check-row-fold-handoff", "done"],
      ["check-row-validate", "running"],
      ["check-row-review", "next"],
    ]);
    // Every row has the same kind of mark.
    for (const r of rows)
      expect(within(r).getAllByTestId("step-mark")[0].dataset.state).toBe(
        r.dataset.state,
      );
    expect(rows[0]).toHaveTextContent("3 checks passed");
    expect(rows[0]).toHaveTextContent("handoff, lockfile, no debug lines");
    expect(within(rows[1]).getByTestId("check-row-side")).toHaveTextContent(
      /^running /,
    );
    await waitFor(() =>
      expect(
        within(rows[1]).getByTestId("check-live-output"),
      ).toHaveTextContent("Prettier: ok"),
    );
    send("s2", [
      {
        n: 8,
        at: T0 + 365000,
        type: "check-output",
        checkId: "validate",
        round: 1,
        text: "Jest: 1,812 passed\n",
      },
      // Already had: never twice.
      {
        n: 7,
        at: T0 + 364000,
        type: "check-output",
        checkId: "validate",
        round: 1,
        text: "Prettier: ok\n",
      },
    ]);
    await waitFor(() =>
      expect(
        within(rows[1]).getByTestId("check-live-output"),
      ).toHaveTextContent("Jest: 1,812 passed"),
    );
    expect(
      within(rows[1])
        .getByTestId("check-live-output-text")
        .textContent.match(/Prettier/g),
    ).toHaveLength(1);
    // The folded passes open.
    fireEvent.click(
      within(rows[0]).getByRole("button", { name: /3 checks passed/ }),
    );
    expect(within(rows[0]).getByTestId("check-row-lock")).toBeInTheDocument();
  });

  it("an earlier try folds above, with where it failed and its output", async () => {
    const failedGoal = {
      ...GOAL,
      closed: true,
      tasks: [
        {
          ...GOAL.tasks[0],
          status: "closed",
          history: [
            ...GOAL.tasks[0].history,
            {
              stepId: "validate",
              status: "failed",
              round: 1,
              summary: "2 tests fail",
              evidence: [{ label: "output", value: "FAIL footer.test.js" }],
              at: T0 + 400000,
            },
          ],
        },
      ],
    };
    withApi({
      goal: failedGoal,
      job: {
        ...JOB,
        try: 2,
        restartedAt: iso(500),
        rerunNote: "Validate fixed",
        tries: [
          {
            try: 1,
            status: "failed",
            endedAt: iso(420),
            failedAt: { botName: "Coder", summary: "2 tests fail" },
            steps: [
              JOB.steps[0],
              {
                ...JOB.steps[1],
                status: "failed",
                failed: "Didn't pass Validate passes",
              },
            ],
          },
        ],
        steps: [
          {
            ...JOB.steps[0],
            id: "s3",
            status: "running",
            endedAt: null,
            summary: "",
          },
        ],
      },
    });
    render(<JobsPage workspaces={[{ id: 1, name: "Factory" }]} />);
    const earlier = await screen.findByTestId("job-earlier-try");
    expect(earlier).toHaveTextContent("Try 1 · failed at Coder");
    expect(earlier).toHaveTextContent("1 of 2 bots done");
    // Folded to one line until it's opened (DASH-217).
    expect(within(earlier).queryByTestId("check-row-validate")).toBeNull();
    fireEvent.click(within(earlier).getAllByTestId("build-log-row-head")[0]);
    await waitFor(() =>
      expect(
        within(earlier).getByTestId("check-row-validate").dataset.state,
      ).toBe("bad"),
    );
    expect(within(earlier).getByTestId("check-full-output")).toHaveTextContent(
      "FAIL footer.test.js",
    );
    expect(screen.getByTestId("job-this-try")).toHaveTextContent(
      "Try 2 · run again at",
    );
    expect(screen.getByTestId("job-this-try")).toHaveTextContent(
      'your note: "Validate fixed"',
    );
    expect(screen.getByTestId("job-log-head")).toHaveTextContent(
      /^Try 2 · Bot 1 of 1/,
    );
    fireEvent.click(within(earlier).getByText("Show all of try 1"));
    expect(within(earlier).getAllByTestId("job-step")).toHaveLength(2);
  });

  describe("earlier tries collapse (DASH-217)", () => {
    const failedGoal = {
      ...GOAL,
      closed: true,
      tasks: [
        {
          ...GOAL.tasks[0],
          status: "closed",
          history: [
            ...GOAL.tasks[0].history,
            {
              stepId: "validate",
              status: "failed",
              round: 1,
              summary: "2 tests fail",
              at: T0 + 400000,
            },
          ],
        },
      ],
    };
    const failedTry = (n) => ({
      try: n,
      status: "failed",
      endedAt: iso(420),
      failedAt: { botName: "Coder", summary: "2 tests fail" },
      steps: [
        JOB.steps[0],
        {
          ...JOB.steps[1],
          status: "failed",
          failed: "Didn't pass Validate passes",
        },
      ],
    });
    const threeTries = {
      ...JOB,
      try: 3,
      restartedAt: iso(500),
      tries: [failedTry(1), failedTry(2)],
      steps: [
        {
          ...JOB.steps[0],
          id: "s3",
          status: "running",
          endedAt: null,
          summary: "Try three work",
        },
      ],
    };
    const headOf = (el) => within(el).getAllByTestId("build-log-row-head")[0];

    it("a 3-try job shows tries 1 and 2 as one line each and try 3 open", async () => {
      withApi({ goal: failedGoal, job: threeTries });
      render(<JobsPage workspaces={[{ id: 1, name: "Factory" }]} />);
      const rows = await screen.findAllByTestId("job-earlier-try");
      expect(rows).toHaveLength(2);
      rows.forEach((r) => {
        expect(headOf(r)).toHaveAttribute("aria-expanded", "false");
        expect(within(r).queryByTestId("check-row-validate")).toBeNull();
      });
      expect(rows[0]).toHaveTextContent("Try 1 · failed at Coder");
      expect(rows[1]).toHaveTextContent("Try 2 · failed at Coder");
      expect(screen.getByTestId("job-this-try")).toBeInTheDocument();
      expect(screen.getByTestId("job-steps")).toHaveTextContent("Ticket Bot");
    });

    it("clicking a try opens it to its detail and clicking again folds it", async () => {
      withApi({ goal: failedGoal, job: threeTries });
      render(<JobsPage workspaces={[{ id: 1, name: "Factory" }]} />);
      const [first] = await screen.findAllByTestId("job-earlier-try");
      fireEvent.click(headOf(first));
      expect(headOf(first)).toHaveAttribute("aria-expanded", "true");
      expect(first).toHaveTextContent("Didn't pass Validate passes");
      await waitFor(() =>
        expect(within(first).getByTestId("check-row-validate")).toBeVisible(),
      );
      fireEvent.click(headOf(first));
      expect(headOf(first)).toHaveAttribute("aria-expanded", "false");
      expect(within(first).queryByTestId("check-row-validate")).toBeNull();
    });

    it("an open failed try counts the checks that never ran instead of listing them", async () => {
      withApi({ goal: failedGoal, job: threeTries });
      render(<JobsPage workspaces={[{ id: 1, name: "Factory" }]} />);
      const [first] = await screen.findAllByTestId("job-earlier-try");
      fireEvent.click(headOf(first));
      const count = await within(first).findByTestId("check-unrun-count");
      expect(count).toHaveTextContent(/checks? didn't run/);
      const offRows = Array.from(
        first.querySelectorAll('[data-testid^="check-row-"]'),
      ).filter((n) => n.dataset.state === "off");
      expect(offRows).toHaveLength(0);
    });

    it("a default CheckList still shows its checks that never ran", async () => {
      render(<CheckList goal={failedGoal} now={T0 + 500000} />);
      expect(screen.queryByTestId("check-unrun-count")).toBeNull();
      const off = Array.from(
        document.querySelectorAll('[data-testid^="check-row-"]'),
      ).filter((n) => n.dataset.state === "off");
      expect(off.length).toBeGreaterThan(0);
    });

    it("a job with no earlier tries shows no try rows", async () => {
      withApi();
      render(<JobsPage workspaces={[{ id: 1, name: "Factory" }]} />);
      await screen.findByTestId("job-detail");
      expect(screen.queryByTestId("job-earlier-try")).toBeNull();
      expect(screen.queryByTestId("job-this-try")).toBeNull();
    });
  });

  it("a rerun's reused steps fold as reused, and the try says where real work restarted (DASH-185)", async () => {
    const reused = (id, botName) => ({
      id,
      botId: id,
      botName,
      status: "done",
      startedAt: iso(500),
      endedAt: iso(501),
      summary: "Did it",
      reused: {
        fromTry: 1,
        checks: [{ name: "On the ticket's branch", pass: true }],
      },
    });
    withApi({
      goal: GOAL,
      job: {
        ...JOB,
        try: 2,
        restartedAt: iso(500),
        realFrom: { botName: "PR Bot", stepId: "s9" },
        tries: [
          {
            try: 1,
            status: "failed",
            endedAt: iso(420),
            failedAt: { botName: "PR Bot", summary: "403" },
            steps: [JOB.steps[0]],
          },
        ],
        steps: [
          reused("t1", "Ticket Bot"),
          reused("t2", "Workspace Bot"),
          {
            id: "s9",
            botId: "pr",
            botName: "PR Bot",
            status: "running",
            startedAt: iso(502),
            rerunWhy:
              "Its earlier work couldn't be reused: its last try (try 1) didn't pass.",
          },
        ],
      },
    });
    render(<JobsPage workspaces={[{ id: 1, name: "Factory" }]} />);
    const folded = await screen.findByTestId("job-steps-folded");
    expect(folded).toHaveTextContent("Ticket Bot, Workspace Bot");
    expect(folded).toHaveTextContent("Reused from try 1 · checks passed again");
    expect(screen.getByTestId("job-this-try")).toHaveTextContent(
      "real work restarted at PR Bot (2 bots reused before it)",
    );
    expect(screen.getByTestId("job-step-rerun-why")).toHaveTextContent(
      "Ran for real: Its earlier work couldn't be reused",
    );
  });

  it("one reused step opens to the checks that passed again (DASH-185)", async () => {
    withApi({
      goal: GOAL,
      job: {
        ...JOB,
        try: 2,
        status: "running",
        tries: [{ try: 1, status: "failed", steps: [JOB.steps[0]] }],
        steps: [
          {
            ...JOB.steps[0],
            reused: {
              fromTry: 1,
              checks: [
                { name: "Ticket is open", pass: true, reason: "exit 0" },
              ],
              approvals: ["You approve"],
            },
          },
          { ...JOB.steps[1], status: "running", goalId: null },
        ],
      },
    });
    render(<JobsPage workspaces={[{ id: 1, name: "Factory" }]} />);
    const steps = await screen.findAllByTestId("job-step");
    expect(steps[0]).toHaveTextContent(
      "Reused from try 1 · checks passed again",
    );
    fireEvent.click(within(steps[0]).getByText("Ticket Bot"));
    const box = await screen.findByTestId("job-step-reused");
    expect(box).toHaveTextContent(
      "Reused from try 1: its checks passed again, so it wasn't run.",
    );
    expect(box).toHaveTextContent("Ticket is open · exit 0");
    expect(box).toHaveTextContent("Approval reused: You approve");
  });
});

describe("ActivityFeed (DASH-168)", () => {
  const events = LOG.s2.slice(0, 4);
  it("shows edits with their change, refusals in red, and copies the log", async () => {
    const writes = [];
    Object.assign(navigator, {
      clipboard: { writeText: jest.fn(async (t) => writes.push(t)) },
    });
    render(<ActivityFeed events={events} live who="Coder" />);
    const lines = screen.getAllByTestId("job-log-line");
    expect(lines.map((l) => l.dataset.kind)).toEqual([
      "told",
      "edit",
      "refused",
    ]);
    expect(lines[1]).toHaveTextContent("Edited x.js +1 −1");
    fireEvent.click(within(lines[1]).getByText("show change"));
    expect(screen.getByTestId("job-log-diff")).toHaveTextContent("− a");
    expect(screen.getByTestId("job-log-diff")).toHaveTextContent("+ b");
    expect(lines[2].dataset.tone).toBe("bad");
    expect(lines[2]).toHaveTextContent("Refused: npx prettier · not allowed");
    expect(lines[2]).toHaveTextContent("Add it");
    fireEvent.click(within(lines[0]).getByText("see what it was told"));
    expect(screen.getByTestId("job-log-detail")).toHaveTextContent("Fix it");
    expect(screen.getByTestId("job-log-follow")).toHaveTextContent(
      "Following live · scroll up to pause",
    );
    fireEvent.click(screen.getByText("Copy log"));
    await waitFor(() =>
      expect(writes[0]).toMatch(/Edited x\.js\n {2}- a\n {2}\+ b/),
    );
  });

  it("pauses when scrolled up, and shows the newest lines until Show everything", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      n: i + 1,
      at: T0 + i * 1000,
      type: "tool",
      id: `t${i}`,
      name: "Read",
      input: { file_path: `f${i}.js` },
    }));
    render(<ActivityFeed events={many} live recent={12} />);
    expect(screen.getAllByTestId("job-log-line")).toHaveLength(12);
    fireEvent.click(screen.getByText("Show everything (20 tool calls)"));
    expect(screen.getAllByTestId("job-log-line")).toHaveLength(20);
    const list = screen.getByRole("list", { name: "Activity" });
    Object.defineProperty(list, "scrollHeight", {
      value: 1000,
      configurable: true,
    });
    Object.defineProperty(list, "clientHeight", {
      value: 100,
      configurable: true,
    });
    list.scrollTop = 0;
    fireEvent.scroll(list);
    expect(screen.getByTestId("job-log-follow")).toHaveTextContent(
      "Paused · scroll down to follow",
    );
  });

  it("says when nothing was kept", () => {
    render(<ActivityFeed events={[]} />);
    expect(screen.getByTestId("job-log-empty")).toHaveTextContent(
      "No activity was kept for this step.",
    );
  });
});

describe("CheckList (DASH-150)", () => {
  it("a check row opens on its whole line, not only its chevron (DASH-178)", () => {
    render(<CheckList goal={GOAL} now={T0 + 364000} />);
    const group = screen.getByTestId("check-row-fold-handoff");
    const line = within(group).getByTestId("check-line");
    expect(line).toHaveAttribute("role", "button");
    expect(line).toHaveAttribute("aria-expanded", "false");
    expect(within(group).queryByTestId("check-row-lock")).toBeNull();
    fireEvent.click(within(line).getByTestId("check-row-side"));
    expect(line).toHaveAttribute("aria-expanded", "true");
    expect(within(group).getByTestId("check-row-lock")).toBeInTheDocument();
    fireEvent.keyDown(line, { key: "Enter" });
    expect(within(group).queryByTestId("check-row-lock")).toBeNull();
  });

  it("a failed check shows why, its output and what it led to", () => {
    const goal = {
      ...GOAL,
      tasks: [
        {
          ...GOAL.tasks[0],
          status: "new",
          stepId: "step_work",
          round: 2,
          history: [
            ...GOAL.tasks[0].history,
            {
              stepId: "validate",
              status: "failed",
              round: 1,
              summary: "2 tests fail",
              evidence: [{ label: "output", value: "FAIL x" }],
              to: "new",
              at: T0 + 400000,
            },
          ],
        },
      ],
    };
    render(<CheckList goal={goal} now={T0 + 401000} />);
    expect(screen.getByTestId("job-check-list-title")).toHaveTextContent(
      "Checks · try 2 of 3 · after it answers",
    );
    const earlier = screen.getByTestId("check-earlier-try");
    expect(earlier).toHaveTextContent(
      "Try 1: Validate passes failed · 2 tests fail",
    );
    expect(earlier).toHaveTextContent(
      "Coder was told what failed and tried again.",
    );
    fireEvent.click(within(earlier).getByText("Show its output"));
    expect(earlier).toHaveTextContent("FAIL x");
    expect(
      screen
        .getAllByTestId(/^check-row-(?!side)/)
        .every((r) => r.dataset.state === "waiting"),
    ).toBe(true);
  });
});

describe("RunStepLog (DASH-168)", () => {
  it("a run in the bot's Activity opens its whole step log, and its job", async () => {
    withApi();
    const opened = [];
    const on = (e) => opened.push(e.detail);
    window.addEventListener("dash:open-page", on);
    render(<RunStepLog log={{ jobId: "job_1", stepId: "s2" }} />);
    const log = await screen.findByTestId("run-step-log");
    await waitFor(() =>
      expect(within(log).getAllByTestId("job-log-line").length).toBeGreaterThan(
        3,
      ),
    );
    expect(log).toHaveTextContent("Edited x.js");
    fireEvent.click(within(log).getByText("Open the job"));
    expect(opened).toEqual([{ page: "jobs", jobId: "job_1" }]);
    window.removeEventListener("dash:open-page", on);
  });
});

describe("ActivityFeed: a self-test's skip, and the rail's brief feed (DASH-177)", () => {
  const told =
    "Skipped in a test: transitionJiraIssue on Atlassian MCP wasn't called (it could change something). Carry on with the rest of your task.";
  const skipped = [
    {
      n: 1,
      at: T0,
      type: "tool",
      id: "t1",
      name: "mcp__claude_ai_Atlassian_MCP__transitionJiraIssue",
      input: { issueIdOrKey: "DASH-141" },
    },
    {
      n: 2,
      at: T0,
      type: "result",
      id: "t1",
      ok: true,
      skipped: "self-test",
      output: told,
    },
  ];

  it("says skipped in this self-test, muted, with what it was told behind a link", () => {
    render(<ActivityFeed events={skipped} />);
    const [line] = screen.getAllByTestId("job-log-line");
    expect(line.dataset.tone).toBeUndefined();
    expect(line).toHaveTextContent("skipped in this self-test");
    expect(line).not.toHaveTextContent("failed");
    expect(screen.getByTestId("job-log-skip-note")).toHaveTextContent(
      "Not run in a self-test: it would change something in Jira",
    );
    // Not an output box: what Dash told the bot is behind the link.
    expect(screen.queryByTestId("job-log-output")).toBeNull();
    expect(screen.queryByText(/Carry on with the rest/)).toBeNull();
    fireEvent.click(within(line).getByText("see what it was told"));
    expect(screen.getByTestId("job-log-detail")).toHaveTextContent(
      "Carry on with the rest of your task",
    );
  });

  it("brief: the newest lines only, one line each, no output and no scroll box", () => {
    const many = Array.from({ length: 8 }, (_, i) => [
      {
        n: i * 2 + 1,
        at: T0 + i * 1000,
        type: "tool",
        id: `c${i}`,
        name: "Bash",
        input: { command: `npm run step${i}` },
      },
      {
        n: i * 2 + 2,
        at: T0 + i * 1000,
        type: "result",
        id: `c${i}`,
        ok: true,
        output: "lots\nof\noutput",
      },
    ]).flat();
    render(<ActivityFeed events={many} live recent={3} brief />);
    const lines = screen.getAllByTestId("job-log-line");
    expect(lines).toHaveLength(3);
    expect(lines[2]).toHaveTextContent("npm run step7");
    const list = screen.getByTestId("job-log");
    expect(list.className).not.toMatch(/overflow|max-h/);
    expect(list.querySelector(".truncate")).not.toBeNull();
    expect(screen.queryByTestId("job-log-output")).toBeNull();
    expect(screen.queryByText("Show output")).toBeNull();
    expect(screen.queryByText("Copy log")).toBeNull();
  });
});

// DASH-183: Copy log copied nothing — the app refuses navigator.clipboard
// (its permission handler allows only notifications).
describe("Copy log and long outputs (DASH-183)", () => {
  const events = [
    {
      n: 1,
      at: T0,
      type: "tool",
      id: "c1",
      name: "Bash",
      input: { command: "npm run ci" },
    },
    {
      n: 2,
      at: T0 + 1000,
      type: "result",
      id: "c1",
      ok: false,
      output: "Exit code 1\nmany lines\nFAIL src/a.test.js\nTests: 1 failed",
    },
  ];
  const refused = () =>
    Object.assign(navigator, {
      clipboard: {
        writeText: jest.fn(() => Promise.reject(new Error("NotAllowedError"))),
      },
    });
  let exec;
  beforeEach(() => {
    exec = document.execCommand;
  });
  afterEach(() => {
    delete window.mainApi;
    document.execCommand = exec;
  });

  it("copies the whole log with the app's clipboard and says Copied", async () => {
    refused();
    const writes = [];
    window.mainApi = {
      clipboard: { writeText: jest.fn((t) => writes.push(t) && true) },
    };
    render(<ActivityFeed events={events} who="Coder" />);
    fireEvent.click(screen.getByText("Copy log"));
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(writes[0]).toMatch(/npm run ci/);
    expect(writes[0]).toMatch(/FAIL src\/a\.test\.js\n {4}Tests: 1 failed/);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });

  it("falls back to the copy command when the browser's clipboard is refused", async () => {
    refused();
    let copiedText = null;
    document.execCommand = jest.fn((cmd) => {
      copiedText = document.activeElement && document.activeElement.value;
      return cmd === "copy";
    });
    expect(await copyText("the log")).toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith("copy");
    expect(copiedText).toBe("the log");
    // The hidden box is gone.
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("says Couldn't copy when nothing works", async () => {
    refused();
    document.execCommand = jest.fn(() => false);
    render(<ActivityFeed events={events} who="Coder" />);
    fireEvent.click(screen.getByText("Copy log"));
    expect(await screen.findByText("Couldn't copy")).toBeInTheDocument();
  });

  it("shows a long output's failure lines first, the rest behind Show all", () => {
    const text = [
      "> ci",
      "console.error Warning: not wrapped in act(...)",
      "FAIL src/a.test.js",
      "  ✕ copies the log (20 ms)",
      ...Array.from({ length: 30 }, (_, i) => `ok line ${i}`),
      "Tests: 1 failed, 9 passed",
    ].join("\n");
    render(<OutputBox text={text} lines={6} />);
    const fails = screen.getByTestId("job-log-output-failures");
    expect(fails).toHaveTextContent("2 lines mark a failure:");
    expect(fails).toHaveTextContent("FAIL src/a.test.js");
    expect(fails).toHaveTextContent("✕ copies the log");
    expect(fails).not.toHaveTextContent("console.error");
    // The tail already shows the summary: not listed twice.
    expect(fails).not.toHaveTextContent("Tests: 1 failed");
    expect(screen.getByTestId("job-log-output-text")).toHaveTextContent(
      "Tests: 1 failed, 9 passed",
    );
    fireEvent.click(screen.getByText("Show all"));
    expect(screen.queryByTestId("job-log-output-failures")).toBeNull();
    expect(screen.getByTestId("job-log-output-text")).toHaveTextContent(
      "ok line 0",
    );
  });

  it("failureLines skips noise and lines saying nothing failed", () => {
    expect(
      failureLines(
        "PASS a\n# fail 0\nTests: 0 failed\nnot ok 1 - b\nTypeError: x\nnot ok 1 - b",
      ),
    ).toEqual(["not ok 1 - b", "TypeError: x"]);
  });
});
