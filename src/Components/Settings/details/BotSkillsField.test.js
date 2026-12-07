/**
 * BotSkillsField — a bot's Skills section (bot-skills PRD, DASH-269).
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ThemeContext } from "@trops/dash-react";
import { BotSkillsField } from "./BotSkillsField";
import { toolLine } from "../../Jobs/jobLogView";

const SKILLS = [
  {
    name: "git-pr-workflow",
    description: "Open a PR.",
    problems: [],
    teams: [],
  },
  {
    name: "handoffs",
    description: "Hand-offs.",
    problems: [],
    teams: [{ workspaceId: "ws1" }],
  },
  { name: "repo-map", description: "Repos.", problems: [], teams: [] },
  { name: "broken", description: "", problems: ["x"], teams: [] },
];

function renderField(props) {
  window.mainApi = { skills: { list: jest.fn(async () => SKILLS) } };
  const onChange = jest.fn();
  render(
    <ThemeContext.Provider value={{ currentTheme: {} }}>
      <BotSkillsField onChange={onChange} {...props} />
    </ThemeContext.Provider>,
  );
  return { onChange };
}

afterEach(() => {
  delete window.mainApi;
});

describe("BotSkillsField", () => {
  it("shows its own skills (removable) and its team's (not)", async () => {
    const { onChange } = renderField({
      value: ["git-pr-workflow"],
      workspaceId: "ws1",
    });
    expect(await screen.findByText("Open a PR.")).toBeInTheDocument();
    expect(screen.getByText("· from its team")).toBeInTheDocument();
    expect(screen.getByTestId("team-skill-where")).toHaveTextContent(
      "Set on the team's page, under Skills: remove it there.",
    );
    expect(screen.getAllByText("Remove")).toHaveLength(1);
    fireEvent.click(screen.getByText("Remove"));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("adds a skill; never offers one it has, its team's or a broken one", async () => {
    const { onChange } = renderField({
      value: ["git-pr-workflow"],
      workspaceId: "ws1",
    });
    const select = await screen.findByDisplayValue("Choose a skill…");
    const offered = [...select.querySelectorAll("option")].map((o) => o.value);
    expect(offered).toEqual(["", "repo-map"]);
    fireEvent.change(select, { target: { value: "repo-map" } });
    fireEvent.click(screen.getByText("Add"));
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(["git-pr-workflow", "repo-map"]),
    );
  });

  it("a team lead isn't shown its team's skills: it doesn't get them", async () => {
    renderField({ value: [], workspaceId: "ws1", lead: true });
    await screen.findByDisplayValue("Choose a skill…");
    expect(screen.queryByText("· from its team")).not.toBeInTheDocument();
  });

  it("says when an attached skill isn't in your skills", async () => {
    renderField({ value: ["gone"] });
    expect(
      await screen.findByText(
        "Not in your skills: it's skipped when the bot runs.",
      ),
    ).toBeInTheDocument();
  });
});

describe("Always load (DASH-274)", () => {
  const withUsage = [
    {
      ...SKILLS[0],
      usedBy: [
        { id: "b1", recent: { runs: 8, loads: 7 }, suggestAlways: true },
      ],
    },
    { ...SKILLS[2], usedBy: [{ id: "b1", recent: { runs: 8, loads: 1 } }] },
  ];
  function renderAlways(props) {
    window.mainApi = { skills: { list: jest.fn(async () => withUsage) } };
    const onChange = jest.fn();
    const onAlwaysChange = jest.fn();
    render(
      <ThemeContext.Provider value={{ currentTheme: {} }}>
        <BotSkillsField
          onChange={onChange}
          onAlwaysChange={onAlwaysChange}
          botId="b1"
          {...props}
        />
      </ThemeContext.Provider>,
    );
    return { onChange, onAlwaysChange };
  }

  it("each of its own skills has an Always load box; the hint only on one it loads most runs", async () => {
    const { onAlwaysChange } = renderAlways({
      value: ["git-pr-workflow", "repo-map"],
      always: [],
    });
    const hint = await screen.findByTestId("always-hint");
    expect(hint).toHaveTextContent(
      "Loaded in 7 of its last 8 runs. Always load it to save a step each run.",
    );
    expect(screen.getAllByTestId("always-hint")).toHaveLength(1);
    const boxes = screen.getAllByLabelText("Always load");
    expect(boxes).toHaveLength(2);
    fireEvent.click(boxes[0]);
    expect(onAlwaysChange).toHaveBeenCalledWith(["git-pr-workflow"]);
  });

  it("ticked: says it's in the prompt; removing the skill unticks it", async () => {
    const { onChange, onAlwaysChange } = renderAlways({
      value: ["git-pr-workflow"],
      always: ["git-pr-workflow"],
    });
    expect(
      await screen.findByText("In its prompt every run: no step to load it."),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("always-hint")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Remove"));
    expect(onChange).toHaveBeenCalledWith([]);
    expect(onAlwaysChange).toHaveBeenCalledWith([]);
  });

  it("a team's skill has no Always load box", async () => {
    window.mainApi = {
      skills: {
        list: jest.fn(async () => [{ ...SKILLS[1], usedBy: [] }]),
      },
    };
    render(
      <ThemeContext.Provider value={{ currentTheme: {} }}>
        <BotSkillsField
          value={[]}
          onChange={jest.fn()}
          onAlwaysChange={jest.fn()}
          workspaceId="ws1"
        />
      </ThemeContext.Provider>,
    );
    expect(await screen.findByText("· from its team")).toBeInTheDocument();
    expect(screen.queryByLabelText("Always load")).not.toBeInTheDocument();
  });
});

describe("job log lines for skills", () => {
  it("names the skill a bot loaded, or the file it read", () => {
    expect(toolLine("mcp__bot-mcp__use_skill", { name: "repo-map" })).toBe(
      "Loaded skill repo-map",
    );
    expect(
      toolLine("mcp__bot-mcp__read_skill_file", {
        name: "repo-map",
        path: "references/a.md",
      }),
    ).toBe("Read references/a.md from skill repo-map");
  });
});
