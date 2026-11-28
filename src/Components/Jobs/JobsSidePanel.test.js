/**
 * JobsSidePanel.test.js — the Jobs panel beside a dashboard (DASH-166,
 * SidePanel mockup): NEEDS YOU opens job #N at its step, RUNNING is the
 * job's compact Build log (bots done folded to a line, the working one
 * open, the bots to come, Open job #44), RECENT one line each; and the
 * dashboard header's "Jobs · 1 running · 1 needs you" toggle.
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
import { JobsSidePanel } from "./JobsSidePanel";
import { jobsPanelView } from "./jobsPanelView";
import { JobsPage } from "./JobsPage";
import { jobNeedsHere, needsYou } from "../Bots/BotNotifications/needsYou";
import { ThemeContext } from "@trops/dash-react";
import { DashboardHeader } from "../Dashboard/DashboardHeader";

// The header reads its theme from Context, which pulls in the layout
// builder; the theme context alone is what it needs.
jest.mock("../../Context", () => ({
  ThemeContext: jest.requireActual("@trops/dash-react").ThemeContext,
}));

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
  title: "Test · DASH-142",
  status: "running",
  createdAt: iso(100),
  steps: [
    {
      id: "b1",
      botId: "ticket",
      botName: "Ticket Bot",
      status: "done",
      startedAt: iso(100),
      endedAt: iso(105),
    },
    {
      id: "b2",
      botId: "tri",
      botName: "Triage",
      status: "done",
      startedAt: iso(105),
      endedAt: iso(200),
    },
    {
      id: "b3",
      botId: "coder",
      botName: "Coder",
      status: "running",
      startedAt: iso(200),
    },
  ],
};
const DONE = {
  id: "job_42",
  number: 42,
  workspaceId: "1",
  title: "x",
  item: { id: "DASH-141" },
  status: "done",
  try: 2,
  createdAt: iso(-900),
  endedAt: iso(-300),
  steps: [],
};
const JOBS = [RUNNING, WAITING, DONE];

function withApi() {
  window.mainApi = {
    on: jest.fn(() => "g"),
    removeListener: jest.fn(),
    goals: { get: jest.fn(async () => null) },
    bots: {
      listJobs: jest.fn(async () => JOBS),
      getJob: jest.fn(async (id) => JOBS.find((j) => j.id === id) || null),
      listApprovals: jest.fn(async () => []),
      jobAhead: jest.fn(async () => [
        { botId: "pr", botName: "PR Bot" },
        { botId: "merge", botName: "Merge Bot" },
      ]),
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
});

const view = () =>
  jobsPanelView(JOBS, jobNeedsHere(needsYou({ jobs: JOBS }), "1"));

describe("JobsSidePanel", () => {
  it("NEEDS YOU first: #43 opens its job at the step that needs you", async () => {
    withApi();
    const opened = [];
    const on = (e) => opened.push(e.detail);
    window.addEventListener("dash:open-page", on);
    render(<JobsSidePanel view={view()} jobs={JOBS} onClose={jest.fn()} />);
    const need = await screen.findByTestId("jobs-panel-need");
    expect(need).toHaveTextContent("#43 · Triage asks you a question");
    expect(need).toHaveTextContent(
      "DASH-137 · channel-agnostic or a provider?",
    );
    fireEvent.click(need);
    window.removeEventListener("dash:open-page", on);
    expect(opened).toEqual([{ page: "jobs", jobId: "job_43", stepId: "a2" }]);
  });

  it("RUNNING is the job's compact Build log, with Open job #44", async () => {
    withApi();
    const opened = [];
    const on = (e) => opened.push(e.detail);
    window.addEventListener("dash:open-page", on);
    render(<JobsSidePanel view={view()} jobs={JOBS} />);
    const card = await screen.findByTestId("jobs-panel-running");
    expect(card).toHaveTextContent("#44");
    expect(card).toHaveTextContent("Test · DASH-142");
    expect(within(card).getByTestId("job-log-head")).toHaveTextContent(
      /^Bot 3 of/,
    );
    // The bots done, one line with their time together.
    expect(within(card).getByTestId("job-steps-folded")).toHaveTextContent(
      "Ticket Bot, Triage",
    );
    // The working bot, open.
    const coder = within(card).getByTestId("job-step");
    expect(coder.dataset.state).toBe("running");
    expect(within(coder).getByTestId("job-step-body")).toBeInTheDocument();
    // The bots to come, one line.
    expect(await within(card).findByTestId("job-step-ahead")).toHaveTextContent(
      "PR Bot, Merge Botnext",
    );
    fireEvent.click(within(card).getByRole("button", { name: "Open job #44" }));
    window.removeEventListener("dash:open-page", on);
    expect(opened).toEqual([{ page: "jobs", jobId: "job_44" }]);
  });

  it("RECENT: one line each, as the Jobs list says it", async () => {
    withApi();
    render(<JobsSidePanel view={view()} jobs={JOBS} />);
    const rows = await screen.findAllByTestId("jobs-panel-recent");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("#42");
    expect(rows[0]).toHaveTextContent("DASH-141");
    expect(rows[0]).toHaveTextContent("Done on try 2");
  });

  it("Close and Open the Jobs page", async () => {
    withApi();
    const onClose = jest.fn();
    const opened = [];
    const on = (e) => opened.push(e.detail);
    window.addEventListener("dash:open-page", on);
    render(<JobsSidePanel view={view()} jobs={JOBS} onClose={onClose} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Close the jobs panel" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Open the Jobs page" }));
    window.removeEventListener("dash:open-page", on);
    expect(onClose).toHaveBeenCalled();
    expect(opened).toEqual([{ page: "jobs" }]);
  });

  it("says so when the dashboard has no jobs", () => {
    withApi();
    render(<JobsSidePanel view={jobsPanelView([], [])} jobs={[]} />);
    expect(screen.getByTestId("jobs-panel-empty")).toBeInTheDocument();
  });
});

describe("the dashboard header's Jobs toggle", () => {
  const renderHeader = (jobsToggle) =>
    render(
      <ThemeContext.Provider value={{ currentTheme: {} }}>
        <DashboardHeader
          workspace={{ id: 1, name: "Dash Code Factory" }}
          preview
          jobsToggle={jobsToggle}
        />
      </ThemeContext.Provider>,
    );

  it("says what's running and what needs you, and toggles the panel", () => {
    const onToggle = jest.fn();
    renderHeader({
      text: "Jobs · 1 running · 1 needs you",
      running: 1,
      needs: 1,
      open: false,
      onToggle,
    });
    const btn = screen.getByRole("button", {
      name: "Jobs · 1 running · 1 needs you",
    });
    fireEvent.click(btn);
    expect(onToggle).toHaveBeenCalled();
  });

  it("isn't there without a team or jobs", () => {
    renderHeader(null);
    expect(screen.queryByTestId("jobs-panel-toggle")).toBeNull();
  });
});

describe("the Jobs page opens a job at its step", () => {
  it("scrolls to the step a needs-you link names", async () => {
    withApi();
    const scrolled = [];
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this.id);
    };
    try {
      render(
        <JobsPage
          workspaces={[{ id: 1, name: "Factory" }]}
          jobLink={{ jobId: "job_43", stepId: "a2", nonce: 1 }}
        />,
      );
      const detail = await screen.findByTestId("job-detail");
      await within(detail).findByText("#43");
      await waitFor(() => expect(scrolled).toContain("job-step-a2"));
    } finally {
      Element.prototype.scrollIntoView = was;
    }
  });
});
