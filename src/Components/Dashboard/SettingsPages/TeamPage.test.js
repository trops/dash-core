/**
 * Dashboard settings › Team (DASH-334; screen map marks 16, 52–56;
 * app-navigation NAV-016 AC18). It replaces the Bots page, so the Bots
 * page's tests moved here: every bot opens its window, Open workflow,
 * Export team, Publish team… and the registry sign-in. New: the tiles'
 * setup dots, Shared values, Team skills and the Budget card.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  act,
  waitFor,
  within,
} from "@testing-library/react";
import { TeamPage, botRoles, setupReason } from "./TeamPage";
import { _resetSetupStore } from "../../Bots/teamSetupStore";

jest.mock("../../Bots/PublishBotDialog", () => ({
  PublishBotDialog: ({ preview }) => (
    <div data-testid="publish-dialog">{`publish:${preview.title}`}</div>
  ),
}));
// The bot window (DASH-323): a stand-in that shows which bot and tab it
// was opened on, and its ✕.
jest.mock("../../Bots/BotPageModal", () => ({
  BotPageModal: ({ request, onClose, workspaces }) =>
    request ? (
      <div data-testid="bot-page-modal">
        {`bot:${request.botId} tab:${request.tab} dashboards:${workspaces.length}`}
        <button onClick={onClose}>Close bot window</button>
      </div>
    ) : null,
}));
let mockGateOpen = false;
jest.mock("../../../hooks/useRegistryAuthGate", () => ({
  useRegistryAuthGate: () => ({
    ensureAuthed: jest.fn(async () => true),
    authGate: <div data-testid="registry-auth-gate" />,
    isAuthGateOpen: mockGateOpen,
  }),
}));

const workspace = { id: 7, name: "Kitchen Sink", layout: [] };
const workspaces = [workspace, { id: 9, name: "Sales", layout: [] }];

const lead = {
  id: "lead_7",
  name: "Kitchen Sink Lead",
  role: "lead",
  workspaceId: "7",
};
// Inbox Watch hands on to Notifier: the workflow is Inbox Watch → Notifier.
const inbox = {
  id: "b1",
  name: "Inbox Watch",
  instructions: "x",
  workspaceId: "7",
  settings: [{ name: "inbox", label: "Inbox", type: "text", required: true }],
};
const notifier = {
  id: "b2",
  name: "Notifier",
  instructions: "x",
  workspaceId: 7,
  subscriptions: [
    { eventType: "bot:inbox-watch[b1].completed", action: "handOn" },
  ],
};
const loner = { id: "b5", name: "Loner", instructions: "x", workspaceId: "7" };
const allBots = [
  inbox,
  notifier,
  loner,
  { id: "b3", name: "Sales Bot", instructions: "x", workspaceId: "9" },
  { id: "b4", name: "Loose", instructions: "x", workspaceId: null },
];

const DECLARED = [
  { name: "workRoot", label: "Work folder", type: "folder" },
  { name: "baseBranch", label: "Base branch", type: "text" },
  { name: "approvePlans", label: "Approve plans first", type: "boolean" },
  { name: "mergeWhenGreen", label: "Merge when CI is green", type: "boolean" },
];

let mockAllTeams = false;
let mockTeamOff = false;

function setup({
  bots = [lead, ...allBots],
  running = [],
  paused = [],
  approvals = [],
  onOpenBotsView = jest.fn(),
  declared = DECLARED,
  values = { workRoot: "~/Code/dash", baseBranch: "master" },
  check = { ok: true, problems: [] },
  skills = [
    { name: "repo-map", problems: [], teams: [{ workspaceId: "7" }] },
    { name: "writing-tests", problems: [], teams: [] },
    { name: "broken", problems: ["x"], teams: [] },
  ],
  budget = { amount: 50, period: "month" },
  spend = { b1: 1.2, b2: 3.1 },
  props = {},
  otherTeams = {},
  registry = [],
  usedBy = {},
} = {}) {
  let team = { declared, values };
  let caps = budget;
  let skillList = skills;
  const api = {
    list: jest.fn().mockResolvedValue(bots),
    listRunning: jest.fn().mockResolvedValue(running),
    getPauseState: jest.fn().mockResolvedValue({ global: false, bots: paused }),
    listApprovals: jest.fn().mockResolvedValue(approvals),
    getRuns: jest.fn().mockResolvedValue([]),
    onRunActive: jest.fn(() => "l1"),
    onApprovalPending: jest.fn(() => "l2"),
    onStream: jest.fn(() => "l3"),
    removeListener: jest.fn(),
    exportTeam: jest.fn().mockResolvedValue({
      saved: true,
      filePath: "/tmp/Kitchen Sink.dashteam.json",
      members: 2,
      notIncluded: [],
    }),
    previewPublish: jest.fn().mockResolvedValue({ title: "Kitchen Sink" }),
    publish: jest.fn(),
    checkSetup: jest.fn().mockResolvedValue(check),
    getTeamValues: jest.fn(async (id) =>
      String(id) === "7"
        ? { declared: team.declared, values: team.values, usedBy }
        : otherTeams[String(id)] || { declared: [], values: {} },
    ),
    save: jest.fn(async (def) => def),
    // Team tasks via MCP (DASH-338: on this page now).
    getTeamSettings: jest.fn(async () => ({
      takesMcpTasks: false,
      mcpTasksOff: mockTeamOff,
    })),
    getMcpBotSettings: jest.fn(async () => ({
      allTeams: mockAllTeams,
      teams: [],
      teamsOff: mockTeamOff ? ["7"] : [],
    })),
    getApprovalWaitHours: jest.fn(async () => 4),
    setTakesMcpTasks: jest.fn(async () => ({})),
    setTakesMcpBots: jest.fn(async () => ({})),
    setAsksTaskPassphrase: jest.fn(async () => ({})),
    setApprovalWaitHours: jest.fn(async () => ({})),
    searchRegistry: jest.fn(async () => registry),
    setTeamValues: jest.fn(async (_id, { values: v }) => {
      team = { ...team, values: { ...team.values, ...v } };
      return { declared: team.declared, values: team.values };
    }),
    spendingSummary: jest.fn(async () => ({
      month: "2026-12",
      bots: [],
      dashboards: caps
        ? [
            {
              id: "7",
              name: "Kitchen Sink",
              budget: caps.amount,
              period: caps.period,
            },
          ]
        : [],
    })),
    setBudget: jest.fn(async (_scope, _id, cap) => {
      caps = cap;
    }),
    spendingForPeriod: jest.fn(async (_id, period) => ({
      period,
      team: { usd: 0 },
      bots: Object.entries(spend).map(([id, usd]) => ({
        id,
        name: id,
        usd: period === "day" ? usd / 2 : usd,
      })),
    })),
  };
  const skillsApi = {
    list: jest.fn(async () => skillList),
    setTeamSkills: jest.fn(async (ws, names, always) => {
      skillList = skillList.map((s) => {
        const was = s.teams.find((t) => String(t.workspaceId) === String(ws));
        const on = always ? always.includes(s.name) : !!(was && was.always);
        return {
          ...s,
          teams: names.includes(s.name)
            ? [{ workspaceId: String(ws), ...(on ? { always: true } : {}) }]
            : s.teams.filter((t) => String(t.workspaceId) !== String(ws)),
        };
      });
      return { skills: names };
    }),
    onChanged: jest.fn(() => () => {}),
  };
  window.mainApi = { bots: api, skills: skillsApi };
  const saveRef = { current: null };
  const onChangeCount = jest.fn();
  render(
    <TeamPage
      workspace={workspace}
      workspaces={workspaces}
      onOpenBotsView={onOpenBotsView}
      saveRef={saveRef}
      onChangeCount={onChangeCount}
      {...props}
    />,
  );
  return { api, skillsApi, onOpenBotsView, saveRef, onChangeCount };
}

const card = (testId) => screen.getByTestId(testId);
const lastCount = (fn) => fn.mock.calls[fn.mock.calls.length - 1][0];

beforeEach(() => {
  _resetSetupStore();
});
afterEach(() => {
  delete window.mainApi;
  mockGateOpen = false;
});

describe("botRoles / setupReason", () => {
  it("names where each bot works: Lead, its step, or not in the workflow", () => {
    expect(botRoles([lead, inbox, notifier, loner], null)).toEqual({
      lead_7: "Lead",
      b1: "Step 1",
      b2: "Step 2",
      b5: "Not in the workflow",
    });
  });

  it("says what a bot needs: settings, then what Check setup found", () => {
    expect(setupReason(null)).toBeNull();
    expect(setupReason({ missing: [], problems: [] })).toBeNull();
    expect(
      setupReason({
        missing: [{ name: "inbox", label: "Inbox" }],
        problems: ["Slack has no account"],
      }),
    ).toBe("“Inbox”; Slack has no account");
  });
});

// A title's words, without its ⓘ button.
const titleText = (h) => {
  const c = h.cloneNode(true);
  c.querySelectorAll("button").forEach((b) => b.remove());
  return c.textContent;
};

describe("TeamPage — the cards, in every state", () => {
  it("draws Bots, Shared values, Team skills and Budget, then Export and Publish", async () => {
    setup();
    await screen.findByText("Inbox Watch");
    const titles = screen
      .getAllByTestId("card-title-row")
      .map((r) => titleText(r.querySelector("h3")));
    expect(titles).toEqual(["Bots", "Shared values", "Team skills", "Budget"]);
    expect(screen.getByText("Export team")).toBeInTheDocument();
    expect(screen.getByText("Publish team…")).toBeInTheDocument();
  });

  it("an empty team keeps every card, each saying it's empty", async () => {
    setup({ bots: [], declared: [], skills: [], budget: null, spend: {} });
    expect(
      await screen.findByText("No bots on this dashboard yet"),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/^No shared values yet\. Add one for anything/),
    ).toBeInTheDocument();
    // "Show how bots use it" stays, off (79).
    expect(screen.getByText("Show how bots use it")).toBeDisabled();
    expect(screen.getByText("+ Add a shared value")).toBeInTheDocument();
    expect(await screen.findByText("No skills yet.")).toBeInTheDocument();
    expect(screen.getByText("+ New skill")).toBeInTheDocument();
    expect(screen.getByLabelText("Team budget")).toHaveValue("");
    expect(screen.getByText("Open workflow")).toBeInTheDocument();
    expect(screen.getByText("Export team")).toBeInTheDocument();
    expect(screen.getByText("Publish team…")).toBeInTheDocument();
  });
});

describe("TeamPage — Bots (55, 56)", () => {
  it("lists only this dashboard's bots, the lead first, as tiles with where each works", async () => {
    setup();
    await screen.findByText("Inbox Watch");
    const labels = within(card("team-bots"))
      .getAllByRole("button")
      .filter(
        (b) =>
          b.dataset.testid && b.dataset.testid.startsWith("selectable-card-"),
      )
      .map((b) => b.dataset.testid.replace("selectable-card-", ""));
    expect(labels).toEqual([
      "Kitchen Sink Lead",
      "Inbox Watch",
      "Notifier",
      "Loner",
    ]);
    expect(screen.queryByText("Sales Bot")).toBeNull();
    expect(screen.queryByText("Loose")).toBeNull();
    expect(screen.getByText("Lead")).toBeInTheDocument();
    expect(screen.getByText("Step 2")).toBeInTheDocument();
    expect(screen.getByText("Not in the workflow")).toBeInTheDocument();
  });

  // D8c (John 2026-12-16: "Team page, lead's tile"): the lead isn't a
  // workflow step, so its tile is where it's turned off.
  it("the lead's tile turns the lead off; other tiles don't have it", async () => {
    const { api } = setup();
    await screen.findByText("Inbox Watch");
    api.setLeadEnabled = jest.fn(async () => ({}));
    const tile = screen.getByTestId("team-lead-tile");
    expect(within(tile).getByText("Kitchen Sink Lead")).toBeInTheDocument();
    expect(
      within(card("team-bots")).getAllByRole("button", {
        name: "Turn off lead",
      }),
    ).toHaveLength(1);
    fireEvent.click(
      within(tile).getByRole("button", { name: "Turn off lead" }),
    );
    await waitFor(() =>
      expect(api.setLeadEnabled).toHaveBeenCalledWith(7, false, "Kitchen Sink"),
    );
  });

  it("a bot that isn't idle says so, as the Bots page did", async () => {
    setup({ running: [{ id: "b5", name: "Loner" }] });
    expect(
      await screen.findByText("Not in the workflow · Running"),
    ).toBeInTheDocument();
  });

  it("Open workflow sits in the Bots card's header and hands off with no bot (DASH-323)", async () => {
    const { onOpenBotsView } = setup();
    await screen.findByText("Inbox Watch");
    const head = within(card("team-bots")).getByTestId("card-title-row");
    fireEvent.click(within(head).getByText("Open workflow"));
    expect(onOpenBotsView).toHaveBeenCalledTimes(1);
    expect(onOpenBotsView.mock.calls[0]).toHaveLength(0);
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
  });

  it("a tile opens that bot's window, on its settings; the lead's too", async () => {
    setup();
    fireEvent.click(await screen.findByTestId("selectable-card-Notifier"));
    expect(screen.getByTestId("bot-page-modal")).toHaveTextContent(
      "bot:b2 tab:settings dashboards:2",
    );
    fireEvent.click(screen.getByText("Close bot window"));
    fireEvent.click(screen.getByTestId("selectable-card-Kitchen Sink Lead"));
    expect(screen.getByTestId("bot-page-modal")).toHaveTextContent(
      "bot:lead_7 tab:settings",
    );
  });

  it("closing the window returns to the tiles, refreshed", async () => {
    const { api } = setup();
    fireEvent.click(await screen.findByTestId("selectable-card-Inbox Watch"));
    const before = api.list.mock.calls.length;
    await act(async () => {
      fireEvent.click(screen.getByText("Close bot window"));
    });
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
    expect(api.list.mock.calls.length).toBeGreaterThan(before);
  });

  it("each tile has a setup dot: amber with the reason, green when it has what it needs", async () => {
    setup({
      check: {
        ok: false,
        problems: [
          { kind: "provider", botId: "b2", message: "Slack has no account" },
        ],
      },
    });
    await screen.findByText("Inbox Watch");
    await waitFor(() =>
      expect(
        screen.getByLabelText("Needs something: Slack has no account"),
      ).toBeInTheDocument(),
    );
    // Inbox Watch's required Inbox is empty.
    const inboxDot = screen.getByLabelText("Needs something: “Inbox”");
    expect(inboxDot).toHaveAttribute("title", "Needs something: “Inbox”");
    expect(inboxDot).toHaveAttribute("data-state", "warning");
    expect(screen.getByText("Step 1 · Needs something")).toBeInTheDocument();
    // The lead and Loner have what they need.
    const ok = screen.getAllByLabelText("Has what it needs");
    expect(ok).toHaveLength(2);
    ok.forEach((d) => expect(d).toHaveAttribute("data-state", "success"));
  });

  it("checks the team's setup when it opens, once per window", async () => {
    const { api } = setup();
    await screen.findByText("Inbox Watch");
    await waitFor(() => expect(api.checkSetup).toHaveBeenCalledWith(7));
  });
});

describe("TeamPage — Shared values (52)", () => {
  it("shows the team's declared values, without the Workflow's stop rows", async () => {
    setup();
    expect(await screen.findByLabelText("Work folder")).toHaveValue(
      "~/Code/dash",
    );
    expect(screen.getByLabelText("Base branch")).toHaveValue("master");
    expect(screen.getByText("Choose…")).toBeInTheDocument();
    expect(screen.getByText("Show how bots use it")).toBeInTheDocument();
    expect(screen.queryByText("Approve plans first")).toBeNull();
    expect(screen.queryByText("Merge when CI is green")).toBeNull();
  });

  it("an edit is counted and waits for Save; Save writes it", async () => {
    const { api, saveRef, onChangeCount } = setup();
    fireEvent.change(await screen.findByLabelText("Base branch"), {
      target: { value: "main" },
    });
    await waitFor(() => expect(lastCount(onChangeCount)).toBe(1));
    expect(api.setTeamValues).not.toHaveBeenCalled();
    let ok;
    await act(async () => {
      ok = await saveRef.current.save();
    });
    expect(ok).toBe(true);
    expect(api.setTeamValues).toHaveBeenCalledWith(7, {
      values: expect.objectContaining({ baseBranch: "main" }),
    });
    await waitFor(() => expect(lastCount(onChangeCount)).toBe(0));
  });

  it("Discard puts the saved value back", async () => {
    const { saveRef, onChangeCount } = setup();
    fireEvent.change(await screen.findByLabelText("Base branch"), {
      target: { value: "main" },
    });
    await waitFor(() => expect(lastCount(onChangeCount)).toBe(1));
    act(() => saveRef.current.discard());
    expect(screen.getByLabelText("Base branch")).toHaveValue("master");
    await waitFor(() => expect(lastCount(onChangeCount)).toBe(0));
  });

  it("a save that fails says why and reports it didn't save", async () => {
    const { api, saveRef } = setup();
    api.setTeamValues.mockResolvedValueOnce({ errors: ["Bad branch"] });
    fireEvent.change(await screen.findByLabelText("Base branch"), {
      target: { value: "??" },
    });
    let ok;
    await act(async () => {
      ok = await saveRef.current.save();
    });
    expect(ok).toBe(false);
    expect(screen.getByText("Bad branch")).toBeInTheDocument();
  });
});

describe("TeamPage — Team skills as the bot window's Skills list (80)", () => {
  it("says how many are on the team, lists them first, then the library", async () => {
    setup();
    const card = await screen.findByTestId("team-skills");
    await within(card).findByText("repo-map");
    expect(card).toHaveTextContent(
      "1 of 2 on this team · Every bot on Kitchen Sink except its lead gets the skills ticked here. Always load puts a skill in every run's prompt.",
    );
    const groups = within(card).getAllByRole("group");
    expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual([
      "On Kitchen Sink",
      "Your library",
    ]);
    expect(within(groups[0]).getByText("repo-map")).toBeInTheDocument();
    expect(within(groups[1]).getByText("writing-tests")).toBeInTheDocument();
    // A skill with problems isn't offered.
    expect(within(card).queryByText("broken")).toBeNull();
  });

  it("a tick gives a skill to the team; untick takes it off", async () => {
    const { skillsApi } = setup();
    const tick = await screen.findByLabelText("Give writing-tests to the team");
    await act(async () => {
      fireEvent.click(tick);
    });
    expect(skillsApi.setTeamSkills).toHaveBeenLastCalledWith(
      7,
      ["repo-map", "writing-tests"],
      [],
    );
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Give repo-map to the team"));
    });
    expect(skillsApi.setTeamSkills).toHaveBeenLastCalledWith(
      7,
      ["writing-tests"],
      [],
    );
  });

  it("Always load on a team skill, and off again", async () => {
    const { skillsApi } = setup();
    const row = await screen.findByTestId("team-skill-repo-map");
    const sw = within(row).getByRole("switch");
    expect(sw).not.toBeChecked();
    await act(async () => {
      fireEvent.click(sw);
    });
    expect(skillsApi.setTeamSkills).toHaveBeenLastCalledWith(
      7,
      ["repo-map"],
      ["repo-map"],
    );
    await waitFor(() =>
      expect(
        within(screen.getByTestId("team-skill-repo-map")).getByRole("switch"),
      ).toBeChecked(),
    );
    await act(async () => {
      fireEvent.click(
        within(screen.getByTestId("team-skill-repo-map")).getByRole("switch"),
      );
    });
    expect(skillsApi.setTeamSkills).toHaveBeenLastCalledWith(
      7,
      ["repo-map"],
      [],
    );
    // Only a skill the team has can be Always load.
    expect(
      within(screen.getByTestId("team-skill-writing-tests")).queryByRole(
        "switch",
      ),
    ).toBeNull();
  });

  it("Find a skill narrows the list; Clear all takes every skill off", async () => {
    const { skillsApi } = setup();
    const card = await screen.findByTestId("team-skills");
    await within(card).findByText("repo-map");
    fireEvent.change(within(card).getByLabelText("Find a skill"), {
      target: { value: "writ" },
    });
    expect(within(card).queryByText("repo-map")).toBeNull();
    expect(within(card).getByText("writing-tests")).toBeInTheDocument();
    fireEvent.change(within(card).getByLabelText("Find a skill"), {
      target: { value: "" },
    });
    await act(async () => {
      fireEvent.click(
        within(card).getByLabelText("Take every skill off the team"),
      );
    });
    expect(skillsApi.setTeamSkills).toHaveBeenLastCalledWith(7, [], []);
  });

  it("a row opens to show the skill", async () => {
    setup();
    const row = await screen.findByTestId("team-skill-repo-map");
    fireEvent.click(within(row).getByLabelText("Show repo-map"));
    expect(row).toHaveTextContent("What it does");
  });

  it("+ New skill opens Create on Making a skill, with its ways", async () => {
    setup();
    const heard = jest.fn();
    window.addEventListener("dash:open-create", heard);
    fireEvent.click(await screen.findByText("+ New skill"));
    window.removeEventListener("dash:open-create", heard);
    const d = heard.mock.calls[0][0].detail;
    expect(d.making).toEqual({ kind: "skill", from: "team" });
    expect(d.way).toBeUndefined();
  });
});

describe("TeamPage — Budget (54)", () => {
  it("shows the limit and its period", async () => {
    setup({ budget: { amount: 50, period: "week" } });
    await waitFor(() =>
      expect(screen.getByLabelText("Team budget")).toHaveValue("$50"),
    );
    const per = screen.getByRole("radiogroup", { name: "Per" });
    expect(within(per).getByText("Week")).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("a new amount and period wait for Save, then are set as the team's cap", async () => {
    const { api, saveRef, onChangeCount } = setup();
    await waitFor(() =>
      expect(screen.getByLabelText("Team budget")).toHaveValue("$50"),
    );
    fireEvent.change(screen.getByLabelText("Team budget"), {
      target: { value: "20" },
    });
    fireEvent.click(screen.getByText("Day"));
    await waitFor(() => expect(lastCount(onChangeCount)).toBe(1));
    expect(api.setBudget).not.toHaveBeenCalled();
    let ok;
    await act(async () => {
      ok = await saveRef.current.save();
    });
    expect(ok).toBe(true);
    expect(api.setBudget).toHaveBeenCalledWith("workflow", "7", {
      amount: 20,
      period: "day",
    });
    await waitFor(() => expect(lastCount(onChangeCount)).toBe(0));
  });

  it("an empty amount removes the limit", async () => {
    const { api, saveRef } = setup();
    await waitFor(() =>
      expect(screen.getByLabelText("Team budget")).toHaveValue("$50"),
    );
    fireEvent.change(screen.getByLabelText("Team budget"), {
      target: { value: "" },
    });
    await act(async () => {
      await saveRef.current.save();
    });
    expect(api.setBudget).toHaveBeenCalledWith("workflow", "7", null);
  });

  it("an amount that isn't money says so and doesn't save", async () => {
    const { api, saveRef } = setup();
    await waitFor(() =>
      expect(screen.getByLabelText("Team budget")).toHaveValue("$50"),
    );
    fireEvent.change(screen.getByLabelText("Team budget"), {
      target: { value: "lots" },
    });
    expect(screen.getByTestId("team-budget-error")).toHaveTextContent(
      "Enter an amount in dollars",
    );
    let ok;
    await act(async () => {
      ok = await saveRef.current.save();
    });
    expect(ok).toBe(false);
    expect(api.setBudget).not.toHaveBeenCalled();
  });

  it("Discard puts the saved limit back", async () => {
    const { saveRef } = setup();
    await waitFor(() =>
      expect(screen.getByLabelText("Team budget")).toHaveValue("$50"),
    );
    fireEvent.change(screen.getByLabelText("Team budget"), {
      target: { value: "9" },
    });
    act(() => saveRef.current.discard());
    expect(screen.getByLabelText("Team budget")).toHaveValue("$50");
  });

  it("Each bot this period opens to what each bot spent in the picked period", async () => {
    const { api } = setup();
    await screen.findByText("Inbox Watch");
    expect(screen.queryByTestId("team-budget-bots")).toBeNull();
    fireEvent.click(screen.getByLabelText("Show each bot's spending"));
    const list = await screen.findByTestId("team-budget-bots");
    await waitFor(() => expect(list).toHaveTextContent("Inbox Watch$1.20"));
    expect(list).toHaveTextContent("Notifier$3.10");
    expect(list).toHaveTextContent("Kitchen Sink Lead$0.00");
    expect(api.spendingForPeriod).toHaveBeenLastCalledWith("7", "month");
    fireEvent.click(screen.getByText("Day"));
    await waitFor(() =>
      expect(api.spendingForPeriod).toHaveBeenLastCalledWith("7", "day"),
    );
    await waitFor(() => expect(list).toHaveTextContent("Inbox Watch$0.60"));
  });
});

describe("TeamPage — the team's actions (DASH-322)", () => {
  it("Export team saves the team's file and says so", async () => {
    const { api } = setup();
    await screen.findByText("Inbox Watch");
    fireEvent.click(screen.getByText("Export team"));
    expect(
      await screen.findByText("Saved Kitchen Sink.dashteam.json (2 bots)."),
    ).toBeInTheDocument();
    expect(api.exportTeam).toHaveBeenCalledWith(7, { name: "Kitchen Sink" });
  });

  it("Publish team… opens the publish dialog for the team", async () => {
    const { api } = setup();
    await screen.findByText("Inbox Watch");
    fireEvent.click(screen.getByText("Publish team…"));
    expect(await screen.findByTestId("publish-dialog")).toHaveTextContent(
      "publish:Kitchen Sink",
    );
    expect(api.previewPublish).toHaveBeenCalledWith({
      kind: "team",
      workspaceId: 7,
      name: "Kitchen Sink",
    });
  });

  it("the registry sign-in is in the page only while it asks (DASH-238)", async () => {
    setup();
    await screen.findByText("Inbox Watch");
    expect(screen.queryByTestId("registry-auth-gate")).toBeNull();
  });

  it("…and is there while it asks to sign in", async () => {
    mockGateOpen = true;
    setup();
    await screen.findByText("Inbox Watch");
    expect(screen.getByTestId("registry-auth-gate")).toBeInTheDocument();
  });
});

describe("TeamPage — + Add to team (mark 30)", () => {
  const openWindow = async () => {
    await screen.findByText("Inbox Watch");
    const head = within(card("team-bots")).getByTestId("card-title-row");
    fireEvent.click(within(head).getByText("+ Add to team"));
    return screen.findByTestId("add-bots-window");
  };

  it("sits in the Bots card's header beside Open workflow and opens the Add bots window", async () => {
    setup();
    const win = await openWindow();
    expect(win).toHaveTextContent("Add bots to Kitchen Sink's team");
    expect(within(win).getByText("Tick the bots to add")).toBeInTheDocument();
    expect(within(win).getByText("Add to team")).toBeDisabled();
  });

  it("lists your bots not on this team, saying where each is now", async () => {
    setup();
    const win = await openWindow();
    const list = await within(win).findByTestId("add-bots-list");
    await within(list).findByText("Sales Bot");
    expect(list).toHaveTextContent("On Sales: adding it moves it here");
    expect(list).toHaveTextContent("Loose");
    expect(list).toHaveTextContent("Not on a dashboard yet");
    // Not this team's bots, not its lead.
    expect(within(list).queryByText("Notifier")).toBeNull();
    expect(within(list).queryByText("Kitchen Sink Lead")).toBeNull();
  });

  it("Add N to team moves the ticked bots onto this team and closes", async () => {
    const { api } = setup();
    const win = await openWindow();
    fireEvent.click(await within(win).findByLabelText("Add Loose"));
    fireEvent.click(within(win).getByLabelText("Add Sales Bot"));
    expect(within(win).getByText("2 ticked")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(win).getByText("Add 2 to team"));
    });
    expect(api.save).toHaveBeenCalledWith({ id: "b4", workspaceId: "7" });
    expect(api.save).toHaveBeenCalledWith({ id: "b3", workspaceId: "7" });
    expect(screen.queryByTestId("add-bots-window")).toBeNull();
  });

  it("Cancel closes it with nothing changed", async () => {
    const { api } = setup();
    const win = await openWindow();
    fireEvent.click(await within(win).findByLabelText("Add Loose"));
    fireEvent.click(within(win).getByText("Cancel"));
    expect(screen.queryByTestId("add-bots-window")).toBeNull();
    expect(api.save).not.toHaveBeenCalled();
  });

  it("+ Make a new bot opens Create on Making a bot for this dashboard", async () => {
    setup();
    const heard = jest.fn();
    window.addEventListener("dash:open-create", heard);
    const win = await openWindow();
    fireEvent.click(within(win).getByText("+ Make a new bot"));
    window.removeEventListener("dash:open-create", heard);
    expect(screen.queryByTestId("add-bots-window")).toBeNull();
    const d = heard.mock.calls[0][0].detail;
    expect(d.making).toEqual({
      kind: "bot",
      from: "team",
      target: { id: "7", name: "Kitchen Sink" },
    });
    expect(typeof d.onMade).toBe("function");
  });

  it("a registry bot opens its review in Create, one at a time", async () => {
    setup({
      registry: [
        { ref: "@trops/triage", displayName: "Triage", description: "Sorts." },
        { ref: "@trops/coder", displayName: "Coder", description: "Codes." },
      ],
    });
    const heard = jest.fn();
    window.addEventListener("dash:open-create", heard);
    const win = await openWindow();
    fireEvent.click(within(win).getByText("Registry"));
    fireEvent.click(await within(win).findByLabelText("Add Triage"));
    fireEvent.click(within(win).getByLabelText("Add Coder"));
    expect(within(win).getByText("1 ticked")).toBeInTheDocument();
    expect(within(win).getByLabelText("Add Triage")).not.toBeChecked();
    await act(async () => {
      fireEvent.click(within(win).getByText("Add 1 to team"));
    });
    window.removeEventListener("dash:open-create", heard);
    const d = heard.mock.calls[0][0].detail;
    expect(d.registryRef).toBe("@trops/coder");
    expect(d.making.target).toEqual({ id: "7", name: "Kitchen Sink" });
  });
});

describe("TeamPage — Shared values as the board draws them (52, W1)", () => {
  const REPOS = {
    name: "repos",
    label: "Repos",
    type: "table",
    columns: [{ name: "url", label: "URL", type: "text" }],
  };

  it("Repos are chips, each with a remove; a chip opens its fields; Add adds one", async () => {
    const { api, saveRef } = setup({
      declared: [...DECLARED, REPOS],
      values: {
        workRoot: "~/Code/dash",
        baseBranch: "master",
        repos: [
          { key: "dash-core", url: "u1" },
          { key: "dash-react", url: "u2" },
        ],
      },
    });
    const chips = await screen.findAllByTestId("team-setting-repos-chip");
    expect(chips.map((c) => c.textContent)).toEqual([
      "dash-core",
      "dash-react",
    ]);
    fireEvent.click(screen.getByLabelText("Change dash-react"));
    fireEvent.change(screen.getByLabelText("Repos row 2 URL"), {
      target: { value: "u2b" },
    });
    fireEvent.click(screen.getByLabelText("Remove dash-core"));
    fireEvent.click(screen.getByLabelText("Add to Repos"));
    fireEvent.change(screen.getByLabelText("Repos row 2 key"), {
      target: { value: "dash-electron" },
    });
    await act(async () => {
      await saveRef.current.save();
    });
    expect(api.setTeamValues).toHaveBeenCalledWith(7, {
      values: expect.objectContaining({
        repos: [{ key: "dash-react", url: "u2b" }, { key: "dash-electron" }],
      }),
    });
  });

  it("Choose… sits beside the work folder", async () => {
    setup();
    await screen.findByLabelText("Work folder");
    expect(screen.getByText("Choose…")).toBeInTheDocument();
  });

  it("warns when another team works in the same folder, never blocks (W1)", async () => {
    const { saveRef } = setup({
      otherTeams: {
        9: {
          declared: [
            { name: "workRoot", label: "Work folder", type: "folder" },
          ],
          values: { workRoot: "~/Code/dash/" },
        },
      },
    });
    expect(
      await screen.findByText(
        "Sales also works in ~/Code/dash. If both teams run a job at the same time, they can overwrite each other's changes.",
      ),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Work folder"), {
      target: { value: "~/Code/other" },
    });
    expect(screen.queryByText(/Sales also works in/)).toBeNull();
    let ok;
    await act(async () => {
      ok = await saveRef.current.save();
    });
    expect(ok).toBe(true);
  });
});

describe("TeamPage — Shared values the user defines (77–79)", () => {
  const form = () => screen.getByTestId("shared-value-form");

  it("+ Add a shared value declares one: name, kind, what it's for, required", async () => {
    const { api } = setup({ declared: [], values: {} });
    fireEvent.click(await screen.findByText("+ Add a shared value"));
    const f = within(form());
    fireEvent.change(f.getByLabelText("Name"), {
      target: { value: "Email account" },
    });
    expect(f.getByTestId("shared-value-name")).toHaveTextContent(
      "Bots use it as {emailAccount}.",
    );
    fireEvent.change(f.getByLabelText("What it's for"), {
      target: { value: "The inbox the bots read" },
    });
    await act(async () => {
      fireEvent.click(f.getByText("Add"));
    });
    expect(api.setTeamValues).toHaveBeenCalledWith(7, {
      declare: [
        {
          name: "emailAccount",
          label: "Email account",
          type: "text",
          description: "The inbox the bots read",
          required: true,
        },
      ],
    });
  });

  it("a List has no columns: each item is just its text", async () => {
    const { api } = setup({ declared: [], values: {} });
    fireEvent.click(await screen.findByText("+ Add a shared value"));
    const f = within(form());
    fireEvent.change(f.getByLabelText("Name"), {
      target: { value: "Inboxes" },
    });
    fireEvent.change(f.getByLabelText("Kind"), { target: { value: "table" } });
    await act(async () => {
      fireEvent.click(f.getByText("Add"));
    });
    expect(api.setTeamValues).toHaveBeenCalledWith(7, {
      declare: [
        expect.objectContaining({
          name: "inboxes",
          type: "table",
          columns: [],
        }),
      ],
    });
  });

  it("a List's chips open nothing; Add gives a box for the new item", async () => {
    const LIST = {
      name: "inboxes",
      label: "Inboxes",
      type: "table",
      columns: [],
    };
    const { api, saveRef } = setup({
      declared: [LIST],
      values: { inboxes: [{ key: "Billing team" }] },
    });
    const chips = await screen.findAllByTestId("team-setting-inboxes-chip");
    expect(chips.map((c) => c.textContent)).toEqual(["Billing team"]);
    expect(screen.queryByLabelText("Change Billing team")).toBeNull();
    fireEvent.click(screen.getByLabelText("Add to Inboxes"));
    fireEvent.change(screen.getByLabelText("New item in Inboxes"), {
      target: { value: "support@acme.com" },
    });
    fireEvent.keyDown(screen.getByLabelText("New item in Inboxes"), {
      key: "Enter",
    });
    expect(screen.queryByLabelText("New item in Inboxes")).toBeNull();
    // An item left empty isn't kept.
    fireEvent.click(screen.getByLabelText("Add to Inboxes"));
    fireEvent.blur(screen.getByLabelText("New item in Inboxes"));
    expect(
      screen
        .getAllByTestId("team-setting-inboxes-chip")
        .map((c) => c.textContent),
    ).toEqual(["Billing team", "support@acme.com"]);
    await act(async () => {
      await saveRef.current.save();
    });
    expect(api.setTeamValues).toHaveBeenCalledWith(7, {
      values: {
        inboxes: [{ key: "Billing team" }, { key: "support@acme.com" }],
      },
    });
  });

  it("a name the engine can't take, or one the team has, can't be added", async () => {
    setup();
    fireEvent.click(await screen.findByText("+ Add a shared value"));
    const f = within(form());
    fireEvent.change(f.getByLabelText("Name"), {
      target: { value: "Base branch" },
    });
    expect(form()).toHaveTextContent("This team already has {baseBranch}.");
    expect(f.getByText("Add")).toBeDisabled();
    fireEvent.change(f.getByLabelText("Name"), { target: { value: "2nd" } });
    expect(form()).toHaveTextContent("A name starts with a letter");
    fireEvent.click(f.getByText("Cancel"));
    expect(screen.queryByTestId("shared-value-form")).toBeNull();
  });

  it("each value shows its kind; Edit opens the same form in place and keeps its name", async () => {
    const { api } = setup();
    await screen.findByLabelText("Base branch");
    const field = screen.getByTestId("team-setting-baseBranch");
    expect(field).toHaveTextContent("Text");
    expect(screen.getByTestId("team-setting-workRoot")).toHaveTextContent(
      "Folder",
    );
    fireEvent.click(screen.getByLabelText("Edit Base branch"));
    const f = within(form());
    expect(f.getByLabelText("Name")).toHaveValue("Base branch");
    fireEvent.change(f.getByLabelText("Name"), {
      target: { value: "Main branch" },
    });
    fireEvent.change(f.getByLabelText("Kind"), { target: { value: "folder" } });
    expect(f.getByTestId("shared-value-name")).toHaveTextContent(
      "Bots use it as {baseBranch}.",
    );
    await act(async () => {
      fireEvent.click(f.getByText("Save"));
    });
    expect(api.setTeamValues).toHaveBeenCalledWith(7, {
      declare: [
        expect.objectContaining({
          name: "baseBranch",
          label: "Main branch",
          type: "folder",
        }),
      ],
      values: { baseBranch: null },
    });
  });

  it("Remove takes it off; when bots use it, it asks first", async () => {
    const { api } = setup();
    await screen.findByLabelText("Base branch");
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Remove Base branch"));
    });
    expect(api.setTeamValues).toHaveBeenCalledWith(7, {
      remove: ["baseBranch"],
    });
  });

  it("asks before removing a value bots use", async () => {
    const { api } = setup({ usedBy: { workRoot: ["Coder", "Triage"] } });
    await screen.findByLabelText("Work folder");
    fireEvent.click(screen.getByLabelText("Remove Work folder"));
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Remove Work folder?");
    expect(ask).toHaveTextContent(
      "Coder, Triage use it as {workRoot}. They won't have it once it's removed.",
    );
    expect(api.setTeamValues).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(within(ask).getByText("Remove"));
    });
    expect(api.setTeamValues).toHaveBeenCalledWith(7, {
      remove: ["workRoot"],
    });
  });

  it("adding one keeps the edits not saved yet", async () => {
    const { api } = setup();
    fireEvent.change(await screen.findByLabelText("Base branch"), {
      target: { value: "develop" },
    });
    api.setTeamValues.mockImplementationOnce(async () => ({}));
    fireEvent.click(screen.getByText("+ Add a shared value"));
    fireEvent.change(within(form()).getByLabelText("Name"), {
      target: { value: "Email account" },
    });
    await act(async () => {
      fireEvent.click(within(form()).getByText("Add"));
    });
    expect(screen.getByLabelText("Base branch")).toHaveValue("develop");
  });
});

describe("SharedValueForm kinds (John, 2026-12-15)", () => {
  const { KINDS, kindOptions, kindLabel } = require("./SharedValueForm");
  test("offers Text, Folder and List; a value's own other kind stays", () => {
    expect(KINDS.map((k) => k.label)).toEqual(["Text", "Folder", "List"]);
    expect(kindOptions("text").map((k) => k.label)).toEqual([
      "Text",
      "Folder",
      "List",
    ]);
    expect(kindOptions("tracker").map((k) => k.label)).toEqual([
      "Text",
      "Folder",
      "List",
      "Ticket tracker",
    ]);
    expect(kindLabel("url")).toBe("Web address");
  });
});

describe("TeamPage — Team tasks (John, 2026-12-17, DASH-338)", () => {
  afterEach(() => {
    mockAllTeams = false;
    mockTeamOff = false;
  });

  it("on for all teams in Settings: on, and this team can still be turned off", async () => {
    mockAllTeams = true;
    const { api, saveRef, onChangeCount } = setup();
    const sw = (name) => screen.findByRole("switch", { name });
    const takes = await sw("Takes tasks via MCP");
    const bots = await sw("MCP clients can manage this team's bots");
    await waitFor(() => expect(takes).toBeChecked());
    expect(bots).toBeChecked();
    expect(onChangeCount.mock.calls.every(([n]) => !n)).toBe(true);
    // Nothing here is about the other teams (John, 2027-01-01, DASH-373).
    expect(screen.getByTestId("mcp-task-settings")).not.toHaveTextContent(
      /all teams/i,
    );
    fireEvent.click(takes);
    fireEvent.click(bots);
    await waitFor(() => expect(lastCount(onChangeCount)).toBe(2));
    await act(async () => {
      await saveRef.current.save();
    });
    expect(api.setTakesMcpTasks).toHaveBeenCalledWith(7, false);
    expect(api.setTakesMcpBots).toHaveBeenCalledWith(7, false);
  });

  it("Be careful shows by each switch only while its choice is the one to think about", async () => {
    setup();
    const card = () => screen.getByTestId("mcp-task-settings");
    const sw = (name) => screen.findByRole("switch", { name });
    const takes = await sw("Takes tasks via MCP");
    expect(card()).not.toHaveTextContent("Be careful");
    fireEvent.click(takes);
    // Taking tasks, and with no passphrase asked for.
    const marks = () => screen.getAllByText("Be careful").length;
    await sw("Ask for a passphrase first");
    expect(marks()).toBe(2);
    fireEvent.click(await sw("Ask for a passphrase first"));
    expect(marks()).toBe(1);
    expect(card()).not.toHaveTextContent("Safe");
    fireEvent.click(await sw("MCP clients can manage this team's bots"));
    expect(marks()).toBe(2);
  });

  it("turned off while on for all teams: shows off", async () => {
    mockAllTeams = true;
    mockTeamOff = true;
    setup();
    for (const name of [
      "Takes tasks via MCP",
      "MCP clients can manage this team's bots",
    ])
      expect(await screen.findByRole("switch", { name })).not.toBeChecked();
  });

  it("sits under Export and Publish; a change waits for Save, then is set", async () => {
    const { api, saveRef, onChangeCount } = setup();
    const takes = await screen.findByRole("switch", {
      name: "Takes tasks via MCP",
    });
    expect(screen.getByTestId("mcp-task-settings")).toHaveTextContent(
      "Team tasks",
    );
    fireEvent.click(takes);
    expect(
      await screen.findByText("Ask for a passphrase first"),
    ).toBeInTheDocument();
    expect(screen.getByText("Wait for approvals up to")).toBeInTheDocument();
    await waitFor(() => expect(lastCount(onChangeCount)).toBe(1));
    expect(api.setTakesMcpTasks).not.toHaveBeenCalled();
    let ok;
    await act(async () => {
      ok = await saveRef.current.save();
    });
    expect(ok).toBe(true);
    expect(api.setTakesMcpTasks).toHaveBeenCalledWith(7, true);
    await waitFor(() => expect(lastCount(onChangeCount)).toBe(0));
  });

  it("Discard puts the saved setting back", async () => {
    const { saveRef, onChangeCount } = setup();
    fireEvent.click(
      await screen.findByRole("switch", { name: "Takes tasks via MCP" }),
    );
    await waitFor(() => expect(lastCount(onChangeCount)).toBe(1));
    act(() => saveRef.current.discard());
    await waitFor(() => expect(lastCount(onChangeCount)).toBe(0));
    expect(screen.queryByText("Wait for approvals up to")).toBeNull();
  });
});

describe("TeamPage — ⓘ help (John, 2026-12-20)", () => {
  it("Budget has an ⓘ that says what the limit does", async () => {
    setup();
    await screen.findByText("Inbox Watch");
    fireEvent.click(screen.getByRole("button", { name: "About Budget" }));
    expect(screen.getByRole("note")).toHaveTextContent(
      "they don't start new runs until the next period",
    );
  });

  it("Wait for approvals up to has an ⓘ once the team takes tasks", async () => {
    setup();
    fireEvent.click(
      await screen.findByRole("switch", { name: "Takes tasks via MCP" }),
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "About Wait for approvals up to",
      }),
    );
    expect(screen.getByRole("note")).toHaveTextContent(
      "the task ends as failed",
    );
  });
});
