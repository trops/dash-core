/**
 * SkillsPage — Settings › Skills on the list + flat detail layout (DASH-299;
 * before it bot-skills DASH-269): the grouped list, a skill edited in place
 * and saved by one Save / Discard, the unsaved-changes guard, problems,
 * built-in read-only, New skill ▾, teams and bots in Used by, and delete.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { ThemeContext } from "@trops/dash-react";
import { SkillsPage } from "./SkillsPage";
import { SettingsLeaveGuard } from "../Settings/settingsLeaveGuard";
import {
  filterSkills,
  groupSkills,
  skillRowTag,
  toSkillName,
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
  usedBy: [{ id: "b1", name: "Coder", workspaceId: "ws1", via: "team" }],
  teams: [{ workspaceId: "ws1", name: "Code Factory" }],
  loads30d: 3,
};
const MINE = {
  name: "repo-map",
  description: "Which repo holds what.",
  body: "dash-core: the framework.",
  version: "1",
  source: "yours",
  readOnly: false,
  problems: [],
  ignored: ["allowed-tools"],
  usedBy: [{ id: "b2", name: "Builder", workspaceId: "ws1", via: "bot" }],
  teams: [],
  loads30d: 0,
};
const BROKEN = {
  name: "jira-ticket-work",
  description: "",
  body: "Read the ticket first.",
  source: "yours",
  problems: ["It needs a description."],
  usedBy: [],
  teams: [],
};

function setup({
  skills = [BUILTIN, MINE, BROKEN],
  props = {},
  suggestions = { open: [], added: [] },
  setDirty = null,
} = {}) {
  let list = skills.map((s) => ({ ...s }));
  const api = {
    list: jest.fn(async () => list),
    save: jest.fn(async (s) => {
      if (!s.description) return { problems: ["It needs a description."] };
      const old = list.find((x) => x.name === s.name) || {};
      const made = {
        ...MINE,
        ignored: [],
        usedBy: [],
        teams: [],
        ...old,
        ...s,
        source: "yours",
        problems: [],
      };
      list = [...list.filter((x) => x.name !== s.name), made];
      return { skill: made };
    }),
    remove: jest.fn(async (name) => {
      list = list.filter((x) => x.name !== name);
      return { removed: true, detached: 0 };
    }),
    setTeamSkills: jest.fn(async () => ({ skills: [] })),
    importFolder: jest.fn(),
    suggestions: jest.fn(async () => suggestions),
    actOnSuggestion: jest.fn(async () => ({})),
    findShared: jest.fn(async () => []),
    onChanged: jest.fn(() => () => {}),
  };
  const bots = {
    list: jest.fn(async () => [
      { id: "b1", name: "Coder", workspaceId: "ws1", skills: [] },
      {
        id: "b2",
        name: "Builder",
        workspaceId: "ws1",
        skills: ["repo-map", "other"],
      },
    ]),
    save: jest.fn(async () => ({ success: true })),
    onListChanged: jest.fn(() => "listener-1"),
    removeListener: jest.fn(),
  };
  window.mainApi = { skills: api, bots, dialog: { chooseFile: jest.fn() } };
  const page = (
    <SkillsPage
      workspaces={[
        { id: "ws1", name: "Code Factory" },
        { id: "ws2", name: "Life HQ" },
      ]}
      {...props}
    />
  );
  const utils = render(
    <ThemeContext.Provider value={{ currentTheme: {} }}>
      {setDirty ? (
        <SettingsLeaveGuard.Provider value={{ setDirty }}>
          {page}
        </SettingsLeaveGuard.Provider>
      ) : (
        page
      )}
    </ThemeContext.Provider>,
  );
  return { ...utils, api, bots };
}

const detail = () => screen.findByTestId("skill-detail");
const pick = async (name) =>
  fireEvent.click(
    await screen.findByRole("button", { name: new RegExp(`^${name}`) }),
  );
const whenField = () => screen.getByRole("textbox", { name: "When to use it" });
const bodyField = () => screen.getByRole("textbox", { name: "Instructions" });
const saveBar = () => screen.getByTestId("skill-save-bar");
const heading = () => screen.getByRole("heading", { level: 1 });

afterEach(() => {
  delete window.mainApi;
});

describe("skillsSummary", () => {
  it("tags a row Fix, or with how many bots use it", () => {
    expect(skillRowTag(BROKEN)).toEqual({ text: "Fix", fix: true });
    expect(skillRowTag(MINE)).toEqual({ text: "1 bot", fix: false });
    expect(skillRowTag({ usedBy: [] }).text).toBe("");
  });
  it("groups Yours before Built-in and searches name and description", () => {
    expect(
      groupSkills([BUILTIN, MINE]).map((g) => [g.label, g.items.length]),
    ).toEqual([
      ["Yours", 1],
      ["Built-in", 1],
    ]);
    expect(
      filterSkills([BUILTIN, MINE], { query: "branch" }).map((s) => s.name),
    ).toEqual(["git-pr-workflow"]);
  });
  it("makes a skill name from typed text", () => {
    expect(toSkillName("  Repo Map!! ")).toBe("repo-map");
  });
});

describe("SkillsPage", () => {
  it("lists Yours then Built-in, with Fix in the row of a skill with problems", async () => {
    setup();
    await detail();
    const groups = screen
      .getAllByTestId("skill-group")
      .map((g) => g.textContent);
    expect(groups).toEqual(["Yours", "Built-in"]);
    expect(
      screen.getByRole("button", { name: "jira-ticket-work: Fix" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "repo-map: 1 bot" }),
    ).toBeInTheDocument();
    // No Try it, no Edit mode.
    expect(screen.queryByText("Try it")).not.toBeInTheDocument();
    expect(screen.queryByText("Edit")).not.toBeInTheDocument();
  });

  it("edits a skill in place and saves it with the one Save", async () => {
    const { api } = setup();
    await pick("repo-map");
    await detail();
    expect(
      within(saveBar()).getByText("No unsaved changes"),
    ).toBeInTheDocument();
    fireEvent.change(whenField(), { target: { value: "When mapping repos" } });
    fireEvent.change(bodyField(), { target: { value: "dash-react: the UI." } });
    expect(within(saveBar()).getByText("Unsaved changes")).toBeInTheDocument();
    fireEvent.click(within(saveBar()).getByText("Save"));
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "repo-map",
          description: "When mapping repos",
          body: "dash-react: the UI.",
        }),
      ),
    );
    await waitFor(() =>
      expect(
        within(saveBar()).getByText("No unsaved changes"),
      ).toBeInTheDocument(),
    );
    expect(whenField()).toHaveValue("When mapping repos");
  });

  it("Discard puts the saved text back", async () => {
    setup();
    await pick("repo-map");
    await detail();
    fireEvent.change(whenField(), { target: { value: "typed" } });
    fireEvent.click(within(saveBar()).getByText("Discard"));
    expect(whenField()).toHaveValue("Which repo holds what.");
  });

  it("a save the skill can't take lists why, and keeps the edits", async () => {
    const { api } = setup();
    await pick("repo-map");
    await detail();
    fireEvent.change(whenField(), { target: { value: "" } });
    fireEvent.click(within(saveBar()).getByText("Save"));
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect(await screen.findByTestId("skill-problems")).toHaveTextContent(
      "It needs a description.",
    );
    expect(within(saveBar()).getByText("Unsaved changes")).toBeInTheDocument();
  });

  it("asks before another skill drops unsaved edits", async () => {
    setup();
    await pick("repo-map");
    await detail();
    fireEvent.change(whenField(), { target: { value: "typed" } });
    await pick("git-pr-workflow");
    expect(screen.getByText("Discard unsaved changes?")).toBeInTheDocument();
    // Keep editing: still on repo-map with what was typed.
    fireEvent.click(screen.getByText("Cancel"));
    expect(whenField()).toHaveValue("typed");
    await pick("git-pr-workflow");
    const buttons = screen.getAllByText("Discard");
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(heading()).toHaveTextContent("git-pr-workflow"));
  });

  it("a search that hides the edited skill keeps it and its edits", async () => {
    setup();
    await pick("repo-map");
    await detail();
    fireEvent.change(whenField(), { target: { value: "typed" } });
    fireEvent.change(screen.getByPlaceholderText("Search skills"), {
      target: { value: "branch" },
    });
    expect(heading()).toHaveTextContent("repo-map");
    expect(whenField()).toHaveValue("typed");
  });

  it("tells Settings about unsaved edits, so closing it asks first", async () => {
    const setDirty = jest.fn();
    setup({ setDirty });
    await pick("repo-map");
    await detail();
    fireEvent.change(whenField(), { target: { value: "typed" } });
    await waitFor(() => expect(setDirty).toHaveBeenLastCalledWith(true));
    fireEvent.click(within(saveBar()).getByText("Discard"));
    await waitFor(() => expect(setDirty).toHaveBeenLastCalledWith(false));
  });

  it("lists a skill's problems under Bots can't use it yet", async () => {
    setup();
    await pick("jira-ticket-work");
    const problems = await screen.findByTestId("skill-problems");
    expect(problems).toHaveTextContent("Bots can't use it yet");
    expect(problems).toHaveTextContent("It needs a description.");
    // A skill with no problems has no such section.
    await pick("repo-map");
    await waitFor(() =>
      expect(screen.queryByTestId("skill-problems")).not.toBeInTheDocument(),
    );
  });

  it("a built-in skill is read-only: plain text, no fields, no Save / Discard, no delete", async () => {
    setup();
    await pick("git-pr-workflow");
    await detail();
    expect(screen.getByText("Built-in skill")).toBeInTheDocument();
    expect(screen.getByText("Built-in: read only")).toBeInTheDocument();
    expect(screen.getByTestId("skill-when-text")).toHaveTextContent(
      "Branch, commit and open a PR.",
    );
    expect(screen.getByTestId("skill-body-text")).toHaveTextContent(
      "1. Branch.",
    );
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByTestId("skill-save-bar")).not.toBeInTheDocument();
    expect(screen.queryByText(/Edit in place/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Delete skill")).not.toBeInTheDocument();
    // One of yours has neither the line nor plain text.
    await pick("repo-map");
    await waitFor(() =>
      expect(screen.queryByText("Built-in: read only")).not.toBeInTheDocument(),
    );
    expect(saveBar()).toBeInTheDocument();
  });

  it("a reload from elsewhere while editing keeps the edits", async () => {
    const { api } = setup();
    await pick("repo-map");
    await detail();
    fireEvent.change(whenField(), { target: { value: "typed" } });
    // Saved elsewhere: the page re-reads it.
    const changed = api.onChanged.mock.calls[0][0];
    api.list.mockResolvedValue([
      BUILTIN,
      { ...MINE, body: "changed elsewhere" },
      BROKEN,
    ]);
    changed();
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(whenField()).toHaveValue("typed"));
    expect(within(saveBar()).getByText("Unsaved changes")).toBeInTheDocument();
  });

  describe("with unsaved edits, every way out asks first", () => {
    const edit = async () => {
      await pick("repo-map");
      await detail();
      fireEvent.change(whenField(), { target: { value: "typed" } });
    };
    const ask = () => screen.getByText("Discard unsaved changes?");
    const menu = (label) => {
      fireEvent.click(screen.getByText("+ New skill ▾"));
      fireEvent.click(screen.getByRole("menuitem", { name: label }));
    };
    const confirmDiscard = () => {
      const buttons = screen.getAllByText("Discard");
      fireEvent.click(buttons[buttons.length - 1]);
    };

    it.each([
      ["From a bot…", () => screen.findByTestId("from-bot")],
      // No shared text in the test data: its empty line.
      ["Find shared text", () => screen.findByTestId("shared-none")],
      ["Write one", () => screen.findByText("New skill")],
    ])("%s", async (label, after) => {
      setup();
      await edit();
      menu(label);
      expect(ask()).toBeInTheDocument();
      // Cancel keeps the edits where they were.
      fireEvent.click(screen.getByText("Cancel"));
      expect(whenField()).toHaveValue("typed");
      menu(label);
      confirmDiscard();
      expect(await after()).toBeInTheDocument();
    });

    it("Make with AI", async () => {
      setup();
      await edit();
      const heard = jest.fn();
      window.addEventListener("dash:open-workspace", heard);
      menu("Make with AI");
      expect(ask()).toBeInTheDocument();
      expect(heard).not.toHaveBeenCalled();
      confirmDiscard();
      expect(heard).toHaveBeenCalledTimes(1);
      window.removeEventListener("dash:open-workspace", heard);
    });

    it("Import folder…", async () => {
      setup();
      await edit();
      menu("Import folder…");
      expect(ask()).toBeInTheDocument();
      expect(window.mainApi.dialog.chooseFile).not.toHaveBeenCalled();
      confirmDiscard();
      await waitFor(() =>
        expect(window.mainApi.dialog.chooseFile).toHaveBeenCalled(),
      );
    });

    it("Review", async () => {
      setup({
        suggestions: {
          open: [
            {
              key: "k1",
              botName: "Coder",
              check: "tests pass",
              hit: 3,
              episodes: 5,
              reasons: ["npm test failed"],
              extraRuns: 3,
              extraTokens: 9000,
              extraSeconds: 0,
            },
          ],
          added: [],
        },
      });
      const banner = await screen.findByTestId("skill-suggestions-banner");
      await edit();
      fireEvent.click(within(banner).getByText("Review"));
      expect(ask()).toBeInTheDocument();
      confirmDiscard();
      expect(
        await screen.findByTestId("skill-suggestions"),
      ).toBeInTheDocument();
    });
  });

  it("Import folder… imports the chosen folder and opens it", async () => {
    const { api } = setup();
    await detail();
    window.mainApi.dialog.chooseFile.mockResolvedValue("/tmp/my-skill");
    api.importFolder.mockImplementation(async () => ({
      skill: { name: "repo-map" },
    }));
    fireEvent.click(screen.getByText("+ New skill ▾"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Import folder…" }));
    await waitFor(() =>
      expect(api.importFolder).toHaveBeenCalledWith("/tmp/my-skill"),
    );
    expect(await screen.findByText("Imported repo-map.")).toBeInTheDocument();
    expect(heading()).toHaveTextContent("repo-map");
  });

  it("Import folder… says why a folder can't be imported", async () => {
    const { api } = setup();
    await detail();
    window.mainApi.dialog.chooseFile.mockResolvedValue("/tmp/empty");
    api.importFolder.mockResolvedValue({
      problems: ["There's no SKILL.md in that folder."],
    });
    fireEvent.click(screen.getByText("+ New skill ▾"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Import folder…" }));
    expect(
      await screen.findByText("There's no SKILL.md in that folder."),
    ).toBeInTheDocument();
  });

  it("Used by: a team and a bot are removed, a team's bot opens", async () => {
    const onOpenBotInBotsView = jest.fn();
    const { api, bots } = setup({ props: { onOpenBotInBotsView } });
    await pick("git-pr-workflow");
    await detail();
    const used = screen.getByTestId("skill-used-by");
    expect(used).toHaveTextContent("Code Factory · whole team");
    expect(used).toHaveTextContent("Coder · from Code Factory");
    fireEvent.click(within(used).getByLabelText("Open Coder"));
    expect(onOpenBotInBotsView).toHaveBeenCalledWith(
      expect.objectContaining({ id: "ws1" }),
      "b1",
    );
    fireEvent.click(within(used).getByLabelText("Remove from Code Factory"));
    await waitFor(() =>
      expect(api.setTeamSkills).toHaveBeenCalledWith("ws1", []),
    );
    await pick("repo-map");
    await waitFor(() =>
      expect(screen.getByTestId("skill-used-by")).toHaveTextContent(
        "Builder · its own",
      ),
    );
    fireEvent.click(screen.getByLabelText("Remove from Builder"));
    await waitFor(() =>
      expect(bots.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: "b2", skills: ["other"] }),
      ),
    );
  });

  it("Give to a team… adds it to a team that doesn't have it", async () => {
    const { api } = setup();
    await pick("repo-map");
    await detail();
    fireEvent.click(screen.getByText("Give to a team…"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Life HQ" }));
    await waitFor(() =>
      expect(api.setTeamSkills).toHaveBeenCalledWith("ws2", ["repo-map"]),
    );
  });

  it("deletes one of yours from the trash icon after confirming", async () => {
    const { api } = setup();
    await pick("repo-map");
    await detail();
    fireEvent.click(screen.getByLabelText("Delete skill"));
    expect(
      await screen.findByText(/It's used by 1 bot or team/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("Delete"));
    await waitFor(() =>
      expect(api.remove).toHaveBeenCalledWith("repo-map", { detach: true }),
    );
  });

  it("New skill ▾ holds the ways in; Write one creates a skill", async () => {
    const { api } = setup();
    await detail();
    fireEvent.click(screen.getByText("+ New skill ▾"));
    const items = screen.getAllByRole("menuitem").map((m) => m.textContent);
    expect(items).toEqual([
      "Write one",
      "Make with AI",
      "From a bot…",
      "Import folder…",
      "Find shared text",
    ]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Write one" }));
    expect(await screen.findByText("New skill")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "Release Notes" },
    });
    fireEvent.change(whenField(), {
      target: { value: "Write release notes." },
    });
    fireEvent.change(bodyField(), { target: { value: "List each change." } });
    fireEvent.click(within(saveBar()).getByText("Create"));
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "release-notes",
          description: "Write release notes.",
          body: "List each change.",
        }),
      ),
    );
    await waitFor(() => expect(heading()).toHaveTextContent("release-notes"));
  });

  it("Make with AI opens the Dash team about a skill", async () => {
    setup();
    await detail();
    const heard = jest.fn();
    window.addEventListener("dash:open-workspace", heard);
    fireEvent.click(screen.getByText("+ New skill ▾"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Make with AI" }));
    expect(heard.mock.calls[0][0].detail.making).toEqual({
      kind: "skill",
      from: "skills",
    });
    window.removeEventListener("dash:open-workspace", heard);
  });

  it("a line says when bots keep needing the same fix; Review opens them", async () => {
    const p = {
      key: "k1",
      botName: "Coder",
      check: "tests pass",
      hit: 3,
      episodes: 5,
      reasons: ["npm test failed"],
      extraRuns: 3,
      extraTokens: 9000,
      extraSeconds: 0,
    };
    setup({
      suggestions: {
        open: [p, { ...p, key: "k2", botName: "Builder" }],
        added: [],
      },
    });
    const banner = await screen.findByTestId("skill-suggestions-banner");
    expect(banner).toHaveTextContent("2 bots keep needing the same fix");
    fireEvent.click(within(banner).getByText("Review"));
    expect(await screen.findByTestId("skill-suggestions")).toBeInTheDocument();
  });

  it("shows the ignored note", async () => {
    setup();
    await pick("repo-map");
    expect(
      await screen.findByText(/Ignored: allowed-tools/),
    ).toBeInTheDocument();
  });
});
