/**
 * Jobs (DASH-31): the words for a job, the Jobs page across every
 * dashboard, and the strip under a lead's answer.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { JobsPage } from "./JobsPage";
import { QUESTION_CUT } from "./NeedsYouCards";

import { useJobs } from "../../hooks/useJobs";
import { JobStrip, jobForConversation, stepsLine } from "./JobStrip";
import {
  JOB_STATUS,
  aheadText,
  filterJobs,
  groupByDashboard,
  jobCounts,
  jobTitleText,
  workspaceText,
  ordinalText,
  queueText,
  startedByText,
  triesText,
  whyText,
} from "./jobText";

/**
 * Open every folded step of the job shown (DASH-168: a done bot folds to
 * one line, like the Build log's).
 */
async function openSteps(root) {
  const rows = await within(root).findAllByTestId("job-step");
  for (const row of rows) {
    const b = row.querySelector(
      ':scope > [data-testid="build-log-row-head"][aria-expanded="false"]',
    );
    if (b) fireEvent.click(b);
  }
}

const T = "2026-11-21T11:38:00.000Z";
const JOBS = [
  {
    id: "job_a",
    workspaceId: "1",
    leadId: "lead1",
    leadName: "Woodworking Lead",
    title: "Walnut U desk, 60 inches wide",
    startedBy: { kind: "task", label: "slack" },
    conversationId: "conv_1",
    status: "running",
    createdAt: T,
    updatedAt: T,
    steps: [
      {
        id: "s1",
        botId: "lead1",
        botName: "Woodworking Lead",
        status: "done",
        why: { kind: "task", label: "slack" },
      },
      {
        id: "s2",
        botId: "des",
        botName: "Designer",
        status: "done",
        why: { kind: "asked", by: "Woodworking Lead" },
      },
      {
        id: "s3",
        botId: "dra",
        botName: "Drafter",
        status: "running",
        why: { kind: "handon", by: "Designer", label: "Completed" },
      },
    ],
  },
  {
    id: "job_b",
    workspaceId: "1",
    leadId: "lead1",
    leadName: "Woodworking Lead",
    title: "Spool shelf",
    startedBy: { kind: "you" },
    status: "needs-you",
    createdAt: T,
    updatedAt: T,
    steps: [
      {
        id: "s4",
        botId: "dra",
        botName: "Drafter",
        status: "needs-you",
        waiting: "paused",
        summary:
          "Drafter is paused, so it hasn't started. Turn it on and it starts.",
      },
    ],
  },
  {
    id: "job_c",
    request: "Write today's brief from my inbox.",
    workspaceId: "2",
    leadId: "lead2",
    leadName: "Brief Lead",
    title: "Daily brief",
    startedBy: { kind: "you" },
    status: "failed",
    createdAt: T,
    updatedAt: T,
    endedAt: T,
    steps: [
      { id: "s5", botId: "inbox", botName: "Inbox Reader", status: "failed" },
    ],
  },
];
const WORKSPACES = [
  { id: 1, name: "Woodworking Projects" },
  { id: 2, name: "Morning Brief" },
];

function withApi(jobs = JOBS) {
  const calls = { resume: [], stop: [], del: [] };
  window.mainApi = {
    bots: {
      listJobs: jest.fn(async () => jobs),
      getJob: jest.fn(async (id) => {
        const j = jobs.find((x) => x.id === id);
        return (
          j && {
            ...j,
            steps: j.steps.map((s) => ({
              ...s,
              summary: s.summary || `${s.botName} said something.`,
            })),
          }
        );
      }),
      stopJob: jest.fn(async (id) => calls.stop.push(id)),
      deleteJob: jest.fn(async (id) => {
        calls.del.push(id);
        return { ok: true };
      }),
      resumeBot: jest.fn(async (id) => calls.resume.push(id)),
      askLead: jest.fn(async (id, q) => {
        calls.asked = [id, q];
        return { status: "completed" };
      }),
      onJobsChanged: jest.fn(() => "1"),
      removeListener: jest.fn(),
    },
  };
  return calls;
}
afterEach(() => {
  delete window.mainApi;
});

describe("jobText", () => {
  it("says who started a job and why each step ran", () => {
    expect(startedByText(JOBS[0])).toBe("Task from slack");
    expect(startedByText(JOBS[1])).toBe("You, in Woodworking Lead");
    expect(whyText(JOBS[0].steps[1].why)).toBe("Asked by Woodworking Lead");
    // A chain that starts from one of the team's bots (DASH-70).
    expect(
      startedByText({
        leadId: null,
        leadName: "Ticket Bot",
        startedBy: { kind: "schedule", label: "Ticket Bot" },
      }),
    ).toBe("Ticket Bot on its schedule");
    expect(
      startedByText({
        leadId: null,
        startedBy: { kind: "you", label: "Ticket Bot" },
      }),
    ).toBe("You ran Ticket Bot");
    expect(whyText({ kind: "schedule" })).toBe("On its schedule");
    expect(whyText(JOBS[0].steps[2].why)).toBe("Handed on by Designer");
  });
  it("counts, filters and groups by dashboard", () => {
    expect(jobCounts(JOBS)).toMatchObject({
      running: 1,
      needsYou: 1,
      failed: 1,
    });
    expect(filterJobs(JOBS, "needs-you").map((j) => j.id)).toEqual(["job_b"]);
    expect(
      groupByDashboard(JOBS, WORKSPACES).map((g) => [g.name, g.jobs.length]),
    ).toEqual([
      ["Woodworking Projects", 2],
      ["Morning Brief", 1],
    ]);
  });
});

describe("a job run again (DASH-165)", () => {
  it("says which try it is and how the one before ended", () => {
    expect(triesText({ try: 1 })).toBe("");
    expect(triesText({})).toBe("");
    expect(
      triesText({
        try: 2,
        tries: [
          {
            try: 1,
            status: "failed",
            failedAt: { botName: "Coder", summary: "No workspace" },
          },
        ],
      }),
    ).toBe("Try 2 · try 1 failed at Coder: No workspace");
    expect(triesText({ try: 3, tries: [{ try: 2, status: "stopped" }] })).toBe(
      "Try 3 · try 2 was stopped",
    );
  });
});

describe("a job's work item (DASH-100)", () => {
  const withItem = {
    ...JOBS[0],
    title: "Ask the Ticket Bot to take the next ticket",
    item: {
      id: "DASH-93",
      title: "Slugs drop accented letters",
      url: "https://example.atlassian.net/browse/DASH-93",
    },
    workspace: { dir: "/w/DashFactory/DASH-93", branch: "fix/DASH-93-x" },
  };

  it("names the job by its item, else what was asked", () => {
    expect(jobTitleText(withItem)).toBe(
      "DASH-93 · Slugs drop accented letters",
    );
    expect(jobTitleText({ ...withItem, item: { id: "DASH-93" } })).toBe(
      "DASH-93 · Ask the Ticket Bot to take the next ticket",
    );
    expect(jobTitleText(JOBS[0])).toBe(JOBS[0].title);
    expect(workspaceText(withItem)).toBe(
      "/w/DashFactory/DASH-93 on fix/DASH-93-x",
    );
    expect(workspaceText(JOBS[0])).toBe("");
  });

  it("a self-test's title follows the ticket's summary once it's known (DASH-177)", () => {
    const test = {
      ...JOBS[0],
      test: true,
      title: "Test: Ticket Bot on DASH-141",
      item: { id: "DASH-141" },
    };
    expect(jobTitleText(test)).toBe("Test · DASH-141 · Ticket Bot");
    expect(
      jobTitleText({
        ...test,
        item: { id: "DASH-141", title: "Fix the wizard" },
      }),
    ).toBe("Test · DASH-141 · Fix the wizard");
  });

  it("the Jobs page shows it, with a link and the workspace", async () => {
    withApi([withItem, ...JOBS.slice(1)]);
    render(<JobsPage workspaces={WORKSPACES} />);
    const rows = await screen.findAllByTestId("job-row");
    const row = rows.find((r) =>
      within(r).queryByText("DASH-93 · Slugs drop accented letters"),
    );
    fireEvent.click(within(row).getByRole("button"));
    const detail = await screen.findByTestId("job-detail");
    // Its work item is its Result's link (DASH-302) while no PR is.
    expect(within(detail).getByTestId("job-result-link")).toHaveTextContent(
      "Open DASH-93",
    );
    expect(within(detail).getByTestId("job-workspace")).toHaveTextContent(
      "Workspace: /w/DashFactory/DASH-93 on fix/DASH-93-x",
    );
  });
});

describe("JobsPage", () => {
  it("lists every dashboard's jobs, each row saying where it is; the first opens with each step", async () => {
    withApi();
    render(<JobsPage workspaces={WORKSPACES} />);
    const rows = await screen.findAllByTestId("job-row");
    expect(rows).toHaveLength(3);
    // Grouped by status (DASH-302): Needs you, Running, …, Failed.
    expect(
      screen.getAllByTestId("job-group-label").map((l) => l.textContent),
    ).toEqual(["Needs you", "Running", "Failed"]);
    // Each row: its title, then "<dashboard> · <bot>"; no bot chain.
    expect(rows[1]).toHaveTextContent(
      "Walnut U desk, 60 inches wide" + "Woodworking Projects · Drafter",
    );
    expect(rows[2]).toHaveTextContent("Morning Brief · Inbox Reader");
    expect(within(rows[1]).queryByText("Designer")).toBeNull();
    // The first (Needs you) opens; the running one on a click.
    expect(await screen.findByTestId("job-detail")).toHaveTextContent(
      "Spool shelf",
    );
    fireEvent.click(within(rows[1]).getByRole("button"));
    await waitFor(() =>
      expect(screen.getByTestId("job-detail")).toHaveTextContent(
        "Walnut U desk",
      ),
    );
    const detail = screen.getByTestId("job-detail");
    // A running step shows its activity; what it said opens on request.
    fireEvent.click(await within(detail).findByText("What Drafter said"));
    await waitFor(() =>
      expect(
        within(detail).getByText("Drafter said something."),
      ).toBeInTheDocument(),
    );
    expect(
      within(detail).getByText("Handed on by Designer"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Needs you · 1/ }),
    ).toBeInTheDocument();
  });

  it("a job waiting on a paused bot offers to turn it on; a running one can be stopped", async () => {
    const calls = withApi();
    render(<JobsPage workspaces={WORKSPACES} />);
    // Spool shelf needs you: it's the one open.
    fireEvent.click(
      await screen.findByRole("button", { name: "Resume Drafter" }),
    );
    expect(calls.resume).toEqual(["dra"]);
    fireEvent.click(
      screen.getByRole("button", { name: /^Walnut U desk, 60 inches wide/ }),
    );
    const stop = await screen.findByRole("button", { name: "Stop job" });
    // In the header, by the title, above its steps (DASH-175).
    const detail = screen.getByTestId("job-detail");
    const log = within(detail).queryByTestId("job-build-log");
    if (log) {
      expect(
        stop.compareDocumentPosition(log) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(
      stop.compareDocumentPosition(
        within(detail).getByTestId("job-start-line"),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(stop);
    expect(calls.stop).toEqual(["job_a"]);
  });

  it("a finished job is deleted only after you say yes", async () => {
    const calls = withApi();
    render(<JobsPage workspaces={WORKSPACES} />);
    fireEvent.click(
      await screen.findByRole("button", { name: /^Daily brief/ }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Delete job" }));
    expect(calls.del).toEqual([]);
    expect(screen.getByText("Delete this job?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(calls.del).toEqual(["job_c"]));
  });

  it("no jobs: says what makes one", async () => {
    withApi([]);
    render(<JobsPage workspaces={WORKSPACES} />);
    expect(await screen.findByText("No jobs yet")).toBeInTheDocument();
  });
});

describe("JobStrip", () => {
  it("finds the conversation's job and says each step", () => {
    expect(jobForConversation(JOBS, "conv_1").id).toBe("job_a");
    expect(jobForConversation(JOBS, "nope")).toBeNull();
    expect(stepsLine(JOBS[0])).toBe(
      "Woodworking Lead done · Designer done · Drafter running",
    );
  });

  it("shows under the lead's answer and opens the job on the Jobs page", async () => {
    withApi();
    const opened = [];
    const onPage = (e) => opened.push(e.detail);
    window.addEventListener("dash:open-page", onPage);
    render(<JobStrip conversationId="conv_1" workspaceId="1" />);
    const strip = await screen.findByTestId("job-strip");
    expect(within(strip).getByText("Running")).toBeInTheDocument();
    fireEvent.click(within(strip).getByRole("button", { name: "See the job" }));
    expect(opened).toEqual([{ page: "jobs", jobId: "job_a" }]);
    window.removeEventListener("dash:open-page", onPage);
  });

  it("once the chat has moved on, a done job goes; a running one stays", async () => {
    withApi();
    window.mainApi.bots.listJobs.mockResolvedValue([
      { ...JOBS[0], id: "job_x", conversationId: "conv_x", status: "done" },
      JOBS[0],
    ]);
    const { unmount } = render(
      <JobStrip conversationId="conv_x" workspaceId="1" />,
    );
    expect(await screen.findByTestId("job-strip")).toHaveTextContent("Done");
    unmount();
    render(
      <>
        <JobStrip conversationId="conv_x" workspaceId="1" atAnswer={false} />
        <JobStrip conversationId="conv_1" workspaceId="1" atAnswer={false} />
      </>,
    );
    expect(await screen.findByTestId("job-strip")).toHaveTextContent("Running");
  });

  it("nothing for a question the lead answered; a job still going stays (DASH-370)", () => {
    const question = {
      id: "job_q",
      leadId: "lead1",
      conversationId: "conv_1",
      startedBy: { kind: "you" },
      status: "done",
      steps: [{ botId: "lead1", status: "done" }],
    };
    expect(jobForConversation([question], "conv_1")).toBeNull();
    // Asked while the conversation's job runs, or after it ended.
    expect(jobForConversation([question, JOBS[0]], "conv_1").id).toBe("job_a");
    expect(
      jobForConversation([question, { ...JOBS[0], status: "done" }], "conv_1"),
    ).toBeNull();
    // Another bot joined it: a job.
    const asked = {
      ...question,
      steps: [...question.steps, { botId: "des", status: "running" }],
    };
    expect(jobForConversation([asked], "conv_1").id).toBe("job_q");
  });

  it("nothing when the conversation started no job", async () => {
    withApi();
    const { container } = render(
      <JobStrip conversationId="other" workspaceId="1" />,
    );
    await waitFor(() =>
      expect(window.mainApi.bots.listJobs).toHaveBeenCalled(),
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("useJobs", () => {
  it("work: asks for jobs without questions, and drops any it's sent (DASH-370)", async () => {
    withApi([
      {
        id: "q",
        leadId: "l",
        startedBy: { kind: "you" },
        status: "done",
        steps: [{ botId: "l" }],
      },
      JOBS[0],
    ]);
    const Probe = () => {
      const { jobs } = useJobs(null, { limit: 5, work: true });
      return <span data-testid="ids">{jobs.map((j) => j.id).join()}</span>;
    };
    render(<Probe />);
    await waitFor(() =>
      expect(screen.getByTestId("ids")).toHaveTextContent(/^job_a$/),
    );
    expect(window.mainApi.bots.listJobs).toHaveBeenCalledWith(null, {
      open: false,
      limit: 5,
      work: true,
    });
  });

  it("refreshes for its own dashboard's changes only — the preload hands over the payload alone", async () => {
    withApi();
    let fire = null;
    window.mainApi.bots.onJobsChanged = jest.fn((cb) => {
      fire = cb;
      return "1";
    });
    const Probe = () => {
      const { jobs } = useJobs("1");
      return <span data-testid="n">{jobs.length}</span>;
    };
    render(<Probe />);
    await waitFor(() =>
      expect(window.mainApi.bots.listJobs).toHaveBeenCalledTimes(1),
    );
    fire({ jobId: "job_x", workspaceId: "2", status: "running" });
    await new Promise((r) => setTimeout(r, 10));
    expect(window.mainApi.bots.listJobs).toHaveBeenCalledTimes(1);
    fire({ jobId: "job_a", workspaceId: "1", status: "done" });
    await waitFor(() =>
      expect(window.mainApi.bots.listJobs).toHaveBeenCalledTimes(2),
    );
  });
});

describe("Search and Run again", () => {
  it("search finds jobs by what was asked or a bot in them", async () => {
    withApi();
    render(<JobsPage workspaces={WORKSPACES} />);
    await screen.findAllByTestId("job-row");
    fireEvent.change(screen.getByPlaceholderText("Search jobs"), {
      target: { value: "inbox reader" },
    });
    const rows = await screen.findAllByTestId("job-row");
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText("Daily brief")).toBeInTheDocument();
  });

  it("a failed job runs again: its lead is asked the same thing", async () => {
    const calls = withApi();
    render(<JobsPage workspaces={WORKSPACES} />);
    fireEvent.click(
      await screen.findByRole("button", { name: /^Daily brief/ }),
    );
    // One Run again, in the header (DASH-302): the job again (DASH-165);
    // an app without its handler asks the lead the same thing as a new job.
    expect(
      screen.queryByRole("button", { name: "Run the job again" }),
    ).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Run again" }));
    await waitFor(() => expect(calls.asked[0]).toBe("lead2"));
    expect(calls.asked[1]).toMatch(/^Write today's brief from my inbox\./);
    expect(
      await screen.findByText(/starting again — it shows as a new job/),
    ).toBeInTheDocument();
  });

  it("a running job can't be run again", async () => {
    withApi();
    render(<JobsPage workspaces={WORKSPACES} />);
    await screen.findByTestId("job-detail");
    expect(screen.queryByRole("button", { name: "Run again" })).toBeNull();
  });
});

describe("Queued jobs (DASH-81)", () => {
  const QUEUED = {
    id: "job_q",
    workspaceId: "1",
    leadId: "lead1",
    leadName: "Woodworking Lead",
    title: "Cherry side table",
    startedBy: { kind: "task", label: "slack" },
    status: "queued",
    queue: {
      position: 2,
      waitingFor: {
        id: "job_a",
        title: "Walnut U desk, 60 inches wide",
        status: "needs-you",
      },
    },
    createdAt: T,
    updatedAt: T,
    steps: [],
  };

  it("says where a queued job is in line, and what's ahead of it", () => {
    expect(queueText(QUEUED)).toBe(
      "2nd in line · after “Walnut U desk, 60 inches wide”, which needs you",
    );
    expect(
      queueText({ ...QUEUED, queue: { position: 1, waitingFor: null } }),
    ).toBe("Next in line");
    expect(queueText(JOBS[0])).toBe("");
    expect(aheadText(QUEUED)).toBe("Queued · 2 ahead");
    expect(ordinalText(11)).toBe("11th");
    expect(ordinalText(23)).toBe("23rd");
    expect(JOB_STATUS.queued).toBe("Queued");
    expect(jobCounts([QUEUED, ...JOBS]).queued).toBe(1);
    expect(filterJobs([QUEUED, ...JOBS], "queued")).toEqual([QUEUED]);
  });

  it("the Jobs page shows it Queued with its place, and it can be taken out of the queue", async () => {
    const calls = withApi([QUEUED, ...JOBS]);
    render(<JobsPage workspaces={WORKSPACES} />);
    // Under Queued (DASH-302), after Needs you and Running.
    await screen.findAllByTestId("job-row");
    expect(
      screen.getAllByTestId("job-group-label").map((l) => l.textContent),
    ).toEqual(["Needs you", "Running", "Queued", "Failed"]);
    fireEvent.click(
      await screen.findByRole("button", { name: /^Cherry side table/ }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("job-detail")).toHaveTextContent(
        "Cherry side table",
      ),
    );
    const detail = screen.getByTestId("job-detail");
    expect(within(detail).getByTestId("status-badge")).toHaveTextContent(
      "Queued",
    );
    expect(
      within(detail).getByText(/Waiting its turn: 2nd in line/),
    ).toBeInTheDocument();
    fireEvent.click(
      within(detail).getByRole("button", { name: "Take out of the queue" }),
    );
    expect(calls.stop).toEqual(["job_q"]);
    expect(
      within(detail).queryByRole("button", { name: "Stop job" }),
    ).toBeNull();
  });
});

describe("a team's self-test job (DASH-109)", () => {
  it("is marked in its title, and lists what it skipped", () => {
    const { jobTitleText, skippedLines } = require("./jobText");
    const job = {
      test: true,
      title: "Test: Ticket Bot on DASH-97",
      item: { id: "DASH-97", title: "Slugs" },
      skippedInTest: [
        {
          botName: "Reporter",
          tool: "addOrEditJiraIssueComment",
          server: "Atlassian MCP",
          args: '{"x":1}',
        },
      ],
    };
    expect(jobTitleText(job)).toBe("Test · DASH-97 · Slugs");
    expect(skippedLines(job)).toEqual([
      'Reporter: addOrEditJiraIssueComment on Atlassian MCP {"x":1}',
    ]);
    expect(skippedLines({ ...job, test: false })).toEqual([]);
  });
});

describe("what a step needs from you, on the job page (DASH-113)", () => {
  const flow = {
    kind: "bot-checks",
    botId: "pr",
    steps: [
      { id: "step_work", kind: "bot", name: "PR Bot", botId: "pr" },
      { id: "step_you", kind: "you", name: "You approve" },
    ],
  };
  const work = {
    stepId: "step_work",
    status: "passed",
    botName: "PR Bot",
    round: 1,
    at: T,
    output: { answer: "Opened the plan." },
  };
  const goalFor = (taskStatus, extra = []) => ({
    id: "g1",
    workspaceId: "1",
    title: "PR Bot: the plan",
    flow,
    createdAt: T,
    tasks: [
      {
        id: "t1",
        status: taskStatus,
        stepId: "step_you",
        round: 1,
        history: [work, ...extra],
      },
    ],
  });
  const jobWith = (step) => ({
    id: "job_x",
    workspaceId: "1",
    leadId: "lead1",
    leadName: "Code Lead",
    title: "Fix the slug",
    startedBy: { kind: "you" },
    status: step.status === "needs-you" ? "needs-you" : "running",
    createdAt: T,
    updatedAt: T,
    steps: [
      {
        id: "s1",
        botId: "pr",
        botName: "PR Bot",
        why: { kind: "handon", by: "Coder" },
        ...step,
      },
    ],
  });

  // A live mainApi: jobs-changed, goals:changed and approvals-changed
  // listeners kept, so a test can move things on while the page is open.
  function liveApi({ job, goal = null, approvals = [] }) {
    const state = { job, goal, approvals };
    const jobFns = [];
    const goalFns = [];
    const apprFns = [];
    const calls = { taskAction: [], approve: [], resume: [] };
    window.mainApi = {
      on: jest.fn((ch, fn) => {
        if (ch === "goals:changed") goalFns.push(fn);
        return String(goalFns.length);
      }),
      removeListener: jest.fn(),
      goals: {
        get: jest.fn(async () => state.goal),
        taskAction: jest.fn(async (taskId, action) => {
          calls.taskAction.push([taskId, action]);
          return { ok: true };
        }),
      },
      bots: {
        listJobs: jest.fn(async () => [state.job]),
        getJob: jest.fn(async () => state.job),
        listApprovals: jest.fn(async () => state.approvals),
        approve: jest.fn(async (id, d) => {
          calls.approve.push([id, d]);
          return { ok: true };
        }),
        resumeBot: jest.fn(async (id) => calls.resume.push(id)),
        get: jest.fn(async (id) => ({
          id,
          name: "PR Bot",
          workspaceId: "1",
          checks: {
            steps: [{ id: "step_you", kind: "you", name: "You approve" }],
          },
        })),
        list: jest.fn(async () => []),
        save: jest.fn(async (d) => {
          calls.save = (calls.save || []).concat([d]);
          return d;
        }),
        onJobsChanged: jest.fn((fn) => {
          jobFns.push(fn);
          return "j";
        }),
        onApprovalsChanged: jest.fn((fn) => {
          apprFns.push(fn);
          return "a";
        }),
        removeListener: jest.fn(),
      },
    };
    const move = async ({ job: j, goal: g, approvals: a }) => {
      const { act } = require("@testing-library/react");
      await act(async () => {
        if (j) state.job = j;
        if (g) state.goal = g;
        if (a) state.approvals = a;
        if (j) jobFns.forEach((fn) => fn({ jobId: j.id, workspaceId: "1" }));
        if (g) goalFns.forEach((fn) => fn({}, { goalId: g.id }));
        if (a) apprFns.forEach((fn) => fn({ approvals: a }));
      });
    };
    return { calls, move };
  }

  it("a step that starts waiting while the page is open shows its action, without remounting", async () => {
    const { move, calls } = liveApi({
      job: jobWith({ status: "checking", goalId: "g1" }),
      goal: goalFor("new"),
    });
    render(<JobsPage workspaces={WORKSPACES} />);
    const detail = await screen.findByTestId("job-detail");
    await within(detail).findByTestId("job-step");
    expect(screen.queryByTestId("job-waiting")).toBeNull();
    expect(screen.queryByTestId("job-needs-you")).toBeNull();
    // Its "you" check comes up: the job and its goal change.
    await move({
      job: jobWith({ status: "needs-you", goalId: "g1" }),
      goal: goalFor("ready"),
    });
    const card = await within(detail).findByTestId("job-waiting");
    // The same detail, not a new one.
    expect(screen.getByTestId("job-detail")).toBe(detail);
    expect(screen.getByTestId("job-needs-you")).toHaveTextContent(
      "PR Bot is waiting for you",
    );
    fireEvent.click(within(card).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.taskAction).toEqual([["t1", "done"]]));
    // Approved: the step updates in place.
    await move({
      job: jobWith({ status: "done", goalId: "g1" }),
      goal: goalFor("done"),
    });
    await waitFor(() => expect(screen.queryByTestId("job-waiting")).toBeNull());
  });

  it("a tool approval that arrives while it runs shows Allow once / Deny on the step", async () => {
    const { move, calls } = liveApi({ job: jobWith({ status: "running" }) });
    render(<JobsPage workspaces={WORKSPACES} />);
    await screen.findByTestId("job-detail");
    expect(screen.queryByTestId("job-approval")).toBeNull();
    await move({
      approvals: [
        {
          id: "appr_1",
          request: {
            botId: "pr",
            serverName: "GitHub",
            toolName: "create_pull_request",
            input: { title: "Fix the slug" },
          },
        },
      ],
    });
    const card = await screen.findByTestId("job-approval");
    expect(screen.getByTestId("job-needs-you")).toHaveTextContent(
      "PR Bot asks to use a tool",
    );
    fireEvent.click(within(card).getByRole("button", { name: "Allow once" }));
    await waitFor(() =>
      expect(calls.approve).toEqual([["appr_1", { allow: true }]]),
    );
    await move({ approvals: [] });
    await waitFor(() =>
      expect(screen.queryByTestId("job-approval")).toBeNull(),
    );
    expect(
      within(screen.getByTestId("job-detail")).queryByText("Deny"),
    ).toBeNull();
  });

  it("a handoff ask shows its question and an answer box", async () => {
    const { calls } = liveApi({
      job: jobWith({
        status: "needs-you",
        goalId: "g1",
        summary: "It asks: Which branch?",
      }),
      goal: goalFor("needs-you", [
        {
          stepId: "step_handoff",
          status: "needs-you",
          ask: "Which branch?",
          round: 1,
          at: T,
        },
      ]),
    });
    render(<JobsPage workspaces={WORKSPACES} />);
    const card = await screen.findByTestId("job-asking");
    expect(within(card).getByTestId("job-question")).toHaveTextContent(
      "Which branch?",
    );
    expect(screen.getByTestId("job-needs-you")).toHaveTextContent(
      "PR Bot asks you a question",
    );
    fireEvent.change(within(card).getByRole("textbox"), {
      target: { value: "main" },
    });
    fireEvent.click(within(card).getByRole("button", { name: "Send answer" }));
    await waitFor(() =>
      expect(calls.taskAction).toEqual([
        ["t1", { type: "answer", reason: "main" }],
      ]),
    );
  });

  it("a long question scrolls in its own box, and a shortened one says so (DASH-207)", async () => {
    const { QUESTION_CUT_MARK } = require("../../../electron/bots/botHandoff");
    expect(QUESTION_CUT).toBe(QUESTION_CUT_MARK);
    const body = Array.from({ length: 400 }, (_, i) => `Line ${i}: why?`)
      .join("\n")
      .slice(0, 8000);
    liveApi({
      job: jobWith({ status: "needs-you", goalId: "g1" }),
      goal: goalFor("needs-you", [
        {
          stepId: "step_handoff",
          status: "needs-you",
          ask: `${body}${QUESTION_CUT_MARK}`,
          round: 1,
          at: T,
        },
      ]),
    });
    render(<JobsPage workspaces={WORKSPACES} />);
    const card = await screen.findByTestId("job-asking");
    const box = within(card).getByTestId("job-question");
    expect(box).toHaveClass("max-h-72");
    expect(box).toHaveClass("overflow-y-auto");
    expect(within(card).getByTestId("job-question-cut")).toHaveTextContent(
      "shortened",
    );
    expect(within(card).getByRole("textbox")).toBeInTheDocument();
    expect(
      within(card).getByRole("button", { name: "Send answer" }),
    ).toBeInTheDocument();
    expect(within(card).queryByTestId("job-question-full")).toBeNull();
    fireEvent.click(
      within(card).getByRole("button", { name: "Show PR Bot's full answer" }),
    );
    expect(within(card).getByTestId("job-question-full")).toHaveTextContent(
      "Opened the plan.",
    );
  });

  it("a 'you' check offers Approve and Send back with a note", async () => {
    const { calls } = liveApi({
      job: jobWith({ status: "needs-you", goalId: "g1" }),
      goal: goalFor("ready"),
    });
    render(<JobsPage workspaces={WORKSPACES} />);
    const card = await screen.findByTestId("job-waiting");
    // The shared approval card (DASH-330): its summary, then the note.
    expect(card).toHaveTextContent("Opened the plan.");
    fireEvent.click(within(card).getByRole("button", { name: "Send back…" }));
    fireEvent.change(within(card).getByRole("textbox"), {
      target: { value: "Smaller." },
    });
    fireEvent.click(within(card).getByRole("button", { name: "Send back" }));
    await waitFor(() =>
      expect(calls.taskAction).toEqual([
        ["t1", { type: "send-back", reason: "Smaller." }],
      ]),
    );
  });

  it("a plan's handoff shows as the card's summary and numbered steps, never the raw block (DASH-330)", async () => {
    const answer = [
      "Confirmed. Let me check for existing tests, then comment.",
      "```json",
      JSON.stringify({
        status: "ok",
        title: "Show the title in link previews",
        steps: ["Read og:title in buildLink", "Add a test for no title"],
      }),
      "```",
    ].join("\n\n");
    const g = goalFor("ready");
    g.tasks[0].history = [{ ...work, output: { answer } }];
    liveApi({
      job: jobWith({ status: "needs-you", goalId: "g1" }),
      goal: g,
    });
    render(<JobsPage workspaces={WORKSPACES} />);
    const card = await screen.findByTestId("job-waiting");
    expect(card).toHaveTextContent("Show the title in link previews");
    const steps = within(card).getByTestId("approval-steps");
    expect(within(steps).getAllByRole("listitem")).toHaveLength(2);
    expect(steps).toHaveTextContent("Read og:title in buildLink");
    expect(card).not.toHaveTextContent("```");
    expect(card).not.toHaveTextContent('"status"');
  });

  it("Edit <bot>'s checks opens its checks window over the job; Save returns to the same step (DASH-124)", async () => {
    const { calls } = liveApi({
      job: jobWith({ status: "needs-you", goalId: "g1" }),
      goal: goalFor("ready"),
    });
    render(<JobsPage workspaces={WORKSPACES} />);
    const card = await screen.findByTestId("job-waiting");
    // Every check of the try is listed (DASH-150): this one waits for you.
    const yours = screen
      .getAllByTestId(/^check-row-(?!side)/)
      .find((r) => r.dataset.state === "you");
    expect(yours).toHaveTextContent("You approve");
    expect(yours).toHaveTextContent("waits for your look");
    fireEvent.click(
      within(card).getByRole("button", { name: "Edit PR Bot's checks ›" }),
    );
    const modal = await screen.findByTestId("bot-checks-modal");
    expect(within(modal).getByTestId("checks-footer-note")).toHaveTextContent(
      "Changes apply from PR Bot's next run.",
    );
    // Only its checks change here.
    expect(within(modal).queryByTestId("hands-on")).toBeNull();
    fireEvent.click(within(modal).getByRole("button", { name: "Save checks" }));
    await waitFor(() =>
      expect(screen.queryByTestId("bot-checks-modal")).toBeNull(),
    );
    expect(calls.save[0].id).toBe("pr");
    expect(calls.save[0].checks).toBeTruthy();
    // Still on the same step, still waiting on you.
    expect(screen.getByTestId("job-waiting")).toBeInTheDocument();
  });

  it("the team page shows the same card, answered there (DASH-124)", async () => {
    const { calls } = liveApi({
      job: jobWith({ status: "needs-you", goalId: "g1" }),
      goal: goalFor("ready"),
      approvals: [
        {
          id: "a9",
          request: { botId: "rev", toolName: "send", serverName: "Slack" },
        },
      ],
    });
    const { TeamNeedsYouCards } = require("./NeedsYouCards");
    render(
      <TeamNeedsYouCards
        workspaceId="1"
        bots={[
          { id: "pr", name: "PR Bot" },
          { id: "rev", name: "Reviewer" },
        ]}
      />,
    );
    const card = await screen.findByTestId("job-waiting");
    expect(screen.getByTestId("needs-you-job")).toHaveTextContent("PR Bot");
    fireEvent.click(within(card).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.taskAction).toEqual([["t1", "done"]]));
    // A bot's tool approval outside a waiting step: its own card.
    fireEvent.click(
      await screen.findByRole("button", { name: "Always allow for Reviewer" }),
    );
    await waitFor(() =>
      expect(calls.approve).toEqual([["a9", { allow: true, remember: true }]]),
    );
  });

  it("a paused bot offers Resume in Needs you, and only there", async () => {
    const { calls } = liveApi({
      job: jobWith({ status: "needs-you", waiting: "paused" }),
    });
    render(<JobsPage workspaces={WORKSPACES} />);
    const card = await screen.findByTestId("job-paused");
    const header = screen.getByTestId("job-needs-you-section");
    expect(header).toHaveTextContent("PR Bot is paused");
    // Its card is here, not again in the log: nothing to go to.
    expect(screen.getAllByTestId("job-paused")).toHaveLength(1);
    expect(
      within(header).queryByRole("button", { name: "Go to it" }),
    ).toBeNull();
    fireEvent.click(
      within(card).getByRole("button", { name: "Resume PR Bot" }),
    );
    await waitFor(() => expect(calls.resume).toEqual(["pr"]));
  });
});

describe("a refused command or tool on the job page (DASH-115)", () => {
  const refused = (refusal, extra = {}) => ({
    id: "job_r",
    workspaceId: "1",
    leadId: "lead1",
    leadName: "Code Lead",
    title: "Fix the slug",
    startedBy: { kind: "you" },
    status: "failed",
    createdAt: T,
    updatedAt: T,
    endedAt: T,
    ...extra,
    steps: [
      {
        id: "s1",
        botId: "pr",
        botName: "PR Bot",
        status: "failed",
        summary: refusal.message,
        refusal,
      },
    ],
  });
  const cases = [
    {
      name: "a blocked command",
      refusal: {
        kind: "command",
        what: "git push -u origin feat/DASH-1",
        why: "it's on the bot's blocked commands (\"git push\")",
        fix: 'Take "git push" off the bot\'s Commands, or give it a connection tool that does this.',
        section: "commands",
        message: "PR Bot can't run `git push -u origin feat/DASH-1`: …",
      },
      button: "Open PR Bot's Commands",
      focus: "commands",
    },
    {
      name: "a tool it isn't set up with",
      refusal: {
        kind: "tool",
        what: 'merge_pull_request {"number":4}',
        why: "it isn't one of the bot's tools on GitHub",
        fix: "Add the tool to the bot's GitHub tools, on its Connections.",
        section: "providers",
        message: "PR Bot can't use `merge_pull_request`: …",
      },
      button: "Open PR Bot's Connections",
      focus: "providers",
    },
    {
      name: "a missing connection",
      refusal: {
        kind: "tool",
        what: "create_issue",
        why: "no connection on this computer has that tool",
        fix: "Add or sign in to the connection in Settings › Connections, then give it to the bot on its Connections.",
        section: "providers",
        message: "PR Bot can't use `create_issue`: …",
      },
      button: "Open PR Bot's Connections",
      focus: "providers",
    },
  ];
  for (const c of cases) {
    it(`${c.name}: a Blocked card with what, why, the fix, and its settings`, async () => {
      withApi([refused(c.refusal)]);
      const opened = [];
      const on = (e) => opened.push(e.detail);
      window.addEventListener("dash:open-bot", on);
      try {
        render(<JobsPage workspaces={WORKSPACES} />);
        const card = await screen.findByTestId("job-blocked");
        expect(within(card).getByTestId("job-blocked-what")).toHaveTextContent(
          c.refusal.what,
        );
        expect(within(card).getByTestId("job-blocked-why")).toHaveTextContent(
          `Why: ${c.refusal.why}.`,
        );
        expect(within(card).getByTestId("job-blocked-fix")).toHaveTextContent(
          c.refusal.fix,
        );
        // Nothing to approve: its setup is the answer.
        expect(
          within(card).queryByRole("button", { name: /Allow/ }),
        ).toBeNull();
        fireEvent.click(within(card).getByRole("button", { name: c.button }));
        expect(opened).toEqual([
          { botId: "pr", tab: "settings", focus: c.focus },
        ]);
      } finally {
        window.removeEventListener("dash:open-bot", on);
      }
    });
  }

  it("a self-test's own block isn't a failure: it's listed with what the test skipped", async () => {
    withApi([
      {
        id: "job_t",
        workspaceId: "1",
        leadId: "lead1",
        title: "DASH-1",
        test: true,
        startedBy: { kind: "you" },
        status: "done",
        createdAt: T,
        updatedAt: T,
        skippedInTest: [
          { command: "git push -u origin feat/DASH-1", botName: "PR Bot" },
        ],
        steps: [{ id: "s1", botId: "pr", botName: "PR Bot", status: "done" }],
      },
    ]);
    render(<JobsPage workspaces={WORKSPACES} />);
    const test = await screen.findByTestId("job-self-test");
    expect(test).toHaveTextContent("Push feat/DASH-1");
    expect(screen.queryByTestId("job-blocked")).toBeNull();
  });

  it("a passed self-test says what it skipped, per step too, and shows no made-up PR link (DASH-121)", async () => {
    withApi([
      {
        id: "job_t2",
        workspaceId: "1",
        leadId: "lead1",
        title: "DASH-97",
        test: true,
        startedBy: { kind: "you" },
        status: "done",
        createdAt: T,
        updatedAt: T,
        skippedInTest: [
          {
            command:
              'gh pr create --base main --head fix/DASH-97 --title "Fix slugs"',
            botName: "PR Bot",
          },
          {
            tool: "addOrEditJiraIssueComment",
            server: "Atlassian MCP",
            args: '{"issueIdOrKey":"DASH-97","body":"PR opened"}',
            botName: "Reporter",
          },
        ],
        steps: [
          {
            id: "s1",
            botId: "pr",
            botName: "PR Bot",
            status: "done",
            summary:
              "The PR is open, not merged: [PR](https://github.com///pull/0)",
            handoff: { status: "ok", prUrl: "https://github.com///pull/0" },
          },
          { id: "s2", botId: "rep", botName: "Reporter", status: "done" },
        ],
      },
    ]);
    render(<JobsPage workspaces={WORKSPACES} />);
    const title = await screen.findByTestId("job-self-test-title");
    expect(title).toHaveTextContent(
      "Self-test passed · 2 outward actions were skipped",
    );
    const test = screen.getByTestId("job-self-test");
    expect(test).toHaveTextContent("Open a PR (fix/DASH-97 → main)");
    expect(test).toHaveTextContent("Comment on DASH-97");
    expect(test).toHaveTextContent(
      "To do it for real, run the team on a ticket.",
    );
    // Done bots fold to a line (DASH-168): open them to read each.
    await openSteps(screen.getByTestId("job-detail"));
    const skipped = screen.getAllByTestId("job-step-skipped");
    expect(skipped[0]).toHaveTextContent(
      "Skipped in this test: Open a PR (fix/DASH-97 → main)",
    );
    expect(skipped[1]).toHaveTextContent(
      "Skipped in this test: Comment on DASH-97",
    );
    const prose = screen.getAllByTestId("job-step-prose")[0];
    expect(prose).toHaveTextContent("No PR — skipped in a test");
    expect(prose.querySelector("a")).toBeNull();
    expect(screen.getByTestId("handoff-detail")).toHaveTextContent(
      "No PR — skipped in a test",
    );
  });
});

describe("job rows and numbers (DASH-169, DASH-170)", () => {
  const job = (over) => ({
    id: "job_x",
    workspaceId: "1",
    leadId: "lead1",
    leadName: "Lead",
    title: "A job",
    startedBy: { kind: "task", label: "slack" },
    createdAt: T,
    updatedAt: T,
    steps: [],
    ...over,
  });
  const step = (botName, status, over = {}) => ({
    id: `s_${botName}`,
    botId: botName.toLowerCase(),
    botName,
    status,
    ...over,
  });

  it("says where a job is, naming only the bot it stopped at", () => {
    const { rowStatusText } = require("./jobRowView");
    expect(
      rowStatusText(
        job({
          status: "running",
          steps: [step("Planner", "done"), step("Coder", "checking")],
        }),
      ),
    ).toBe("Running · Coder · checks");
    expect(
      rowStatusText(
        job({
          status: "failed",
          steps: [
            step("Triage", "done"),
            step("Coder", "failed", {
              refusal: { kind: "command", what: "npx" },
            }),
            step("Reporter", "done"),
          ],
        }),
      ),
    ).toBe("Failed at Coder · command refused");
    expect(
      rowStatusText(
        job({
          status: "stopped",
          steps: [step("Ticket Bot", "done"), step("Triage", "stopped")],
        }),
      ),
    ).toBe("Stopped at Triage");
    expect(
      rowStatusText(
        job({
          status: "done",
          try: 2,
          endedAt: new Date(Date.parse(T) + 31 * 60000).toISOString(),
          steps: [step("Coder", "done")],
        }),
      ),
    ).toBe("Done on try 2 · 31 min");
    expect(
      rowStatusText(
        job({
          status: "needs-you",
          steps: [
            step("Triage", "needs-you", { summary: "It asks: which repo?" }),
          ],
        }),
      ),
    ).toBe("Needs you · Triage asks you a question");
  });

  it("numbers rows and the job's header, newest started first", async () => {
    withApi([
      job({ id: "job_2", number: 2, title: "Second", status: "done" }),
      job({ id: "job_1", number: 1, title: "First", status: "done" }),
    ]);
    render(<JobsPage workspaces={WORKSPACES} />);
    const rows = await screen.findAllByTestId("job-row");
    expect(
      rows.map((r) => within(r).getByTestId("job-number").textContent),
    ).toEqual(["#2", "#1"]);
    const detail = await screen.findByTestId("job-detail");
    expect(within(detail).getByTestId("job-number")).toHaveTextContent("#2");
    // Opening another keeps the order.
    fireEvent.click(screen.getByText("First"));
    const after = screen.getAllByTestId("job-row");
    expect(
      after.map((r) => within(r).getByTestId("job-number").textContent),
    ).toEqual(["#2", "#1"]);
  });

  it("finds the job a run or a checked run was part of, earlier tries too", () => {
    const { jobIndex, jobNumberText, openJobOfBot } = require("./jobText");
    const j = job({
      number: 7,
      status: "running",
      steps: [step("Coder", "checking", { runAt: "r2", goalId: "g2" })],
      tries: [
        { try: 1, refs: [{ botId: "coder", runAt: "r1", goalId: "g1" }] },
      ],
    });
    const idx = jobIndex([j]);
    expect(idx.ofRun("coder", "r1")).toBe(j);
    expect(idx.ofRun("coder", "r2")).toBe(j);
    expect(idx.ofGoal("g1")).toBe(j);
    expect(idx.ofGoal("nope")).toBeNull();
    expect(jobNumberText(j)).toBe("#7");
    expect(jobNumberText({})).toBe("");
    expect(openJobOfBot([j], "coder")).toBe(j);
    expect(openJobOfBot([{ ...j, status: "done" }], "coder")).toBeNull();
  });
});

describe("a self-test's title and its bot's runs (DASH-175)", () => {
  const { jobTitleText: title, earlierRunsLabel } = require("./jobText");
  const job = {
    id: "j15",
    test: true,
    title: "Test: Ticket Bot on DASH-137",
    item: { id: "DASH-137" },
  };
  it("shows Test and the key once, with the ticket's summary when known", () => {
    expect(title(job)).toBe("Test · DASH-137 · Ticket Bot");
    expect(
      title({ ...job, item: { id: "DASH-137", title: "Fix the slugs" } }),
    ).toBe("Test · DASH-137 · Fix the slugs");
    expect(
      title({ ...job, item: { id: "DASH-137", title: "DASH-137: Fix it" } }),
    ).toBe("Test · DASH-137 · Fix it");
    expect(title({ ...job, title: "Test: DASH-137" })).toBe("Test · DASH-137");
    expect(title({ test: true, title: "Test: Ticket Bot" })).toBe(
      "Test · Ticket Bot",
    );
  });
  it("labels a bot's history by its name", () => {
    expect(earlierRunsLabel("Ticket Bot")).toBe("Ticket Bot's earlier runs");
    expect(earlierRunsLabel("")).toBe("Its earlier runs");
  });
});
