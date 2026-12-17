/**
 * The Add bots window's pure parts (DASH-334, screen map mark 30): what a
 * bot does in a line, where it is now, and the search and filters. The
 * window itself is tested through TeamPage.test.js.
 */
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import {
  AddBotsWindow,
  botLine,
  choiceOf,
  filterChoices,
  registryChoice,
} from "./AddBotsWindow";

describe("AddBotsWindow helpers", () => {
  it("a bot's line: its description, else its first words (no heading marks)", () => {
    expect(botLine({ description: "Sorts tickets." })).toBe("Sorts tickets.");
    expect(botLine({ instructions: "# Docs\n\nKeeps READMEs current." })).toBe(
      "Docs",
    );
    expect(botLine({ instructions: "Reads mail. Then sums up." })).toBe(
      "Reads mail.",
    );
    expect(botLine({})).toBe("No instructions yet.");
  });

  it("says where a bot is now: another team (it moves) or none", () => {
    const ws = [{ id: 9, name: "Sales" }];
    expect(choiceOf({ id: "a", workspaceId: "9" }, ws, 7).where).toBe(
      "On Sales: adding it moves it here",
    );
    expect(choiceOf({ id: "b", workspaceId: null }, ws, 7).where).toBe(
      "Not on a dashboard yet",
    );
    // A bot on this team (a Workflow step's On this team, DASH-337).
    expect(choiceOf({ id: "d", workspaceId: "9" }, ws, 9).where).toBe(
      "On Sales",
    );
    expect(
      choiceOf({ id: "c", skills: ["x"], mcpServers: ["Slack"] }, ws).detail,
    ).toBe("Skills: x · Tools: Slack");
  });

  it("search, providers and skills narrow the list", () => {
    const list = [
      choiceOf({ id: "a", name: "Triage", mcpServers: ["Jira"] }),
      choiceOf({ id: "b", name: "Coder", skills: ["git-pr-workflow"] }),
      registryChoice({ ref: "@t/x", displayName: "Mailer" }),
    ];
    const names = (o) => filterChoices(list, o).map((c) => c.name);
    expect(names({ query: "cod" })).toEqual(["Coder"]);
    expect(names({ provider: "Jira" })).toEqual(["Triage"]);
    expect(names({ skill: "git-pr-workflow" })).toEqual(["Coder"]);
    expect(names({ provider: "all", skill: "all" })).toHaveLength(3);
  });
});

// A Workflow step's Find a bot (DASH-337, mark 31): Use here on one bot.
describe("AddBotsWindow from a workflow step", () => {
  it("titles the step, offers Use here, and says the bot joins the team", async () => {
    window.mainApi = {
      bots: {
        list: jest.fn(async () => [
          { id: "m", name: "Mailer", workspaceId: null },
        ]),
        searchRegistry: jest.fn(async () => []),
      },
    };
    const onUse = jest.fn();
    render(
      <AddBotsWindow
        open
        mode="step"
        step={3}
        workspace={{ id: 7, name: "Inbox" }}
        onClose={() => {}}
        onMake={() => {}}
        onUse={onUse}
      />,
    );
    expect(screen.getByText("A bot for step 3")).toBeInTheDocument();
    expect(
      screen.getByText("It joins Inbox's team and takes step 3."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Add to team")).toBeNull();
    fireEvent.click(
      await screen.findByRole("button", { name: "Use Mailer here" }),
    );
    expect(onUse).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m", name: "Mailer" }),
    );
  });
});
