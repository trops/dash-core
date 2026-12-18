import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { FolderCard, JobNeedCard } from "./InboxBoardCards";

// The goal a step waits with: the test gives goalNeedsYou()'s answer as the goal.
let mockGoalOf = {};
jest.mock("../../../hooks/useGoals", () => ({
  useGoal: (id) => ({ goal: mockGoalOf[id] || null, refresh: jest.fn() }),
}));
jest.mock("../../Jobs/NeedsYouCards", () => ({ goalNeedsYou: (g) => g }));

beforeEach(() => {
  mockGoalOf = {};
  window.mainApi = {
    bots: {
      waitForFolder: jest.fn().mockResolvedValue({ ok: true }),
      startAnyway: jest.fn().mockResolvedValue({ ok: true }),
    },
    goals: { taskAction: jest.fn().mockResolvedValue({ ok: true }) },
  };
});

describe("the lead panel's Inbox cards (DASH-330, the screen map)", () => {
  const folder = {
    id: "folder:job_14",
    kind: "folder",
    jobId: "job_14",
    title: "Code Factory · Job #14 wants to start",
    text: "Probe's job #4 is working in ~/Code/dash right now.",
  };

  it("W3: Wait for it and Start anyway answer the waiting job", async () => {
    const onDone = jest.fn();
    render(<FolderCard n={folder} onDone={onDone} />);
    expect(screen.getByText("Same folder")).toBeInTheDocument();
    expect(
      screen.getByText("Code Factory · Job #14 wants to start"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Wait for it" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(window.mainApi.bots.waitForFolder).toHaveBeenCalledWith("job_14");
    fireEvent.click(screen.getByRole("button", { name: "Start anyway" }));
    await waitFor(() =>
      expect(window.mainApi.bots.startAnyway).toHaveBeenCalledWith("job_14"),
    );
  });

  const job = {
    id: "job:job_12:s2",
    kind: "job",
    jobId: "job_12",
    stepId: "s2",
    goalId: "g1",
    botName: "Planner",
    dashboard: "1",
    job: { id: "job_12", number: 12, stepId: "s2" },
    planText: "Fix negative numbers in formatCount",
    text: "DASH-251",
  };

  it("a plan's stop: Approve moves its task on, Open plan opens the step", async () => {
    mockGoalOf.g1 = {
      kind: "approve",
      task: { id: "t1" },
      bot: { name: "Planner" },
    };
    const onOpen = jest.fn();
    render(
      <JobNeedCard n={job} dashboardName="Code Factory" onOpen={onOpen} />,
    );
    expect(
      screen.getByText("Planner · Job #12 · Code Factory"),
    ).toBeInTheDocument();
    expect(screen.getByText("Plan")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(window.mainApi.goals.taskAction).toHaveBeenCalledWith(
        "t1",
        "done",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Open plan" }));
    expect(onOpen).toHaveBeenCalledWith({
      jobId: "job_12",
      stepId: "s2",
      workspaceId: "1",
    });
  });

  it("a question: Answer here and Go to <dashboard>", () => {
    mockGoalOf.g1 = {
      kind: "ask",
      task: { id: "t1" },
      bot: { name: "Probe lead" },
      now: { asks: "Which branch should the probe run against?" },
    };
    const onGoTo = jest.fn();
    const onAnswer = jest.fn();
    render(
      <JobNeedCard
        n={{ ...job, botName: "Probe lead", dashboard: "2" }}
        dashboardName="Probe"
        onGoTo={onGoTo}
        onAnswer={onAnswer}
      />,
    );
    expect(screen.getByText("Probe lead · Probe")).toBeInTheDocument();
    expect(
      screen.getByText("Which branch should the probe run against?"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to Probe" }));
    expect(onGoTo).toHaveBeenCalledWith("2");
    fireEvent.click(screen.getByRole("button", { name: "Answer here" }));
    expect(onAnswer).toHaveBeenCalled();
  });

  it("any other wait keeps the Inbox's own card", () => {
    mockGoalOf.g1 = {
      kind: "came",
      task: { id: "t1" },
      bot: { name: "Coder" },
    };
    render(
      <JobNeedCard
        n={{ ...job, botName: "Coder" }}
        fallback={<span>own card</span>}
      />,
    );
    expect(screen.getByText("own card")).toBeInTheDocument();
  });
});
