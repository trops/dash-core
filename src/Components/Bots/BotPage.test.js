/**
 * BotPage — everything about one bot in one window (NAV-016, DASH-287): the
 * title bar's actions, the menu of pages, approvals, the footer's unsaved
 * changes / Discard / Save, the unsaved-changes guard, Delete bot.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  act,
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import { AppContext } from "../../Context/App/AppContext";

let mockContacts;
jest.mock("./useBotContacts", () => ({
  useBotContacts: () => mockContacts,
}));
let mockRunProps;
jest.mock("./BotRunHistory", () => ({
  BotRunHistory: (props) => {
    mockRunProps = props;
    return <div>runs of {props.bot.name}</div>;
  },
}));
jest.mock("./SettingsPages/SpendPage", () => ({
  SpendPage: ({ bot }) => <div>spending of {bot.name}</div>,
}));
let mockLogProps;
jest.mock("../AppPages/AuditLogView", () => ({
  AuditLogView: (props) => {
    mockLogProps = props;
    return <div>log</div>;
  },
}));
let mockDetailProps;
const mockSave = jest.fn();
let mockMounts = 0;
jest.mock("../Settings/details/BotDetail", () => {
  const { useEffect } = require("react");
  const WATCH = ["activity", "log", "spend", "used", "team"];
  return {
    BotDetail: (props) => {
      mockDetailProps = props;
      if (props.formRef) props.formRef.current = { save: mockSave };
      useEffect(() => {
        mockMounts += 1;
      }, []);
      if (WATCH.includes(props.page)) return null;
      return (
        <div>
          {props.page} settings for {props.bot.name}
          <button
            onClick={() =>
              props.onStatus({
                changes: 2,
                canSave: true,
                saving: false,
                error: null,
              })
            }
          >
            make-dirty
          </button>
        </div>
      );
    },
  };
});
jest.mock("../../ComponentManager", () => ({
  ComponentManager: { config: jest.fn(() => null) },
}));

import { BotPage } from "./BotPage";

const workspaces = [{ id: 7, name: "Kitchen Sink" }];
const BOTS = [
  { id: "b1", name: "Inbox Watch", workspaceId: 7 },
  { id: "b2", name: "Loose Bot", workspaceId: null },
  // Its dashboard was deleted.
  { id: "b4", name: "Orphan Bot", workspaceId: 99 },
  { id: "lead7", name: "Kitchen Sink Lead", role: "lead", workspaceId: 7 },
];

function setup(props = {}, contacts = {}) {
  mockContacts = {
    loading: false,
    bots: BOTS,
    approvals: [],
    running: [],
    paused: new Set(),
    budgets: {},
    queued: {},
    lastRuns: {},
    approve: jest.fn(),
    stop: jest.fn(),
    setBotPaused: jest.fn().mockResolvedValue(undefined),
    keepRunning: jest.fn(),
    ...contacts,
  };
  const botsApi = {
    run: jest.fn().mockResolvedValue({ status: "completed" }),
    save: jest.fn().mockResolvedValue({ id: "b1" }),
    delete: jest.fn().mockResolvedValue(true),
  };
  window.mainApi = { bots: botsApi };
  const onOpenInBotsView = jest.fn();
  const onDeleted = jest.fn();
  const onClose = jest.fn();
  const page = (p) => (
    <AppContext.Provider value={{ providers: {} }}>
      <BotPage
        botId="b1"
        workspaces={workspaces}
        onOpenInBotsView={onOpenInBotsView}
        onDeleted={onDeleted}
        {...p}
      />
    </AppContext.Provider>
  );
  const { rerender } = render(page(props));
  rerenderPage = (p) => rerender(page(p));
  return { botsApi, onOpenInBotsView, onDeleted, onClose };
}
let rerenderPage;

// A page from the window's menu.
const tab = (name) =>
  fireEvent.click(
    within(screen.getByTestId("settings-modal"))
      .getAllByRole("button", { name })
      .find((b) => b.closest('[role="group"]')),
  );
const current = () =>
  screen
    .getAllByRole("button")
    .find((b) => b.getAttribute("aria-current") === "page");

afterEach(() => {
  delete window.mainApi;
});

describe("BotPage header", () => {
  it("shows the bot, its status and its dashboard; opens on Activity — no conversation (release 6b)", () => {
    setup();
    expect(screen.getByText("Inbox Watch")).toBeInTheDocument();
    expect(screen.getByTestId("bot-page-status")).toHaveTextContent(
      "Kitchen Sink",
    );
    // The board's title: no "Idle" (DASH-338).
    expect(screen.getByTestId("bot-page-status")).not.toHaveTextContent("Idle");
    expect(screen.getByText("runs of Inbox Watch")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Conversation" })).toBeNull();
    expect(screen.queryByTestId("chat-stub")).toBeNull();
  });

  it("the board's ⧉ Duplicate then ⋯ sit at the right; the kept host actions and Run now / Pause before them (DASH-338)", () => {
    setup({
      actions: <button>Host</button>,
      menuItems: [{ label: "Move up", onClick: () => {} }],
    });
    const controls = screen.getByTestId("bot-run-controls");
    expect(
      within(controls).getByRole("button", { name: "Run now" }),
    ).toBeInTheDocument();
    expect(
      within(controls).getByRole("button", { name: "Pause" }),
    ).toBeInTheDocument();
    const more = screen.getByRole("button", { name: "More actions" });
    const host = screen.getByRole("button", { name: "Host" });
    const dup = screen.getByRole("button", { name: "Duplicate" });
    expect(
      host.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      controls.compareDocumentPosition(dup) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      dup.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("the ⋯ lists the host's items and runs the one picked (DASH-338)", () => {
    const remove = jest.fn();
    setup({
      menuItems: [
        { label: "Move up", onClick: () => {} },
        { label: "Remove step", onClick: () => {} },
        { label: "Remove from team", onClick: remove },
        { label: "Show on dashboard", onClick: () => {} },
        { label: "Publish bot…", onClick: () => {} },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual([
      "Move up",
      "Remove step",
      "Remove from team",
      "Show on dashboard",
      "Publish bot…",
    ]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove from team" }));
    expect(remove).toHaveBeenCalled();
  });

  it("Duplicate opens Add bot with a copy of it, on its dashboard (DASH-313)", () => {
    const heard = jest.fn();
    window.addEventListener("dash:new-bot", heard);
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    window.removeEventListener("dash:new-bot", heard);
    expect(heard).toHaveBeenCalled();
    const detail = heard.mock.calls[0][0].detail;
    expect(String(detail.workspaceId)).toBe(String(workspaces[0].id));
    expect(detail.initial.name).toMatch(/^Inbox Watch/);
  });

  it('an old "conversation" tab request opens Activity', () => {
    setup({ initialTab: "conversation" });
    expect(current()).toHaveTextContent("Activity");
  });

  it("Run now on a paused bot is a test run that offers Turn on", async () => {
    const { botsApi } = setup({}, { paused: new Set(["b1"]) });
    expect(screen.getByTestId("bot-page-status")).toHaveTextContent("Paused");
    fireEvent.click(screen.getByRole("button", { name: "Run now" }));
    expect(botsApi.run).toHaveBeenCalledWith("b1");
    expect(await screen.findByTestId("bot-page-run-status")).toHaveTextContent(
      "It worked. Inbox Watch is still paused — turn it on?",
    );
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    expect(mockContacts.setBotPaused).toHaveBeenCalledWith("b1", false);
  });

  it("says why a run didn't happen", async () => {
    const { botsApi } = setup();
    botsApi.run.mockResolvedValue({ skipped: true, reason: "over budget" });
    fireEvent.click(screen.getByRole("button", { name: "Run now" }));
    expect(await screen.findByTestId("bot-page-run-status")).toHaveTextContent(
      "It didn't run: over budget.",
    );
  });

  it("Pause tells the host so its list updates", async () => {
    const onChanged = jest.fn();
    setup({ onChanged });
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("Pause, and Stop while running", () => {
    setup({}, { running: [{ id: "b1" }] });
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(mockContacts.setBotPaused).toHaveBeenCalledWith("b1", true);
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(mockContacts.stop).toHaveBeenCalledWith("b1");
  });

  it("a lead can't be run or paused directly", () => {
    setup({ botId: "lead7" });
    expect(screen.queryByRole("button", { name: "Run now" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  });

  it("no ⋯ of its own: its workflow opens from Used in (DASH-313)", () => {
    setup();
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
  });

  it("the host's ⋯ items show in a ⋯ menu", () => {
    const remove = jest.fn();
    setup({ menuItems: [{ label: "Remove from team", onClick: remove }] });
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove from team" }));
    expect(remove).toHaveBeenCalled();
  });

  it("the title's avatar is the bot's initials", () => {
    setup();
    expect(screen.getByText("IW")).toBeInTheDocument();
  });

  it("a close button only in the modal", () => {
    const onClose = jest.fn();
    setup({ onClose });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("says when the bot is gone", () => {
    setup({ botId: "nope" });
    expect(screen.getByTestId("bot-page-missing")).toHaveTextContent(
      "This bot no longer exists.",
    );
  });

  it("a gone bot can still be closed", () => {
    const onClose = jest.fn();
    setup({ botId: "nope", onClose });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("deleted elsewhere mid-edit: tells the host nothing is unsaved", () => {
    const onDirtyChange = jest.fn();
    setup({ initialTab: "settings", onDirtyChange });
    fireEvent.click(screen.getByText("make-dirty"));
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    mockContacts = {
      ...mockContacts,
      bots: BOTS.filter((b) => b.id !== "b1"),
    };
    rerenderPage({ initialTab: "settings", onDirtyChange });
    expect(screen.getByTestId("bot-page-missing")).toBeInTheDocument();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });
});

describe("BotPage in a dashboard's Bots view (NAV-016 AC6)", () => {
  it("says where an installed bot came from", () => {
    setup(
      {},
      {
        bots: [
          {
            ...BOTS[0],
            installedFrom: { package: "trops/inbox", version: "1.0.0" },
          },
        ],
      },
    );
    expect(screen.getByTestId("bot-page-status")).toHaveTextContent(
      "Kitchen Sink · its dashboard has no lead yet · From trops/inbox v1.0.0",
    );
  });

  it("shows the host's actions and what goes under the header", () => {
    setup({
      actions: <button>host-action</button>,
      below: <div>host-row</div>,
    });
    expect(screen.getByText("host-action")).toBeInTheDocument();
    expect(screen.getByText("host-row")).toBeInTheDocument();
  });

  it("tells the host which tab is showing", () => {
    const onTabChange = jest.fn();
    setup({ onTabChange });
    tab("Model");
    expect(onTabChange).toHaveBeenLastCalledWith("settings");
    tab("Spending");
    expect(onTabChange).toHaveBeenLastCalledWith("spending");
  });

  it("an error's next step opens the app's settings, not the bot's", () => {
    const onOpenSettings = jest.fn();
    setup({ onOpenSettings });
    expect(mockRunProps.onOpenSettings).toBe(onOpenSettings);
  });

  it("saving tells the host (its list refreshes)", async () => {
    const onChanged = jest.fn();
    setup({ initialTab: "settings", onChanged });
    await act(async () => {
      await mockDetailProps.onSave({ id: "b1", name: "Inbox Watch" });
    });
    expect(onChanged).toHaveBeenCalled();
  });
});

describe("BotPage pages (DASH-287)", () => {
  it("the menu's groups and pages, one page at a time, each of this bot", () => {
    setup();
    const watch = screen.getByRole("group", { name: "Watch" });
    expect(
      within(watch)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Activity", "Spending", "Used in", "Log"]);
    expect(
      within(screen.getByRole("group", { name: "The bot" }))
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual([
      "SOUL.md",
      "Skills",
      "Tools and permissions",
      "Commands",
      "Model",
      "Setup and teardown",
      "Its own settings",
    ]);
    // A workflow step has no When it runs (DASH-338): its start is the
    // Workflow's What starts a job.
    expect(screen.queryByRole("group", { name: "More" })).toBeNull();
    expect(screen.queryByRole("button", { name: "When it runs" })).toBeNull();
    tab("Activity");
    expect(screen.getByText("runs of Inbox Watch")).toBeInTheDocument();
    tab("Log");
    expect(mockLogProps.botIds).toEqual(["b1"]);
    expect(mockLogProps.hideBotFilter).toBe(true);
    expect(screen.queryByText("runs of Inbox Watch")).toBeNull();
    tab("Spending");
    expect(screen.getByText("spending of Inbox Watch")).toBeInTheDocument();
    tab("Used in");
    // The workflows it's a step in (DASH-313): read-only.
    expect(screen.getByTestId("bot-used-in")).toBeInTheDocument();
    expect(screen.queryByTestId("sends-work-to")).toBeNull();
    tab("Skills");
    expect(
      screen.getByText("skills settings for Inbox Watch"),
    ).toBeInTheDocument();
    expect(current()).toHaveTextContent("Skills");
    // Each page has its heading and its What this is box; the board
    // draws no "When you'd change it" (DASH-338).
    expect(screen.getByRole("heading", { name: "Skills" })).toBeInTheDocument();
    expect(screen.getByTestId("bot-page-head")).toHaveTextContent(
      "What this is",
    );
    expect(screen.queryByText("When you'd change it")).toBeNull();
  });

  it("opens on the page asked for: an old tab name, a page, or a focus", () => {
    setup({ initialTab: "settings" });
    expect(
      screen.getByText("soul settings for Inbox Watch"),
    ).toBeInTheDocument();
    rerenderPage({ botId: "b2", initialTab: "model" });
  });

  it("a focus opens the page with that field (DASH-115)", () => {
    setup({ initialTab: "settings", focus: "commands" });
    expect(
      screen.getByText("cmds settings for Inbox Watch"),
    ).toBeInTheDocument();
    expect(mockDetailProps.focus).toBe("commands");
  });

  it("the menu search finds a page by its words", () => {
    setup();
    fireEvent.change(
      screen.getByPlaceholderText("Find a setting, e.g. shell"),
      {
        target: { value: "shell" },
      },
    );
    expect(
      within(screen.getByTestId("settings-modal"))
        .getAllByRole("button")
        .filter((b) => b.closest('[role="group"]'))
        .map((b) => b.textContent),
    ).toEqual(["Commands"]);
  });

  it("a lead's menu: When it runs (with its team tasks), no setup steps or own settings", () => {
    setup({ botId: "lead7" });
    expect(screen.queryByRole("group", { name: "How it runs" })).toBeNull();
    expect(
      within(screen.getByRole("group", { name: "The bot" }))
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual([
      "SOUL.md",
      "Skills",
      "Tools and permissions",
      "Commands",
      "Model",
    ]);
    expect(
      within(screen.getByRole("group", { name: "More" }))
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["When it runs"]);
  });

  it("a bot on its team but in no workflow keeps When it runs (conflict C3)", () => {
    setup(
      { botId: "off" },
      {
        bots: [
          ...BOTS,
          // b1 hands on to b5: the line is b1 → b5; b6 is off it.
          {
            id: "b5",
            name: "Next Bot",
            workspaceId: 7,
            subscriptions: [
              { eventType: "bot:local/b1[b1].completed", action: "handOn" },
            ],
          },
          { id: "off", name: "Side Bot", workspaceId: 7 },
        ],
      },
    );
    tab("When it runs");
    expect(current()).toHaveTextContent("When it runs");
  });

  it("Used in: its team, its place and what the team adds, with Open (DASH-338)", async () => {
    const { onOpenInBotsView } = setup();
    window.mainApi.bots.getTeamSettings = jest
      .fn()
      .mockResolvedValue({ workflowName: "Fix bugs" });
    window.mainApi.bots.getTeamValues = jest.fn().mockResolvedValue({
      declared: [{ name: "workFolder", type: "folder" }],
      values: { workFolder: "~/Code/dash" },
    });
    rerenderPage({ botId: "b2" });
    rerenderPage({ botId: "b1", initialTab: "used" });
    tab("Used in");
    const row = await screen.findByText("Kitchen Sink · step 1 of Fix bugs");
    expect(row).toBeInTheDocument();
    expect(screen.getByText("~/Code/dash")).toBeInTheDocument();
    // One team: no W2 warning, no "On N teams", no saving note.
    expect(screen.queryByTestId("used-in-shared-folder")).toBeNull();
    expect(screen.getByTestId("bot-page-status")).not.toHaveTextContent(
      "teams",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Open Inbox Watch on Kitchen Sink" }),
    );
    expect(onOpenInBotsView).toHaveBeenCalledWith(workspaces[0], "b1");
  });

  it("an old Team tasks or Results request opens When it runs", () => {
    setup({ botId: "lead7", initialTab: "team" });
    expect(current()).toHaveTextContent("When it runs");
  });

  it("waiting approvals show above every tab", () => {
    const approval = {
      id: "a1",
      request: {
        botId: "b1",
        toolName: "send_email",
        serverName: "Gmail",
        input: { to: "someone@example.com", subject: "Hi" },
      },
    };
    setup({}, { approvals: [approval] });
    // What it will send, so there's something to decide on.
    expect(screen.getByTestId("approval-preview")).toHaveTextContent(
      "to: someone@example.com",
    );
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    expect(mockContacts.approve).toHaveBeenCalledWith("a1", { allow: true });
  });
});

describe("BotPage unsaved changes (DASH-287)", () => {
  it("the footer counts them; edits wait across pages (one form, kept mounted)", () => {
    setup({ initialTab: "settings" });
    expect(screen.getByTestId("bot-page-changes")).toHaveTextContent(
      "No unsaved changes",
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Discard" })).toBeDisabled();
    const mounts = mockMounts;
    fireEvent.click(screen.getByText("make-dirty"));
    expect(screen.getByTestId("bot-page-changes")).toHaveTextContent(
      "2 unsaved changes",
    );
    tab("Activity");
    tab("Model");
    // No question on switching pages, and the form wasn't remounted.
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(mockMounts).toBe(mounts);
    expect(screen.getByTestId("bot-page-changes")).toHaveTextContent(
      "2 unsaved changes",
    );
  });

  it("Save saves the form; Discard drops the edits (a fresh form)", () => {
    setup({ initialTab: "settings" });
    fireEvent.click(screen.getByText("make-dirty"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mockSave).toHaveBeenCalled();
    const mounts = mockMounts;
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(mockMounts).toBe(mounts + 1);
    expect(screen.getByTestId("bot-page-changes")).toHaveTextContent(
      "No unsaved changes",
    );
  });

  it("closing with unsaved changes asks first; Discard closes", () => {
    const onClose = jest.fn();
    setup({ initialTab: "settings", onClose });
    fireEvent.click(screen.getByText("make-dirty"));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).not.toHaveBeenCalled();
    const modal = screen.getByTestId("confirmation-modal");
    expect(
      within(modal).getByText("Discard unsaved changes?"),
    ).toBeInTheDocument();
    fireEvent.click(within(modal).getByText("Discard"));
    expect(onClose).toHaveBeenCalled();
  });

  it("closing with unsaved changes: Cancel keeps them", () => {
    const onClose = jest.fn();
    setup({ initialTab: "settings", onClose });
    fireEvent.click(screen.getByText("make-dirty"));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Cancel"),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId("bot-page-changes")).toHaveTextContent(
      "2 unsaved changes",
    );
  });

  it("tells the host when Settings has unsaved changes", () => {
    const onDirtyChange = jest.fn();
    setup({ initialTab: "settings", onDirtyChange });
    fireEvent.click(screen.getByText("make-dirty"));
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  it("a failed delete says so and keeps the bot", async () => {
    const { botsApi, onDeleted } = setup({ initialTab: "settings" });
    botsApi.delete.mockRejectedValue(new Error("its folder is in use"));
    fireEvent.click(screen.getByRole("button", { name: "Delete bot…" }));
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Delete"),
    );
    expect(await screen.findByTestId("bot-page-run-status")).toHaveTextContent(
      "Couldn't delete Inbox Watch: its folder is in use.",
    );
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("delete asks first, then removes the bot", async () => {
    const { botsApi, onDeleted } = setup({ initialTab: "settings" });
    fireEvent.click(screen.getByRole("button", { name: "Delete bot…" }));
    const modal = screen.getByTestId("confirmation-modal");
    expect(within(modal).getByText("Delete bot?")).toBeInTheDocument();
    fireEvent.click(within(modal).getByText("Delete"));
    await waitFor(() => expect(botsApi.delete).toHaveBeenCalledWith("b1"));
    expect(onDeleted).toHaveBeenCalledWith("b1");
  });
});

// Lead-workspace release 5 (frames 14, 15, 24): on the Bots page a bot is
// managed, not talked to.
describe("BotPage — manage only (the Bots page)", () => {
  it("no Conversation tab; opens on Activity; a team member is talked to through its lead", () => {
    setup();
    expect(current()).toHaveTextContent("Activity");
    expect(screen.queryByTestId("chat-stub")).toBeNull();
    expect(screen.getByTestId("bot-page-status")).toHaveTextContent(
      "you talk to it through Kitchen Sink Lead",
    );
    expect(
      screen.queryByRole("button", { name: "Open conversation" }),
    ).toBeNull();
  });

  it("a lead, or a bot on no dashboard, keeps Open conversation and has no note", () => {
    setup({ botId: "lead7" });
    expect(
      screen.getByRole("button", { name: "Open conversation" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("bot-page-status")).toHaveTextContent(
      "Lead of Kitchen Sink",
    );
    rerenderPage({ botId: "b2" });
    expect(
      screen.getByRole("button", { name: "Open conversation" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("bot-page-status")).toHaveTextContent(
      "you talk to it directly",
    );
  });
});

test("manage only: a bot whose dashboard is gone is talked to directly", () => {
  setup({ botId: "b4" });
  expect(
    screen.getByRole("button", { name: "Open conversation" }),
  ).toBeInTheDocument();
  expect(screen.getByTestId("bot-page-status")).toHaveTextContent(
    "No dashboard · you talk to it directly",
  );
});

test("a member on a dashboard with no lead says how to give it one", () => {
  setup(
    {
      botId: "b5",
      workspaces: [...workspaces, { id: 11, name: "Calendar" }],
    },
    { bots: [...BOTS, { id: "b5", name: "Cal Bot", workspaceId: 11 }] },
  );
  expect(screen.getByTestId("bot-page-status")).toHaveTextContent(
    "its dashboard has no lead yet",
  );
  expect(
    screen.queryByRole("button", { name: "Open conversation" }),
  ).toBeNull();
});

describe("BotPage — Run now on a team that isn't set up (DASH-119)", () => {
  const folder = {
    id: "b3",
    name: "Workspace Bot",
    workspaceId: 7,
    settings: [{ name: "workFolder", label: "Work folder", required: true }],
    settingValues: {},
  };

  it("doesn't run: says why, and Finish setup opens the bot that needs it", () => {
    const onOpenBot = jest.fn();
    const { botsApi } = setup({ onOpenBot }, { bots: [...BOTS, folder] });
    fireEvent.click(screen.getByRole("button", { name: "Run now" }));
    expect(botsApi.run).not.toHaveBeenCalled();
    expect(screen.getByTestId("bot-page-run-status")).toHaveTextContent(
      "This team can't take work yet: Workspace Bot needs “Work folder” filled in.",
    );
    fireEvent.click(screen.getByTestId("bot-page-run-fix"));
    expect(onOpenBot).toHaveBeenCalledWith("b3", "settings");
  });

  it("the bot that needs it: Finish setup opens its own settings", () => {
    setup({ botId: "b3" }, { bots: [...BOTS, folder] });
    fireEvent.click(screen.getByRole("button", { name: "Run now" }));
    fireEvent.click(screen.getByTestId("bot-page-run-fix"));
    expect(
      screen.getByText("job settings for Workspace Bot"),
    ).toBeInTheDocument();
  });

  it("with no host to open it, asks the app to open that bot's Settings", () => {
    const opened = jest.fn();
    window.addEventListener("dash:open-bot", opened);
    setup({}, { bots: [...BOTS, folder] });
    fireEvent.click(screen.getByRole("button", { name: "Run now" }));
    fireEvent.click(screen.getByTestId("bot-page-run-fix"));
    window.removeEventListener("dash:open-bot", opened);
    expect(opened.mock.calls[0][0].detail).toEqual({
      botId: "b3",
      tab: "settings",
    });
  });

  it("a bot on no dashboard, or a set-up team, runs as before", async () => {
    const { botsApi } = setup({ botId: "b2" }, { bots: [...BOTS, folder] });
    fireEvent.click(screen.getByRole("button", { name: "Run now" }));
    await waitFor(() => expect(botsApi.run).toHaveBeenCalledWith("b2"));
  });
});

describe("BotPage — a Dash team role (DASH-297: every bot opens this window)", () => {
  const TEAM = [
    { id: "dt_l", name: "Dash Lead", role: "dashlead", system: "dash-team" },
    {
      id: "dt_p",
      name: "Planner",
      role: "planner",
      system: "dash-team",
      summary: "Plans the work",
    },
  ];
  // The roles aren't in list(): the window reads listDashTeam.
  async function renderRole(botId) {
    mockContacts = {
      loading: false,
      bots: BOTS,
      approvals: [],
      running: [],
      paused: new Set(),
      budgets: {},
      queued: {},
      lastRuns: {},
      approve: jest.fn(),
      stop: jest.fn(),
      setBotPaused: jest.fn().mockResolvedValue(undefined),
      keepRunning: jest.fn(),
    };
    window.mainApi = {
      bots: {
        listDashTeam: jest.fn().mockResolvedValue(TEAM),
        save: jest.fn(),
        delete: jest.fn(),
        run: jest.fn(),
      },
    };
    render(
      <AppContext.Provider value={{ providers: {} }}>
        <BotPage botId={botId} workspaces={workspaces} onClose={() => {}} />
      </AppContext.Provider>,
    );
    expect(screen.getByTestId("bot-page-missing")).toHaveTextContent(
      "Loading…",
    );
    await screen.findByTestId("bot-page-status");
  }

  it("opens a role from the Dash team: on the Dash team, its own pages, no Delete or Run now", async () => {
    await renderRole("dt_p");
    expect(screen.getByTestId("bot-page-status")).toHaveTextContent(
      "Dash team · you talk to it through the Dash Lead",
    );
    expect(screen.getByText("runs of Planner")).toBeInTheDocument();
    const modal = screen.getByTestId("settings-modal");
    expect(within(modal).queryByText("Delete bot…")).toBeNull();
    expect(within(modal).queryByText("Commands")).toBeNull();
    // Used in: the Dash team, with Open greyed (no dashboard; DASH-338).
    tab("Used in");
    expect(screen.getByText("Dash team · plans")).toBeInTheDocument();
    expect(screen.getByText("Built into Dash")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Open Planner on Dash team" }),
    ).toBeDisabled();
    tab("Activity");
    expect(within(modal).getByText("SOUL.md")).toBeInTheDocument();
    const controls = screen.getByTestId("bot-run-controls");
    expect(
      within(controls).queryByRole("button", { name: "Run now" }),
    ).toBeNull();
    expect(
      within(controls).getByRole("button", { name: "Pause" }),
    ).toBeInTheDocument();
    // A working role is talked to through the Dash Lead.
    expect(
      screen.queryByRole("button", { name: "Open conversation" }),
    ).toBeNull();
  });

  it("a role's edits save from its window (DASH-297 review)", async () => {
    await renderRole("dt_p");
    tab("SOUL.md");
    expect(screen.getByText("soul settings for Planner")).toBeInTheDocument();
    fireEvent.click(screen.getByText("make-dirty"));
    expect(screen.getByTestId("bot-page-changes")).toHaveTextContent("2");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mockSave).toHaveBeenCalled();
    // The form's save goes to bots.save with the role's definition.
    await act(async () => {
      await mockDetailProps.onSave({ id: "dt_p", soul: "Plan well." });
    });
    expect(window.mainApi.bots.save).toHaveBeenCalledWith({
      id: "dt_p",
      soul: "Plan well.",
    });
  });

  it("the Dash Lead's Open conversation opens its conversations", async () => {
    const opened = jest.fn();
    window.addEventListener("dash:open-workspace", opened);
    await renderRole("dt_l");
    fireEvent.click(screen.getByRole("button", { name: "Open conversation" }));
    window.removeEventListener("dash:open-workspace", opened);
    expect(opened.mock.calls[0][0].detail).toEqual({ key: "role:dashlead" });
  });

  it("a bot in neither list no longer exists", async () => {
    await act(async () => {
      window.mainApi = {
        bots: { listDashTeam: jest.fn().mockResolvedValue(TEAM) },
      };
      mockContacts = { ...mockContacts, loading: false, bots: BOTS };
      render(
        <AppContext.Provider value={{ providers: {} }}>
          <BotPage botId="nope" workspaces={workspaces} />
        </AppContext.Provider>,
      );
    });
    expect(screen.getByTestId("bot-page-missing")).toHaveTextContent(
      "This bot no longer exists.",
    );
  });
});
