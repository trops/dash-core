/**
 * TeamSkills — the team's skills on its page (DASH-275).
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ThemeContext } from "@trops/dash-react";
import { TeamSkills, teamSkillNames } from "./TeamSkills";

const SKILLS = [
  {
    name: "handoffs",
    description: "How to hand off.",
    problems: [],
    teams: [{ workspaceId: "ws1" }],
  },
  {
    name: "repo-map",
    description: "Which repo holds what.",
    problems: [],
    teams: [{ workspaceId: "ws2" }],
  },
  { name: "broken", description: "", problems: ["x"], teams: [] },
];

function renderIt(list = SKILLS, workspaceId = "ws1") {
  let current = list;
  const api = {
    list: jest.fn(async () => current),
    setTeamSkills: jest.fn(async (ws, names) => {
      current = current.map((s) => ({
        ...s,
        teams: names.includes(s.name)
          ? [
              ...s.teams.filter((t) => t.workspaceId !== ws),
              { workspaceId: ws },
            ]
          : s.teams.filter((t) => t.workspaceId !== ws),
      }));
      return { skills: names };
    }),
    onChanged: jest.fn(() => () => {}),
  };
  window.mainApi = { skills: api };
  render(
    <ThemeContext.Provider value={{ currentTheme: {} }}>
      <TeamSkills workspaceId={workspaceId} />
    </ThemeContext.Provider>,
  );
  return api;
}

afterEach(() => {
  delete window.mainApi;
});

describe("teamSkillNames", () => {
  it("is the skills that list this team", () => {
    expect(teamSkillNames(SKILLS, "ws1")).toEqual(["handoffs"]);
    expect(teamSkillNames(SKILLS, 2)).toEqual([]);
    expect(teamSkillNames(null, "ws1")).toEqual([]);
  });
});

describe("TeamSkills", () => {
  it("lists the team's skills; offers the others that work", async () => {
    renderIt();
    expect(await screen.findByText("How to hand off.")).toBeInTheDocument();
    expect(screen.getAllByTestId("team-skill-row")).toHaveLength(1);
    const select = screen.getByDisplayValue("Choose a skill…");
    const offered = [...select.querySelectorAll("option")].map((o) => o.value);
    expect(offered).toEqual(["", "repo-map"]);
  });

  it("adds one, keeping the ones it has", async () => {
    const api = renderIt();
    const select = await screen.findByDisplayValue("Choose a skill…");
    fireEvent.change(select, { target: { value: "repo-map" } });
    fireEvent.click(screen.getByText("Add"));
    await waitFor(() =>
      expect(api.setTeamSkills).toHaveBeenCalledWith("ws1", [
        "handoffs",
        "repo-map",
      ]),
    );
    await waitFor(() =>
      expect(screen.getAllByTestId("team-skill-row")).toHaveLength(2),
    );
  });

  it("removes one", async () => {
    const api = renderIt();
    await screen.findByText("How to hand off.");
    fireEvent.click(screen.getByText("Remove"));
    await waitFor(() =>
      expect(api.setTeamSkills).toHaveBeenCalledWith("ws1", []),
    );
    expect(await screen.findByText("No team skills yet.")).toBeInTheDocument();
  });

  it("shows the error when it can't save", async () => {
    const api = renderIt();
    api.setTeamSkills.mockResolvedValueOnce({ error: "Which team?" });
    await screen.findByText("How to hand off.");
    fireEvent.click(screen.getByText("Remove"));
    expect(await screen.findByText("Which team?")).toBeInTheDocument();
  });

  it("shows nothing without the skills API", () => {
    window.mainApi = {};
    const { container } = render(
      <ThemeContext.Provider value={{ currentTheme: {} }}>
        <TeamSkills workspaceId="ws1" />
      </ThemeContext.Provider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
