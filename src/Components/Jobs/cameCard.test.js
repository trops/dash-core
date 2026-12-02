import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import { GoalNeedsYouCard } from "./NeedsYouCards";
import { cameCardText } from "./CameCard";

// DASH-223: a job that waits for you says why, and its button is named for
// what it does. Seen on DASH-149: a check couldn't run (its provider was a
// Claude connector), the card said only "Waiting for you", and "Send it
// back to Triage" re-ran the check, not Triage.

const flow = {
  kind: "bot-checks",
  botId: "triage",
  steps: [
    { id: "step_work", kind: "bot", name: "Triage", botId: "triage" },
    {
      id: "step_since",
      kind: "check",
      name: "It accounted for work finished since the ticket was filed",
    },
  ],
};
const work = {
  stepId: "step_work",
  status: "passed",
  at: 1,
  output: { answer: "The plan" },
};
const goalWith = (last) => ({
  id: "goal_1",
  workspaceId: "7",
  title: "Triage: DASH-149",
  createdAt: 0,
  flow,
  tasks: [
    {
      id: "task_1",
      status: "needs-you",
      stepId: "step_since",
      round: 1,
      maxRounds: 3,
      history: [work, last],
    },
  ],
});

const setup = {
  stepId: "step_since",
  status: "needs-you",
  setup: true,
  summary:
    "Atlassian MCP is a Claude connector: only a bot's AI run can reach it, not a check.",
  at: 2,
};
const failed = {
  stepId: "step_since",
  status: "failed",
  to: "needs-you",
  summary: "DASH-194 was finished after DASH-195 was filed",
  at: 2,
};

describe("the card a job waits on you with (DASH-223)", () => {
  it("a check that couldn't run: says why, and its button runs the check again", () => {
    const onAction = jest.fn();
    render(
      <GoalNeedsYouCard
        goal={goalWith(setup)}
        onAction={onAction}
        editChecks={false}
      />,
    );
    expect(
      screen.getByText(
        "A check couldn't run: It accounted for work finished since the ticket was filed",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("job-came-why")).toHaveTextContent(
      "Atlassian MCP is a Claude connector",
    );
    expect(screen.getByTestId("job-came-means")).toHaveTextContent(
      "Triage did nothing wrong",
    );
    expect(screen.queryByText("Send it back to Triage")).toBeNull();
    fireEvent.click(screen.getByText("Run the check again"));
    expect(onAction).toHaveBeenCalledWith("task_1", "one-more-round");
  });

  it("a check that failed: names it and what it said, and sends it back to the bot", () => {
    const onAction = jest.fn();
    render(
      <GoalNeedsYouCard
        goal={goalWith(failed)}
        onAction={onAction}
        editChecks={false}
      />,
    );
    expect(screen.getByTestId("job-came-why")).toHaveTextContent(
      "DASH-194 was finished after DASH-195 was filed",
    );
    fireEvent.click(screen.getByText("Send it back to Triage"));
    expect(onAction).toHaveBeenCalledWith("task_1", "one-more-round");
    fireEvent.click(screen.getByText("Close it (it fails)"));
    expect(onAction).toHaveBeenCalledWith("task_1", "close");
  });

  it("never shows a card with no reason when the record has one", () => {
    const t = cameCardText({
      botName: "Triage",
      stoppedAt: { name: "X", reason: "Because", isCheck: true },
    });
    expect(t.why).toBe("Because");
    expect(t.title).toMatch(/X didn't pass/);
  });
});
