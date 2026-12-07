/**
 * BotConfigPanel — a selected bot in the edit panel: Instructions · Runs ·
 * Access (create-entry PRD CRE-006 AC5). Instructions and Access are one
 * form, kept mounted so edits survive switching; Runs is the run history.
 * The form shows Bot settings pages, one under another (DASH-288).
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";

let mockMounts = 0;
jest.mock("../Settings/details/BotDetail", () => {
  const React = require("react");
  return {
    BotDetail: (props) => {
      React.useEffect(() => {
        mockMounts += 1;
      }, []);
      return (
        <div data-testid="bot-form">
          page={[].concat(props.page).join(",")} stage=
          {String(props.stageChanges)}
          <button onClick={() => props.onChange({ name: "x" }, { name: "o" })}>
            change
          </button>
        </div>
      );
    },
  };
});
jest.mock("../Bots/BotRunHistory", () => ({
  BotRunHistory: ({ bot }) => <div data-testid="runs">runs for {bot.id}</div>,
}));

import { BotConfigPanel } from "./BotConfigPanel";

const BOT = { id: "bot_1", name: "Inbox triage" };

function setup() {
  mockMounts = 0;
  const onStage = jest.fn();
  render(
    <BotConfigPanel
      bot={BOT}
      onStage={onStage}
      formProps={{ providers: {} }}
    />,
  );
  return { onStage };
}

const tab = (name) => screen.getByRole("tab", { name });
const go = (name) => {
  fireEvent.mouseDown(tab(name));
  fireEvent.click(tab(name));
};

describe("BotConfigPanel", () => {
  test("opens on Instructions with a staged form", () => {
    setup();
    expect(tab("Instructions")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("bot-form")).toHaveTextContent(
      "page=soul,skills,model,runs stage=true",
    );
    expect(
      screen.getByText(/wait for the dashboard's Save/),
    ).toBeInTheDocument();
  });

  test("Access shows the same form (no remount) on its Tools and Commands pages", () => {
    setup();
    go("Access");
    expect(screen.getByTestId("bot-form")).toHaveTextContent("page=tools,cmds");
    expect(mockMounts).toBe(1);
  });

  test("Runs shows the run history and keeps the form mounted, hidden", () => {
    setup();
    go("Runs");
    expect(screen.getByTestId("runs")).toHaveTextContent("bot_1");
    expect(screen.getByTestId("bot-config-form")).toHaveClass("hidden");
    go("Instructions");
    expect(mockMounts).toBe(1);
  });

  test("form changes go to onStage", () => {
    const { onStage } = setup();
    fireEvent.click(screen.getByText("change"));
    expect(onStage).toHaveBeenCalledWith({ name: "x" }, { name: "o" });
  });
});

describe("BotConfigPanel — a Dash team role", () => {
  test("only the pages a role has (no Commands, no When it runs)", () => {
    render(
      <BotConfigPanel
        bot={{ id: "r1", name: "Planner", system: "dash-team" }}
        onStage={jest.fn()}
      />,
    );
    expect(screen.getByTestId("bot-form")).toHaveTextContent(
      "page=soul,skills,model",
    );
    go("Access");
    expect(screen.getByTestId("bot-form")).toHaveTextContent("page=tools ");
  });
});
