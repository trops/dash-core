/**
 * BotDetail in the edit panel's bot tabs (create-entry PRD CRE-006 AC5):
 * `page` as a list shows only the Instructions or Access pages, and
 * `stageChanges` drops the form's own Save — each valid change goes to
 * onChange(definition, opened) for the dashboard's Save.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import { BotDetail } from "./BotDetail.harness";

const BOT = {
  id: "bot_1",
  name: "Inbox triage",
  instructions: "Sort my inbox",
  provider: "claude-code",
};

// The edit panel's tabs (DASH-288): Instructions shows the SOUL.md, Model
// and When it runs pages; Access shows Tools and permissions and Commands.
describe("BotDetail — a list of pages", () => {
  test("instructions shows the bot's job, not its access", () => {
    render(
      <BotDetail bot={BOT} providers={{}} page={["soul", "model", "runs"]} />,
    );
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByText("SOUL.md")).toBeInTheDocument();
    expect(screen.getByLabelText("Model")).toBeInTheDocument();
    expect(screen.getByText("Schedule")).toBeInTheDocument();
    expect(screen.getByText("Results it reports")).toBeInTheDocument();
    expect(screen.queryByText("Services")).toBeNull();
    expect(screen.queryByLabelText("Approval policy")).toBeNull();
  });

  test("access shows its services and the approval policy only", () => {
    render(<BotDetail bot={BOT} providers={{}} page={["tools", "cmds"]} />);
    expect(screen.getByText("Services")).toBeInTheDocument();
    expect(screen.getByLabelText("Approval policy")).toBeInTheDocument();
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.queryByText("Schedule")).toBeNull();
  });
});

describe("BotDetail — staged changes", () => {
  test("no Save/Discard/Delete footer", () => {
    render(
      <BotDetail bot={BOT} providers={{}} stageChanges onChange={jest.fn()} />,
    );
    expect(screen.queryByTestId("bot-detail-footer")).toBeNull();
    expect(screen.queryByText("Save")).toBeNull();
    expect(screen.queryByText("Delete")).toBeNull();
  });

  test("each change goes to onChange with the form as it opened", () => {
    const onChange = jest.fn();
    render(
      <BotDetail bot={BOT} providers={{}} stageChanges onChange={onChange} />,
    );
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: { value: "Sort my inbox and flag invoices" },
      },
    );
    const [definition, opened] = onChange.mock.calls.at(-1);
    expect(definition.instructions).toBe("Sort my inbox and flag invoices");
    expect(opened.instructions).toBe("Sort my inbox");
  });

  test("an invalid form (no name) isn't staged", () => {
    const onChange = jest.fn();
    render(
      <BotDetail bot={BOT} providers={{}} stageChanges onChange={onChange} />,
    );
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "  " },
    });
    expect(onChange).not.toHaveBeenCalled();
  });
});
