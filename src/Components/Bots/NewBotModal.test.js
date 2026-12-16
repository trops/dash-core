/**
 * NewBotModal — Add bot (DASH-288): the Bot settings frame with a new bot's
 * steps (Name and SOUL.md, Skills, Tools, Commands, Model), templates that
 * fill in the name and SOUL.md, Back / Next, Cancel that asks once
 * something is entered, and Create bot through mainApi.bots.save.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { NewBotModal } from "./NewBotModal";
import { AppContext } from "../../Context/App/AppContext";
import {
  BOT_TEMPLATES,
  editedSinceTemplate,
  templateFill,
} from "./botTemplates";

jest.mock("@trops/dash-react", () => {
  const actual = jest.requireActual("@trops/dash-react");
  return {
    ...actual,
    Modal: ({ children }) => <div data-testid="modal">{children}</div>,
  };
});
jest.mock("../../ComponentManager", () => ({
  ComponentManager: { config: jest.fn().mockReturnValue(null) },
}));

const DASHBOARDS = [{ id: 7, name: "Support" }];

function setup(request, { save, addBotWidget, test, sources, skills } = {}) {
  window.mainApi = {
    bots: {
      save: save || jest.fn().mockResolvedValue({ id: "b9" }),
      addBotWidget: addBotWidget || jest.fn().mockResolvedValue({}),
      saveCreateRecent: jest.fn().mockResolvedValue({ id: "r1" }),
      removeCreateRecent: jest.fn().mockResolvedValue(true),
      listToolSources: jest.fn().mockResolvedValue(sources || []),
      ...(test ? { test } : {}),
    },
    skills: { list: jest.fn().mockResolvedValue(skills || []) },
  };
  const onClose = jest.fn();
  const onSaved = jest.fn();
  const utils = render(
    <AppContext.Provider value={{ providers: {} }}>
      <NewBotModal
        request={request}
        onClose={onClose}
        onSaved={onSaved}
        workspaces={DASHBOARDS}
      />
    </AppContext.Provider>,
  );
  return { api: window.mainApi.bots, onClose, onSaved, ...utils };
}

afterEach(() => {
  delete window.mainApi;
});

const nameBox = () => screen.getByLabelText("Name");
const soulBox = () => screen.getByTestId("bot-instructions");
const type = (el, value) => fireEvent.change(el, { target: { value } });
const footer = () => screen.getByRole("contentinfo");
const footerButton = (name) => within(footer()).getByRole("button", { name });
const menuItem = (name) =>
  screen.getAllByRole("button").find((b) => b.textContent === name);

describe("NewBotModal — Add bot", () => {
  test("opens on Name and SOUL.md, with a dot on it until it has a job", () => {
    setup({});
    expect(screen.getByTestId("new-bot-step-soul")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "New bot",
    );
    expect(menuItem("Name and SOUL.md")).toHaveAttribute(
      "data-attention",
      "true",
    );
    expect(footerButton("Create bot")).toBeDisabled();
    // The New bot board's footer has no note (DASH-337).
    expect(footer()).not.toHaveTextContent("Give it a name and a job");
    type(nameBox(), "Digest");
    type(soulBox(), "Sum up the week.");
    expect(menuItem("Name and SOUL.md")).not.toHaveAttribute("data-attention");
    expect(footerButton("Create bot")).not.toBeDisabled();
    // The title follows the name.
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Digest",
    );
  });

  test("the menu walks the steps (the board has no Back / Next); nothing typed is lost", () => {
    setup({});
    // The board's footer: Create bot only.
    expect(within(footer()).queryByRole("button", { name: "Back" })).toBeNull();
    expect(within(footer()).queryByRole("button", { name: "Next" })).toBeNull();
    expect(
      within(footer()).queryByRole("button", { name: "Cancel" }),
    ).toBeNull();
    type(nameBox(), "Digest");
    fireEvent.click(menuItem("Skills"));
    expect(screen.getByTestId("new-bot-step-skills")).toBeInTheDocument();
    fireEvent.click(menuItem("Commands"));
    expect(screen.getByTestId("new-bot-step-cmds")).toBeInTheDocument();
    fireEvent.click(menuItem("Model"));
    expect(screen.getByTestId("new-bot-step-model")).toBeInTheDocument();
    fireEvent.click(menuItem("Name and SOUL.md"));
    expect(nameBox()).toHaveValue("Digest");
  });

  test("three templates; one fills in the name and SOUL.md; another replaces them", () => {
    setup({});
    expect(
      within(screen.getByTestId("bot-templates"))
        .getAllByRole("button")
        .map((b) => b.querySelector("span").textContent),
    ).toEqual(["Reviews PRs", "Watches CI", "Writes docs"]);
    fireEvent.click(screen.getByTestId("selectable-card-Reviews PRs"));
    expect(nameBox()).toHaveValue("Reviewer");
    expect(soulBox().value).toMatch(/^# Reviewer/);
    expect(screen.getByTestId("selectable-card-Reviews PRs")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Nothing was written over it: switching doesn't ask.
    fireEvent.click(screen.getByTestId("selectable-card-Watches CI"));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(nameBox()).toHaveValue("CI watcher");
    // The chosen one again: back to a blank bot.
    fireEvent.click(screen.getByTestId("selectable-card-Watches CI"));
    expect(nameBox()).toHaveValue("");
    expect(soulBox()).toHaveValue("");
  });

  test("a template fills in skills, services and commands this Dash has, and names the rest", async () => {
    const { api } = setup(
      {},
      {
        sources: [{ name: "GitHub Work", running: true, tools: null }],
        skills: [{ name: "other-skill" }],
      },
    );
    await waitFor(() => expect(api.listToolSources).toHaveBeenCalled());
    await act(async () => {});
    fireEvent.click(screen.getByTestId("selectable-card-Writes docs"));
    expect(screen.getByTestId("template-missing")).toHaveTextContent(
      "Not in your Dash, so left out: the git-pr-workflow skill.",
    );
    type(soulBox(), "# Docs\n\nMine.");
    fireEvent.click(footerButton("Create bot"));
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect(api.save.mock.calls[0][0]).toMatchObject({
      name: "Docs",
      skills: [],
      mcpServers: ["GitHub Work"],
      commands: { allowed: ["npm test", "git diff"], blocked: [] },
    });
  });

  test("over what the user wrote, a template asks before replacing it", () => {
    setup({});
    fireEvent.click(screen.getByTestId("selectable-card-Writes docs"));
    type(soulBox(), "# Docs\n\nMy own rules.");
    fireEvent.click(screen.getByTestId("selectable-card-Reviews PRs"));
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Replace what you wrote?");
    // Keep: nothing changes.
    fireEvent.click(within(ask).getByText("Cancel"));
    expect(soulBox()).toHaveValue("# Docs\n\nMy own rules.");
    expect(nameBox()).toHaveValue("Docs");
    // Replace.
    fireEvent.click(screen.getByTestId("selectable-card-Reviews PRs"));
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Replace"),
    );
    expect(nameBox()).toHaveValue("Reviewer");
  });

  test("a name the user typed stays when a template is picked (John, 2026-12-15)", async () => {
    const { api } = setup({});
    type(nameBox(), "Test bot from Create");
    fireEvent.click(screen.getByTestId("selectable-card-Writes docs"));
    // Only a name typed: nothing to ask, the template fills SOUL.md.
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(nameBox()).toHaveValue("Test bot from Create");
    expect(soulBox()).not.toHaveValue("");
    fireEvent.click(footerButton("Create bot"));
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect(api.save.mock.calls[0][0].name).toBe("Test bot from Create");
  });

  test("over a copy's text, it asks to replace the copied text", () => {
    setup({ initial: { name: "Digest (copy)", instructions: "Sum up." } });
    fireEvent.click(screen.getByTestId("selectable-card-Writes docs"));
    expect(screen.getByTestId("confirmation-modal")).toHaveTextContent(
      "Replace the copied text?",
    );
  });

  // The title bar's ✕ (the footer has its own Close too).
  const closeButton = () => screen.getAllByRole("button", { name: "Close" })[0];

  test("✕ with something entered asks first", () => {
    const { onClose } = setup({});
    type(nameBox(), "Half done");
    fireEvent.click(closeButton());
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Close without creating it?");
    expect(ask).toHaveTextContent("kept in Recent");
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByText("Cancel"));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    fireEvent.click(closeButton());
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Close"),
    );
    expect(onClose).toHaveBeenCalled();
  });

  test("✕ on an untouched form closes at once", () => {
    const { onClose } = setup({});
    fireEvent.click(closeButton());
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(onClose).toHaveBeenCalled();
  });

  test("Create bot saves a blank bot on no dashboard, then its window opens", async () => {
    const { api, onClose, onSaved } = setup({});
    type(nameBox(), "Digest");
    type(soulBox(), "Sum up the week.");
    fireEvent.click(menuItem("Commands"));
    fireEvent.click(footerButton("Create bot"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: "b9" }));
    expect(api.save.mock.calls[0][0]).toMatchObject({
      name: "Digest",
      instructions: "Sum up the week.",
      workspaceId: null,
    });
    expect(onClose).toHaveBeenCalled();
    expect(api.addBotWidget).not.toHaveBeenCalled();
  });

  test("a bot for a dashboard joins its team and shows its results there", async () => {
    const { api } = setup({ workspaceId: 7 });
    // The board's subtitle: "New bot"; its team shows in the checkbox.
    expect(screen.getByTestId("new-bot-status")).toHaveTextContent("New bot");
    fireEvent.click(screen.getByTestId("selectable-card-Reviews PRs"));
    expect(
      screen.getByLabelText("Show results on the dashboard"),
    ).toBeChecked();
    fireEvent.click(footerButton("Create bot"));
    await waitFor(() => expect(api.addBotWidget).toHaveBeenCalled());
    expect(api.save.mock.calls[0][0]).toMatchObject({
      name: "Reviewer",
      workspaceId: "7",
    });
    expect(api.addBotWidget).toHaveBeenCalledWith(7, {
      kind: "results",
      botId: "b9",
    });
  });

  test("unticked, its results aren't added to the dashboard", async () => {
    const { api, onSaved } = setup({ workspaceId: 7 });
    fireEvent.click(screen.getByTestId("selectable-card-Reviews PRs"));
    fireEvent.click(screen.getByLabelText("Show results on the dashboard"));
    fireEvent.click(footerButton("Create bot"));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.addBotWidget).not.toHaveBeenCalled();
  });

  test("a failed save says why and stays open", async () => {
    const { onClose } = setup(
      {},
      { save: jest.fn().mockRejectedValue(new Error("Name taken")) },
    );
    type(nameBox(), "Digest");
    type(soulBox(), "Sum up.");
    await act(async () => {
      fireEvent.click(footerButton("Create bot"));
    });
    expect(within(footer()).getByRole("alert")).toHaveTextContent("Name taken");
    expect(onClose).not.toHaveBeenCalled();
  });

  test("a copy opens filled in, saying what came along", () => {
    setup({
      initial: {
        name: "Weekly Digest (copy)",
        instructions: "Sum up.",
        workspaceId: 7,
        schedules: [{ cron: "0 9 * * 1" }],
      },
      note: "Copied from Weekly Digest: instructions. Nothing is saved until you click Create.",
    });
    expect(screen.getByTestId("new-bot-status")).toHaveTextContent(
      "New bot, a copy",
    );
    expect(screen.getByTestId("bot-copy-note")).toHaveTextContent(
      "Copied from Weekly Digest",
    );
    // What the steps don't show is named.
    expect(screen.getByTestId("bot-copy-note")).toHaveTextContent(
      "Also came along, not shown in these steps: its team (Support), its schedule. You can change these in its settings after you create it.",
    );
    expect(nameBox()).toHaveValue("Weekly Digest (copy)");
  });

  test("closed before Create, what was typed is kept in Recent", async () => {
    const { api, unmount } = setup({});
    type(nameBox(), "Half done");
    unmount();
    await waitFor(() => expect(api.saveCreateRecent).toHaveBeenCalled());
    expect(
      api.saveCreateRecent.mock.calls[0][0].conversation.botForm.definition,
    ).toMatchObject({ name: "Half done" });
  });

  test("the footer: Show results on the dashboard, Test, Close, Create bot; no Let Planner walk me through it (marks 63, 70)", () => {
    const { onClose } = setup({ workspaceId: 7 });
    const footer = screen.getByRole("button", {
      name: "Create bot",
    }).parentElement;
    expect(
      within(footer).getByLabelText("Show results on the dashboard"),
    ).toBeChecked();
    expect(
      within(footer).getByRole("button", { name: "Test" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Let Planner walk me through it" }),
    ).toBeNull();
    fireEvent.click(within(footer).getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  test("no forced test (John, 2026-12-15): Create bot is on with a name and a job; Test is offered and its sample goes with Create", async () => {
    const test = jest
      .fn()
      .mockResolvedValue({ status: "completed", sample: { text: "Hi" } });
    const { api } = setup({}, { test });
    type(nameBox(), "Digest");
    type(soulBox(), "Sum up the week.");
    // Create bot is on before any test; no dot asks for one.
    expect(footerButton("Create bot")).not.toBeDisabled();
    expect(menuItem("Name and SOUL.md")).not.toHaveAttribute("data-attention");
    expect(footer()).not.toHaveTextContent("Test it first");
    fireEvent.click(menuItem("Commands"));
    expect(screen.getByTestId("new-bot-step-cmds")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(footerButton("Test"));
    });
    expect(test).toHaveBeenCalledTimes(1);
    expect(test.mock.calls[0][0]).toMatchObject({ name: "Digest" });
    await waitFor(() => expect(footer()).toHaveTextContent("Tested"));
    // Test stays in the footer once it has run, as Test again (mark 63).
    expect(footerButton("Test again")).toBeInTheDocument();
    // An edit after the test says so, and Create stays on.
    fireEvent.click(menuItem("Name and SOUL.md"));
    type(nameBox(), "Digest 2");
    expect(footer()).toHaveTextContent("Changed since its test.");
    expect(footerButton("Create bot")).not.toBeDisabled();
    fireEvent.click(footerButton("Create bot"));
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    // The last finished test's sample goes with Create.
    expect(api.save.mock.calls[0][0]).toMatchObject({
      name: "Digest 2",
      sample: { text: "Hi" },
    });
  });

  test("Create bot without a test saves it, with no sample", async () => {
    const { api } = setup({}, {});
    type(nameBox(), "Digest");
    type(soulBox(), "Sum up the week.");
    fireEvent.click(footerButton("Create bot"));
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect(api.save.mock.calls[0][0]).toMatchObject({ name: "Digest" });
    expect(api.save.mock.calls[0][0].sample).toBeUndefined();
  });

  test("a failed test says so in the footer and offers Test again; Create stays on", async () => {
    const test = jest
      .fn()
      .mockResolvedValue({ status: "failed", error: "No model" });
    setup({}, { test });
    type(nameBox(), "Digest");
    type(soulBox(), "Sum up.");
    await act(async () => {
      fireEvent.click(footerButton("Test"));
    });
    expect(footer()).toHaveTextContent("The test didn't finish: No model");
    expect(footerButton("Test again")).not.toBeDisabled();
    expect(footerButton("Create bot")).not.toBeDisabled();
  });

  test("inside Create (mark 74): Create's title with ← Back and where it goes, no window of its own; Create bot hands the bot on without closing", async () => {
    window.mainApi = {
      bots: {
        save: jest.fn().mockResolvedValue({ id: "b9", name: "Digest" }),
        addBotWidget: jest.fn().mockResolvedValue({}),
        saveCreateRecent: jest.fn().mockResolvedValue({ id: "r1" }),
        removeCreateRecent: jest.fn().mockResolvedValue(true),
        listToolSources: jest.fn().mockResolvedValue([]),
      },
      skills: { list: jest.fn().mockResolvedValue([]) },
    };
    const onClose = jest.fn();
    const onSaved = jest.fn();
    const onBack = jest.fn();
    const cancelRef = { current: null };
    render(
      <AppContext.Provider value={{ providers: {} }}>
        <NewBotModal
          request={{ workspaceId: DASHBOARDS[0].id }}
          onClose={onClose}
          onSaved={onSaved}
          workspaces={DASHBOARDS}
          withinCreate={{
            title: "Making a bot",
            status: `Goes on: ${DASHBOARDS[0].name}`,
            onBack,
            cancelRef,
          }}
        />
      </AppContext.Provider>,
    );
    expect(screen.queryByTestId("modal")).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Making a bot" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("new-bot-status")).toHaveTextContent(
      `Goes on: ${DASHBOARDS[0].name}`,
    );
    // The footer: Show its results, Test, Close, Create bot (mark 63).
    expect(footerButton("Test")).toBeInTheDocument();
    expect(footerButton("Close")).toBeInTheDocument();
    expect(typeof cancelRef.current).toBe("function");
    // ← Back with nothing entered goes straight back.
    fireEvent.click(screen.getByText("← Back"));
    expect(onBack).toHaveBeenCalled();
    type(nameBox(), "Digest");
    type(soulBox(), "Sum up the week.");
    fireEvent.click(footerButton("Create bot"));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSaved.mock.calls[0][0]).toMatchObject({ id: "b9" });
    expect(onClose).not.toHaveBeenCalled();
  });

  test("inside Create, ← Back with something entered asks first", () => {
    window.mainApi = {
      bots: {
        save: jest.fn(),
        saveCreateRecent: jest.fn().mockResolvedValue({ id: "r1" }),
        removeCreateRecent: jest.fn().mockResolvedValue(true),
        listToolSources: jest.fn().mockResolvedValue([]),
      },
      skills: { list: jest.fn().mockResolvedValue([]) },
    };
    const onBack = jest.fn();
    render(
      <AppContext.Provider value={{ providers: {} }}>
        <NewBotModal
          request={{}}
          onClose={jest.fn()}
          workspaces={DASHBOARDS}
          withinCreate={{ title: "Making a bot", onBack }}
        />
      </AppContext.Provider>,
    );
    type(nameBox(), "Digest");
    fireEvent.click(screen.getByText("← Back"));
    expect(onBack).not.toHaveBeenCalled();
    expect(screen.getByText("Close without creating it?")).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Close"),
    );
    expect(onBack).toHaveBeenCalled();
  });

  test("nothing to show without a request", () => {
    setup(null);
    expect(screen.queryByTestId("new-bot-modal")).toBeNull();
  });
});

describe("botTemplates", () => {
  test("three templates, each with a name, SOUL.md and defaults", () => {
    expect(BOT_TEMPLATES.map((t) => t.key)).toEqual(["docs", "review", "ci"]);
    BOT_TEMPLATES.forEach((t) => {
      expect(t.label).toBeTruthy();
      expect(t.line).toBeTruthy();
      expect(t.soul.startsWith(`# ${t.name}`)).toBe(true);
      expect(["all", "read-only", "none"]).toContain(t.builtinTools);
    });
  });

  test("editedSinceTemplate: only text the template didn't put there counts", () => {
    const docs = BOT_TEMPLATES.find((t) => t.key === "docs");
    expect(editedSinceTemplate(null, "", "")).toBe(false);
    expect(editedSinceTemplate(null, "Mine", "")).toBe(true);
    expect(editedSinceTemplate("docs", docs.name, docs.soul)).toBe(false);
    expect(editedSinceTemplate("docs", docs.name, docs.soul + "\nMore")).toBe(
      true,
    );
  });

  test("templateFill: only what this Dash has, the rest named; none is blank", () => {
    const fill = templateFill("review", {
      skills: ["git-pr-workflow"],
      servers: [{ serverName: "gh-work", label: "GitHub Work" }],
    });
    expect(fill).toMatchObject({
      name: "Reviewer",
      skills: ["git-pr-workflow"],
      servers: ["gh-work"],
      builtinTools: "all",
      missing: [],
    });
    expect(templateFill("ci", {}).missing).toEqual(["a GitHub provider"]);
    expect(templateFill(null)).toMatchObject({
      name: "",
      soul: "",
      skills: [],
      servers: [],
      commands: [],
      builtinTools: "all",
    });
  });
});
