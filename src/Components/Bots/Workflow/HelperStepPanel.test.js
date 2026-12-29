/** A helper's step in the details panel (TEAM-018 AC36, AC37). */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { BotStepPanel } from "./BotStepPanel";
import { StepRow } from "./WorkflowParts";

jest.mock("../../../ComponentManager", () => ({
  ComponentManager: { config: () => null },
}));

const helper = {
  id: "tickets",
  name: "Tickets",
  mcpServers: ["Atlassian"],
  jobs: [
    {
      id: "move",
      name: "Move the ticket to…",
      params: [{ key: "status", label: "Status", options: ["Doing", "Done"] }],
      steps: [{ name: "m", tool: "Atlassian › t" }],
    },
  ],
};
const step = {
  id: "s1",
  name: "Tickets",
  says: "Moves the ticket to Doing",
  doesJob: { bot: "tickets", job: "move", with: {} },
};

it("its row: the sentence, its icon and No AI", () => {
  render(<StepRow name="Tickets" n={1} bot={step} onPick={jest.fn()} />);
  expect(screen.getByText("Moves the ticket to Doing")).toBeInTheDocument();
  expect(screen.getByText("No AI")).toBeInTheDocument();
});

it("its panel: the job, its choice, its connection, On failure", () => {
  const onChange = jest.fn();
  render(
    <BotStepPanel
      bot={step}
      bots={[helper, step]}
      n={1}
      of={3}
      steps={[]}
      nextBot="Triage"
      onChange={onChange}
    />,
  );
  expect(screen.getByText("What it does here")).toBeInTheDocument();
  expect(screen.getByText("Atlassian")).toBeInTheDocument();
  expect(screen.getByText("Goes on to Triage")).toBeInTheDocument();
  // No limits, no checks: it's the same every time.
  expect(screen.queryByText("Limits")).toBeNull();
  expect(screen.queryByRole("group", { name: "Checks" })).toBeNull();

  const says = screen.getByLabelText("What this step does, in one sentence");
  fireEvent.change(says, { target: { value: "Takes it" } });
  fireEvent.blur(says);
  expect(onChange).toHaveBeenCalledWith({
    doesJob: { ...step.doesJob, says: "Takes it" },
  });
  fireEvent.change(screen.getByLabelText("Status"), {
    target: { value: "Done" },
  });
  expect(onChange).toHaveBeenLastCalledWith({
    doesJob: { ...step.doesJob, with: { status: "Done" } },
  });
  fireEvent.change(screen.getByLabelText("If it fails"), {
    target: { value: "continue" },
  });
  expect(onChange).toHaveBeenLastCalledWith({
    doesJob: { ...step.doesJob, ifFails: "continue" },
  });
});
