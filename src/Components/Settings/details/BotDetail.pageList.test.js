/**
 * BotDetail with `page` as a list: those pages, one under another, and
 * no others.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import { BotDetail } from "../../../test-utils/BotDetailHarness";

const BOT = {
  id: "bot_1",
  name: "Inbox triage",
  instructions: "Sort my inbox",
  provider: "claude-code",
};

describe("BotDetail — a list of pages", () => {
  test("instructions shows the bot's job, not its access", () => {
    render(
      <BotDetail
        bot={BOT}
        providers={{}}
        page={["soul", "model", "results", "runs"]}
      />,
    );
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getAllByText("SOUL.md").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Model")).toBeInTheDocument();
    expect(screen.getByText("Schedule")).toBeInTheDocument();
    expect(screen.getAllByText("Results it reports")[0]).toBeInTheDocument();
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
