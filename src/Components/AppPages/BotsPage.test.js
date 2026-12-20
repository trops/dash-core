/**
 * BotsPage — Settings › Bots & teams as the screen map draws it (DASH-340,
 * marks 17, 24, 26–28, call 4 A): every bot once with the teams it's on,
 * the Dash team's bots built in and view only, the picked bot's summary
 * (Edit bot, the teams it's on) and Pause all bots. Kept from the Library
 * board (DASH-317): a team's Setup opens its settings in place; Spending
 * and Activity log at the foot. Before it: DASH-297; lead-workspace release
 * 5; app-navigation NAV-006 / NAV-016.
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

let shown = null;
let linkNonce = 100;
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
  const page = (more = {}) =>
    wrap(
      <AppContext.Provider value={{ providers: {} }}>
        <BotsPage
          workspaces={workspaces}
          dashApi={{ bots: botsApi }}
          onOpenBotInBotsView={onOpenBotInBotsView}
          onOpenWorkspace={onOpenWorkspace}
          onNewBot={onNewBot}
          {...props}
          {...more}
        />
      </AppContext.Provider>,
    );
  const utils = render(page());
  // A team's settings open the way the app opens them now: a team's setup
  // link (the Workflow header's Setup, DASH-118). The summary's team rows
  // have no Setup (John, 2026-12-19, DASH-340).
  shown = (more) => utils.rerender(page(more));
  return { ...utils, botsApi, onOpenBotInBotsView, onOpenWorkspace, onNewBot };
}

const yoursList = () => screen.getByRole("list", { name: "Your bots" });
const builtInList = () => screen.getByRole("list", { name: "Built into Dash" });
const list = () => screen.getByTestId("bots-directory");
const detail = () => screen.getByTestId("bot-detail");
const namesIn = (el) =>
  within(el)
    .queryAllByTestId("bots-directory-row")
    .map((r) => within(r).getAllByRole("button")[0].getAttribute("aria-label"));
const back = () =>
  fireEvent.click(screen.getByRole("button", { name: "\u2190 Bots & teams" }));
// Picks a bot in the list: its summary shows beside it.
const pick = (name) =>
  fireEvent.click(within(list()).getByRole("button", { name }));
const summary = () => screen.getByTestId("bot-summary");
// A bot on each team, to reach the team's Setup from its summary.
const BOT_ON = { "Kitchen Sink": "Inbox Watch", Mail: "Digest" };
// A team's Setup (from the page; back to it first if something's open).
const openTeam = (ws) => {
  const w = workspaces.find((x) => x.name === ws);
  act(() => {
    linkNonce += 1;
    shown({
      teamLink: { workspaceId: w.id, setup: true, nonce: linkNonce },
    });
  });
};
// Edit bot in a bot's summary.
const edit = (name) => {
  pick(name);
  fireEvent.click(screen.getByRole("button", { name: `Edit bot ${name}` }));
};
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

const DASH_TEAM = [
  { id: "dt_p", name: "Planner", role: "planner", system: "dash-team" },
  {
    id: "dt_l",
    name: "Dash Lead",
    role: "dashlead",
    system: "dash-team",
    instructions: "Talks to you about building widgets and bots",
  },
];

describe("BotsPage — every bot once (17)", () => {
  it("'Bots & teams' with Pause all bots and New bot; no + New team", () => {
    const { onNewBot } = setup();
    expect(
      screen.getByRole("heading", { name: "Bots & teams" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+ New bot" }));
    expect(onNewBot).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "+ New team" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Pause all bots" }),
    ).toBeInTheDocument();
    // Search bots and the Team menu.
    expect(screen.getByLabelText("Search bots")).toBeInTheDocument();
    expect(screen.getByLabelText("Team")).toBeInTheDocument();
  });

  it("your bots A to Z, each with Lead or its teams; then Built into Dash", () => {
    mockDashTeam = DASH_TEAM;
    setup();
    expect(namesIn(yoursList())).toEqual([
      "Digest",
      "Inbox Watch",
      "Kitchen Sink Lead",
      "Loose Bot",
    ]);
    const rows = within(yoursList()).getAllByTestId("bots-directory-row");
    expect(rows[0]).toHaveTextContent("Mail");
    expect(rows[1]).toHaveTextContent("Kitchen Sink");
    expect(rows[2]).toHaveTextContent("Lead");
    expect(rows[3]).toHaveTextContent("Not on a dashboard");
    // The Dash team's own section, its lead first.
    expect(namesIn(builtInList())).toEqual(["Dash Lead", "Planner"]);
    expect(builtInList()).toHaveTextContent("Built into Dash");
  });

  it("a bot on several teams is listed once, with each team", () => {
    mockBots = [
      ...MOCK_BOTS,
      { id: "b4", name: "Coder", teams: [9, 7], workspaceId: 9 },
    ];
    setup();
    const names = namesIn(yoursList());
    expect(names.filter((n) => n === "Coder")).toHaveLength(1);
    const row = within(yoursList())
      .getAllByTestId("bots-directory-row")
      .find((r) => r.textContent.includes("Coder"));
    expect(row).toHaveTextContent("Kitchen Sink, Mail");
  });

  it("the Team menu narrows the list to one team's bots; search by name", () => {
    mockDashTeam = DASH_TEAM;
    setup();
    const team = screen.getByLabelText("Team");
    expect(
      within(team)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual([
      "All teams",
      "Calendar",
      "Kitchen Sink",
      "Mail",
      "Not on a dashboard",
      "Built into Dash",
    ]);
    fireEvent.change(team, { target: { value: "7" } });
    expect(namesIn(yoursList())).toEqual(["Inbox Watch", "Kitchen Sink Lead"]);
    expect(builtInList().parentElement).toHaveTextContent(
      "None with this filter.",
    );
    fireEvent.change(team, { target: { value: "11" } });
    expect(yoursList().parentElement).toHaveTextContent(
      "No bots of yours here.",
    );
    fireEvent.change(team, { target: { value: "none" } });
    expect(namesIn(yoursList())).toEqual(["Loose Bot"]);
    fireEvent.change(team, { target: { value: "dash" } });
    expect(namesIn(yoursList())).toEqual([]);
    expect(namesIn(builtInList())).toEqual(["Dash Lead", "Planner"]);
    fireEvent.change(team, { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText("Search bots"), {
      target: { value: "inb" },
    });
    expect(namesIn(yoursList())).toEqual(["Inbox Watch"]);
  });
});

describe("BotsPage — the picked bot's summary (24)", () => {
  it("SOUL.md, Skills, Tools, Model, Spending cap; Edit bot opens its one window", () => {
    setup();
    pick("Inbox Watch");
    const s = summary();
    expect(within(s).getByTestId("bot-summary-name")).toHaveTextContent(
      "Inbox Watch",
    );
    const rows = within(s).getByTestId("bot-summary-rows");
    expect(rows).toHaveTextContent(/SOUL\.md.*Skills.*Tools.*Gmail 3/);
    expect(rows).toHaveTextContent(/Model.*Spending cap.*No cap/);
    fireEvent.click(
      within(s).getByRole("button", { name: "Edit bot Inbox Watch" }),
    );
    opensWindow("b1", "settings");
    fireEvent.click(screen.getByText("stub-close"));
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
    expect(list()).toBeInTheDocument();
  });

  it("On these teams: its place and what the team adds; Open opens that workflow", async () => {
    const { onOpenBotInBotsView } = setup(
      {},
      {
        getTeamSettings: jest
          .fn()
          .mockResolvedValue({ workflowName: "Morning mail" }),
        getTeamValues: jest.fn().mockResolvedValue({
          declared: [
            { name: "repos", type: "table" },
            { name: "workFolder", type: "folder" },
          ],
          values: {
            repos: [{ name: "trops/dash-core" }],
            workFolder: "~/Code/dash",
          },
        }),
      },
    );
    pick("Inbox Watch");
    const teams = within(summary()).getByTestId("bot-summary-teams");
    const row = await within(teams).findByText(
      /Kitchen Sink · (step 1 of Morning mail|not in the workflow)/,
    );
    expect(row).toBeInTheDocument();
    await waitFor(() =>
      expect(teams).toHaveTextContent("Works in dash-core · ~/Code/dash"),
    );
    fireEvent.click(
      within(teams).getByRole("button", {
        name: "Open Inbox Watch on Kitchen Sink",
      }),
    );
    expect(onOpenBotInBotsView).toHaveBeenCalledWith(workspaces[0], "b1");
  });

  it("a lead talks to you for its team; a bot on no dashboard says so", async () => {
    setup({}, { getTeamValues: jest.fn().mockResolvedValue(null) });
    pick("Kitchen Sink Lead");
    expect(
      within(summary()).getByTestId("bot-summary-teams"),
    ).toHaveTextContent(/Kitchen Sink · its lead.*Talks to you for this team/);
    pick("Loose Bot");
    expect(
      within(summary()).getByTestId("bot-summary-teams"),
    ).toHaveTextContent("Not on a dashboard yet.");
  });

  it("warns when two of its teams share a work folder (W2)", async () => {
    mockBots = [...MOCK_BOTS, { id: "b4", name: "Coder", teams: [7, 9] }];
    setup(
      {},
      {
        getTeamValues: jest.fn().mockResolvedValue({
          declared: [{ name: "workFolder", type: "folder" }],
          values: { workFolder: "~/Code/dash" },
        }),
      },
    );
    pick("Coder");
    expect(
      await within(summary()).findByText(
        "Kitchen Sink and Mail both use ~/Code/dash. If both teams run a job at the same time, they can overwrite each other's changes.",
      ),
    ).toBeInTheDocument();
  });
});

describe("BotsPage — application bots are view only (26)", () => {
  it("Built into Dash · view only; Edit bot greyed out with the reason; Open opens the Dash team's Team page (C5)", async () => {
    mockDashTeam = DASH_TEAM;
    setup();
    pick("Planner");
    const s = summary();
    expect(s).toHaveTextContent("Built into Dash · view only");
    expect(within(s).getByTestId("bot-summary-rows")).toHaveTextContent(
      /Skills.*Built in.*Tools.*Dash.*Model.*Set by Dash.*Spending cap.*Set by Dash/,
    );
    const editBtn = within(s).getByRole("button", { name: "Edit bot Planner" });
    expect(editBtn).toBeDisabled();
    fireEvent.click(editBtn);
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
    expect(within(s).getByTestId("bot-summary-teams")).toHaveTextContent(
      /Dash team · plans.*Built into Dash/,
    );
    // Today's "Edit Dash Lead" is gone.
    expect(screen.queryByRole("button", { name: "Edit Dash Lead" })).toBeNull();
    // C5 (John, 2026-12-19): Open opens the Dash team's Team page in place.
    fireEvent.click(
      within(s).getByRole("button", { name: "Open Planner on Dash team" }),
    );
    const page = await screen.findByTestId("dash-team-team-page");
    expect(page).toHaveTextContent("Dash team");
    expect(page).toHaveTextContent("Built into Dash · view only");
    expect(within(page).getByTestId("team-bots")).toHaveTextContent(/Planner/);
    expect(
      within(page).getByRole("button", { name: "Pause team" }),
    ).toBeInTheDocument();
    expect(
      within(page).getByRole("button", { name: "Pause Planner" }),
    ).toBeInTheDocument();
    expect(within(page).getByTestId("dash-team-routed")).toHaveTextContent(
      "Routed via MCP",
    );
    // No model picker: the Dash team's models are set by Dash.
    expect(within(page).queryByText(/model/i)).toBeNull();
  });
});

describe("BotsPage — Pause all bots (call 4 A)", () => {
  it("pauses every bot, then reads Resume all bots", async () => {
    let global = false;
    const pauseAll = jest.fn(async () => (global = true));
    const resumeAll = jest.fn(async () => (global = false));
    setup(
      {},
      {
        getPauseState: jest.fn(async () => ({ global })),
        pauseAll,
        resumeAll,
      },
    );
    const btn = screen.getByRole("button", { name: "Pause all bots" });
    expect(btn).not.toBeDisabled();
    fireEvent.click(btn);
    await waitFor(() => expect(pauseAll).toHaveBeenCalled());
    fireEvent.click(
      await screen.findByRole("button", { name: "Resume all bots" }),
    );
    await waitFor(() => expect(resumeAll).toHaveBeenCalled());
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

  it("a dashboard with no bots is its own team (from a link)", () => {
    setup({ teamLink: { workspaceId: 11, setup: false, nonce: 1 } });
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

describe("BotsPage — Spending and Activity log at the page's foot (kept)", () => {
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

  it("there's no Team leads view or automatic leads switch (27, 28)", () => {
    setup();
    expect(screen.queryByText("Team leads")).toBeNull();
    expect(
      screen.queryByLabelText("Create team leads automatically"),
    ).toBeNull();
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
    opensWindow("b3", "settings");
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

  it("a bot's team row has its team's setup badge; a set-up team's doesn't", () => {
    setup();
    pick("Digest");
    expect(within(summary()).getByTestId("team-setup-badge")).toHaveTextContent(
      "Setup · 1",
    );
    pick("Inbox Watch");
    expect(within(summary()).queryByTestId("team-setup-badge")).toBeNull();
    // What needs you stays on its team's row.
    expect(within(summary()).getByTestId("team-needs-count")).toHaveTextContent(
      "1",
    );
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
