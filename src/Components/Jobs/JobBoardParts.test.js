/**
 * DASH-308 — a job as the approved boards draw it: the sheet's step list
 * and the popped-out window, from the job's own data only.
 */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { jobStepRows, secondsText, stepState } from "./JobBoardParts";

const at = (s) =>
  new Date(Date.parse("2026-12-09T08:24:00Z") + s * 1000).toISOString();
const JOB = {
  id: "job_fxcf12",
  number: 12,
  workspaceId: "1",
  title: "formatCount",
  item: {
    id: "DASH-251",
    title: 'formatCount(-1200) shows "-1200"',
    url: "https://example.test/DASH-251",
  },
  status: "needs-you",
  leadId: "lead",
  request: "fix it",
  workspace: { dir: "/tmp/x", branch: "fix/DASH-251-formatcount" },
  steps: [
    {
      id: "a",
      botId: "t",
      botName: "Triage",
      status: "done",
      startedAt: at(0),
      endedAt: at(21),
      summary: "Picked up DASH-251 (bug).\nMoved it.",
    },
    {
      id: "b",
      botId: "p",
      botName: "Planner",
      status: "needs-you",
      startedAt: at(21),
      endedAt: null,
      summary:
        "Fix negative numbers in formatCount\n1. Format the absolute value",
    },
  ],
};

let mockJob = JOB;
jest.mock("../../hooks/useJobs", () => ({
  useJob: () => ({ job: mockJob, gone: false }),
  useJobAhead: () => [
    { botId: "c", botName: "Coder" },
    { botId: "r", botName: "Reviewer" },
  ],
}));
jest.mock("./NeedsYouCards", () => ({
  useApprovals: () => ({ approvals: [] }),
  StepNeedsYou: () => null,
}));
jest.mock("../../Context", () => ({
  DashboardWrapper: ({ children }) => children,
}));

import { JobWindow } from "./JobWindow";

describe("job rows", () => {
  it("each step: bot, its first line, how long; then the bots to come", () => {
    const rows = jobStepRows(
      JOB,
      [{ botId: "c", botName: "Coder" }],
      Date.parse(at(201)),
    );
    expect(rows.map((r) => [r.name, r.text, r.time, r.word])).toEqual([
      ["Triage", "Picked up DASH-251 (bug).", "21 s", "Done"],
      [
        "Planner",
        "Fix negative numbers in formatCount",
        "waiting 3 min",
        "Needs you",
      ],
      ["Coder", "", "", "Next"],
    ]);
  });

  it("words for time and state", () => {
    expect(secondsText(4)).toBe("4 s");
    expect(secondsText(180)).toBe("3 min");
    expect(secondsText(NaN)).toBe("");
    expect(stepState({ status: "failed" }).word).toBe("Failed");
    expect(stepState({ status: "skipped" }).word).toBe("Done");
  });
});

describe("JobWindow (the JobWindow board)", () => {
  afterEach(() => {
    delete window.mainApi;
    mockJob = JOB;
  });

  it("its bar, its stages with the waiting one and Next, and Details", () => {
    window.mainApi = {
      bots: { stopJob: jest.fn() },
      shell: { openExternal: jest.fn() },
    };
    const onBack = jest.fn();
    render(
      <JobWindow
        jobId="job_fxcf12"
        dashboards={{ 1: "Code Factory" }}
        onBack={onBack}
      />,
    );
    const win = screen.getByTestId("job-window");
    expect(win).toHaveTextContent(
      'Waiting on youJob #12 · DASH-251 · formatCount(-1200) shows "-1200"',
    );
    const stages = screen.getAllByTestId("job-stage");
    expect(stages[0]).toHaveTextContent("DoneTriage21 s");
    expect(within(stages[1]).getByTestId("job-wait-card")).toHaveTextContent(
      "Fix negative numbers",
    );
    expect(stages[2]).toHaveTextContent("NextCoder → Reviewer");
    expect(screen.getByTestId("job-details")).toHaveTextContent(
      "DashboardCode FactoryStarted byYou, in its team leadTry1Branchfix/DASH-251-formatcount",
    );
    fireEvent.click(screen.getByText("Stop job"));
    expect(window.mainApi.bots.stopJob).toHaveBeenCalledWith("job_fxcf12");
    fireEvent.click(screen.getByText("Open ticket"));
    expect(window.mainApi.shell.openExternal).toHaveBeenCalledWith(
      "https://example.test/DASH-251",
    );
    fireEvent.click(screen.getByText("Back to dashboard"));
    expect(onBack).toHaveBeenCalled();
    // Not ended: no Run again.
    expect(screen.queryByText("Run again from here")).toBeNull();
  });

  it("an ended job that can run again offers Run again from here", () => {
    mockJob = {
      ...JOB,
      status: "failed",
      steps: [{ ...JOB.steps[0], status: "failed", endedAt: at(30) }],
    };
    window.mainApi = {
      bots: { rerunJob: jest.fn(async () => ({ ok: true })) },
    };
    render(<JobWindow jobId="job_fxcf12" />);
    expect(screen.getByText("Run again from here")).toBeInTheDocument();
    expect(screen.queryByText("Stop job")).toBeNull();
  });
});
