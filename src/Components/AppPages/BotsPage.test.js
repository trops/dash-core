/**
 * BotsPage — Settings › Bots & teams as the Library board draws it
 * (DASH-317): a row per team (Setup opens its settings in place), the Dash
 * Lead and each bot on no dashboard (Edit). A bot opens its settings
 * window. Before it: DASH-297; lead-workspace release 5, frames 14, 15,
 * 23–26; app-navigation NAV-006 / NAV-016.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import { AppContext } from "../../Context/App/AppContext";

const mockApprove = jest.fn();
const mockRefresh = jest.fn();
// The Dash team, listed first when a test sets it.
let mockDashTeam = [];
const MOCK_BOTS = [
  {
    id: "lead7",
    name: "Kitchen Sink Lead",
    role: "lead",
    workspaceId: 7,
  },
  {
    id: "b1",
    name: "Inbox Watch",
    workspaceId: 7,
    mcpServers: ["Gmail 3"],
    toolSelections: { "Gmail 3": ["search_emails"] },
    schedules: [{ cron: "0 9 * * *" }],
  },
  { id: "b2", name: "Digest", workspaceId: 9 },
  { id: "b3", name: "Loose Bot", workspaceId: null },
];
let mockBots = MOCK_BOTS;
jest.mock("./useAllBots", () => ({
  useAllBots: () => ({
    loading: false,
    dashTeam: mockDashTeam,
    bots: mockBots,
    statusOf: (id) =>
      ({ b1: "Needs approval", b2: "Running", b3: "Paused" })[id] || "Idle",
    approvals: [
      {
        id: "a1",
        request: { botId: "b1", toolName: "send_email", serverName: "Gmail 3" },
      },
    ],
    approvalsFor: (id) =>
      id === "b1"
        ? [
            {
              id: "a1",
              request: {
                botId: "b1",
                toolName: "send_email",
                serverName: "Gmail 3",
              },
            },
          ]
        : [],
    lastRunOf: () => null,
    approve: mockApprove,
    refresh: mockRefresh,
  }),
}));
jest.mock("../Settings/details/BotDetail", () => ({
  BotDetail: ({ bot, isCreating, onSave, onCancel, onDelete }) => (
    <div data-testid="bot-editor">
      <span>{isCreating ? "creating" : `editing ${bot && bot.name}`}</span>
      <button onClick={() => onSave({ name: "Saved" })}>editor-save</button>
      {onCancel ? <button onClick={onCancel}>editor-cancel</button> : null}
      {onDelete ? <button onClick={onDelete}>editor-delete</button> : null}
    </div>
  ),
}));
jest.mock("../Bots/BotPage", () => ({
  BotPage: ({
    botId,
    initialTab,
    onOpenInBotsView,
    onDeleted,
    onDirtyChange,
    onChanged,
    onClose,
  }) => (
    <div data-testid="bot-page-stub">
      <span>bot page {botId}</span>
      <span>{`opens on ${initialTab}`}</span>
      <button onClick={() => onOpenInBotsView({ id: 9 }, botId)}>
        stub-open-bots-view
      </button>
      <button onClick={() => onDeleted(botId)}>stub-deleted</button>
      <button onClick={onClose}>stub-close</button>
      <button onClick={() => onDirtyChange(true)}>stub-dirty</button>
      <button onClick={() => onChanged()}>stub-changed</button>
    </div>
  ),
}));
jest.mock("../Bots/useSpending", () => ({
  useSpending: () => ({
    summary: {
      month: "2026-10",
      overall: {
        usd: 1.2,
        tokens: 0,
        planTokens: 0,
        budget: null,
        state: "ok",
      },
      bots: [
        {
          id: "b1",
          name: "Inbox Watch",
          usd: 1.2,
          tokens: 0,
          planTokens: 0,
          budget: null,
          state: "ok",
        },
      ],
      dashboards: [],
      providers: [],
    },
    setBudget: jest.fn(),
    keepRunning: jest.fn(),
    reload: jest.fn(),
  }),
}));
jest.mock("../../ComponentManager", () => ({
  ComponentManager: { config: jest.fn(() => null) },
}));

import { BotsPage } from "./BotsPage";
import { _resetSetupStore } from "../Bots/teamSetupStore";

const workspaces = [
  { id: 7, name: "Kitchen Sink" },
  { id: 9, name: "Mail" },
  { id: 11, name: "Calendar" },
];

function setup(props = {}, api = {}, wrap = (page) => page) {
  const botsApi = {
    getSettings: jest.fn().mockResolvedValue({ autoLeads: true }),
    setSettings: jest.fn().mockResolvedValue(true),
    run: jest.fn().mockResolvedValue(true),
    save: jest.fn().mockResolvedValue({ id: "b9" }),
    delete: jest.fn().mockResolvedValue(true),
    ...api,
  };
  window.mainApi = { bots: botsApi };
  const onOpenBotInBotsView = jest.fn();
  const onOpenWorkspace = jest.fn();
  const onNewBot = jest.fn();
  const utils = render(
    wrap(
      <AppContext.Provider value={{ providers: {} }}>
        <BotsPage
          workspaces={workspaces}
          dashApi={{ bots: botsApi }}
          onOpenBotInBotsView={onOpenBotInBotsView}
          onOpenWorkspace={onOpenWorkspace}
          onNewBot={onNewBot}
          {...props}
        />
      </AppContext.Provider>,
    ),
  );
  return { ...utils, botsApi, onOpenBotInBotsView, onOpenWorkspace, onNewBot };
}

const list = () => screen.getByRole("list", { name: "Teams and bots" });
const detail = () => screen.getByTestId("bot-detail");
const rowNames = () =>
  within(list())
    .getAllByTestId("bots-board-row")
    .map((r) => r.querySelector("[data-name]").textContent);
const rowOf = (name) =>
  within(list())
    .getAllByTestId("bots-board-row")
    .find((r) => r.querySelector("[data-name]").textContent === name);
const back = () =>
  fireEvent.click(screen.getByRole("button", { name: "\u2190 Bots & teams" }));
// A team's Setup (from the page; back to it first if something's open).
const openTeam = (ws) => {
  if (screen.queryByRole("button", { name: "\u2190 Bots & teams" })) back();
  fireEvent.click(screen.getByRole("button", { name: `Set up ${ws} team` }));
};
const edit = (name) =>
  fireEvent.click(screen.getByRole("button", { name: `Edit ${name}` }));
const settingsOf = () => screen.getByTestId("team-overview");
const heading = () =>
  within(detail()).getByRole("heading", { level: 1 }).textContent;
const opensWindow = (botId, tab = "activity") => {
  const modal = screen.getByTestId("bot-page-modal");
  expect(modal).toHaveTextContent(`bot page ${botId}`);
  expect(modal).toHaveTextContent(`opens on ${tab}`);
};
// A bot of the open team: its row in the team's bots table.
const teamBot = (name) =>
  fireEvent.click(within(settingsOf()).getByRole("button", { name }));

afterEach(() => {
  delete window.mainApi;
  mockApprove.mockReset();
  mockRefresh.mockReset();
  mockDashTeam = [];
  mockBots = MOCK_BOTS;
  _resetSetupStore();
});

describe("BotsPage — the Library board (DASH-317)", () => {
  it("'Bots & teams' with + New team (and the kept + New bot); no search or filter", () => {
    const onNewTeam = jest.fn();
    const { onNewBot } = setup({ onNewTeam });
    expect(
      screen.getByRole("heading", { name: "Bots & teams" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+ New team" }));
    expect(onNewTeam).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "+ New bot" }));
    expect(onNewBot).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    // Nothing open until a row is picked.
    expect(screen.queryByTestId("bot-detail")).toBeNull();
  });

  it("a row per team (its lead and dashboard), then the Dash Lead and each bot on no dashboard", () => {
    mockDashTeam = [
      { id: "dt_l", name: "Dash Lead", role: "dashlead", system: "dash-team" },
    ];
    setup();
    expect(rowNames()).toEqual([
      "Kitchen Sink team",
      "Mail team",
      "Calendar team",
      "Dash Lead",
      "Loose Bot",
    ]);
    expect(rowOf("Kitchen Sink team")).toHaveTextContent(
      "lead Kitchen Sink Lead · on Kitchen Sink",
    );
    expect(rowOf("Calendar team")).toHaveTextContent("on Calendar");
    // What needs you stays on its team's row.
    expect(
      within(rowOf("Kitchen Sink team")).getByTestId("team-needs-count"),
    ).toHaveTextContent("1");
    // Teams have Setup; the Dash Lead and a bot have Edit.
    expect(
      within(rowOf("Mail team")).getByRole("button", {
        name: "Set up Mail team",
      }),
    ).toBeInTheDocument();
    expect(
      within(rowOf("Dash Lead")).getByRole("button", {
        name: "Edit Dash Lead",
      }),
    ).toBeInTheDocument();
  });

  it("Edit on a bot on no dashboard opens its settings window", () => {
    setup();
    edit("Loose Bot");
    opensWindow("b3");
    fireEvent.click(screen.getByText("stub-close"));
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
    expect(list()).toBeInTheDocument();
  });
});

describe("BotsPage — Setup opens a team's settings in place", () => {
  it("its header, Needs you and its bots; ← Bots & teams goes back", () => {
    const opened = jest.fn();
    window.addEventListener("dash:open-workspace", opened);
    const { onOpenWorkspace } = setup();
    openTeam("Kitchen Sink");
    const s = settingsOf();
    expect(within(s).getByTestId("team-settings-header")).toHaveTextContent(
      /Team settings\s*Kitchen Sink/,
    );
    expect(heading()).toBe("Kitchen Sink");
    // Its setup is shown (the board's Setup).
    expect(within(s).getByTestId("team-setup")).toBeInTheDocument();
    // What needs you: a card with its buttons, answered here (DASH-124).
    const needs = within(s).getByTestId("team-needs-section");
    expect(
      within(needs).getByRole("button", { name: "Allow once" }),
    ).toBeInTheDocument();
    // The bots' table: how each runs, its status and this month.
    expect(within(s).getByTestId("team-bots-section")).toHaveTextContent(
      /Inbox Watch.*On a schedule.*Needs approval.*\$1\.20/,
    );
    fireEvent.click(
      within(s).getByRole("button", { name: "Open conversation" }),
    );
    window.removeEventListener("dash:open-workspace", opened);
    expect(opened.mock.calls[0][0].detail).toEqual({ key: "lead:lead7" });
    fireEvent.click(within(s).getByRole("button", { name: "Open dashboard" }));
    expect(onOpenWorkspace).toHaveBeenCalledWith(workspaces[0]);
    back();
    expect(screen.queryByTestId("bot-detail")).toBeNull();
    expect(list()).toBeInTheDocument();
  });

  it("another team's Setup shows that team", () => {
    setup();
    openTeam("Mail");
    expect(heading()).toBe("Mail");
    expect(
      within(settingsOf()).getByTestId("nothing-waiting"),
    ).toHaveTextContent("Nothing waiting on you.");
    openTeam("Kitchen Sink");
    expect(heading()).toBe("Kitchen Sink");
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
  });

  it("a dashboard with no bots is its own team", () => {
    setup();
    openTeam("Calendar");
    expect(heading()).toBe("Calendar");
  });

  it("flat sections in order: Needs you, Set up, Work, How jobs run, Team skills, then the bots", async () => {
    mockBots = MOCK_BOTS.map((b) =>
      b.id === "b2"
        ? {
            ...b,
            settings: [
              { name: "inbox", label: "Inbox to read", required: true },
            ],
            settingValues: {},
          }
        : b,
    );
    setup(
      {},
      {
        getTeamSettings: jest.fn().mockResolvedValue({}),
        getTeamValues: jest.fn().mockResolvedValue({
          declared: [{ name: "repos", label: "Repos" }],
          values: { repos: "trops/dash-core" },
        }),
      },
    );
    window.mainApi.skills = {
      list: jest.fn().mockResolvedValue([]),
      setTeamSkills: jest.fn(),
    };
    openTeam("Mail");
    await screen.findByTestId("team-settings-panel");
    await screen.findByTestId("team-skills");
    const sections = within(settingsOf())
      .getAllByRole("region")
      .map((r) => r.getAttribute("aria-label"));
    expect(sections).toEqual([
      "Needs you",
      "Set up",
      "Work",
      "How jobs run",
      "Skills",
      "Bots on this team",
    ]);
    const work = screen.getByTestId("team-settings-panel");
    expect(work).toHaveTextContent("Shared by every bot on this team.");
  });
});

describe("BotsPage — every bot opens its settings window", () => {
  it.each([
    ["a team's bot", "Inbox Watch", "b1", "Kitchen Sink"],
    ["a bot in another team", "Digest", "b2", "Mail"],
  ])(
    "%s: from its team's bots table, over its team's settings",
    (_, name, id, team) => {
      setup();
      openTeam(team);
      teamBot(name);
      opensWindow(id);
      expect(heading()).toBe(team);
    },
  );

  it("closing the window leaves its team's settings", () => {
    setup();
    openTeam("Mail");
    teamBot("Digest");
    fireEvent.click(screen.getByText("stub-deleted"));
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
    expect(heading()).toBe("Mail");
  });

  it("passes Open in Bots view through, and refreshes when the window changes the bot", () => {
    const { onOpenBotInBotsView } = setup();
    openTeam("Kitchen Sink");
    teamBot("Inbox Watch");
    fireEvent.click(screen.getByText("stub-changed"));
    expect(mockRefresh).toHaveBeenCalled();
    fireEvent.click(screen.getByText("stub-open-bots-view"));
    expect(onOpenBotInBotsView).toHaveBeenCalledWith({ id: 9 }, "b1");
  });
});

describe("BotsPage — the Dash team (Edit on the Dash Lead)", () => {
  const dashTeam = [
    { id: "dt_l", name: "Dash Lead", role: "dashlead", system: "dash-team" },
    {
      id: "dt_p",
      name: "Planner",
      role: "planner",
      system: "dash-team",
      paused: true,
    },
  ];

  it("opens the Dash team's settings: Open conversation, its roles", () => {
    mockDashTeam = dashTeam;
    const opened = jest.fn();
    window.addEventListener("dash:open-workspace", opened);
    setup();
    edit("Dash Lead");
    const s = screen.getByTestId("dash-team-settings");
    expect(heading()).toBe("Dash team");
    fireEvent.click(
      within(s).getByRole("button", { name: "Open conversation" }),
    );
    window.removeEventListener("dash:open-workspace", opened);
    expect(opened.mock.calls[0][0].detail).toEqual({ key: "role:dashlead" });
    const roles = within(s).getAllByTestId("dash-team-role");
    expect(roles.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Dash Lead"),
      expect.stringContaining("Planner"),
    ]);
    expect(roles[1]).toHaveTextContent("Paused");
  });

  it("a role opens its window; its arrow shows its panel here, and Edit opens the window on its settings", () => {
    mockDashTeam = dashTeam;
    setup();
    edit("Dash Lead");
    const s = screen.getByTestId("dash-team-settings");
    fireEvent.click(
      within(s).getByRole("button", { name: "Planner: open bot settings" }),
    );
    opensWindow("dt_p");
    fireEvent.click(
      within(s).getByRole("button", { name: "Planner: model and last run" }),
    );
    const panel = within(s).getByTestId("dash-team-panel");
    fireEvent.click(within(panel).getByRole("button", { name: "Edit" }));
    opensWindow("dt_p", "settings");
  });
});

describe("BotsPage — Spending, Activity log and Team leads at the page's foot (kept)", () => {
  it("Spending opens in place; ← Bots & teams goes back", async () => {
    setup();
    window.mainApi.bots.spendingSummary = jest.fn().mockResolvedValue({
      month: "2026-10",
      overall: { usd: 0, tokens: 0, planTokens: 0, budget: null, state: "ok" },
      bots: [],
      dashboards: [],
      providers: [],
    });
    fireEvent.click(screen.getByText("Spending"));
    expect(await screen.findByTestId("spending-view")).toBeInTheDocument();
    openTeam("Mail");
    expect(screen.queryByTestId("spending-view")).toBeNull();
    expect(heading()).toBe("Mail");
  });

  it("Activity log shows every bot's log", async () => {
    setup();
    window.mainApi.bots.auditLog = jest
      .fn()
      .mockResolvedValue({ entries: [], more: false });
    fireEvent.click(screen.getByText("Activity log"));
    expect(await screen.findByTestId("audit-log-view")).toBeInTheDocument();
  });

  it("Settings' menu opens a view and hears which one shows (DASH-343)", async () => {
    window.mainApi = {
      bots: {
        auditLog: jest.fn().mockResolvedValue({ entries: [], more: false }),
      },
    };
    const onViewChange = jest.fn();
    const { rerender } = render(
      <AppContext.Provider value={{ providers: {} }}>
        <BotsPage
          workspaces={workspaces}
          viewLink={{ view: "log", nonce: 1 }}
          onViewChange={onViewChange}
        />
      </AppContext.Provider>,
    );
    expect(await screen.findByTestId("audit-log-view")).toBeInTheDocument();
    expect(onViewChange).toHaveBeenLastCalledWith("log");
    rerender(
      <AppContext.Provider value={{ providers: {} }}>
        <BotsPage
          workspaces={workspaces}
          viewLink={{ view: null, nonce: 2 }}
          onViewChange={onViewChange}
        />
      </AppContext.Provider>,
    );
    await waitFor(() =>
      expect(screen.queryByTestId("audit-log-view")).toBeNull(),
    );
    expect(onViewChange).toHaveBeenLastCalledWith(null);
  });

  it("Team leads turns automatic team leads on and off", async () => {
    const { botsApi } = setup();
    fireEvent.click(screen.getByText("Team leads"));
    const box = await screen.findByLabelText("Create team leads automatically");
    expect(screen.getByTestId("auto-leads-setting")).toContainElement(box);
    expect(box).toBeChecked();
    fireEvent.click(box);
    expect(botsApi.setSettings).toHaveBeenCalledWith({ autoLeads: false });
  });
});

describe("BotsPage — unsaved changes (NAV-016 AC3, DASH-128)", () => {
  it("a bot's window with unsaved edits: going back asks first", () => {
    setup();
    openTeam("Kitchen Sink");
    teamBot("Inbox Watch");
    fireEvent.click(screen.getByText("stub-dirty"));
    back();
    const modal = screen.getAllByTestId("confirmation-modal").pop();
    expect(
      within(modal).getByText("Discard unsaved changes?"),
    ).toBeInTheDocument();
    opensWindow("b1");
    fireEvent.click(within(modal).getByText("Discard"));
    expect(screen.queryByTestId("bot-detail")).toBeNull();
  });

  it("a picked bot that's gone (deleted elsewhere) closes its window", () => {
    const { rerender } = setup();
    edit("Loose Bot");
    opensWindow("b3");
    mockBots = MOCK_BOTS.filter((b) => b.id !== "b3");
    rerender(
      <AppContext.Provider value={{ providers: {} }}>
        <BotsPage
          workspaces={workspaces}
          dashApi={{ bots: window.mainApi.bots }}
        />
      </AppContext.Provider>,
    );
    expect(screen.queryByText("bot page b3")).toBeNull();
    expect(list()).toBeInTheDocument();
  });
});

describe("BotsPage — setup status (DASH-119, DASH-120)", () => {
  const needy = {
    id: "b2",
    name: "Digest",
    workspaceId: 9,
    settings: [{ name: "inbox", label: "Inbox to read", required: true }],
    settingValues: {},
  };
  beforeEach(() => {
    mockBots = MOCK_BOTS.map((b) => (b.id === "b2" ? needy : b));
  });

  it("the team's row has its setup badge; a set-up team's doesn't", () => {
    setup();
    expect(
      within(rowOf("Mail team")).getByTestId("team-setup-badge"),
    ).toHaveTextContent("Setup · 1");
    expect(
      within(rowOf("Kitchen Sink team")).queryByTestId("team-setup-badge"),
    ).toBeNull();
  });

  it("its settings have the badge and the Set up checklist; a bot's card opens its window on Settings", () => {
    setup();
    openTeam("Mail");
    const s = settingsOf();
    expect(within(s).getByTestId("team-setup-badge")).toHaveTextContent(
      "Setup · 1 bot needs you",
    );
    const card = within(s).getByTestId("setup-bot-card-b2");
    expect(card).toHaveTextContent("1 to fill in");
    fireEvent.click(
      within(card).getByRole("button", { name: "Open Digest's settings ›" }),
    );
    opensWindow("b2", "settings");
  });

  it("a bot card's edit saves from the page's one Save bar", async () => {
    const { botsApi } = setup();
    openTeam("Mail");
    const card = screen.getByTestId("setup-bot-card-b2");
    fireEvent.change(within(card).getByLabelText("Inbox to read"), {
      target: { value: "Primary" },
    });
    expect(screen.queryByTestId("setup-unsaved-bar")).toBeNull();
    const bar = screen.getByTestId("team-save-bar");
    fireEvent.click(within(bar).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(botsApi.save).toHaveBeenCalledWith({
        id: "b2",
        settingValues: { inbox: "Primary" },
      }),
    );
  });

  const editMail = () => {
    openTeam("Mail");
    const card = screen.getByTestId("setup-bot-card-b2");
    fireEvent.change(within(card).getByLabelText("Inbox to read"), {
      target: { value: "Primary" },
    });
    expect(screen.getByTestId("team-changes")).toHaveTextContent(
      "Unsaved changes",
    );
  };

  it("another team asks first; Discard really drops the team's edits", () => {
    setup();
    editMail();
    back();
    const modal = screen.getByTestId("confirmation-modal");
    expect(modal).toHaveTextContent(
      "Your changes to this team's settings haven't been saved.",
    );
    fireEvent.click(within(modal).getByText("Discard"));
    // Clean now: back to Mail without a question, its card as saved.
    openTeam("Mail");
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    expect(
      within(screen.getByTestId("setup-bot-card-b2")).getByLabelText(
        "Inbox to read",
      ),
    ).toHaveValue("");
    expect(screen.getByTestId("team-changes")).toHaveTextContent(
      "No unsaved changes",
    );
  });

  it("the team's own bot opens over its edits; after the window closes, leaving still asks", () => {
    setup();
    editMail();
    teamBot("Digest");
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    opensWindow("b2");
    fireEvent.click(screen.getByText("stub-close"));
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
    expect(screen.getByTestId("team-changes")).toHaveTextContent(
      "Unsaved changes",
    );
    back();
    expect(screen.getByTestId("confirmation-modal")).toHaveTextContent(
      "Your changes to this team's settings haven't been saved.",
    );
    expect(heading()).toBe("Mail");
  });

  it("tells the Settings window it has unsaved changes, so closing asks", () => {
    const setDirty = jest.fn();
    const { SettingsLeaveGuard } = require("../Settings/settingsLeaveGuard");
    setup({}, {}, (page) => (
      <SettingsLeaveGuard.Provider value={{ setDirty }}>
        {page}
      </SettingsLeaveGuard.Provider>
    ));
    expect(setDirty).toHaveBeenLastCalledWith(false);
    editMail();
    expect(setDirty).toHaveBeenLastCalledWith(true);
  });

  it("asks before leaving a team with unsaved settings", () => {
    setup();
    openTeam("Mail");
    const card = screen.getByTestId("setup-bot-card-b2");
    fireEvent.change(within(card).getByLabelText("Inbox to read"), {
      target: { value: "Primary" },
    });
    back();
    const modal = screen.getByTestId("confirmation-modal");
    expect(modal).toHaveTextContent(
      "Your changes to this team's settings haven't been saved.",
    );
    expect(screen.getByTestId("setup-bot-card-b2")).toBeInTheDocument();
    fireEvent.click(within(modal).getByText("Discard"));
    expect(screen.queryByTestId("setup-bot-card-b2")).toBeNull();
    openTeam("Kitchen Sink");
    expect(heading()).toBe("Kitchen Sink");
  });
});

describe("BotsPage — a team's setup from elsewhere (DASH-118)", () => {
  it("picks the team and scrolls to its setup", () => {
    const scroll = jest.fn();
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scroll;
    try {
      setup({ teamLink: { workspaceId: 9, setup: true, nonce: 1 } });
      expect(heading()).toBe("Mail");
      expect(
        within(settingsOf()).getByTestId("team-setup"),
      ).toBeInTheDocument();
      expect(scroll).toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = was;
    }
  });
});
