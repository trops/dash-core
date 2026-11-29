/**
 * JobsRailPanel.test.js — the jobs quick panel on the app's right rail
 * (DASH-175): NEEDS YOU / RUNNING / RECENT for the dashboard shown, or
 * every dashboard's; the rail's badge; another dashboard, its jobs; ×.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { needsYou } from "../Bots/BotNotifications/needsYou";
import { WorkspaceContext } from "../../Context/WorkspaceContext";
import { JobsRailPanel } from "./JobsRailPanel";
import { railJobsView } from "./jobsPanelView";

const T0 = Date.now() - 10 * 60000;
const iso = (s) => new Date(T0 + s * 1000).toISOString();

const WAITING = {
  id: "job_43",
  number: 43,
  workspaceId: "1",
  title: "channel-agnostic or a provider?",
  item: { id: "DASH-137", title: "channel-agnostic or a provider?" },
  status: "needs-you",
  createdAt: iso(0),
  steps: [
    {
      id: "a2",
      botId: "tri",
      botName: "Triage",
      status: "needs-you",
      summary: "It asks: channel-agnostic or a provider?",
      startedAt: iso(5),
    },
  ],
};
const RUNNING = {
  id: "job_44",
  number: 44,
  workspaceId: "1",
  title: "Fix the slugs",
  status: "running",
  createdAt: iso(100),
  steps: [
    {
      id: "b3",
      botId: "coder",
      botName: "Coder",
      status: "running",
      startedAt: iso(200),
    },
  ],
};
const ELSEWHERE = {
  id: "job_50",
  number: 50,
  workspaceId: "2",
  title: "Spool shelf",
  item: { id: "HOME-9" },
  status: "done",
  createdAt: iso(-900),
  endedAt: iso(-300),
  steps: [],
};
const JOBS = [RUNNING, WAITING, ELSEWHERE];

jest.mock("../Bots/BotNotifications/useNeedsYou", () => ({
  useNeedsYou: ({ current } = {}) => ({
    needs: jest
      .requireActual("../Bots/BotNotifications/needsYou")
      .needsYou({ jobs: global.__JOBS__ || [], current }),
  }),
}));

function withApi() {
  global.__JOBS__ = JOBS;
  window.mainApi = {
    on: jest.fn(() => "g"),
    removeListener: jest.fn(),
    goals: { get: jest.fn(async () => null) },
    bots: {
      listJobs: jest.fn(async (ws, { open } = {}) =>
        JOBS.filter(
          (j) =>
            (ws == null || String(j.workspaceId) === String(ws)) &&
            (!open || !["done", "failed", "stopped"].includes(j.status)),
        ),
      ),
      getJob: jest.fn(async (id) => JOBS.find((j) => j.id === id) || null),
      listApprovals: jest.fn(async () => []),
      jobAhead: jest.fn(async () => []),
      jobStepLog: jest.fn(async () => ({ events: [], cut: false })),
      onJobLog: jest.fn(() => "l"),
      onJobsChanged: jest.fn(() => "j"),
      onApprovalsChanged: jest.fn(() => "a"),
      removeListener: jest.fn(),
    },
  };
}

afterEach(() => {
  delete window.mainApi;
  delete global.__JOBS__;
});

const at = (id, props = {}) => (
  <WorkspaceContext.Provider value={{ workspaceData: id ? { id } : null }}>
    <JobsRailPanel {...props} />
  </WorkspaceContext.Provider>
);

describe("railJobsView (DASH-175)", () => {
  const needs = needsYou({ jobs: JOBS });
  it("this dashboard's jobs, or every one's; the badge counts every job waiting on you", () => {
    const here = railJobsView({ open: JOBS, needs, current: "1" });
    expect(here.needs.map((n) => n.job.id)).toEqual(["job_43"]);
    expect(here.running.map((j) => j.id)).toEqual(["job_44"]);
    expect(here.recent).toEqual([]);
    expect(here.badge).toBe(1);
    const elsewhere = railJobsView({ open: JOBS, needs, current: "2" });
    expect(elsewhere.needs).toEqual([]);
    expect(elsewhere.recent.map((j) => j.id)).toEqual(["job_50"]);
    expect(elsewhere.badge).toBe(1);
    const all = railJobsView({ open: JOBS, needs, current: "2", scope: "all" });
    expect(all.needs).toHaveLength(1);
    expect(all.running).toHaveLength(1);
    expect(all.recent).toHaveLength(1);
  });
});

describe("JobsRailPanel (DASH-175)", () => {
  it("shows NEEDS YOU, RUNNING and Open the Jobs page; × closes it", async () => {
    withApi();
    const onClose = jest.fn();
    render(at("1", { onClose }));
    expect(await screen.findByTestId("jobs-panel-need")).toHaveTextContent(
      "#43",
    );
    expect(await screen.findByTestId("jobs-panel-running")).toHaveTextContent(
      "#44",
    );
    expect(
      screen.getByRole("button", { name: "Open the Jobs page" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Close/ }));
    expect(onClose).toHaveBeenCalled();
  });

  it("the running job's card has inner padding on all four sides (DASH-191)", async () => {
    withApi();
    render(at("1"));
    const log = await screen.findByTestId("jobs-panel-running-log");
    expect(log).toHaveClass("px-4", "py-3", "min-w-0");
    const build = await screen.findByTestId("job-build-log");
    expect(log).toContainElement(build);
    expect(build).toHaveClass("min-w-0");
    const steps = await screen.findByTestId("job-steps");
    expect(steps).toHaveClass("min-w-0");
    expect(steps).not.toHaveClass("border");
    expect(steps).not.toHaveClass("overflow-hidden");
    const sides = await screen.findAllByTestId("build-log-row-side");
    sides.forEach((s) => expect(s).toHaveClass("flex-shrink-0"));
  });

  it("All shows every dashboard's jobs", async () => {
    withApi();
    render(at("1"));
    await screen.findByTestId("jobs-panel-running");
    expect(screen.queryByTestId("jobs-panel-recent")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "All" }));
    expect(await screen.findByTestId("jobs-panel-recent")).toHaveTextContent(
      "HOME-9",
    );
  });

  it("follows the dashboard shown: another one, its jobs", async () => {
    withApi();
    const { rerender } = render(at("1"));
    await screen.findByTestId("jobs-panel-running");
    rerender(at("2"));
    await waitFor(() =>
      expect(screen.queryByTestId("jobs-panel-running")).toBeNull(),
    );
    expect(screen.queryByTestId("jobs-panel-need")).toBeNull();
    expect(await screen.findByTestId("jobs-panel-recent")).toHaveTextContent(
      "HOME-9",
    );
  });

  it("collapsed, it draws nothing but keeps the rail's badge live", async () => {
    withApi();
    const onNeedsChange = jest.fn();
    const { container } = render(at("2", { collapsed: true, onNeedsChange }));
    await waitFor(() =>
      expect(onNeedsChange).toHaveBeenLastCalledWith({ count: 1 }),
    );
    expect(container.querySelector("[data-testid=jobs-side-panel]")).toBeNull();
  });
});
