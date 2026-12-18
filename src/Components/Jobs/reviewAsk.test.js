import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { GoalNeedsYouCard, goalNeedsYou } from "./NeedsYouCards";
import { reviewAskTitle, reviewVerdictText } from "./needsYouView";
import {
  checkResults,
  jobLine,
  jobStateText,
  jobTimeline,
  reviewOf,
} from "../Goals/jobTimeline";
import { checkList } from "./jobLogView";

// A reviewer in a bot's checks says pass | fail | ask (DASH-206): an ask
// shows the approval card with its reason; a "You approve" card shows the
// verdict of the reviewer that ran before it.

const flow = (withYou) => ({
  kind: "bot-checks",
  botId: "triage",
  steps: [
    { id: "step_work", kind: "bot", name: "Triage", botId: "triage" },
    {
      id: "step_review",
      kind: "bot",
      name: "Plan Reviewer",
      botId: "rev",
      judgment: true,
    },
    ...(withYou
      ? [{ id: "step_you", kind: "you", name: "Approve the plan" }]
      : []),
  ],
});

const work = {
  stepId: "step_work",
  status: "passed",
  at: 1,
  output: { answer: "The plan: reuse useStatusTokens." },
};

const goalWith = (withYou, status, stepId, history) => ({
  id: "goal_1",
  workspaceId: "7",
  title: "Triage: DASH-1",
  createdAt: 0,
  flow: flow(withYou),
  tasks: [{ id: "task_1", status, stepId, round: 1, maxRounds: 3, history }],
});

const ask = {
  stepId: "step_review",
  status: "needs-you",
  verdict: "ask",
  botName: "Plan Reviewer",
  summary: "The ticket leaves the colour open",
  at: 2,
};
const pass = {
  stepId: "step_review",
  status: "passed",
  botName: "Plan Reviewer",
  summary: "Reuses useStatusTokens and keeps the failed state",
  at: 2,
};

describe("a reviewer's ask (DASH-206)", () => {
  const goal = goalWith(false, "needs-you", "step_review", [work, ask]);

  it("reads as the reviewer asking you, everywhere the job shows", () => {
    const rows = jobTimeline(goal);
    const now = rows[rows.length - 1];
    expect(now.reviewAsk).toEqual({
      name: "Plan Reviewer",
      reviewer: "Plan Reviewer",
      reason: "The ticket leaves the colour open",
    });
    const came = rows.find((r) => r.type === "came");
    expect(came.ask).toEqual({
      name: "Plan Reviewer",
      reviewer: "Plan Reviewer",
    });
    expect(jobLine(goal)).toMatch(/Plan Reviewer is unsure: it asks you/);
    expect(jobStateText(goal)).toMatch(
      /Plan Reviewer is unsure, so it asks you: The ticket leaves the colour open/,
    );
    expect(checkResults(goal)[0]).toMatchObject({
      status: "ask",
      reason: "The ticket leaves the colour open",
    });
    const row = checkList(goal).rows.find((r) => r.id === "step_review");
    expect(row.verdict).toBe("ask");
    expect(row.side).toMatch(/unsure: asks you/);
    expect(goalNeedsYou(goal).kind).toBe("review");
  });

  it("shows the approval card with the reason; Approve and Send back work as a you step's", () => {
    const onAction = jest.fn();
    render(<GoalNeedsYouCard goal={goal} onAction={onAction} />);
    // The shared approval card (DASH-330), the reviewer's verdict on it.
    const verdict = screen.getByTestId("job-review-verdict");
    expect(verdict).toHaveAttribute("data-verdict", "ask");
    expect(verdict).toHaveTextContent(
      "Plan Reviewer is unsure, so it asks you",
    );
    expect(screen.getByTestId("job-review-said")).toHaveTextContent(
      "The ticket leaves the colour open",
    );
    fireEvent.click(screen.getByText("Send back…"));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Use the warning token" },
    });
    fireEvent.click(screen.getByText("Send back"));
    expect(onAction).toHaveBeenCalledWith("task_1", {
      type: "send-back",
      reason: "Use the warning token",
    });
    cleanup();
    render(<GoalNeedsYouCard goal={goal} onAction={onAction} />);
    fireEvent.click(screen.getByText("Approve"));
    expect(onAction).toHaveBeenCalledWith("task_1", "done");
  });
});

describe("the approval card shows the reviewer's verdict (DASH-206)", () => {
  it("a pass, with its reasons", () => {
    const goal = goalWith(true, "ready", "step_you", [work, pass]);
    expect(reviewOf(goal)).toEqual({
      name: "Plan Reviewer",
      reviewer: "Plan Reviewer",
      verdict: "pass",
      said: "Reuses useStatusTokens and keeps the failed state",
    });
    render(<GoalNeedsYouCard goal={goal} onAction={() => {}} />);
    const verdict = screen.getByTestId("job-review-verdict");
    expect(verdict).toHaveAttribute("data-verdict", "pass");
    expect(verdict).toHaveTextContent("Plan Reviewer passed it");
    expect(verdict).toHaveTextContent(
      "Reuses useStatusTokens and keeps the failed state",
    );
  });

  it("an ask that landed on the approval step", () => {
    const goal = goalWith(true, "ready", "step_you", [work, ask]);
    expect(goalNeedsYou(goal).kind).toBe("approve");
    render(<GoalNeedsYouCard goal={goal} onAction={() => {}} />);
    expect(screen.getByTestId("job-review-verdict")).toHaveAttribute(
      "data-verdict",
      "ask",
    );
  });

  it("none from an earlier try: the bot answered again since", () => {
    const goal = goalWith(true, "ready", "step_you", [
      work,
      pass,
      { ...work, at: 3 },
    ]);
    expect(reviewOf(goal)).toBeNull();
    render(<GoalNeedsYouCard goal={goal} onAction={() => {}} />);
    expect(screen.queryByTestId("job-review-verdict")).toBeNull();
  });

  it("names each verdict", () => {
    expect(reviewVerdictText({ reviewer: "R", verdict: "pass" }).tone).toBe(
      "success",
    );
    expect(reviewVerdictText({ reviewer: "R", verdict: "ask" }).tone).toBe(
      "warning",
    );
    expect(reviewVerdictText({ reviewer: "R", verdict: "fail" }).text).toBe(
      "R failed it",
    );
    expect(reviewVerdictText(null)).toBeNull();
  });
});
