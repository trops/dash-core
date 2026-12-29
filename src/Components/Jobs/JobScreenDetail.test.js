/**
 * The picked job on a dashboard's Jobs screen (DASH-339, the screen map's
 * Jobs story): its header, steps, what needs you, Files, What the bots
 * know, Ask the lead, Stop job and Run again from here, and the ⋯
 * menu's Copy log and Delete job. Plus the screen's pure view.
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
import { JobScreenDetail } from "./JobScreenDetail";
import {
  goalInFilter,
  isQuestion,
  jobCaption,
  jobInFilter,
  jobRowTitle,
  jobRowWord,
  jobScreenSteps,
} from "./jobScreenView";
import { openJobOnDashboard } from "./jobText";

const T = "2026-12-08T11:38:00.000Z";
const T2 = "2026-12-08T11:38:21.000Z";

const job = (over) => ({
  workspaceId: "1",
  number: 12,
  leadId: "lead1",
  leadName: "Code Factory Lead",
  request: "Fix DASH-251",
  startedBy: { kind: "you" },
  createdAt: T,
  updatedAt: T,
  steps: [],
  ...over,
});

const RUNNING = job({
  id: "j_run",
  title: "formatCount(-1200)",
  status: "running",
  item: { id: "DASH-251", url: "https://example.com/DASH-251" },
  workspace: { dir: "~/DashFactory/DASH-251", branch: "fix/251" },
  steps: [
    {
      id: "s1",
      botId: "triage",
      botName: "Triage",
      status: "done",
      summary: "picked up DASH-251",
      startedAt: T,
      endedAt: T2,
    },
    { id: "s2", botId: "coder", botName: "Coder", status: "running" },
  ],
});
const FAILED = job({
  id: "j_fail",
  number: 10,
  title: "formatCount(999999)",
  status: "failed",
  steps: [
    {
      id: "s1",
      botId: "coder",
      botName: "Coder",
      status: "failed",
      summary: "tests failed 3 times",
    },
  ],
});
const DONE = job({
  id: "j_done",
  number: 11,
  title: "formatBytes",
  status: "done",
  endedAt: "2026-12-08T11:38:30.000Z",
  steps: [{ id: "s1", botId: "coder", botName: "Coder", status: "done" }],
});

let calls;
beforeEach(() => {
  calls = { stop: [], del: [], asked: [], rerun: [] };
  const jobs = [RUNNING, FAILED, DONE];
  window.mainApi = {
    shell: { openExternal: jest.fn() },
    bots: {
      listJobs: jest.fn(async () => jobs),
      getJob: jest.fn(async (id) => jobs.find((j) => j.id === id) || null),
      stopJob: jest.fn(async (id) => calls.stop.push(id)),
      deleteJob: jest.fn(async (id) => {
        calls.del.push(id);
        return { ok: true };
      }),
      askLead: jest.fn(async (...a) => calls.asked.push(a)),
      rerunJob: jest.fn(async (...a) => {
        calls.rerun.push(a);
        return { ok: true };
      }),
      jobStepLog: jest.fn(async () => ({
        events: [{ type: "text", text: "Working on it", at: T }],
      })),
      onJobsChanged: jest.fn(() => "1"),
      removeListener: jest.fn(),
    },
  };
});
afterEach(() => {
  delete window.mainApi;
});

const show = (j, props = {}) =>
  render(<JobScreenDetail job={j} dashboardName="Code Factory" {...props} />);

describe("JobScreenDetail", () => {
  it("heads the job with its state and Job #12 · Code Factory · try 1, then its steps", async () => {
    show(RUNNING);
    expect((await screen.findAllByText("Working"))[0]).toBeInTheDocument();
    expect(
      screen.getByText("Job #12 · Code Factory · try 1"),
    ).toBeInTheDocument();
    const lines = await screen.findAllByTestId("job-step-line");
    expect(lines[0]).toHaveTextContent("Triage finished");
    expect(lines[0]).toHaveTextContent("21s");
    expect(lines[0]).toHaveTextContent("picked up DASH-251");
    expect(lines[1]).toHaveTextContent("Coder");
    expect(lines[1]).toHaveTextContent("is working");
    // Nothing waits on you: the bar has only its own two buttons.
    expect(
      within(screen.getByTestId("job-foot")).getAllByRole("button"),
    ).toHaveLength(2);
    // Files: where its work is.
    expect(screen.getByTestId("job-files")).toHaveTextContent(
      "~/DashFactory/DASH-251 on fix/251",
    );
  });

  it("Open DASH-251 opens the ticket; Stop job stops a running job", async () => {
    show(RUNNING);
    fireEvent.click(
      (await screen.findAllByRole("button", { name: "Open DASH-251" }))[0],
    );
    expect(window.mainApi.shell.openExternal).toHaveBeenCalledWith(
      "https://example.com/DASH-251",
    );
    const stop = screen.getByRole("button", { name: /Stop job/ });
    expect(stop).not.toBeDisabled();
    fireEvent.click(stop);
    expect(calls.stop).toEqual(["j_run"]);
    // Run again from here waits for a failed or stopped job.
    expect(
      screen.getByRole("button", { name: "Run again from here" }),
    ).toBeDisabled();
  });

  it("a failed job: Stop job is off, Run again from here runs it again", async () => {
    show(FAILED);
    expect(
      await screen.findByRole("button", { name: /Stop job/ }),
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Run again from here" }),
    );
    await waitFor(() => expect(calls.rerun).toHaveLength(1));
    expect(calls.rerun[0][0]).toBe("j_fail");
  });

  it("a failed job without its lead's request still runs again (bots.rerunJob)", async () => {
    const bare = { ...FAILED, leadId: null, request: "" };
    window.mainApi.bots.getJob = jest.fn(async () => bare);
    show(bare);
    const again = await screen.findByRole("button", {
      name: "Run again from here",
    });
    expect(again).not.toBeDisabled();
    fireEvent.click(again);
    await waitFor(() => expect(calls.rerun).toHaveLength(1));
  });

  it("⋯ › Delete job asks first, then deletes it", async () => {
    const onDeleted = jest.fn();
    show(DONE, { onDeleted });
    fireEvent.click(await screen.findByRole("button", { name: "Job actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete job" }));
    const modal = screen.getByTestId("confirmation-modal");
    fireEvent.click(within(modal).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(calls.del).toEqual(["j_done"]));
    expect(onDeleted).toHaveBeenCalled();
  });

  it("⋯ › Delete job is off while the job runs", async () => {
    show(RUNNING);
    fireEvent.click(await screen.findByRole("button", { name: "Job actions" }));
    expect(
      screen.getByRole("menuitem", { name: "Delete job" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("⋯ › Copy log copies each step's log", async () => {
    const writeText = jest.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    show(RUNNING);
    fireEvent.click(await screen.findByRole("button", { name: "Job actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy log" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("Working on it");
    expect(await screen.findByText("Log copied.")).toBeInTheDocument();
  });

  it("Ask the lead opens the lead's panel about this job; no message box here", async () => {
    const asked = [];
    const on = (e) => asked.push(e.detail);
    window.addEventListener("dash:ask-lead-about-job", on);
    show(RUNNING);
    fireEvent.click(
      await screen.findByRole("button", { name: "Ask the lead" }),
    );
    window.removeEventListener("dash:ask-lead-about-job", on);
    expect(asked).toHaveLength(1);
    expect(asked[0].jobId).toBe(RUNNING.id);
    expect(asked[0].workspaceId).toBe(RUNNING.workspaceId);
    expect(screen.queryByLabelText("Message the team")).toBeNull();
  });
});

describe("jobScreenView", () => {
  it("a question to the lead isn't work; anything else is", () => {
    const q = {
      leadId: "l",
      status: "done",
      startedBy: { kind: "you" },
      steps: [{ botId: "l" }],
    };
    expect(isQuestion(q)).toBe(true);
    expect(isQuestion({ ...q, status: "running" })).toBe(true);
    // Waiting on you, another bot at work, checked, or started by a task.
    expect(isQuestion({ ...q, status: "needs-you" })).toBe(false);
    expect(
      isQuestion({ ...q, steps: [{ botId: "l" }, { botId: "coder" }] }),
    ).toBe(false);
    expect(isQuestion({ ...q, steps: [{ botId: "l", goalId: "g" }] })).toBe(
      false,
    );
    expect(isQuestion({ ...q, startedBy: { kind: "task" } })).toBe(false);
    expect(isQuestion({ ...q, startedBy: { kind: "trigger" } })).toBe(false);
    // No lead: a bot you ran.
    expect(isQuestion({ ...q, leadId: null })).toBe(false);
  });

  it("Show: Running holds every job still going; stopped shows under All only", () => {
    expect(jobInFilter({ status: "needs-you" }, "running")).toBe(true);
    expect(jobInFilter({ status: "queued" }, "running")).toBe(true);
    expect(jobInFilter({ status: "needs-you" }, "needs")).toBe(true);
    expect(jobInFilter({ status: "stopped" }, "failed")).toBe(false);
    expect(jobInFilter({ status: "stopped" }, "all")).toBe(true);
    expect(goalInFilter({ status: "ready" }, "needs")).toBe(true);
    expect(goalInFilter({ status: "working" }, "failed")).toBe(false);
  });

  it("the board's words for a row and the header", () => {
    expect(
      jobRowWord({
        status: "needs-you",
        steps: [{ botName: "Planner", status: "needs-you" }],
      }),
    ).toBe("Needs you · Planner");
    expect(
      jobRowWord({
        status: "running",
        steps: [
          { botName: "Triage", status: "done" },
          { botName: "Coder", status: "running" },
          { botName: "Reviewer", status: "queued" },
        ],
      }),
    ).toBe("Coder · step 2 of 3");
    expect(jobRowWord(DONE)).toBe("Done · 30 s");
    expect(jobRowWord(FAILED)).toBe("Failed at Coder");
    expect(jobRowTitle(RUNNING)).toBe(
      "Job #12 · DASH-251 · formatCount(-1200)",
    );
    expect(jobCaption(FAILED, "Code Factory")).toBe(
      "Job #10 · Code Factory · try 1",
    );
  });

  it("steps: a finished one says its time; the rest their word; bots to come are To do", () => {
    const rows = jobScreenSteps(RUNNING, [
      { botId: "rev", botName: "Reviewer" },
    ]);
    expect(rows.map((r) => [r.title, r.time || r.word])).toEqual([
      ["Triage · picked up DASH-251", "21 s"],
      ["Coder", "Working"],
      ["Reviewer", "To do"],
    ]);
  });
});

describe("openJobOnDashboard", () => {
  it("opens the job on its dashboard's Jobs screen, else Settings › Jobs", () => {
    const seen = [];
    const onJob = (e) => seen.push(["job", e.detail]);
    const onPage = (e) => seen.push(["page", e.detail]);
    window.addEventListener("dash:open-job", onJob);
    window.addEventListener("dash:open-page", onPage);
    openJobOnDashboard("j1", "s2", 7);
    openJobOnDashboard("j2", null, null);
    window.removeEventListener("dash:open-job", onJob);
    window.removeEventListener("dash:open-page", onPage);
    expect(seen).toEqual([
      ["job", { workspaceId: "7", jobId: "j1", stepId: "s2" }],
      ["page", { page: "jobs", jobId: "j2" }],
    ]);
  });
});

describe("the approve card on the Jobs screen (DASH-339)", () => {
  // eslint-disable-next-line global-require
  const { ApprovalCard } = require("./ApprovalCard");
  // eslint-disable-next-line global-require
  const { approveTitle } = require("./needsYouView");

  test("approveTitle follows the check's name", () => {
    expect(approveTitle("Plan approved")).toBe("Approve plan");
    expect(approveTitle("You approve the plan")).toBe("Approve plan");
    expect(approveTitle("You approve opening the PR")).toBe(
      "Approve opening the PR",
    );
    expect(approveTitle("PR Approved")).toBe("Approve pr");
    expect(approveTitle("Looks right")).toBe("Approve");
    expect(approveTitle(null)).toBe("Approve");
  });

  test("Approve plan, then Send back… opens the note", () => {
    const onApprove = jest.fn();
    const onSendBack = jest.fn();
    render(
      <ApprovalCard
        botName="Planner"
        what="Plan"
        approveLabel={approveTitle("Plan approved")}
        summary="The plan"
        onApprove={onApprove}
        onSendBack={onSendBack}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Approve plan" }));
    expect(onApprove).toHaveBeenCalled();
    expect(screen.queryByLabelText(/Note for Planner/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send back…" }));
    const note = screen.getByLabelText(/Note for Planner/);
    const send = screen.getByRole("button", { name: "Send back" });
    expect(send).toBeDisabled();
    fireEvent.change(note, { target: { value: "Add a test for 0" } });
    fireEvent.click(send);
    expect(onSendBack).toHaveBeenCalledWith("Add a test for 0");
  });
});

describe("each step opens to its bot's log (DASH-339, John 2026-12-16)", () => {
  it("a working step stays folded until you open it; a done one opens from its row; told, activity, checks, handoff and files", async () => {
    const withHandoff = {
      ...RUNNING,
      steps: [
        {
          ...RUNNING.steps[0],
          handoff: {
            status: "ok",
            summary: "Bug, size S",
            files_changed: ["src/utils/format.js"],
          },
        },
        RUNNING.steps[1],
      ],
    };
    window.mainApi.bots.getJob = jest.fn(async () => withHandoff);
    show(withHandoff);
    // Coder is working: folded until you open it, and there's no bottom Log.
    const coder = await screen.findByRole("button", {
      name: "View its work: Coder",
    });
    expect(screen.queryByTestId("job-step-log")).toBeNull();
    fireEvent.click(coder);
    await waitFor(() =>
      expect(screen.getAllByTestId("job-step-log")).toHaveLength(1),
    );
    expect(screen.queryByTestId("job-log-section")).toBeNull();
    expect(
      screen.getByText("Its checks, if it has any, run after it answers."),
    ).toBeInTheDocument();
    // Triage is done: its row opens it.
    fireEvent.click(
      screen.getByRole("button", { name: "View its work: Triage" }),
    );
    await waitFor(() =>
      expect(screen.getAllByTestId("job-step-log")).toHaveLength(2),
    );
    const triage = screen.getAllByTestId("job-step-log")[0];
    expect(within(triage).getByText("What it was told")).toBeInTheDocument();
    expect(within(triage).getByText("Its activity")).toBeInTheDocument();
    expect(
      within(triage).getByText("Its handoff (what it passed on)"),
    ).toBeInTheDocument();
    expect(within(triage).getByTestId("job-step-files")).toHaveTextContent(
      "src/utils/format.js",
    );
    expect(
      within(triage).getByRole("button", { name: "Show handoff JSON" }),
    ).toBeInTheDocument();
    expect(
      within(triage).getByRole("button", { name: /earlier runs/ }),
    ).toBeInTheDocument();
  });

  it("a job's files: the bot that changed them, never a plan's", () => {
    // eslint-disable-next-line global-require
    const { jobFilesText } = require("./jobText");
    const files = ["src/a.js", "test/a.test.js"];
    const plan = { botName: "Planner", handoff: { files } };
    const code = { botName: "Coder", handoff: { files, branch: "fix/D-1" } };
    const review = { botName: "Reviewer", handoff: { status: "ok" } };
    expect(jobFilesText({ steps: [plan] })).toBe("");
    expect(jobFilesText({ steps: [plan, code, review] })).toBe(
      "src/a.js · test/a.test.js on fix/D-1",
    );
    expect(
      jobFilesText({ workspace: { dir: "~/D-1" }, steps: [plan, code] }),
    ).toBe("~/D-1");
  });

  it("a step's files: what it changed, or what a plan only named", () => {
    // eslint-disable-next-line global-require
    const { stepFilesView } = require("./jobText");
    const of = (handoff) => stepFilesView({ handoff });
    expect(of({ files: ["a.js", "b.js"], branch: "fix/D-1" })).toEqual({
      label: "Files it changed",
      names: "a.js · b.js",
    });
    expect(of({ files_changed: "a.js" }).names).toBe("a.js");
    expect(of({ files: ["a.js"] })).toEqual({
      label: "Files it named",
      names: "a.js",
    });
    expect(of(null)).toEqual({ label: "Files it changed", names: "" });
  });
});

test("stepStartLine: start, time, state and why", () => {
  // eslint-disable-next-line global-require
  const { stepStartLine } = require("./JobStepLog");
  const line = stepStartLine(
    {
      status: "failed",
      startedAt: "2026-12-08T10:12:00.000Z",
      endedAt: "2026-12-08T10:13:20.000Z",
    },
    "Started by Planner's handoff",
  );
  expect(line).toMatch(/^Started \d\d:\d\d · /);
  expect(line).toContain("failed · Started by Planner's handoff");
  expect(stepStartLine(null, "why")).toBe("why");
});

test("jobHeadWord: a failed job says where it failed (the board's Failed at Coder)", () => {
  // eslint-disable-next-line global-require
  const { jobHeadWord } = require("./jobScreenView");
  expect(
    jobHeadWord({
      status: "failed",
      steps: [{ id: "s1", botName: "Coder", status: "failed" }],
    }),
  ).toBe("Failed at Coder");
  expect(jobHeadWord({ status: "needs-you", steps: [] })).toBe(
    "Waiting on you",
  );
});

test("jobFocusOf: where dash:open-job points", () => {
  // eslint-disable-next-line global-require
  const { jobFocusOf } = require("./jobText");
  expect(jobFocusOf({ workspaceId: 7, jobId: "j1", stepId: "s2" })).toEqual({
    workspaceId: "7",
    goalId: null,
    jobId: "j1",
    stepId: "s2",
  });
});

test("saidAfterFirstLine: the row has the first line, the log the rest", () => {
  // eslint-disable-next-line global-require
  const { saidAfterFirstLine } = require("./JobStepLog");
  expect(saidAfterFirstLine("plan ready\n\nThe plan is ready.")).toBe(
    "The plan is ready.",
  );
  expect(saidAfterFirstLine("Just one line")).toBe("Just one line");
  expect(saidAfterFirstLine("")).toBe("");
});

test("no lines under the title: no bot count, no who started it (John, 2026-12-16)", async () => {
  show(RUNNING);
  await screen.findAllByTestId("job-step-line");
  expect(screen.queryByTestId("job-start-line")).toBeNull();
  expect(screen.queryByTestId("job-info")).toBeNull();
  expect(screen.queryByText(/^Bot \d+ of \d+/)).toBeNull();
});
