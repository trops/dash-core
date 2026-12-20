import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DashTeamTeamPage, dashTeamRoles } from "./DashTeamTeamPage";

jest.mock("../Bots/McpTasksPanel", () => ({
  McpRoutingLog: ({ empty }) => empty,
}));
jest.mock("../Bots/TeamStrip", () => ({
  initialsOf: (b) => String((b && b.name) || "?").slice(0, 2),
}));
jest.mock("./TeamOverview", () => ({
  TeamSettingsHeader: ({ name, actions }) => (
    <div>
      <h2>{name}</h2>
      {actions}
    </div>
  ),
}));

const role = (r, name, extra = {}) => ({
  id: `dash_${r}`,
  role: r,
  name,
  system: "dash-team",
  ...extra,
});
const TEAM = {
  lead: role("dashlead", "Dash Lead"),
  allMembers: [
    role("checker", "Checker"),
    role("planner", "Planner", { paused: true }),
    role("scout", "Scout"),
    role("builder", "Builder"),
  ],
};

function setup(team = TEAM) {
  const api = {
    pauseBot: jest.fn(async () => true),
    resumeBot: jest.fn(async () => true),
  };
  window.mainApi = { bots: api };
  const all = { statusOf: () => "Idle", refresh: jest.fn(), loading: false };
  const onPickBot = jest.fn();
  render(<DashTeamTeamPage team={team} all={all} onPickBot={onPickBot} />);
  return { api, all, onPickBot };
}

describe("DashTeamTeamPage (DASH-340, C5)", () => {
  it("lists the Dash Lead first, then the roles in their order", () => {
    expect(dashTeamRoles(TEAM).map((b) => b.name)).toEqual([
      "Dash Lead",
      "Planner",
      "Scout",
      "Builder",
      "Checker",
    ]);
  });

  it("each role's Pause / Resume pauses or resumes that role", async () => {
    const { api, all } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Pause Scout" }));
    await waitFor(() =>
      expect(api.pauseBot).toHaveBeenCalledWith("dash_scout"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Resume Planner" }));
    await waitFor(() =>
      expect(api.resumeBot).toHaveBeenCalledWith("dash_planner"),
    );
    expect(all.refresh).toHaveBeenCalled();
  });

  it("Pause team pauses every role not yet paused; all paused reads Resume team", async () => {
    const { api } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Pause team" }));
    await waitFor(() => expect(api.pauseBot).toHaveBeenCalledTimes(4));
    expect(api.pauseBot).not.toHaveBeenCalledWith("dash_planner");
  });

  it("all paused: Resume team resumes every role", async () => {
    const paused = {
      lead: { ...TEAM.lead, paused: true },
      allMembers: TEAM.allMembers.map((b) => ({ ...b, paused: true })),
    };
    const { api } = setup(paused);
    fireEvent.click(screen.getByRole("button", { name: "Resume team" }));
    await waitFor(() => expect(api.resumeBot).toHaveBeenCalledTimes(5));
  });

  it("a tile shows that role's summary; Routed via MCP has an empty state", () => {
    const { onPickBot } = setup();
    fireEvent.click(screen.getByText("Builder"));
    expect(onPickBot).toHaveBeenCalledWith("dash_builder");
    expect(screen.getByTestId("dash-team-routed")).toHaveTextContent(
      "Nothing routed via MCP yet.",
    );
  });
});
