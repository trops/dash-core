/**
 * BotsPage — Settings › Bots (DASH-297): a list column of teams with their
 * bots under them, beside a flat Team settings detail. A team row shows its
 * settings; every bot row (Dash team roles included) opens the bot's
 * settings window. Before it: lead-workspace release 5, frames 14, 15,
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
const teamNames = () =>
  screen
    .getAllByTestId("bots-tree-team")
    .map((t) => t.querySelector("[data-name]").textContent);
const botNames = () =>
  screen
    .queryAllByTestId("bots-tree-bot")
    .map((b) => b.querySelector("[data-name]").textContent);
const teamRow = (name) =>
  within(list()).getByRole("button", { name: `${name}: team settings` });
const botRow = (name) =>
  within(list()).getByRole("button", { name: `${name}: open bot settings` });
const settingsOf = () => screen.getByTestId("team-overview");
const heading = () =>
  within(detail()).getByRole("heading", { level: 1 }).textContent;
const opensWindow = (botId, tab = "activity") => {
  const modal = screen.getByTestId("bot-page-modal");
  expect(modal).toHaveTextContent(`bot page ${botId}`);
  expect(modal).toHaveTextContent(`opens on ${tab}`);
};

afterEach(() => {
  delete window.mainApi;
  mockApprove.mockReset();
  mockRefresh.mockReset();
  mockDashTeam = [];
  mockBots = MOCK_BOTS;
  _resetSetupStore();
});

describe("BotsPage — the list column (DASH-297)", () => {
  it("Bots and + New bot on one row, then search and the status filter", () => {
    const { onNewBot } = setup();
    const pane = screen.getByTestId("bots-page-list-pane");
    expect(
      within(pane).getByRole("heading", { name: "Bots" }),
    ).toBeInTheDocument();
    fireEvent.click(within(pane).getByRole("button", { name: "+ New bot" }));
    expect(onNewBot).toHaveBeenCalledTimes(1);
    expect(within(pane).getByRole("searchbox")).toHaveAttribute(
      "placeholder",
      "Search bots and teams",
    );
    const filter = within(pane).getByRole("radiogroup", { name: "Status" });
    expect(
      within(filter)
        .getAllByRole("radio")
        .map((r) => r.textContent),
    ).toEqual(["All", "Needs you", "Running", "Paused"]);
    // No Manage eyebrow, description band or view switch.
    expect(screen.queryByText("Manage")).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Show" })).toBeNull();
  });

  it("every team shows its bots under it: the lead first with its tag, each with a status dot", () => {
    setup();
    expect(teamNames()).toEqual([
      "Kitchen Sink",
      "Mail",
      "Dashboards with no bots",
      "On no dashboard",
    ]);
    expect(botNames()).toEqual([
      "Kitchen Sink Lead",
      "Inbox Watch",
      "Digest",
      "Calendar",
      "Loose Bot",
    ]);
    const lead = botRow("Kitchen Sink Lead").parentElement;
    expect(lead).toHaveTextContent("Lead");
    const dots = screen
      .getAllByTestId("status-dot")
      .map((d) => d.getAttribute("data-status"));
    // Lead, Inbox Watch, Digest, Loose Bot.
    expect(dots).toEqual(["Idle", "Needs approval", "Running", "Paused"]);
    // Paused is a ring, never the idle dot.
    const [idle, , , paused] = screen.getAllByTestId("status-dot");
    expect(paused.className).toMatch(/border-2/);
    expect(paused.className).not.toEqual(idle.className);
    // A team row: its square icon, its summary and what needs you.
    const kitchen = screen.getAllByTestId("bots-tree-team")[0];
    expect(within(kitchen).getAllByTestId("team-icon")).toHaveLength(1);
    expect(kitchen).toHaveTextContent("1 bot · Kitchen Sink Lead");
    expect(within(kitchen).getByTestId("team-needs-count")).toHaveTextContent(
      "1",
    );
  });

  it("search keeps only the teams and bots that match", () => {
    setup();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "digest" },
    });
    expect(teamNames()).toEqual(["Mail"]);
    expect(botNames()).toEqual(["Digest"]);
  });

  it("status: Needs you / Running / Paused", () => {
    setup();
    fireEvent.click(screen.getByRole("radio", { name: "Paused" }));
    expect(botNames()).toEqual(["Loose Bot"]);
    fireEvent.click(screen.getByRole("radio", { name: "Needs you" }));
    expect(botNames()).toEqual(["Inbox Watch"]);
  });
});

describe("BotsPage — a team shows its Team settings", () => {
  it("opens on the team that needs you: its header, Needs you and its bots", () => {
    const opened = jest.fn();
    window.addEventListener("dash:open-workspace", opened);
    const { onOpenWorkspace } = setup();
    expect(teamRow("Kitchen Sink")).toHaveAttribute("aria-current", "true");
    const s = settingsOf();
    expect(within(s).getByTestId("team-settings-header")).toHaveTextContent(
      /Team settings\s*Kitchen Sink/,
    );
    expect(heading()).toBe("Kitchen Sink");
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
  });

  it("a team row, or its gear, shows that team's settings", () => {
    setup();
    fireEvent.click(teamRow("Mail"));
    expect(heading()).toBe("Mail");
    expect(teamRow("Mail")).toHaveAttribute("aria-current", "true");
    expect(
      within(settingsOf()).getByTestId("nothing-waiting"),
    ).toHaveTextContent("Nothing waiting on you.");
    fireEvent.click(
      within(list()).getByRole("button", {
        name: "Open Kitchen Sink's team settings",
      }),
    );
    expect(heading()).toBe("Kitchen Sink");
    // A team row never opens a bot's window.
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
  });

  it("a dashboard with no bots is its own team; its group lists them", () => {
    setup();
    fireEvent.click(teamRow("Dashboards with no bots"));
    expect(heading()).toBe("Dashboards with no bots");
    expect(settingsOf()).toHaveTextContent("Calendar");
    fireEvent.click(teamRow("Calendar"));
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
    fireEvent.click(teamRow("Mail"));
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
    // Work: the team's shared settings, out of the checklist.
    const work = screen.getByTestId("team-settings-panel");
    expect(work).toHaveTextContent("Shared by every bot on this team.");
    expect(
      within(screen.getByTestId("team-setup-checklist")).queryByTestId(
        "team-settings-panel",
      ),
    ).toBeNull();
    // No box around the checklist's steps or the job settings' rows.
    expect(
      screen.getByTestId("setup-step-settings").parentElement.className,
    ).not.toMatch(/rounded|border/);
    expect(
      screen.getByTestId("team-handoff-setting").parentElement.className,
    ).not.toMatch(/rounded|border/);
  });
});

describe("BotsPage — every bot opens its settings window (DASH-297)", () => {
  const dashTeam = [
    { id: "dt_l", name: "Dash Lead", role: "dashlead", system: "dash-team" },
    { id: "dt_p", name: "Planner", role: "planner", system: "dash-team" },
    { id: "dt_b", name: "Builder", role: "builder", system: "dash-team" },
  ];

  it.each([
    ["a lead", "Kitchen Sink Lead", "lead7", "Kitchen Sink"],
    ["a team's bot", "Inbox Watch", "b1", "Kitchen Sink"],
    ["a bot in another team", "Digest", "b2", "Mail"],
    ["a bot on no dashboard", "Loose Bot", "b3", "On no dashboard"],
    ["the Dash Lead", "Dash Lead", "dt_l", "Dash team"],
    ["a Dash team role", "Planner", "dt_p", "Dash team"],
  ])(
    "%s: one click opens its window over its team's settings",
    (_, name, id, team) => {
      mockDashTeam = dashTeam;
      setup();
      fireEvent.click(botRow(name));
      opensWindow(id);
      expect(heading()).toBe(team);
    },
  );

  it("closing the window leaves its team's settings", () => {
    setup();
    fireEvent.click(botRow("Digest"));
    fireEvent.click(screen.getByText("stub-deleted"));
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
  });

  it("passes Open in Bots view through, and refreshes when the window changes the bot", () => {
    const { onOpenBotInBotsView } = setup();
    fireEvent.click(botRow("Inbox Watch"));
    fireEvent.click(screen.getByText("stub-changed"));
    expect(mockRefresh).toHaveBeenCalled();
    fireEvent.click(screen.getByText("stub-open-bots-view"));
    expect(onOpenBotInBotsView).toHaveBeenCalledWith({ id: 9 }, "b1");
  });

  it("a row in a team's bots table opens that bot's window", () => {
    setup();
    fireEvent.click(
      within(settingsOf()).getByRole("button", { name: "Inbox Watch" }),
    );
    opensWindow("b1");
  });
});

describe("BotsPage — the Dash team's Team settings", () => {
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

  it("is listed first; its row shows its settings: Open conversation, its roles", () => {
    mockDashTeam = dashTeam;
    const opened = jest.fn();
    window.addEventListener("dash:open-workspace", opened);
    setup();
    expect(teamNames()[0]).toBe("Dash team");
    fireEvent.click(teamRow("Dash team"));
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
    fireEvent.click(teamRow("Dash team"));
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

describe("BotsPage — Spending, Activity log and Team leads at the list's foot", () => {
  it("Spending shows beside the list, and a team brings its settings back", async () => {
    setup();
    window.mainApi.bots.spendingSummary = jest.fn().mockResolvedValue({
      month: "2026-10",
      overall: { usd: 0, tokens: 0, planTokens: 0, budget: null, state: "ok" },
      bots: [],
      dashboards: [],
      providers: [],
    });
    fireEvent.click(within(list().parentElement).getByText("Spending"));
    expect(await screen.findByTestId("spending-view")).toBeInTheDocument();
    expect(list()).toBeInTheDocument();
    fireEvent.click(teamRow("Mail"));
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
  it("a bot's window with unsaved edits: another team asks first", () => {
    setup();
    fireEvent.click(botRow("Inbox Watch"));
    fireEvent.click(screen.getByText("stub-dirty"));
    fireEvent.click(teamRow("Mail"));
    const modal = screen.getAllByTestId("confirmation-modal").pop();
    expect(
      within(modal).getByText("Discard unsaved changes?"),
    ).toBeInTheDocument();
    opensWindow("b1");
    fireEvent.click(within(modal).getByText("Discard"));
    expect(heading()).toBe("Mail");
  });

  it("asks before the Activity log replaces it", () => {
    setup();
    fireEvent.click(botRow("Inbox Watch"));
    fireEvent.click(screen.getByText("stub-dirty"));
    fireEvent.click(screen.getByText("Activity log"));
    expect(screen.getByTestId("confirmation-modal")).toBeInTheDocument();
    expect(screen.queryByTestId("audit-log-view")).toBeNull();
  });

  it("a picked bot that's gone (deleted elsewhere) falls back to the default", () => {
    const { rerender } = setup();
    fireEvent.click(botRow("Inbox Watch"));
    opensWindow("b1");
    mockBots = MOCK_BOTS.filter((b) => b.id !== "b1");
    rerender(
      <AppContext.Provider value={{ providers: {} }}>
        <BotsPage
          workspaces={workspaces}
          dashApi={{ bots: window.mainApi.bots }}
        />
      </AppContext.Provider>,
    );
    expect(screen.queryByText("bot page b1")).toBeNull();
    expect(settingsOf()).toBeInTheDocument();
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

  const mailTeam = () =>
    screen
      .getAllByTestId("bots-tree-team")
      .find((t) => within(t).queryByText("Mail"));

  it("the team's row says Setup; a set-up team's doesn't", () => {
    setup();
    expect(
      within(mailTeam()).getByTestId("team-setup-badge"),
    ).toHaveTextContent("Setup · 1");
    const kitchen = screen
      .getAllByTestId("bots-tree-team")
      .find((t) => within(t).queryByText("Kitchen Sink"));
    expect(within(kitchen).queryByTestId("team-setup-badge")).toBeNull();
  });

  it("its settings have the badge and the Set up checklist; a bot's card opens its window on Settings", () => {
    setup();
    fireEvent.click(teamRow("Mail"));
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
    fireEvent.click(teamRow("Mail"));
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
    fireEvent.click(teamRow("Mail"));
    const card = screen.getByTestId("setup-bot-card-b2");
    fireEvent.change(within(card).getByLabelText("Inbox to read"), {
      target: { value: "Primary" },
    });
    expect(screen.getByTestId("team-changes")).toHaveTextContent(
      "Unsaved changes",
    );
  };

  it("a bot on another team asks first; Discard really drops the team's edits", () => {
    setup();
    editMail();
    fireEvent.click(botRow("Inbox Watch"));
    const modal = screen.getByTestId("confirmation-modal");
    expect(modal).toHaveTextContent(
      "Your changes to this team's settings haven't been saved.",
    );
    fireEvent.click(within(modal).getByText("Discard"));
    opensWindow("b1");
    fireEvent.click(screen.getByText("stub-close"));
    // Clean now: back to Mail without a question, its card as saved.
    fireEvent.click(teamRow("Mail"));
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
    fireEvent.click(botRow("Digest"));
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
    opensWindow("b2");
    fireEvent.click(screen.getByText("stub-close"));
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
    expect(screen.getByTestId("team-changes")).toHaveTextContent(
      "Unsaved changes",
    );
    fireEvent.click(teamRow("Kitchen Sink"));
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
    fireEvent.click(teamRow("Mail"));
    const card = screen.getByTestId("setup-bot-card-b2");
    fireEvent.change(within(card).getByLabelText("Inbox to read"), {
      target: { value: "Primary" },
    });
    fireEvent.click(teamRow("Kitchen Sink"));
    const modal = screen.getByTestId("confirmation-modal");
    expect(modal).toHaveTextContent(
      "Your changes to this team's settings haven't been saved.",
    );
    expect(screen.getByTestId("setup-bot-card-b2")).toBeInTheDocument();
    fireEvent.click(within(modal).getByText("Discard"));
    expect(screen.queryByTestId("setup-bot-card-b2")).toBeNull();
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
