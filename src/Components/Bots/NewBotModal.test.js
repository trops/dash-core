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
import { BOT_TEMPLATES, editedSinceTemplate } from "./botTemplates";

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

function setup(request, { save, addBotWidget } = {}) {
  window.mainApi = {
    bots: {
      save: save || jest.fn().mockResolvedValue({ id: "b9" }),
      addBotWidget: addBotWidget || jest.fn().mockResolvedValue({}),
      saveCreateRecent: jest.fn().mockResolvedValue({ id: "r1" }),
      removeCreateRecent: jest.fn().mockResolvedValue(true),
    },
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
    expect(footer()).toHaveTextContent("Give it a name and a job");
    type(nameBox(), "Digest");
    type(soulBox(), "Sum up the week.");
    expect(menuItem("Name and SOUL.md")).not.toHaveAttribute("data-attention");
    expect(footerButton("Create bot")).not.toBeDisabled();
    // The title follows the name.
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Digest",
    );
  });

  test("Back and Next walk the steps; the menu jumps to any; nothing typed is lost", () => {
    setup({});
    expect(footerButton("Back")).toBeDisabled();
    type(nameBox(), "Digest");
    fireEvent.click(footerButton("Next"));
    expect(screen.getByTestId("new-bot-step-skills")).toBeInTheDocument();
    fireEvent.click(footerButton("Next"));
    expect(screen.getByTestId("new-bot-step-tools")).toBeInTheDocument();
    fireEvent.click(footerButton("Next"));
    expect(screen.getByTestId("new-bot-step-cmds")).toBeInTheDocument();
    fireEvent.click(footerButton("Next"));
    expect(screen.getByTestId("new-bot-step-model")).toBeInTheDocument();
    // The last step has no Next.
    expect(within(footer()).queryByRole("button", { name: "Next" })).toBeNull();
    fireEvent.click(footerButton("Back"));
    expect(screen.getByTestId("new-bot-step-cmds")).toBeInTheDocument();
    fireEvent.click(menuItem("Name and SOUL.md"));
    expect(nameBox()).toHaveValue("Digest");
  });

  test("a template fills in the name and SOUL.md; another replaces them", () => {
    setup({});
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
    // Blank over a template's own text: no question, both cleared.
    fireEvent.click(screen.getByTestId("selectable-card-Blank"));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(nameBox()).toHaveValue("");
    expect(soulBox()).toHaveValue("");
  });

  test("Cancel with something entered asks first", () => {
    const { onClose } = setup({});
    type(nameBox(), "Half done");
    fireEvent.click(footerButton("Cancel"));
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Close without creating it?");
    expect(ask).toHaveTextContent("kept in Recent");
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByText("Cancel"));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    fireEvent.click(footerButton("Cancel"));
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Close"),
    );
    expect(onClose).toHaveBeenCalled();
  });

  test("Cancel on an untouched form closes at once", () => {
    const { onClose } = setup({});
    fireEvent.click(footerButton("Cancel"));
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
    expect(screen.getByTestId("new-bot-status")).toHaveTextContent(
      "Joins the Support team",
    );
    fireEvent.click(screen.getByTestId("selectable-card-Triages tickets"));
    expect(screen.getByLabelText("Show its results on Support")).toBeChecked();
    fireEvent.click(footerButton("Create bot"));
    await waitFor(() => expect(api.addBotWidget).toHaveBeenCalled());
    expect(api.save.mock.calls[0][0]).toMatchObject({
      name: "Triage",
      workspaceId: "7",
    });
    expect(api.addBotWidget).toHaveBeenCalledWith(7, {
      kind: "results",
      botId: "b9",
    });
  });

  test("unticked, its results aren't added to the dashboard", async () => {
    const { api, onSaved } = setup({ workspaceId: 7 });
    fireEvent.click(screen.getByTestId("selectable-card-Triages tickets"));
    fireEvent.click(screen.getByLabelText("Show its results on Support"));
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
      initial: { name: "Weekly Digest (copy)", instructions: "Sum up." },
      note: "Copied from Weekly Digest: instructions. Nothing is saved until you click Create.",
    });
    expect(screen.getByTestId("new-bot-status")).toHaveTextContent(
      "New bot, a copy",
    );
    expect(screen.getByTestId("bot-copy-note")).toHaveTextContent(
      "Copied from Weekly Digest",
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

  test("Let Planner walk me through it: Create's Ask AI for a bot on its dashboard", () => {
    const opened = jest.fn();
    window.addEventListener("dash:open-workspace", opened);
    const { onClose } = setup({ workspaceId: 7 });
    fireEvent.click(
      screen.getByRole("button", { name: "Let Planner walk me through it" }),
    );
    window.removeEventListener("dash:open-workspace", opened);
    expect(onClose).toHaveBeenCalled();
    expect(opened.mock.calls[0][0].detail).toEqual({
      key: "role:dashlead",
      making: { kind: "bot", target: { id: "7", name: "Support" } },
    });
  });

  test("nothing to show without a request", () => {
    setup(null);
    expect(screen.queryByTestId("new-bot-modal")).toBeNull();
  });
});

describe("botTemplates", () => {
  test("each has a key, label, line, and a name with a SOUL.md (Blank: none)", () => {
    const keys = BOT_TEMPLATES.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    BOT_TEMPLATES.forEach((t) => {
      expect(t.label).toBeTruthy();
      expect(t.line).toBeTruthy();
      if (t.key === "blank") expect(t.name + t.soul).toBe("");
      else expect(t.soul.startsWith(`# ${t.name}`)).toBe(true);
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
});
