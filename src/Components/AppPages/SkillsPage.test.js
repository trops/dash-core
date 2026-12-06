/**
 * SkillsPage — Settings › Skills (bot-skills PRD, DASH-269): the list, a
 * skill's detail, making one, giving it to a team, deleting, and Try it.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { ThemeContext } from "@trops/dash-react";
import { SkillsPage } from "./SkillsPage";
import {
  filterSkills,
  loadsText,
  skillSubtitle,
  toSkillName,
  tryItDefinition,
  usedByText,
} from "./skillsSummary";

const BUILTIN = {
  name: "git-pr-workflow",
  description: "Branch, commit and open a PR.",
  body: "1. Branch.\n2. Open the PR.",
  version: "1",
  source: "built-in",
  readOnly: true,
  problems: [],
  ignored: [],
  usedBy: [{ id: "b1", name: "Coder", workspaceId: "ws1", via: "bot" }],
  teams: [],
  loads30d: 3,
  hash: "abc123abc123",
};
const MINE = {
  name: "repo-map",
  description: "Which repo holds what.",
  body: "dash-core: the framework.",
  version: "1",
  source: "yours",
  readOnly: false,
  problems: [],
  ignored: [],
  usedBy: [],
  teams: [],
  loads30d: 0,
};
const BROKEN = {
  name: "broken",
  source: "yours",
  problems: ["It needs a description."],
  usedBy: [],
  teams: [],
};

function setup({ skills = [BUILTIN, MINE, BROKEN], props = {} } = {}) {
  let list = skills.map((s) => ({ ...s }));
  const api = {
    list: jest.fn(async () => list),
    save: jest.fn(async (s) => {
      const made = { ...MINE, ...s, source: "yours", usedBy: [], teams: [] };
      list = [...list.filter((x) => x.name !== s.name), made];
      return { skill: made };
    }),
    remove: jest.fn(async (name) => {
      list = list.filter((x) => x.name !== name);
      return { removed: true, detached: 0 };
    }),
    setTeamSkills: jest.fn(async () => ({ skills: [] })),
    importFolder: jest.fn(),
    onChanged: jest.fn(() => () => {}),
  };
  const bots = {
    list: jest.fn(async () => [
      { id: "b1", name: "Coder", skills: ["git-pr-workflow"] },
      { id: "lead", name: "Lead", role: "lead" },
    ]),
    test: jest.fn(async () => ({
      status: "completed",
      answer: "Here's how.",
      toolCalls: [{ tool: "use_skill", skill: "repo-map", ok: true }],
    })),
  };
  // Bot list changes (a bot made elsewhere): the page listens.
  const botsChanged = { fire: null };
  bots.onListChanged = jest.fn((cb) => {
    botsChanged.fire = cb;
    return "listener-1";
  });
  bots.removeListener = jest.fn();
  window.mainApi = { skills: api, bots, dialog: { chooseFile: jest.fn() } };
  const utils = render(
    <ThemeContext.Provider value={{ currentTheme: {} }}>
      <SkillsPage
        workspaces={[{ id: "ws1", name: "Code Factory" }]}
        {...props}
      />
    </ThemeContext.Provider>,
  );
  return { ...utils, api, bots, botsChanged };
}

afterEach(() => {
  delete window.mainApi;
});

describe("skillsSummary", () => {
  it("says who uses a skill and how often it was loaded", () => {
    expect(usedByText(BUILTIN)).toBe("Used by 1 bot");
    expect(usedByText(MINE)).toBe("Not used yet");
    expect(skillSubtitle(BUILTIN)).toBe("Built-in · Used by 1 bot");
    expect(skillSubtitle(BROKEN)).toMatch(/Can't be used/);
    expect(loadsText(BUILTIN)).toBe("Loaded 3 times in the last 30 days");
    expect(loadsText(MINE)).toBe("Not loaded in the last 30 days");
  });
  it("filters by source and search", () => {
    const all = [BUILTIN, MINE];
    expect(filterSkills(all, { filter: "yours" }).map((s) => s.name)).toEqual([
      "repo-map",
    ]);
    expect(filterSkills(all, { query: "branch" }).map((s) => s.name)).toEqual([
      "git-pr-workflow",
    ]);
  });
  it("makes a skill name from typed text", () => {
    expect(toSkillName("  Repo Map!! ")).toBe("repo-map");
  });
  it("Try it adds the skill to the bot once", () => {
    expect(tryItDefinition({ id: "b", skills: ["a"] }, "b").skills).toEqual([
      "a",
      "b",
    ]);
    expect(tryItDefinition({ id: "b", skills: ["a"] }, "a").skills).toEqual([
      "a",
    ]);
  });
});

describe("SkillsPage", () => {
  it("lists skills and shows the first one's detail, read-only for a built-in", async () => {
    setup();
    expect(
      await screen.findByText("Built-in · Used by 1 bot"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Can't be used: open it to see why"),
    ).toBeInTheDocument();
    const detail = await screen.findByTestId("skill-detail");
    expect(detail).toHaveTextContent("git-pr-workflow");
    expect(detail).toHaveTextContent("Loaded 3 times in the last 30 days");
    expect(detail).toHaveTextContent("1. Branch.");
    expect(screen.queryByText("Edit")).not.toBeInTheDocument();
    expect(screen.queryByText("Delete")).not.toBeInTheDocument();
  });

  it("with a search that matches nothing, no skill's detail is shown", async () => {
    setup();
    await screen.findByTestId("skill-detail");
    fireEvent.change(screen.getByPlaceholderText("Search skills…"), {
      target: { value: "zzzz" },
    });
    expect(await screen.findByText("No skills match.")).toBeInTheDocument();
    expect(screen.queryByTestId("skill-detail")).not.toBeInTheDocument();
  });

  it("a bot made while the page is open shows up in Try it", async () => {
    const { bots, botsChanged } = setup();
    fireEvent.click(await screen.findByText("repo-map"));
    await screen.findByTestId("skill-try-it");
    bots.list.mockResolvedValue([
      { id: "b1", name: "Coder", skills: ["git-pr-workflow"] },
      { id: "b9", name: "Fresh Bot", skills: [] },
    ]);
    await act(async () => {
      await botsChanged.fire();
    });
    expect(
      await screen.findByRole("option", { name: "Fresh Bot" }),
    ).toBeInTheDocument();
  });

  it("shows why a broken skill can't be used, with no Try it", async () => {
    setup();
    fireEvent.click(await screen.findByText("broken"));
    expect(
      await screen.findByText("It needs a description."),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("skill-try-it")).not.toBeInTheDocument();
  });

  it("New Skill makes one from the page's create request", async () => {
    const onCreateAcknowledged = jest.fn();
    const { api } = setup({
      props: { createRequested: true, onCreateAcknowledged },
    });
    const form = await screen.findByTestId("skill-form");
    expect(onCreateAcknowledged).toHaveBeenCalled();
    const inputs = form.querySelectorAll("input, textarea");
    fireEvent.change(inputs[0], { target: { value: "Release Notes" } });
    fireEvent.change(inputs[1], { target: { value: "Write release notes." } });
    fireEvent.change(inputs[2], { target: { value: "List each change." } });
    fireEvent.click(screen.getByText("Save skill"));
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "release-notes",
          description: "Write release notes.",
          body: "List each change.",
        }),
      ),
    );
    expect(await screen.findByText("Saved release-notes.")).toBeInTheDocument();
  });

  it("gives a skill to a team", async () => {
    const { api } = setup();
    fireEvent.click(await screen.findByText("repo-map"));
    await screen.findByText("Give it to a team");
    const select = screen.getByDisplayValue("Choose a dashboard's team…");
    fireEvent.change(select, { target: { value: "ws1" } });
    fireEvent.click(screen.getByText("Add"));
    await waitFor(() =>
      expect(api.setTeamSkills).toHaveBeenCalledWith("ws1", ["repo-map"]),
    );
  });

  it("deletes one of yours after confirming", async () => {
    const { api } = setup();
    fireEvent.click(await screen.findByText("repo-map"));
    fireEvent.click(await screen.findByText("Delete"));
    expect(
      await screen.findByText("Its folder is deleted. No bot uses it."),
    ).toBeInTheDocument();
    const buttons = screen.getAllByText("Delete");
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() =>
      expect(api.remove).toHaveBeenCalledWith("repo-map", { detach: true }),
    );
  });

  it("Try it starts empty on another skill, and its answer is Markdown", async () => {
    const { bots } = setup();
    bots.test.mockResolvedValueOnce({
      status: "completed",
      answer: "Checks live in **dash-core**.",
      toolCalls: [{ tool: "use_skill", skill: "repo-map", ok: true }],
    });
    fireEvent.click(await screen.findByText("repo-map"));
    const first = await screen.findByTestId("skill-try-it");
    fireEvent.change(first.querySelector("textarea"), {
      target: { value: "Where do checks live?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Try it" }));
    const bold = await screen.findByText("dash-core");
    expect(bold.tagName).toBe("STRONG");
    expect(screen.queryByText(/\*\*dash-core\*\*/)).not.toBeInTheDocument();
    // Another skill: no prompt, no result from the last one.
    fireEvent.click(screen.getByText("git-pr-workflow"));
    const next = await screen.findByTestId("skill-try-it");
    expect(next.querySelector("textarea").value).toBe("");
    expect(screen.queryByText("It loaded repo-map")).not.toBeInTheDocument();
    expect(screen.queryByText(/didn't load/)).not.toBeInTheDocument();
    expect(screen.queryByText("dash-core")).not.toBeInTheDocument();
  });

  it("Try it tests a bot with the skill added and says whether it loaded it", async () => {
    const { bots } = setup();
    fireEvent.click(await screen.findByText("repo-map"));
    const tryIt = await screen.findByTestId("skill-try-it");
    fireEvent.change(tryIt.querySelector("textarea"), {
      target: { value: "Where does the bot runner live?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Try it" }));
    await waitFor(() => expect(bots.test).toHaveBeenCalled());
    const [def, opts] = bots.test.mock.calls[0];
    expect(def.skills).toEqual(["git-pr-workflow", "repo-map"]);
    expect(opts.keep).toBe(false);
    expect(opts.testId).toMatch(/^test-[a-z0-9]{6,}$/);
    expect(await screen.findByText("It loaded repo-map")).toBeInTheDocument();
    // The bot list came after the page opened: the first bot is picked.
    expect(def.id).toBe("b1");
    // A lead isn't offered: it has no skills of its own to try.
    expect(
      screen.queryByRole("option", { name: "Lead" }),
    ).not.toBeInTheDocument();
  });
});
