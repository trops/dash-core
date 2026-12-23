/**
 * DASH-307 — the Workflow screen: the line from the team, one behaviour per
 * row kind, steps added from the +, and a removed step undone.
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
import { WorkflowView } from "./WorkflowView";

// A block on the line is a bordered box; the row inside it is the button.
const pick = (el) => fireEvent.click(within(el).getAllByRole("button")[0]);

jest.mock("../BotPageModal", () => ({
  BotPageModal: ({ request, pageProps }) =>
    request ? (
      <div data-testid="bot-window">
        {request.botId}:{request.tab}
        {(pageProps.menuItems || []).map((m) => (
          <button key={m.label} type="button" onClick={m.onClick}>
            {m.label}
          </button>
        ))}
      </div>
    ) : null,
}));
jest.mock("../BotChecksModal", () => ({
  BotChecksModal: ({ bot, openAt, addAt }) => (
    <div data-testid="checks-window">
      {bot.id}:{String(openAt)}:{String(addAt)}
    </div>
  ),
}));
jest.mock("../../../ComponentManager", () => ({
  ComponentManager: { config: () => null },
}));
jest.mock("../TeamBudgetDialog", () => ({
  TeamBudgetDialog: ({ open }) =>
    open ? <div data-testid="budget-dialog" /> : null,
}));
let mockStatus = { ready: true, untested: null };
jest.mock("../useTeamSetup", () => ({
  useTeamSetup: () => mockStatus,
}));
const mockAddBot = jest.fn();
jest.mock("./useTeamActions", () => ({
  useTeamActions: () => ({
    addBot: mockAddBot,
    exportTeam: jest.fn(),
    openPublish: jest.fn(),
    showOnDashboard: jest.fn(),
    dialogs: null,
  }),
}));

const ev = (id) => `bot:local/${id}[${id}].completed`;
const after = (id) => ({
  eventType: ev(id),
  source: {
    kind: "bot",
    ref: `local/${id}`,
    instanceId: id,
    event: "completed",
  },
});
const bot = (id, extra = {}) => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  ref: `local/${id}`,
  subscriptions: [],
  schedules: [],
  checks: null,
  ...extra,
});
const bots = [
  bot("triage", {
    schedules: [{ cron: "0 9 * * 1-5", prompt: "Go" }],
    checks: {
      steps: [
        {
          id: "step_c1",
          kind: "check",
          name: "Ticket has a size and a label",
          check: { kind: "rules", rules: [] },
        },
      ],
    },
  }),
  bot("coder", {
    subscriptions: [after("triage")],
    checks: {
      steps: [{ id: "step_c1", kind: "you", name: "You approve the plan" }],
    },
  }),
  bot("reviewer"),
];
const team = {
  bots,
  members: bots,
  lead: null,
  pausedIds: new Set(),
  refresh: jest.fn(),
};

let saves;
beforeEach(() => {
  saves = [];
  mockStatus = { ready: true, untested: null };
  require("../teamSetupStore")._resetSetupStore();
  window.mainApi = {
    bots: {
      save: jest.fn(async (s) => saves.push(s)),
      get: jest.fn(async (id) => bots.find((b) => b.id === id)),
      list: jest.fn(async () => bots),
      getTeamSettings: jest.fn(async () => ({ workflowName: "Fix DASH bugs" })),
      setOneJobAtATime: jest.fn(async () => {}),
      pauseBot: jest.fn(async () => {}),
      resumeBot: jest.fn(async () => {}),
      checkSetup: jest.fn(async () => ({ ok: true, problems: [], off: [] })),
    },
  };
});

const draw = () =>
  render(
    <WorkflowView
      workspace={{ id: 1, name: "Code Factory", layout: [] }}
      team={team}
      onBack={jest.fn()}
    />,
  );

it("draws the line: trigger, steps in order, end", async () => {
  draw();
  expect(await screen.findByText("Fix DASH bugs")).toBeInTheDocument();
  const rows = screen.getAllByTestId("workflow-step").map((r) => r.textContent);
  expect(rows[0]).toContain("Triage");
  expect(rows[1]).toContain("Ticket has a size and a label");
  expect(rows[1]).toContain("↺ Triage");
  expect(rows[2]).toContain("Coder");
  expect(rows[3]).toContain("You approve the plan");
  expect(screen.getByTestId("workflow-start")).toHaveTextContent(
    "Weekdays at 09:00 · or when you ask",
  );
});

// jsdom has no layout: what lets a long line scroll instead of squashing its
// rows is that no block or gap in the flex column may shrink.
it("a long line keeps every row's height: its blocks and gaps don't shrink", () => {
  const checks = Array.from({ length: 24 }, (_, i) => ({
    id: `step_many_${i}`,
    kind: "check",
    name: `Check ${i + 1}`,
    check: { kind: "command", command: "true" },
  }));
  const many = [bot("coder", { checks: { steps: checks } })];
  render(
    <WorkflowView
      workspace={{ id: 1, name: "Code Factory", layout: [] }}
      team={{ ...team, bots: many, members: many }}
    />,
  );
  expect(screen.getAllByTestId("workflow-step")).toHaveLength(25);
  const line = screen.getByRole("region", { name: "Steps" });
  expect(line).toHaveClass("overflow-y-auto");
  Array.from(line.children).forEach((el) => expect(el).toHaveClass("shrink-0"));
});

it("a bot row shows its Step panel; Edit bot opens its window; a check or stop row its checks on that step", () => {
  draw();
  const rows = screen.getAllByTestId("workflow-step");
  pick(rows[2]);
  expect(screen.queryByTestId("bot-window")).toBeNull();
  expect(screen.getByText("Step 3")).toBeInTheDocument();
  expect(screen.getByTestId("workflow-bot-summary")).toHaveTextContent(
    "SOUL.md",
  );
  fireEvent.click(screen.getByText("Edit bot"));
  expect(screen.getByTestId("bot-window")).toHaveTextContent("coder:settings");
  pick(rows[3]);
  expect(screen.getByTestId("checks-window")).toHaveTextContent("coder:0:null");
});

// The board (DASH-337): a new step has a + over it, and what that + adds
// goes before the new step, which stays where it was put.
it("a new step has a + over it; a stop added there goes before it", async () => {
  draw();
  fireEvent.click(
    screen.getByRole("button", { name: "Add a step at the end" }),
  );
  fireEvent.click(screen.getByRole("menuitem", { name: "A bot does work" }));
  const n = screen.getAllByTestId("workflow-step").length;
  const over = screen.getByRole("button", {
    name: `Add a step before step ${n}`,
  });
  fireEvent.click(over);
  fireEvent.click(screen.getByRole("menuitem", { name: "Stop for my OK" }));
  await waitFor(() => expect(saves).toHaveLength(1));
  // The stop is Coder's last step, before the new one.
  expect(saves[0].id).toBe("coder");
  expect(saves[0].checks.steps.map((x) => x.name).pop()).toBe("You approve");
  expect(screen.getAllByText("New step").length).toBeGreaterThan(0);
});

it("+ adds a stop, opens the checks editor for a check, and asks which bot", async () => {
  draw();
  const plusAt = (label) => {
    fireEvent.click(screen.getByRole("button", { name: label }));
  };
  // After Coder's stop (the end): a stop goes into Coder's checks.
  plusAt("Add a step at the end");
  fireEvent.click(screen.getByRole("menuitem", { name: "Stop for my OK" }));
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0].id).toBe("coder");
  expect(saves[0].checks.steps.map((x) => x.name)).toEqual([
    "You approve the plan",
    "You approve",
  ]);
  // A check after Triage (DASH-350, mark 95): a new check step that
  // starts on Pick a check, with + New check in its header.
  plusAt("Add a step before step 2");
  fireEvent.click(screen.getByRole("menuitem", { name: "Check the work" }));
  expect(screen.queryByTestId("checks-window")).toBeNull();
  expect(screen.getByTestId("workflow-check-step")).toBeInTheDocument();
  expect(screen.getByTestId("check-picker")).toBeInTheDocument();
  // The new row and the panel header's + New check.
  expect(screen.getAllByRole("button", { name: "New check" })).toHaveLength(2);
  expect(screen.getByText("Step 2")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Remove step" }));
  // Before the first bot only a bot can go.
  plusAt("Add a step before step 1");
  expect(screen.queryByRole("menuitem", { name: "Check the work" })).toBeNull();
  fireEvent.click(screen.getByRole("menuitem", { name: "A bot does work" }));
  expect(screen.getAllByText("New step").length).toBe(2);
  // The new step's panel (mark 31): this team's bots, each with Use here.
  expect(
    screen.getByRole("button", { name: "Find a bot: yours or the registry" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Use Reviewer here" }));
  await waitFor(() =>
    expect(saves.some((x) => x.id === "reviewer")).toBe(true),
  );
  // Reviewer goes first and takes the schedule; Triage now runs after it.
  const rev = saves.find((x) => x.id === "reviewer");
  expect(rev.schedules[0].cron).toBe("0 9 * * 1-5");
  const tri = saves.filter((x) => x.id === "triage").pop();
  expect(tri.subscriptions.map((x) => x.eventType)).toEqual([ev("reviewer")]);
});

it("Remove step in the Step panel takes it out; Undo puts it back", async () => {
  draw();
  pick(screen.getAllByTestId("workflow-step")[2]);
  fireEvent.click(screen.getByText("Remove step"));
  expect(
    await screen.findByText(/Removed step 3: Coder\./),
  ).toBeInTheDocument();
  const removedCount = saves.length;
  fireEvent.click(screen.getByText("Undo"));
  await waitFor(() => expect(saves.length).toBeGreaterThan(removedCount));
  const coderBack = saves.slice(removedCount).find((s) => s.id === "coder");
  expect(coderBack.subscriptions.map((s) => s.eventType)).toEqual([
    ev("triage"),
  ]);
});

// DASH-321 (#12): a lead-only team's workflow starts empty; the first bot
// added is kept as the dashboard's first bot, and shows.
it("an empty workflow: the first bot added is kept on the dashboard", async () => {
  mockAddBot.mockClear();
  const lead = bot("lead", { role: "lead", name: "Probe Lead" });
  const onSaveWorkflow = jest.fn(async () => {});
  const lone = { ...team, bots: [lead], members: [lead] };
  const { rerender } = render(
    <WorkflowView
      workspace={{ id: 2, name: "Probe", layout: [] }}
      team={lone}
      onSaveWorkflow={onSaveWorkflow}
    />,
  );
  expect(screen.queryAllByTestId("workflow-step")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Add the first step" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "A bot does work" }));
  // The lead isn't a step (fix #33): the team has no other bot yet.
  expect(
    screen.getByText("No bots on this team yet besides its lead."),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Use Probe Lead here" }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "+ Make a new bot" }));
  const { onMade } = mockAddBot.mock.calls[0][0];
  const solo = bot("solo", { name: "Solo" });
  await onMade(solo);
  await waitFor(() =>
    expect(onSaveWorkflow).toHaveBeenCalledWith({ first: "solo" }),
  );
  const both = { ...team, bots: [lead, solo], members: [lead, solo] };
  rerender(
    <WorkflowView
      workspace={{
        id: 2,
        name: "Probe",
        layout: [],
        workflow: { first: "solo" },
      }}
      team={both}
      onSaveWorkflow={onSaveWorkflow}
    />,
  );
  const rows = screen.getAllByTestId("workflow-step");
  expect(rows).toHaveLength(1);
  expect(rows[0]).toHaveTextContent("Solo");
});

// DASH-321 (#21): "make a new one" → Add bot → Create bot: the bot it makes
// is placed where + was pressed.
it("make a new one: the bot Add bot makes becomes that step", async () => {
  mockAddBot.mockClear();
  draw();
  fireEvent.click(
    screen.getByRole("button", { name: "Add a step at the end" }),
  );
  fireEvent.click(screen.getByRole("menuitem", { name: "A bot does work" }));
  fireEvent.click(screen.getByRole("button", { name: "+ Make a new bot" }));
  expect(mockAddBot).toHaveBeenCalledTimes(1);
  const { onMade, step } = mockAddBot.mock.calls[0][0];
  // Its number, for the Workflow's "<bot> is step N." (release 8).
  expect(typeof step).toBe("number");
  // Made in the Add bot window: not in the team's list yet.
  await onMade(bot("fresh"));
  await waitFor(() => expect(saves.some((x) => x.id === "fresh")).toBe(true));
  const fresh = saves.find((x) => x.id === "fresh");
  expect(fresh.subscriptions.map((x) => x.eventType)).toEqual([ev("coder")]);
  // Coder's stop was below the +: it stays on Coder.
  expect(saves.some((x) => x.id === "coder")).toBe(false);
  expect(screen.queryByText("New step")).toBeNull();
});

// DASH-321: the "By hand, or by asking the lead" switch is real: it saves
// on the dashboard (the Workflow runs no test job any more, DASH-337).
it("By hand, or by asking the lead: flips and saves", async () => {
  const onSaveWorkflow = jest.fn(async () => {});
  const ws = { id: 1, name: "Code Factory", layout: [] };
  const { rerender } = render(
    <WorkflowView workspace={ws} team={team} onSaveWorkflow={onSaveWorkflow} />,
  );
  // It opens with the start picked (the boards): What starts a job.
  const sw = () =>
    screen.getByRole("switch", { name: /^By hand, or by asking the lead/ });
  expect(sw()).toBeChecked();
  fireEvent.click(sw());
  expect(onSaveWorkflow).toHaveBeenCalledWith({ byHand: false });
  rerender(
    <WorkflowView
      workspace={{ ...ws, workflow: { byHand: false } }}
      team={team}
      onSaveWorkflow={onSaveWorkflow}
    />,
  );
  expect(sw()).not.toBeChecked();
  expect(screen.getByTestId("workflow-start")).toHaveTextContent(
    /^Weekdays at 09:00$/,
  );
  fireEvent.click(sw());
  expect(onSaveWorkflow).toHaveBeenLastCalledWith({ byHand: true });
});

it("the header has no team ⋯: budget, export and publish moved to Dashboard settings › Bots (DASH-322)", async () => {
  draw();
  expect(await screen.findByText("Fix DASH bugs")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "More team actions" }),
  ).toBeNull();
  for (const name of ["Team budget…", "Export team", "Publish team…"]) {
    expect(screen.queryByText(name)).toBeNull();
  }
  // No Setup N/5 (DASH-337): the Team setup sheet is gone.
  expect(screen.queryByText(/^Setup \d\/\d$/)).toBeNull();
  // No "+ Add bot" either: bots are added with the line's + (John).
  expect(screen.queryByRole("button", { name: "+ Add bot" })).toBeNull();
});

// DASH-336: the Workflow screen of the screen map.
describe("the Workflow screen (DASH-336)", () => {
  it("with nothing picked: How it runs and Budget…, no handoff row (always on)", async () => {
    draw();
    // It opens on What starts a job; clicking the start again picks nothing.
    pick(screen.getByTestId("workflow-start"));
    expect(screen.getByText("The whole workflow")).toBeInTheDocument();
    expect(await screen.findByText("How it runs")).toBeInTheDocument();
    // Queue jobs is only in What starts a job.
    expect(screen.queryByRole("switch", { name: "Queue jobs" })).toBeNull();
    // The standard handoff is always on (John 2026-12-16): no row.
    expect(screen.queryByText(/standard format/)).toBeNull();
    fireEvent.click(screen.getByText("Budget…"));
    expect(screen.getByTestId("budget-dialog")).toBeInTheDocument();
    pick(screen.getByTestId("workflow-start"));
    expect(screen.getByRole("switch", { name: "Queue jobs" })).toBeTruthy();
  });

  it("the Step panel moves its bot", async () => {
    draw();
    pick(screen.getAllByTestId("workflow-step")[0]);
    expect(screen.getByLabelText("Move up")).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Move down"));
    await waitFor(() =>
      expect(saves.some((x) => x.id === "triage")).toBe(true),
    );
    const tri = saves.filter((x) => x.id === "triage").pop();
    expect(tri.subscriptions.map((x) => x.eventType)).toEqual([ev("coder")]);
  });

  it("an empty workflow: + Add the first step, and Run now waits for a step", () => {
    const lead = bot("lead", { role: "lead", name: "Inbox Lead" });
    render(
      <WorkflowView
        workspace={{ id: 3, name: "Inbox summary", layout: [] }}
        team={{ ...team, bots: [lead], members: [], lead }}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Add the first step" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("workflow-status")).toHaveTextContent(
      "No steps yet",
    );
    expect(screen.getByText("Run now").closest("button")).toBeDisabled();
    expect(screen.queryByText("Try it for real")).toBeNull();
  });

  it("the header: no Workflows switcher; Jobs opens Jobs", () => {
    const onOpenJobs = jest.fn();
    render(
      <WorkflowView
        workspace={{ id: 1, name: "Code Factory", layout: [] }}
        team={team}
        onOpenJobs={onOpenJobs}
        jobCounts={{ running: 1, needYou: 0 }}
      />,
    );
    expect(screen.queryByLabelText("Workflows")).toBeNull();
    fireEvent.click(screen.getByTestId("workflow-jobs"));
    expect(onOpenJobs).toHaveBeenCalled();
    expect(screen.getByTestId("workflow-jobs")).toHaveTextContent("1 running");
  });
});

// C8: When it ends › Show the result in wires the last bot's result to a
// widget, the same listener Dashboard settings › Wiring writes.
it("When it ends › Show the result in wires the last bot's result to a widget", () => {
  const widget = {
    id: "w1",
    component: "Tickets",
    dashboardId: 1,
    eventHandlers: ["showTicket"],
    userPrefs: { title: "Open tickets" },
  };
  const wired = [];
  const on = (e) => wired.push(e.detail);
  window.addEventListener("dash:wire-bot-to-widget", on);
  const ws = { id: 1, name: "Code Factory", layout: [widget] };
  const { rerender } = render(<WorkflowView workspace={ws} team={team} />);
  pick(screen.getByTestId("workflow-end"));
  fireEvent.change(screen.getByLabelText("Show the result in"), {
    target: { value: "w1|showTicket" },
  });
  window.removeEventListener("dash:wire-bot-to-widget", on);
  // The line is Triage → Coder: Coder's result.
  expect(wired).toEqual([
    {
      workspaceId: 1,
      itemId: "w1",
      botId: "coder",
      ref: "local/coder",
      event: "completed",
      handlerName: "showTicket",
      botName: "Coder",
    },
  ]);
  // Once wired, the end row says where it shows.
  rerender(
    <WorkflowView
      workspace={{
        ...ws,
        layout: [
          {
            ...widget,
            listeners: { showTicket: ["bot:local/coder[coder].completed"] },
          },
        ],
      }}
      team={team}
    />,
  );
  expect(screen.getByTestId("workflow-end")).toHaveTextContent(
    /show the result in the /,
  );
});

// DASH-337: Dash's Bot results widget set to show the last bot already
// shows its result: the end row says so, and Show the result in has it.
it("a Bot results widget showing the last bot is where its result shows", () => {
  const ws = {
    id: 1,
    name: "Code Factory",
    layout: [
      {
        id: "r1",
        component: "dash.bots.BotResults",
        dashboardId: 1,
        userPrefs: { title: "Open tickets", botId: "coder" },
      },
    ],
  };
  render(<WorkflowView workspace={ws} team={team} />);
  expect(screen.getByTestId("workflow-end")).toHaveTextContent(
    /show the result in the Open tickets widget/,
  );
  pick(screen.getByTestId("workflow-end"));
  expect(screen.getByLabelText("Show the result in")).toHaveValue("r1|results");
  // It shows there already: no Bot activity widget to add.
  expect(screen.queryByText("Add it here")).toBeNull();
});

// DASH-337 (screen map marks 57, 61, 62, 81; the owner's call, 2026-12-15):
// How it runs has Stop and ask me before; the picked block clicked again
// picks nothing; the setup is checked on its own, the header's Setup says
// how it stands, a team that can't take work yet says so with Setup, and
// Resume waits for it. No test item, no test job.
describe("the Workflow's How it runs, Setup and Resume (DASH-337)", () => {
  const declared = [
    { name: "approvePlans", type: "boolean", default: true },
    { name: "mergeWhenGreen", type: "boolean", default: false },
  ];

  it("Stop and ask me before: Starting the work and Merging save at once", async () => {
    window.mainApi.bots.getTeamSettings = jest.fn(async () => ({
      workflowName: "Fix DASH bugs",
      declared,
      values: { approvePlans: true, mergeWhenGreen: false },
    }));
    window.mainApi.bots.setTeamValues = jest.fn(async () => ({}));
    draw();
    pick(screen.getByTestId("workflow-start"));
    const start = await screen.findByRole("switch", {
      name: "Starting the work",
    });
    await waitFor(() => expect(start).toBeChecked());
    const merge = screen.getByRole("switch", { name: "Merging" });
    // Merging asks first when mergeWhenGreen is off.
    expect(merge).toBeChecked();
    fireEvent.click(start);
    await waitFor(() =>
      expect(window.mainApi.bots.setTeamValues).toHaveBeenCalledWith(1, {
        values: { approvePlans: false },
      }),
    );
    fireEvent.click(merge);
    await waitFor(() =>
      expect(window.mainApi.bots.setTeamValues).toHaveBeenCalledWith(1, {
        values: { mergeWhenGreen: true },
      }),
    );
  });

  it("a team whose package doesn't offer them shows them off, saying so", async () => {
    draw();
    pick(screen.getByTestId("workflow-start"));
    expect(
      await screen.findByText("This team's package doesn't offer these stops."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "Starting the work" }),
    ).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Merging" })).toBeDisabled();
  });

  it("clicking the picked block again picks nothing: How it runs", () => {
    draw();
    // It opens with the start picked (the boards): What starts a job.
    expect(screen.queryByText("How it runs")).toBeNull();
    expect(screen.getByText("What starts a job")).toBeInTheDocument();
    pick(screen.getByTestId("workflow-start"));
    expect(screen.getByText("How it runs")).toBeInTheDocument();
    pick(screen.getAllByTestId("workflow-step")[0]);
    expect(screen.queryByText("How it runs")).toBeNull();
    pick(screen.getAllByTestId("workflow-step")[0]);
    expect(screen.getByText("How it runs")).toBeInTheDocument();
    pick(screen.getByTestId("workflow-end"));
    pick(screen.getByTestId("workflow-end"));
    expect(screen.getByText("How it runs")).toBeInTheDocument();
  });

  const coderNeeds = (ok) => ({
    ok,
    problems: [],
    off: [],
    needs: {
      bots: [
        {
          botId: "coder",
          name: "Coder",
          items: [
            {
              key: "provider:GitHub",
              kind: "provider",
              label: "GitHub",
              ok,
              text: ok ? "Connected" : "Isn't working",
              provider: "GitHub",
              ...(ok
                ? {}
                : { need: "provider:GitHub", todo: "connect GitHub" }),
            },
          ],
        },
      ],
      team: [],
    },
  });

  it("checks the setup on its own when it opens, and again when the setup changes or Settings close", async () => {
    jest.useFakeTimers();
    try {
      draw();
      await act(async () => {});
      expect(window.mainApi.bots.checkSetup).toHaveBeenCalledWith(1);
      expect(window.mainApi.bots.checkSetup).toHaveBeenCalledTimes(1);
      // A save (a bot's, the team's) checks again; its own result doesn't.
      act(() => require("../teamSetupStore").noteSetupChanged(1));
      await act(async () => {
        jest.advanceTimersByTime(500);
      });
      expect(window.mainApi.bots.checkSetup).toHaveBeenCalledTimes(2);
      // A provider added checks again too.
      act(() => {
        window.dispatchEvent(new CustomEvent("dash:provider-installed"));
      });
      await act(async () => {
        jest.advanceTimersByTime(500);
      });
      expect(window.mainApi.bots.checkSetup).toHaveBeenCalledTimes(3);
      // Back from Settings (a fix sent you there): checked again.
      act(() => {
        window.dispatchEvent(new CustomEvent("dash:settings-closed"));
      });
      await act(async () => {
        jest.advanceTimersByTime(500);
      });
      expect(window.mainApi.bots.checkSetup).toHaveBeenCalledTimes(4);
    } finally {
      jest.useRealTimers();
    }
  });

  it("the header's Setup says Ready, or how many to fix, and opens the Setup panel", async () => {
    draw();
    await waitFor(() =>
      expect(screen.getByTestId("workflow-setup")).toHaveTextContent(
        "Setup · Ready",
      ),
    );
    expect(screen.queryByText("Test")).toBeNull();
    fireEvent.click(screen.getByTestId("workflow-setup"));
    const panel = screen.getByTestId("workflow-setup-panel");
    // Each step's bot on the line, in order.
    expect(panel).toHaveTextContent(/Triage.*Coder/);
    expect(screen.queryByText("Run a test job")).toBeNull();
    fireEvent.click(screen.getByLabelText("Close setup"));
    expect(screen.queryByTestId("workflow-setup-panel")).toBeNull();
  });

  it("can't take work yet: the banner names the first problem, and its Setup opens the panel", async () => {
    window.mainApi.bots.checkSetup = jest.fn(async () => coderNeeds(false));
    draw();
    const banner = await screen.findByTestId("team-setup-banner");
    expect(banner).toHaveTextContent("This team can't take work yet");
    expect(banner).toHaveTextContent("Coder: connect GitHub.");
    expect(screen.getByTestId("workflow-setup")).toHaveTextContent(
      "Setup · 1 to fix",
    );
    expect(screen.queryByTestId("workflow-setup-panel")).toBeNull();
    fireEvent.click(banner.querySelector("button"));
    expect(screen.getByTestId("workflow-setup-panel")).toBeInTheDocument();
    expect(screen.getByText("Isn't working")).toBeInTheDocument();
  });

  it("Resume (was Go live) is disabled, Fix setup first, while setup fails", async () => {
    window.mainApi.bots.checkSetup = jest.fn(async () => coderNeeds(false));
    render(
      <WorkflowView
        workspace={{ id: 1, name: "Code Factory", layout: [] }}
        team={{
          ...team,
          pausedIds: new Set(bots.map((b) => b.id)),
        }}
      />,
    );
    await waitFor(() =>
      expect(screen.getByText("Resume").closest("button")).toBeDisabled(),
    );
    expect(screen.getByText("Fix setup first")).toBeInTheDocument();
    expect(screen.queryByText("Test must pass first")).toBeNull();
  });

  it("an untested change never gates: Resume is on while the setup passes", async () => {
    mockStatus = {
      ready: true,
      untested: "a bot changed",
      bots: [],
      other: [],
    };
    window.mainApi.bots.checkSetup = jest.fn(async () => coderNeeds(true));
    render(
      <WorkflowView
        workspace={{ id: 1, name: "Code Factory", layout: [] }}
        team={{ ...team, pausedIds: new Set(bots.map((b) => b.id)) }}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("workflow-setup")).toHaveTextContent(
        "Setup · Ready",
      ),
    );
    expect(screen.getByText("Resume").closest("button")).toBeEnabled();
    expect(screen.queryByTestId("team-setup-banner")).toBeNull();
  });

  it("no banner while the setup passes", () => {
    draw();
    expect(screen.queryByTestId("team-setup-banner")).toBeNull();
  });
});

describe("the Workflow's Dry run (DASH-349)", () => {
  it("is next to Setup and opens the Dry run window with every step", async () => {
    draw();
    const btn = screen.getByTestId("workflow-dry-run").closest("button");
    expect(btn).not.toBeDisabled();
    await act(async () => {
      fireEvent.click(btn);
    });
    const win = await screen.findByTestId("dry-run");
    expect(win).toHaveTextContent("Dry run · Fix DASH bugs");
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByTestId("dry-run")).toBeNull();
  });

  it("stays on while the setup fails", async () => {
    window.mainApi.bots.checkSetup = jest.fn(async () => ({
      ok: false,
      problems: [],
      off: [],
      needs: {
        bots: [
          {
            botId: "coder",
            name: "Coder",
            items: [
              {
                key: "provider:GitHub",
                kind: "provider",
                label: "GitHub",
                ok: false,
                text: "Isn't working",
                need: "provider:GitHub",
                todo: "connect GitHub",
              },
            ],
          },
        ],
        team: [],
      },
    }));
    draw();
    await screen.findByTestId("team-setup-banner");
    expect(
      screen.getByTestId("workflow-dry-run").closest("button"),
    ).not.toBeDisabled();
  });

  it("a bot whose setup fails says Needs setup there and can't be checked", async () => {
    window.mainApi.bots.checkSetup = jest.fn(async () => ({
      ok: false,
      problems: [],
      off: [],
      needs: {
        bots: [
          {
            botId: "coder",
            name: "Coder",
            items: [
              {
                key: "provider:GitHub",
                kind: "provider",
                label: "GitHub",
                ok: false,
                text: "Isn't working",
              },
            ],
          },
        ],
        team: [],
      },
    }));
    draw();
    await screen.findByTestId("team-setup-banner");
    await act(async () => {
      fireEvent.click(screen.getByTestId("workflow-dry-run").closest("button"));
    });
    const row = await screen.findByTestId("dry-run-step-coder");
    expect(row).toHaveTextContent("Needs setup");
    expect(
      screen.getByRole("checkbox", { name: "Run step 3: Coder" }),
    ).toBeDisabled();
  });

  it("Start dry run starts the job with its answers, closes and opens Jobs", async () => {
    window.mainApi.bots.dryRun = jest.fn(async () => ({
      jobId: "job_9",
      botId: "triage",
    }));
    const opened = jest.fn();
    window.addEventListener("dash:open-page", opened);
    try {
      draw();
      await act(async () => {
        fireEvent.click(
          screen.getByTestId("workflow-dry-run").closest("button"),
        );
      });
      await screen.findByTestId("dry-run");
      fireEvent.change(screen.getByLabelText("What should it work on?"), {
        target: { value: "Fix the login bug" },
      });
      fireEvent.click(
        screen.getByRole("checkbox", {
          name: "Run step 4: You approve the plan",
        }),
      );
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Start dry run" }));
      });
      expect(window.mainApi.bots.dryRun).toHaveBeenCalledWith(1, {
        skip: ["coder:step_c1"],
        input: { kind: "text", text: "Fix the login bug" },
        values: {},
      });
      await waitFor(() => expect(screen.queryByTestId("dry-run")).toBeNull());
      expect(opened.mock.calls[0][0].detail).toEqual({
        page: "jobs",
        jobId: "job_9",
      });
    } finally {
      window.removeEventListener("dash:open-page", opened);
    }
  });

  it("is off with no steps", () => {
    const lead = bot("lead", { role: "lead", name: "Inbox Lead" });
    render(
      <WorkflowView
        workspace={{ id: 3, name: "Inbox summary", layout: [] }}
        team={{ ...team, bots: [lead], members: [], lead }}
      />,
    );
    expect(screen.getByText("Dry run").closest("button")).toBeDisabled();
  });
});

describe("a check step (DASH-350, marks 95, 96)", () => {
  const lib = [
    {
      id: "chk_size",
      name: "Ticket has a size and a label",
      what: "It has a size.",
      kind: "rules",
      source: "yours",
      inputs: [{ key: "labels", label: "The labels", default: "bug" }],
      cost: "Free · instant rule",
      used: [],
    },
    {
      id: "builtin:pr-ci",
      name: "The PR's CI passed",
      what: "CI passed.",
      kind: "builtin",
      source: "builtin",
      inputs: [],
      cost: "Free · waits for CI",
      used: [],
    },
    {
      id: "chk_files",
      name: "These files didn't change",
      what: "None of them changed.",
      kind: "package",
      source: "yours",
      inputs: [{ key: "globs", label: "Files", default: "", required: true }],
      cost: "Free · instant",
      used: [],
    },
  ];
  let put;
  let opened;
  const onOpen = (e) => opened.push(e.detail);
  beforeEach(() => {
    opened = [];
    put = jest.fn(async (o) => ({ ok: true, index: o.index, step: {} }));
    window.mainApi.checkLibrary = {
      list: jest.fn(async () => lib),
      putOnStep: put,
      onChanged: () => () => {},
    };
    window.addEventListener("dash:open-create", onOpen);
  });
  afterEach(() => window.removeEventListener("dash:open-create", onOpen));

  it("a check with a required field waits for it before it's put on the step", async () => {
    draw();
    pick(screen.getAllByTestId("workflow-step")[1]);
    fireEvent.click(
      await screen.findByRole("button", { name: "These files didn't change" }),
    );
    expect(put).not.toHaveBeenCalled();
    expect(
      screen.getByText("Fill in Files to add this check."),
    ).toBeInTheDocument();
    const field = screen.getByLabelText("Files");
    fireEvent.change(field, { target: { value: "package.json" } });
    expect(put).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        expect.objectContaining({
          libraryId: "chk_files",
          values: { globs: "package.json" },
        }),
      ),
    );
  });

  it("a check row shows its panel: Pick a check lists the library by source", async () => {
    draw();
    pick(screen.getAllByTestId("workflow-step")[1]);
    expect(screen.getByTestId("workflow-check-step")).toBeInTheDocument();
    expect(screen.queryByTestId("checks-window")).toBeNull();
    await waitFor(() =>
      expect(
        screen
          .getAllByTestId("check-picker-group")
          .map((g) => g.textContent.slice(0, 13)),
      ).toEqual(["Your checks2T", "From packages", "Built in1The "]),
    );
    expect(screen.getByText("None yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "The PR's CI passed" }));
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        expect.objectContaining({
          botId: "triage",
          index: 0,
          insert: false,
          libraryId: "builtin:pr-ci",
        }),
      ),
    );
  });

  it("+ New check opens Create on the check's ways, for this step", async () => {
    draw();
    await screen.findByText("Fix DASH bugs");
    pick(screen.getAllByTestId("workflow-step")[1]);
    fireEvent.click(screen.getByRole("button", { name: "New check" }));
    expect(opened[0].making).toMatchObject({
      kind: "check",
      from: "step",
      step: { label: "Code Factory — Fix DASH bugs, step 2", n: 2 },
    });
    // The check it makes lands on this step.
    opened[0].onCheckMade({ id: "chk_new" });
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        expect.objectContaining({ libraryId: "chk_new", botId: "triage" }),
      ),
    );
  });

  it("If it fails › Stop the job, or Keep going, saves on the step", async () => {
    draw();
    pick(screen.getAllByTestId("workflow-step")[1]);
    fireEvent.click(screen.getByRole("radio", { name: "Stop the job" }));
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0].checks.steps[0].onFail).toBe("stop");
    fireEvent.click(screen.getByRole("radio", { name: "Keep going" }));
    await waitFor(() => expect(saves).toHaveLength(2));
    expect(saves[1].checks.steps[0].onFail).toBe("keep");
  });
});

it("a check step's Send back To names another bot of the team (CHK-006)", async () => {
  window.mainApi.checkLibrary = {
    list: jest.fn(async () => []),
    putOnStep: jest.fn(),
    onChanged: () => () => {},
  };
  draw();
  pick(screen.getAllByTestId("workflow-step")[1]);
  fireEvent.change(screen.getByLabelText("Send back to"), {
    target: { value: "coder" },
  });
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0].checks.steps[0].backTo).toBe("coder");
});

// The card cut SOUL.md to a few words and named no tools (John, 2026-12-22).
it("a step's card names its tools, its files and what it asks before", () => {
  const { stepSummary } = require("./WorkflowParts");
  const rows = Object.fromEntries(
    stepSummary({
      instructions: "# Reminder\n\nYou remind the user.\nBe short.",
      mcpServers: ["Atlassian", "Slack"],
      toolSelections: {
        Atlassian: ["search", "fetch", "a", "b", "c", "d", "e", "f"],
      },
      builtinTools: "read-only",
      projects: ["/Users/jo/notes"],
    }),
  );
  expect(rows["SOUL.md"]).toEqual([
    "# Reminder",
    "You remind the user.",
    "Be short.",
  ]);
  expect(rows.Tools).toEqual([
    "Atlassian: A, B, C, D, E, F and 2 more",
    "Slack: every tool",
  ]);
  expect(rows.Files).toEqual(["Read only, only in ~/notes"]);
  expect(rows["Asks before"][0]).toMatch(/^Anything that sends/);
  expect(rows.Commands).toBeUndefined();
});
