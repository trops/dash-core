import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import {
  ApprovalCard,
  ApprovalStop,
  approvesWhat,
  outcomeOf,
  planOf,
} from "./ApprovalCard";

// The shared approval card (DASH-330, John 2026-12-18): the same in the
// lead chat, the Inbox and the Jobs screen.
describe("ApprovalCard", () => {
  const PLAN = {
    status: "ok",
    title: "Fix negative numbers in formatCount",
    steps: [
      "Format the absolute value, then put the sign back",
      "Add tests for -999, -1200 and -1,500,000",
      "Open a pull request on dash-core",
    ],
  };

  it("planOf: the handoff's title and steps; else the answer's first line", () => {
    expect(planOf(PLAN)).toEqual({
      summary: "Fix negative numbers in formatCount",
      steps: PLAN.steps,
    });
    expect(planOf(null, "Opened the plan.\nMore.")).toEqual({
      summary: "Opened the plan.",
      steps: [],
    });
    expect(planOf({ summary: "S", plan: [{ title: "a" }, "b"] }).steps).toEqual(
      ["a", "b"],
    );
  });

  it("approvesWhat / outcomeOf", () => {
    expect(approvesWhat("You approve the plan")).toBe("Plan");
    expect(approvesWhat("")).toBe("Approval");
    expect(outcomeOf({ status: "needs-you" })).toBe("");
    expect(outcomeOf({ status: "done" })).toBe("Approved");
    expect(outcomeOf({ status: "sent-back" })).toBe("Sent back");
    expect(outcomeOf({ status: "stopped" })).toBe("Job stopped");
  });

  it("the board's card: badge, Bot · Job #N, summary, steps and every option", () => {
    const fns = {
      onApprove: jest.fn(),
      onSendBack: jest.fn(),
      onOpenJob: jest.fn(),
      onEditChecks: jest.fn(),
      onStop: jest.fn(),
    };
    render(
      <ApprovalCard
        what="Plan"
        botName="Planner"
        jobNumber={12}
        approveLabel="Approve plan"
        {...planOf(PLAN)}
        {...fns}
      />,
    );
    expect(screen.getByText("Plan")).toBeInTheDocument();
    expect(screen.getByText("Planner · Job #12")).toBeInTheDocument();
    expect(
      screen.getByText("Fix negative numbers in formatCount"),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Approve plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Open job" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Edit Planner's checks ›" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Stop job" }));
    fireEvent.click(screen.getByRole("button", { name: "Send back…" }));
    const send = screen.getByRole("button", { name: "Send back" });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Note for Planner/), {
      target: { value: "Add a test for 0" },
    });
    fireEvent.click(send);
    expect(fns.onApprove).toHaveBeenCalled();
    expect(fns.onOpenJob).toHaveBeenCalled();
    expect(fns.onEditChecks).toHaveBeenCalled();
    expect(fns.onStop).toHaveBeenCalled();
    expect(fns.onSendBack).toHaveBeenCalledWith("Add a test for 0");
  });

  it("without Open job (the Jobs screen); answered: its outcome, no buttons", () => {
    const { rerender } = render(
      <ApprovalCard botName="Planner" onApprove={() => {}} />,
    );
    expect(screen.queryByRole("button", { name: "Open job" })).toBeNull();
    rerender(<ApprovalCard botName="Planner" outcome="Approved" />);
    expect(screen.getByTestId("approval-outcome")).toHaveTextContent(
      "Approved",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("ApprovalStop: Approve moves the goal's task; Stop job stops the job", async () => {
    const taskAction = jest.fn().mockResolvedValue({ ok: true });
    const stopJob = jest.fn().mockResolvedValue({ ok: true });
    window.mainApi = { goals: { taskAction }, bots: { stopJob } };
    const goal = {
      id: "g1",
      flow: {
        kind: "bot-checks",
        botId: "p",
        steps: [
          { id: "step_work", kind: "bot", name: "Planner", botId: "p" },
          { id: "c2", kind: "you", name: "You approve the plan" },
        ],
      },
      tasks: [
        {
          id: "t1",
          stepId: "c2",
          status: "ready",
          history: [{ status: "done", output: { answer: "The plan" } }],
        },
      ],
    };
    const job = {
      id: "job_12",
      number: 12,
      workspaceId: "1",
      status: "needs-you",
    };
    const step = {
      id: "s2",
      botId: "p",
      botName: "Planner",
      goalId: "g1",
      status: "needs-you",
      handoff: PLAN,
    };
    render(<ApprovalStop job={job} step={step} goal={goal} withOpenJob />);
    fireEvent.click(screen.getByRole("button", { name: "Stop job" }));
    await waitFor(() => expect(stopJob).toHaveBeenCalledWith("job_12"));
  });
});
