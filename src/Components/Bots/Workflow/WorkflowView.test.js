/**
 * DASH-307 — the Workflow screen: the line from the team, one behaviour per
 * row kind, steps added from the +, and a removed step undone.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { WorkflowView } from "./WorkflowView";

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
jest.mock("../TeamSetupSheet", () => ({ TeamSetupSheet: () => null }));
jest.mock("../TeamBudgetDialog", () => ({
  TeamBudgetDialog: ({ open }) =>
    open ? <div data-testid="budget-dialog" /> : null,
}));
jest.mock("../useTeamSetup", () => ({
  useTeamSetup: () => ({ ready: true, untested: null }),
  useSetupSteps: () => ({ done: 4, total: 5 }),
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
  window.mainApi = {
    bots: {
      save: jest.fn(async (s) => saves.push(s)),
      get: jest.fn(async (id) => bots.find((b) => b.id === id)),
      list: jest.fn(async () => bots),
      getTeamSettings: jest.fn(async () => ({ workflowName: "Fix DASH bugs" })),
      setOneJobAtATime: jest.fn(async () => {}),
      pauseBot: jest.fn(async () => {}),
      resumeBot: jest.fn(async () => {}),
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

it("a bot row shows its Step panel; Edit bot opens its window; a check or stop row its checks on that step", () => {
  draw();
  const rows = screen.getAllByTestId("workflow-step");
  fireEvent.click(rows[2]);
  expect(screen.queryByTestId("bot-window")).toBeNull();
  expect(screen.getByText("Step 3")).toBeInTheDocument();
  expect(screen.getByTestId("workflow-bot-summary")).toHaveTextContent(
    "SOUL.md",
  );
  fireEvent.click(screen.getByText("Edit bot"));
  expect(screen.getByTestId("bot-window")).toHaveTextContent("coder:settings");
  fireEvent.click(rows[3]);
  expect(screen.getByTestId("checks-window")).toHaveTextContent("coder:0:null");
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
  // A check after Triage: Triage's checks editor, adding at its place.
  plusAt("Add a step before step 2");
  fireEvent.click(screen.getByRole("menuitem", { name: "Check the work" }));
  expect(screen.getByTestId("checks-window")).toHaveTextContent(
    "triage:null:0",
  );
  // Before the first bot only a bot can go.
  plusAt("Add a step before step 1");
  expect(screen.queryByRole("menuitem", { name: "Check the work" })).toBeNull();
  fireEvent.click(screen.getByRole("menuitem", { name: "A bot does work" }));
  expect(screen.getAllByText("New step").length).toBe(2);
  fireEvent.change(screen.getByLabelText("Which bot"), {
    target: { value: "reviewer" },
  });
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
  fireEvent.click(screen.getAllByTestId("workflow-step")[2]);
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
  fireEvent.change(screen.getByLabelText("Which bot"), {
    target: { value: "lead" },
  });
  await waitFor(() =>
    expect(onSaveWorkflow).toHaveBeenCalledWith({ first: "lead" }),
  );
  rerender(
    <WorkflowView
      workspace={{
        id: 2,
        name: "Probe",
        layout: [],
        workflow: { first: "lead" },
      }}
      team={lone}
      onSaveWorkflow={onSaveWorkflow}
    />,
  );
  const rows = screen.getAllByTestId("workflow-step");
  expect(rows).toHaveLength(1);
  expect(rows[0]).toHaveTextContent("Probe Lead");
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
  fireEvent.click(screen.getByRole("button", { name: "make a new one" }));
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
// on the dashboard, and off, Run a first job shows disabled, saying why.
it("By hand, or by asking the lead: flips and saves; off disables Run a first job", async () => {
  window.mainApi.bots.getTeamSettings = jest.fn(async () => ({
    workflowName: "Fix DASH bugs",
    testItem: { id: "DASH-234" },
  }));
  const onSaveWorkflow = jest.fn(async () => {});
  const ws = { id: 1, name: "Code Factory", layout: [] };
  const { rerender } = render(
    <WorkflowView workspace={ws} team={team} onSaveWorkflow={onSaveWorkflow} />,
  );
  fireEvent.click(screen.getByTestId("workflow-start"));
  const sw = () =>
    screen.getByRole("switch", { name: /^By hand, or by asking the lead/ });
  expect(sw()).toBeChecked();
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Run a first job" }),
    ).toBeEnabled(),
  );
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
  expect(
    screen.getByRole("button", { name: "Run a first job" }),
  ).toBeDisabled();
  expect(
    screen.getByText("This workflow only runs on its schedule."),
  ).toBeInTheDocument();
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
  // Setup & test is Setup N/5 now (DASH-336, until DASH-337).
  expect(screen.getByText("Setup 4/5")).toBeInTheDocument();
  // No "+ Add bot" either: bots are added with the line's + (John).
  expect(screen.queryByRole("button", { name: "+ Add bot" })).toBeNull();
});

// DASH-336: the Workflow screen of the screen map.
describe("the Workflow screen (DASH-336)", () => {
  it("with nothing picked: How it runs, the handoff switch and Budget…", async () => {
    window.mainApi.bots.setUsesHandoffs = jest.fn(async () => ({}));
    draw();
    expect(await screen.findByText("How it runs")).toBeInTheDocument();
    // Queue jobs is only in What starts a job.
    expect(screen.queryByRole("switch", { name: "Queue jobs" })).toBeNull();
    fireEvent.click(
      screen.getByRole("switch", { name: /^Bots pass work in a standard/ }),
    );
    await waitFor(() =>
      expect(window.mainApi.bots.setUsesHandoffs).toHaveBeenCalledWith(1, true),
    );
    fireEvent.click(screen.getByText("Budget…"));
    expect(screen.getByTestId("budget-dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("workflow-start"));
    expect(screen.getByRole("switch", { name: "Queue jobs" })).toBeTruthy();
  });

  it("the Step panel moves its bot", async () => {
    draw();
    fireEvent.click(screen.getAllByTestId("workflow-step")[0]);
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
  fireEvent.click(screen.getByTestId("workflow-end"));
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
