import {
  botShown,
  dashTeamRow,
  directoryBots,
  isOnTeam,
  placeText,
  rowCaption,
  sharedFolderNote,
  teamAdds,
  teamFilterOptions,
  teamIdsOf,
} from "./botsDirectoryModel";

const ws = [
  { id: 9, name: "Probe" },
  { id: 7, name: "Code Factory" },
];

describe("botsDirectoryModel (DASH-340)", () => {
  it("a bot's teams: its first team (workspaceId) then bot.teams, once each (DASH-347)", () => {
    expect(teamIdsOf({ workspaceId: 7 })).toEqual(["7"]);
    expect(teamIdsOf({ workspaceId: null })).toEqual([]);
    expect(teamIdsOf({ teams: [7, "9", 7], workspaceId: 7 })).toEqual([
      "7",
      "9",
    ]);
    expect(teamIdsOf({ teams: [9, 7] })).toEqual(["9", "7"]);
    expect(teamIdsOf({ teams: [9], workspaceId: 7 })).toEqual(["7", "9"]);
    expect(teamIdsOf({ system: "dash-team", workspaceId: 7 })).toEqual([]);
    expect(isOnTeam({ teams: [7, 9] }, 9)).toBe(true);
    expect(isOnTeam({ teams: [7, 9] }, 11)).toBe(false);
  });

  it("your bots A to Z once; the Dash team its lead first", () => {
    const { yours, builtIn } = directoryBots({
      bots: [
        { id: "c", name: "coder" },
        { id: "a", name: "Alpha" },
        { id: "p", name: "Planner", system: "dash-team", role: "planner" },
      ],
      dashTeam: [
        { id: "p", name: "Planner", system: "dash-team", role: "planner" },
        { id: "l", name: "Dash Lead", system: "dash-team", role: "dashlead" },
      ],
    });
    expect(yours.map((b) => b.name)).toEqual(["Alpha", "coder"]);
    expect(builtIn.map((b) => b.name)).toEqual(["Dash Lead", "Planner"]);
  });

  it("the Team menu and the search", () => {
    expect(teamFilterOptions(ws).map((o) => o.label)).toEqual([
      "All teams",
      "Code Factory",
      "Probe",
      "Not on a dashboard",
      "Built into Dash",
    ]);
    const coder = { name: "Coder", teams: [7, 9] };
    const lone = { name: "Docs helper", workspaceId: null };
    const app = { name: "Scout", system: "dash-team" };
    expect(botShown(coder, { team: "9" })).toBe(true);
    expect(botShown(lone, { team: "9" })).toBe(false);
    expect(botShown(lone, { team: "none" })).toBe(true);
    expect(botShown(app, { team: "none" })).toBe(false);
    expect(botShown(app, { team: "dash" })).toBe(true);
    expect(botShown(coder, { team: "dash" })).toBe(false);
    expect(botShown(coder, { query: "COD" })).toBe(true);
    expect(botShown(coder, { query: "scout" })).toBe(false);
  });

  it("a row says Lead, its teams, or where it's from", () => {
    expect(rowCaption({ role: "lead", workspaceId: 7 }, ws)).toBe("Lead");
    expect(rowCaption({ teams: [9, 7] }, ws)).toBe("Code Factory, Probe");
    expect(rowCaption({ workspaceId: null }, ws)).toBe("Not on a dashboard");
    expect(rowCaption({ system: "dash-team" }, ws)).toBe("Built into Dash");
    expect(dashTeamRow({ role: "dashlead" })).toMatchObject({
      name: "Dash team",
      place: "its lead",
      adds: "Built into Dash",
    });
  });

  it("its place on a team and what the team adds", () => {
    expect(placeText("Lead")).toBe("its lead");
    expect(placeText("Step 5", "Fix DASH bugs")).toBe(
      "step 5 of Fix DASH bugs",
    );
    expect(placeText("Step 2")).toBe("step 2");
    expect(placeText("Not in the workflow")).toBe("not in the workflow");
    const team = {
      declared: [
        { name: "repos", type: "table" },
        { name: "workFolder", type: "folder" },
        { name: "tickets", type: "tracker" },
      ],
      values: {
        repos: [{ name: "trops/dash-core" }, { name: "trops/dash-electron" }],
        workFolder: "~/Code/dash",
        tickets: { source: "jira", project: "DASH" },
      },
    };
    expect(teamAdds("Lead", team)).toBe("Talks to you for this team");
    expect(teamAdds("Step 5", team)).toBe(
      "Works in dash-core, dash-electron · ~/Code/dash · Jira project: DASH",
    );
    expect(
      teamAdds("Not in the workflow", {
        declared: [{ name: "workFolder", type: "folder" }],
        values: { workFolder: "~/Code/dash" },
      }),
    ).toBe("Run by the lead · ~/Code/dash");
    expect(teamAdds("Step 1", null)).toBe("");
  });

  it("warns when two of its teams share a work folder", () => {
    expect(
      sharedFolderNote([
        { name: "Code Factory", folder: "~/Code/dash" },
        { name: "Probe", folder: "~/Code/dash" },
      ]),
    ).toBe(
      "Code Factory and Probe both use ~/Code/dash. If both teams run a job at the same time, they can overwrite each other's changes.",
    );
    expect(
      sharedFolderNote([
        { name: "Code Factory", folder: "~/a" },
        { name: "Probe", folder: "~/b" },
      ]),
    ).toBeNull();
  });
});
