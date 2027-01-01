import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { GoalsView } from "./GoalsView";
import { mockGoalsApi } from "../../__mocks__/mockGoalsApi";

const at = (h) => {
  const d = new Date();
  d.setHours(h, 0, 0, 0);
  return d.getTime();
};

const record = (o) => ({
  botId: "bot_b",
  botName: "Builder",
  status: "passed",
  round: 1,
  summary: "",
  evidence: [],
  said: "bot",
  at: at(9),
  ...o,
});

const working = {
  id: "goal_working",
  workspaceId: "7",
  title: "Count conversations per lead",
  status: "working",
  source: { kind: "ticket", label: "DASH-421", ref: "" },
  createdAt: at(8),
  updatedAt: at(9),
  tasks: [
    {
      id: "task_build",
      goalId: "goal_working",
      title: "Build it",
      status: "built",
      round: 1,
      maxRounds: 3,
      holder: null,
      history: [
        record({
          summary: "Opened the PR",
          evidence: [{ label: "PR", value: "https://example.com/pr/1" }],
        }),
      ],
    },
  ],
};

const stopped = {
  id: "goal_stopped",
  workspaceId: "7",
  title: "Sort leads by recent activity",
  status: "needs-you",
  source: { kind: "bot" },
  conversationId: "plan_1",
  createdAt: at(7),
  updatedAt: at(8),
  tasks: [
    {
      id: "task_sort",
      goalId: "goal_stopped",
      title: "Sort leads",
      status: "needs-you",
      round: 2,
      maxRounds: 2,
      holder: null,
      history: [
        record({ status: "failed", round: 1, summary: "Ties not sorted" }),
        record({
          status: "failed",
          round: 2,
          summary: "Still on top",
          stopped: true,
        }),
      ],
    },
  ],
};

const ready = {
  id: "goal_ready",
  workspaceId: "7",
  title: "Morning brief",
  status: "ready",
  source: { kind: "schedule" },
  createdAt: at(6),
  updatedAt: at(7),
  tasks: [
    {
      id: "task_brief",
      goalId: "goal_ready",
      title: "Write the brief",
      status: "ready",
      round: 1,
      maxRounds: 3,
      holder: null,
      history: [],
    },
  ],
};

const elsewhere = { ...working, id: "goal_other", workspaceId: "8" };

let mock;
beforeEach(() => {
  mock = mockGoalsApi([working, stopped, ready, elsewhere]);
});
afterEach(() => {
  delete window.mainApi;
});

const rows = () => screen.getAllByTestId("goal-row");
const renderView = () => render(<GoalsView workspace={{ id: 7 }} />);
const openRow = (title) =>
  fireEvent.click(
    within(screen.getByRole("list", { name: "Jobs" })).getByRole("button", {
      name: title,
    }),
  );
const WORKING = "Count conversations per lead";

test("one list: what waits on you first, then newest, each with its state (John, 2026-12-28)", async () => {
  renderView();
  await waitFor(() => expect(rows()).toHaveLength(3));
  expect(screen.queryByText("Checked runs")).not.toBeInTheDocument();
  const text = rows().map((r) => r.textContent);
  expect(text[0]).toMatch(/Needs you$/);
  expect(text[1]).toMatch(/Needs you$/);
  expect(text[2]).toBe(`${WORKING}Working`);
  // The first one is open.
  const detail = await screen.findByTestId("goal-detail");
  expect(text[0]).toContain(within(detail).getByRole("heading").textContent);
});

test("filters by Needs you", async () => {
  renderView();
  await waitFor(() => expect(rows()).toHaveLength(3));
  openRow(WORKING);
  await screen.findByRole("heading", { name: WORKING });
  fireEvent.click(screen.getByRole("radio", { name: "Needs you" }));
  expect(rows()).toHaveLength(2);
  // The open goal isn't in this filter, so its detail closes.
  expect(screen.queryByTestId("goal-detail")).not.toBeInTheDocument();
});

test("a closed job offers no moves on its tasks", async () => {
  mock = mockGoalsApi([
    { ...stopped, id: "goal_closed", closed: true, status: "closed" },
  ]);
  renderView();
  await waitFor(() => expect(rows()).toHaveLength(1));
  openRow("Sort leads by recent activity");
  await screen.findByTestId("goal-detail");
  expect(screen.queryByTestId("goal-waiting")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Give it one more round" }),
  ).not.toBeInTheDocument();
});

test("a job opens beside the list with its records, labelled as said by the bot", async () => {
  renderView();
  await waitFor(() => expect(rows()).toHaveLength(3));
  openRow(WORKING);
  await screen.findByRole("heading", { name: WORKING });
  const detail = screen.getByTestId("goal-detail");
  expect(within(detail).getByText("Opened the PR")).toBeInTheDocument();
  expect(within(detail).getByText("said by the bot")).toBeInTheDocument();
  expect(
    within(detail).getByText("PR: https://example.com/pr/1"),
  ).toBeInTheDocument();
});

test("a stopped task shows its rounds and gets one more round", async () => {
  renderView();
  await waitFor(() => expect(rows()).toHaveLength(3));
  openRow("Sort leads by recent activity");
  const waiting = await screen.findByTestId("goal-waiting");
  expect(waiting).toHaveTextContent("“Sort leads” stopped after 2 rounds");
  expect(waiting).toHaveTextContent(
    "Round 1: Builder: failed — Ties not sorted",
  );
  fireEvent.click(
    within(waiting).getByRole("button", { name: "Give it one more round" }),
  );
  await waitFor(() =>
    expect(mock.api.taskAction).toHaveBeenCalledWith(
      "task_sort",
      "one-more-round",
    ),
  );
});

test("a ready task is marked done by you", async () => {
  renderView();
  await waitFor(() => expect(rows()).toHaveLength(3));
  openRow("Morning brief");
  await screen.findByRole("heading", { name: "Morning brief" });
  const detail = screen.getByTestId("goal-detail");
  fireEvent.click(within(detail).getByRole("button", { name: "Mark done" }));
  await waitFor(() =>
    expect(mock.api.taskAction).toHaveBeenCalledWith("task_brief", "done"),
  );
});

test("Delete job asks first, then removes it", async () => {
  renderView();
  await waitFor(() => expect(rows()).toHaveLength(3));
  openRow(WORKING);
  await screen.findByRole("heading", { name: WORKING });
  const detail = screen.getByTestId("goal-detail");
  fireEvent.click(within(detail).getByRole("button", { name: "Delete job" }));
  expect(screen.getByTestId("goal-delete-confirm")).toHaveTextContent(
    "Its 1 task, 0 runs, proof and work files are removed",
  );
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await waitFor(() =>
    expect(mock.api.delete).toHaveBeenCalledWith(["goal_working"]),
  );
  await waitFor(() => expect(rows()).toHaveLength(2));
});

test("a dashboard with no jobs keeps the same screen, with empty states (DASH-339)", async () => {
  render(<GoalsView workspace={{ id: 99, name: "inbox summary" }} />);
  expect(await screen.findByText("No jobs yet")).toBeInTheDocument();
  expect(
    screen.getByText("Run the workflow, or Test it first."),
  ).toBeInTheDocument();
  expect(screen.getByText("No job picked")).toBeInTheDocument();
  // The header, search and Show never go away.
  expect(
    screen.getByRole("button", { name: "Back to Inbox summary" }),
  ).toBeInTheDocument();
  expect(screen.getByPlaceholderText("Search jobs")).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "Failed" })).toBeInTheDocument();
});

test("the header goes back to the dashboard and to its Workflow (DASH-339)", async () => {
  const onBack = jest.fn();
  const onOpenWorkflow = jest.fn();
  render(
    <GoalsView
      workspace={{ id: 7, name: "Code Factory" }}
      onBack={onBack}
      onOpenWorkflow={onOpenWorkflow}
    />,
  );
  await waitFor(() => expect(rows()).toHaveLength(3));
  expect(screen.getByRole("heading", { name: "Jobs" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Back to Code Factory" }));
  expect(onBack).toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /Workflow/ }));
  expect(onOpenWorkflow).toHaveBeenCalled();
});

test("Search jobs narrows the list", async () => {
  renderView();
  await waitFor(() => expect(rows()).toHaveLength(3));
  fireEvent.change(screen.getByPlaceholderText("Search jobs"), {
    target: { value: "brief" },
  });
  expect(rows()).toHaveLength(1);
  expect(within(rows()[0]).getByText("Morning brief")).toBeInTheDocument();
});

test("the job waiting on you is listed first and picked on open (DASH-339)", async () => {
  mockGoalsApi([]);
  const job = (id, number, status, title) => ({
    id,
    number,
    status,
    workspaceId: "7",
    item: { kind: "text", text: title },
    steps: [],
  });
  const jobs = [
    job("job_13", 13, "running", "DASH-13"),
    job("job_12", 12, "needs-you", "DASH-12"),
    job("job_11", 11, "done", "DASH-11"),
  ];
  window.mainApi.bots = {
    listJobs: jest.fn(async () => jobs),
    getJob: jest.fn(async (id) => jobs.find((j) => j.id === id)),
  };
  render(<GoalsView workspace={{ id: 7, name: "Code Factory" }} />);
  const list = await screen.findByRole("list", { name: "Jobs" });
  await waitFor(() =>
    expect(within(list).getAllByTestId("job-row")).toHaveLength(3),
  );
  const shown = within(list).getAllByTestId("job-row");
  expect(shown[0]).toHaveTextContent("#12");
  expect(shown[1]).toHaveTextContent("#13");
  expect(await screen.findByTestId("job-detail-pane")).toBeInTheDocument();
  expect(screen.queryByText("No job picked")).toBeNull();
  // Picking the picked row again keeps it open.
  fireEvent.click(shown[0]);
  expect(screen.getByTestId("job-detail-pane")).toBeInTheDocument();
});

test("a question to the lead isn't listed; its link still opens it (DASH-370)", async () => {
  mockGoalsApi([]);
  const base = { workspaceId: "7", leadId: "l", status: "done" };
  const question = {
    ...base,
    id: "job_q",
    number: 14,
    title: "Anything urgent?",
    startedBy: { kind: "you" },
    steps: [{ id: "s", botId: "l", botName: "Lead", status: "done" }],
  };
  const work = {
    ...base,
    id: "job_w",
    number: 13,
    title: "Fix it",
    startedBy: { kind: "task" },
    steps: [],
  };
  const all = [question, work];
  window.mainApi.bots = {
    listJobs: jest.fn(async () => all),
    getJob: jest.fn(async (id) => all.find((j) => j.id === id)),
  };
  render(
    <GoalsView
      workspace={{ id: 7, name: "Code Factory" }}
      openGoal={{ jobId: "job_q", seq: 1 }}
    />,
  );
  const list = await screen.findByRole("list", { name: "Jobs" });
  await waitFor(() =>
    expect(within(list).getAllByTestId("job-row")).toHaveLength(1),
  );
  expect(within(list).getByTestId("job-row")).toHaveTextContent("#13");
  await waitFor(() =>
    expect(screen.getByTestId("job-detail-pane")).toHaveTextContent("#14"),
  );
});

test("onStage: ← <dashboard> and Workflow move the dashboard's stage (DASH-339)", async () => {
  const onStage = jest.fn();
  render(
    <GoalsView workspace={{ id: 7, name: "Code Factory" }} onStage={onStage} />,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Back to Code Factory" }),
  );
  fireEvent.click(screen.getByRole("button", { name: /Workflow/ }));
  expect(onStage.mock.calls).toEqual([["dashboard"], ["bots"]]);
});

test("a job's earlier tries aren't listed again, unless one waits on you (LJV-003 AC7)", async () => {
  const job = {
    id: "job_16",
    number: 16,
    title: "Triage",
    status: "failed",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    workspaceId: "7",
    steps: [],
    tries: [{ try: 1, refs: [{ goalId: working.id }, { goalId: ready.id }] }],
  };
  window.mainApi.bots = {
    listJobs: jest.fn(async () => [job]),
    getJob: jest.fn(async () => job),
  };
  renderView();
  await screen.findByTestId("job-row");
  await waitFor(() => expect(screen.queryByText(WORKING)).toBeNull());
  const text = rows().map((r) => r.textContent);
  expect(text.some((t) => t.includes(ready.title))).toBe(true);
});
