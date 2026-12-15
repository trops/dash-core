/**
 * The Add bots window's pure parts (DASH-334, screen map mark 30): what a
 * bot does in a line, where it is now, and the search and filters. The
 * window itself is tested through TeamPage.test.js.
 */
import {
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
