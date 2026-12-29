/** The jobs a widget may read: its own dashboard's, and nothing to run. */
import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import {
  useDashboardJob,
  useDashboardJobs,
  widgetJob,
} from "./useDashboardJobs";
import { WidgetContext } from "../Context/WidgetContext";

const goal = {
  id: "g1",
  flow: {
    id: "checks_c",
    kind: "bot-checks",
    botId: "c",
    maxRounds: 3,
    steps: [
      { id: "step_work", kind: "bot", name: "Coder", botId: "c" },
      { id: "step_t", kind: "check", name: "Tests pass" },
      { id: "step_you", kind: "you", name: "You merge" },
    ],
    edges: [],
  },
  tasks: [
    {
      id: "t1",
      status: "ready",
      stepId: "step_you",
      round: 2,
      maxRounds: 3,
      history: [
        { stepId: "step_work", round: 1, status: "passed", at: 1 },
        {
          stepId: "step_t",
          round: 1,
          status: "failed",
          summary: "One test failed",
          at: 2,
        },
        { stepId: "step_work", round: 2, status: "passed", at: 3 },
        { stepId: "step_t", round: 2, status: "passed", at: 4 },
      ],
    },
  ],
};
const job = {
  id: "job_1",
  number: 4,
  workspaceId: "7",
  status: "needs-you",
  title: "DASH-1 Fix it",
  request: "secret request",
  item: { id: "DASH-1", title: "Fix it" },
  workspace: { dir: "/Users/me/code", branch: "fix/DASH-1" },
  steps: [
    {
      id: "s1",
      botId: "c",
      botName: "Coder",
      status: "needs-you",
      goalId: "g1",
      summary: "Changed one file.",
      handoff: { files: ["a.js"] },
      given: { prompt: "secret prompt" },
    },
  ],
};
let bots;
beforeEach(() => {
  bots = {
    listJobs: jest.fn(async () => [job]),
    getJob: jest.fn(async () => job),
    jobAhead: jest.fn(async () => [{ botId: "r", botName: "Reviewer" }]),
  };
  window.mainApi = { bots, goals: { get: jest.fn(async () => goal) } };
});
afterEach(() => delete window.mainApi);

const on = (dashboardId) => ({
  wrapper: ({ children }) => (
    <WidgetContext.Provider value={{ widgetData: { dashboardId } }}>
      {children}
    </WidgetContext.Provider>
  ),
});

it("lists only its own dashboard's jobs", async () => {
  const { result } = renderHook(() => useDashboardJobs({ limit: 5 }), on(7));
  await waitFor(() => expect(result.current.jobs).toHaveLength(1));
  expect(bots.listJobs).toHaveBeenCalledWith(7, { open: false, limit: 5 });
  expect(result.current.jobs[0].item.id).toBe("DASH-1");
});

it("reads nothing off a dashboard", async () => {
  const { result } = renderHook(() => useDashboardJobs(), on(null));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(bots.listJobs).not.toHaveBeenCalled();
});

it("a job says each step's words, handoff and checks, and who's next", async () => {
  const { result } = renderHook(() => useDashboardJob("job_1"), on(7));
  await waitFor(() => expect(result.current.job?.steps[0].checks).toBeTruthy());
  await waitFor(() => expect(result.current.job.next).toHaveLength(1));
  const { steps, next, branch } = result.current.job;
  expect(branch).toBe("fix/DASH-1");
  expect(next).toMatchObject([{ name: "Reviewer" }]);
  expect(steps[0]).toMatchObject({
    name: "Coder",
    text: "Changed one file.",
    handoff: { files: ["a.js"] },
  });
  expect(steps[0].checks.rows.map((r) => [r.name, r.status])).toEqual([
    ["Tests pass", "passed"],
    ["You merge", "needs-you"],
  ]);
  expect(steps[0].checks.sentBack).toEqual([
    {
      round: 1,
      name: "Tests pass",
      text: "One test failed",
      byYou: false,
      pictures: [],
    },
  ]);
  // Not the folder on this computer, nor what the bots were told.
  expect(JSON.stringify(result.current.job)).not.toMatch(/secret|\/Users/);
});

it("another dashboard's job is no job", async () => {
  const { result } = renderHook(() => useDashboardJob("job_1"), on(8));
  await waitFor(() => expect(bots.getJob).toHaveBeenCalled());
  expect(result.current.job).toBeNull();
});

it("says when a job is only the lead answering, not work on the item", () => {
  const lead = { id: "s0", botId: "l", botName: "Planner", status: "done" };
  const coder = { id: "s1", botId: "c", botName: "Coder", status: "running" };
  const talk = widgetJob({ id: "j", leadId: "l", steps: [lead] });
  expect(talk).toMatchObject({ talk: true, steps: [{ lead: true }] });
  // The lead put a bot to work: now it's a job.
  const work = widgetJob({ id: "j", leadId: "l", steps: [lead, coder] });
  expect(work.talk).toBe(false);
  expect(work.steps.map((s) => s.lead)).toEqual([true, false]);
  // In the line, with no conversation behind it, the lead is a step too.
  expect(widgetJob({ id: "j", steps: [lead] }).talk).toBe(false);
});

it("shows a reused step's pictures, kept with the try that made them", () => {
  const made = {
    id: "g1",
    tasks: [
      {
        history: [
          {
            stepId: "step_work",
            pictures: [{ file: "a.png", label: "Drawing" }],
          },
        ],
      },
    ],
  };
  const step = { id: "s1", botId: "d", botName: "Designer", status: "done" };
  const seen = widgetJob(
    { id: "j", steps: [{ ...step, reused: { fromTry: 1, goalId: "g1" } }] },
    { g1: made },
    [],
    { "g1/a.png": "data:x" },
  );
  expect(seen.steps[0].pictures).toEqual([
    { label: "Drawing", note: "", src: "data:x" },
  ]);
});

it("two steps with one name are told apart by their bot", () => {
  const steps = ["t1", "t2"].map((botId) => ({
    id: botId,
    botId,
    botName: "Tickets",
  }));
  const ahead = [{ botId: "t3", botName: "Tickets" }];
  const job = widgetJob({ id: "j", steps }, {}, ahead);
  expect(job.steps.map((s) => s.botId)).toEqual(["t1", "t2"]);
  expect(job.next).toEqual([{ botId: "t3", name: "Tickets" }]);
});
