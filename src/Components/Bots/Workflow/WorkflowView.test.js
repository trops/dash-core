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
  BotChecksModal: ({ bot }) => <div data-testid="checks-window">{bot.id}</div>,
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

// A bot's row on the line, and one of its checks or stops in its panel.
const row = (i) => screen.getAllByTestId("workflow-step")[i];
const openCheck = (i, name) => {
  pick(row(i));
  openCheckIn(name);
};
const openCheckIn = (name) =>
  fireEvent.click(within(checkList()).getByRole("button", { name }));
const checkList = () => screen.getByRole("group", { name: "Checks" });
const checkNames = () =>
  within(checkList())
    .queryAllByTestId("workflow-bot-check")
    .map((x) => x.querySelector(".font-semibold").textContent);
const SIZE = /^Ticket has a size/;
const PLAN = /^You approve the plan/;

it("draws the line: trigger, the bots in order with their checks, end", async () => {
  draw();
  expect(await screen.findByText("Fix DASH bugs")).toBeInTheDocument();
  const rows = screen.getAllByTestId("workflow-step").map((r) => r.textContent);
  // Only bots are on it (AC18).
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatch(/^Triage1 check$/);
  expect(rows[1]).toMatch(/^Coder⏸ Your OK$/);
  expect(screen.getByTestId("workflow-start")).toHaveTextContent(
    "Starts weekdays at 09:00, or when you ask",
  );
});

// jsdom has no layout: what lets a long line scroll instead of squashing its
// rows is that no block or gap in the flex column may shrink.
it("a long line keeps every row's height: its blocks and gaps don't shrink", () => {
  const many = Array.from({ length: 25 }, (_, i) =>
    bot(`bot${i}`, { subscriptions: i ? [after(`bot${i - 1}`)] : [] }),
  );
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

it("a bot row shows its step panel; Edit bot opens its window; a stop opens in the panel, with a way back", async () => {
  draw();
  pick(row(1));
  expect(screen.queryByTestId("bot-window")).toBeNull();
  expect(screen.getByText(/^Step 2 of/)).toBeInTheDocument();
  expect(screen.getByTestId("workflow-bot-summary")).toHaveTextContent(
    "SOUL.md",
  );
  fireEvent.click(screen.getByText("Edit bot"));
  expect(screen.getByTestId("bot-window")).toHaveTextContent("coder:settings");
  openCheckIn(PLAN);
  expect(screen.queryByTestId("checks-window")).toBeNull();
  expect(screen.getByText("Coder · stop for my OK")).toBeInTheDocument();
  // Its name, which the job's approval shows.
  const name = screen.getByLabelText("Name");
  fireEvent.change(name, { target: { value: "Approve the plan" } });
  fireEvent.blur(name);
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0].checks.steps[0]).toMatchObject({
    kind: "you",
    name: "Approve the plan",
  });
  fireEvent.click(screen.getByRole("button", { name: "Back to Coder" }));
  expect(screen.getByText(/^Step 2 of/)).toBeInTheDocument();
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

it("+ adds a stop or a check to the bot above it, and asks which bot", async () => {
  draw();
  const plusAt = (label) => {
    fireEvent.click(screen.getByRole("button", { name: label }));
  };
  // After Coder's stop (the end): a stop goes into Coder's checks.
  plusAt("Add a step at the end");
  fireEvent.click(screen.getByRole("menuitem", { name: "Stop for my OK" }));
  // It's added at once, and Coder's list stays (TEAM-018 AC20).
  expect(screen.queryByText("Coder · stop for my OK")).toBeNull();
  expect(screen.getByText(/^Step 2 of/)).toBeInTheDocument();
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0].id).toBe("coder");
  expect(saves[0].checks.steps.map((x) => x.name)).toEqual([
    "You approve the plan",
    "You approve",
  ]);
  // A check after Triage (DASH-350, mark 95): it starts on Pick a check,
  // with + New check in its header, at the end of Triage's checks.
  plusAt("Add a step before step 2");
  fireEvent.click(screen.getByRole("menuitem", { name: "Check the work" }));
  expect(screen.queryByTestId("checks-window")).toBeNull();
  expect(screen.getByTestId("workflow-check-step")).toBeInTheDocument();
  expect(screen.getByTestId("check-picker")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "New check" })).toBeInTheDocument();
  expect(screen.getByText("Triage · new check")).toBeInTheDocument();
  // Nothing picked, nothing added: back on Triage.
  expect(screen.queryByRole("button", { name: "Remove check" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Back to Triage" }));
  expect(screen.getByText(/^Step 1 of/)).toBeInTheDocument();
  expect(checkNames()).toEqual(["Ticket has a size and a label"]);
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
  pick(row(1));
  fireEvent.click(screen.getByText("Remove step"));
  expect(
    await screen.findByText(/Removed step 2: Coder\./),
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
    /^Starts weekdays at 09:00Click/,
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

// C8: Workflow complete › Show the result in a widget wires the last bot's result to a
// widget, the same listener Dashboard settings › Wiring writes.
it("Workflow complete › Show the result in a widget wires the last bot's result to a widget", () => {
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
  fireEvent.click(screen.getByRole("button", { name: "Add to On success" }));
  fireEvent.click(
    screen.getByRole("button", { name: /^Show the result in a widget/ }),
  );
  fireEvent.change(screen.getByLabelText("Widget"), {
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
  expect(screen.getByTestId("workflow-end")).toHaveTextContent("Shows in ");
});

// DASH-337: Dash's Bot results widget set to show the last bot already
// shows its result: the end row says so, and On success has it.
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
    "Shows in Open tickets",
  );
  pick(screen.getByTestId("workflow-end"));
  expect(screen.getByLabelText("Widget")).toHaveValue("r1|results");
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
      screen.getByRole("checkbox", { name: "Run step 2: Coder" }),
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
          name: "Run You approve the plan",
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

  // A new check on Triage: its list (AC22).
  const openNew = async () => {
    draw();
    await screen.findByText("Fix DASH bugs");
    pick(row(0));
    fireEvent.click(screen.getByRole("button", { name: "Add a check" }));
  };
  const addButton = () => screen.getByRole("button", { name: "Add check" });

  it("Pick a check lists the library by source; a click opens its page and adds nothing", async () => {
    await openNew();
    await waitFor(() =>
      expect(
        screen
          .getAllByTestId("check-picker-group")
          .map((g) => g.textContent.slice(0, 13)),
      ).toEqual(["Your checks2T", "From packages", "Built in1The "]),
    );
    expect(screen.getByText("None yet.")).toBeInTheDocument();
    expect(
      within(screen.getByLabelText("Details")).queryByText("If it fails"),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "The PR's CI passed" }));
    expect(screen.queryByTestId("check-picker")).toBeNull();
    expect(screen.getByText("CI passed.")).toBeInTheDocument();
    expect(
      within(screen.getByLabelText("Details")).getByText("If it fails"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove check" })).toBeNull();
    // All checks: back on the list. Cancel: back on the bot. Still nothing.
    fireEvent.click(screen.getByRole("button", { name: "Back to All checks" }));
    expect(screen.getByTestId("check-picker")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "The PR's CI passed" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText(/^Step 1 of/)).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();
    expect(saves).toHaveLength(0);
  });

  it("Add check puts it on the bot with its If it fails, and goes back to the bot", async () => {
    await openNew();
    fireEvent.click(
      await screen.findByRole("button", { name: "The PR's CI passed" }),
    );
    fireEvent.click(screen.getByRole("radio", { name: "Keep going" }));
    expect(put).not.toHaveBeenCalled();
    fireEvent.click(addButton());
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        expect.objectContaining({
          botId: "triage",
          index: 1,
          insert: true,
          libraryId: "builtin:pr-ci",
          onFail: "keep",
        }),
      ),
    );
    expect(await screen.findByText(/^Step 1 of/)).toBeInTheDocument();
  });

  it("a check that couldn't be added says why and stays on its page", async () => {
    put.mockResolvedValueOnce({ error: "That bot no longer exists." });
    await openNew();
    fireEvent.click(
      await screen.findByRole("button", { name: "The PR's CI passed" }),
    );
    fireEvent.click(addButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That bot no longer exists.",
    );
    expect(addButton()).toBeInTheDocument();
  });

  it("Add check waits for the required fields, and keeps them on the way back", async () => {
    await openNew();
    const files = { name: "These files didn't change" };
    fireEvent.click(await screen.findByRole("button", files));
    expect(addButton()).toBeDisabled();
    expect(screen.getByText("Fill in Files.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Files"), {
      target: { value: "package.json" },
    });
    expect(addButton()).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Back to All checks" }));
    fireEvent.click(screen.getByRole("button", files));
    expect(screen.getByLabelText("Files")).toHaveValue("package.json");
    fireEvent.click(addButton());
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        expect.objectContaining({
          libraryId: "chk_files",
          values: { globs: "package.json" },
        }),
      ),
    );
  });

  it("Run a command is added by Add check, with who it's sent back to", async () => {
    await openNew();
    fireEvent.click(screen.getByRole("radio", { name: "Run a command" }));
    expect(addButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Command"), {
      target: { value: "npm test" },
    });
    fireEvent.change(screen.getByLabelText("Send back to"), {
      target: { value: "coder" },
    });
    expect(saves).toHaveLength(0);
    fireEvent.click(addButton());
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0].checks.steps[1]).toMatchObject({
      kind: "check",
      backTo: "coder",
      check: { kind: "command", command: "npm test" },
    });
    expect(screen.getByText(/^Step 1 of/)).toBeInTheDocument();
  });

  it("a bot's own check opens on its page, without the list", async () => {
    draw();
    openCheck(0, SIZE);
    expect(screen.getByTestId("workflow-check-page")).toBeInTheDocument();
    expect(screen.queryByTestId("check-picker")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add check" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Remove check" }),
    ).toBeInTheDocument();
  });

  it("a command check of yours shows its command, which this bot can change", async () => {
    window.mainApi.checkLibrary.list = jest.fn(async () => [
      {
        id: "chk_lint",
        name: "Lint passes",
        what: "",
        kind: "command",
        check: { kind: "command", command: "npm run lint" },
        source: "yours",
        inputs: [],
        used: [],
      },
    ]);
    await openNew();
    fireEvent.click(await screen.findByRole("button", { name: "Lint passes" }));
    const field = screen.getByLabelText("Command");
    expect(field).toHaveValue("npm run lint");
    fireEvent.change(field, { target: { value: "" } });
    expect(addButton()).toBeDisabled();
    fireEvent.change(field, { target: { value: "npm run lint:ci" } });
    expect(
      screen.getByText(/^Runs the command below on the work/),
    ).toBeInTheDocument();
    fireEvent.click(addButton());
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        expect.objectContaining({
          libraryId: "chk_lint",
          values: { command: "npm run lint:ci" },
        }),
      ),
    );
  });

  it("a command isn't shown as a removed check that had its id", async () => {
    window.mainApi.checkLibrary.list = jest.fn(async () => [
      {
        ...lib[1],
        used: [{ botId: "triage", stepId: "step_c2", stepName: "Old one" }],
      },
    ]);
    const list = [
      bot("triage", {
        checks: {
          steps: [
            {
              id: "step_c2",
              kind: "check",
              name: "Command passes",
              check: { kind: "command", command: "npm test" },
            },
          ],
        },
      }),
    ];
    render(
      <WorkflowView
        workspace={{ id: 1, name: "Code Factory", layout: [] }}
        team={{ ...team, bots: list, members: list }}
      />,
    );
    openCheck(0, /^Command passes/);
    await waitFor(() =>
      expect(window.mainApi.checkLibrary.list).toHaveBeenCalled(),
    );
    expect(screen.getByLabelText("Command")).toHaveValue("npm test");
    expect(screen.queryByText("CI passed.")).toBeNull();
    expect(
      screen.getByText(/^Runs the command below on the work/),
    ).toBeInTheDocument();
    const type = (value) =>
      fireEvent.change(screen.getByLabelText("Command"), { target: { value } });
    type("");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    type("npm run lint\nnpm test");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0].checks.steps[0].check.command).toBe(
      "npm run lint\nnpm test",
    );
  });

  it("+ New check opens Create for this bot; what it makes opens to be added", async () => {
    await openNew();
    fireEvent.click(screen.getByRole("button", { name: "New check" }));
    expect(opened[0].making).toMatchObject({
      kind: "check",
      from: "step",
      step: {
        label: "Code Factory — Fix DASH bugs, Triage's checks",
        botName: "Triage",
      },
    });
    act(() =>
      opened[0].onCheckMade({ id: "chk_new", name: "Mine", inputs: [] }),
    );
    expect(put).not.toHaveBeenCalled();
    fireEvent.click(addButton());
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        expect.objectContaining({ libraryId: "chk_new", botId: "triage" }),
      ),
    );
  });

  const button = (name) => screen.getByRole("button", { name });

  it("a change to a bot's check waits for Save, then goes back to the bot (AC23)", async () => {
    draw();
    openCheck(0, SIZE);
    expect(button("Save")).toBeDisabled();
    expect(button("Discard")).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Stop the job" }));
    fireEvent.click(button("Discard"));
    expect(screen.getByRole("radio", { name: "Send back" })).toBeChecked();
    expect(button("Save")).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Keep going" }));
    expect(saves).toHaveLength(0);
    fireEvent.click(button("Save"));
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0].checks.steps[0].onFail).toBe("keep");
    expect(await screen.findByText(/^Step 1 of/)).toBeInTheDocument();
    expect(screen.queryByTestId("confirmation-modal")).toBeNull();
  });

  it("leaving a check with unsaved changes asks first (AC23)", async () => {
    draw();
    openCheck(0, SIZE);
    fireEvent.click(screen.getByRole("radio", { name: "Stop the job" }));
    fireEvent.click(button("Back to Triage"));
    const ask = within(screen.getByTestId("confirmation-modal"));
    expect(ask.getByText("Discard unsaved changes?")).toBeInTheDocument();
    fireEvent.click(ask.getByText("Cancel"));
    expect(screen.getByRole("radio", { name: "Stop the job" })).toBeChecked();
    pick(row(1));
    fireEvent.click(
      within(screen.getByTestId("confirmation-modal")).getByText("Discard"),
    );
    expect(screen.getByText(/^Step 2 of/)).toBeInTheDocument();
    openCheck(0, SIZE);
    expect(screen.getByRole("radio", { name: "Send back" })).toBeChecked();
    expect(saves).toHaveLength(0);
  });

  const pkgCheck = {
    id: "pkg:@trops/dash-check/git.noNewMatches",
    name: "No added line matches",
    what: "No new TODO.",
    kind: "package",
    source: "package",
    helper: "git.noNewMatches",
    pkg: { id: "@trops/dash-check", version: "0.9.3" },
    inputs: [
      { key: "pattern", label: "Pattern", default: "", required: true },
      { key: "base", label: "Base branch", default: "main" },
      { key: "strict", label: "Strict", default: "false" },
      { key: "command", label: "Command", default: "npm test" },
    ],
    used: [],
  };
  const withPackage = () => {
    window.mainApi.checkLibrary.list = jest.fn(async () => [pkgCheck]);
    window.mainApi.checkLibrary.save = jest.fn(async (def) => ({
      check: { ...def, id: "chk_copy", source: "yours" },
    }));
  };

  it("a package's check is read only but for what it needs; Duplicate makes one to change (AC24)", async () => {
    withPackage();
    await openNew();
    fireEvent.click(await screen.findByRole("button", { name: pkgCheck.name }));
    expect(screen.getByText(/^From a package: read only/)).toBeInTheDocument();
    for (const label of ["Base branch", "Strict", "Command"])
      expect(screen.queryByLabelText(label)).toBeNull();
    expect(screen.getByText("npm test")).toBeInTheDocument();
    expect(screen.getByText("Off")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Pattern"), {
      target: { value: "TODO" },
    });
    expect(screen.queryByLabelText("Name")).toBeNull();
    fireEvent.click(button("Duplicate"));
    expect(await screen.findByLabelText("Name")).toHaveValue(
      "No added line matches (copy)",
    );
    expect(
      screen.getByText(
        'Remix of "No added line matches" from @trops/dash-check',
      ),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " " } });
    expect(addButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "No TODOs" },
    });
    expect(screen.queryByText(/read only/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Duplicate" })).toBeNull();
    expect(screen.getByLabelText("Pattern")).toHaveValue("TODO");
    fireEvent.change(screen.getByLabelText("Command"), {
      target: { value: "npm run check" },
    });
    expect(put).not.toHaveBeenCalled();
    fireEvent.click(addButton());
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        expect.objectContaining({
          insert: true,
          libraryId: "chk_copy",
          values: { pattern: "TODO", command: "npm run check" },
        }),
      ),
    );
    // Renamed before it goes on the bot, with its credit kept.
    expect(window.mainApi.checkLibrary.save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: "chk_copy",
        name: "No TODOs",
        remixedFrom: expect.objectContaining({ package: "@trops/dash-check" }),
      }),
    );
  });

  it("a tracker check from a package takes your provider, without duplicating it (AC26)", async () => {
    withPackage();
    window.mainApi.checkLibrary.list = jest.fn(async () => [
      {
        ...pkgCheck,
        inputs: [
          { key: "provider", label: "Provider", default: "jira" },
          { key: "cloudId", label: "Cloud id", default: "" },
          { key: "tool", label: "Tool", default: "getJiraIssue" },
        ],
      },
    ]);
    window.mainApi.bots.listToolSources = jest.fn(async () => [
      { name: "Slack", type: "slack" },
      { name: "Atlassian", type: "atlassian" },
    ]);
    await openNew();
    fireEvent.click(await screen.findByRole("button", { name: pkgCheck.name }));
    expect(screen.getByLabelText("Provider")).toHaveValue("Atlassian");
    expect(screen.queryByLabelText("Tool")).toBeNull();
    fireEvent.change(screen.getByLabelText("Cloud id"), {
      target: { value: "abc" },
    });
    fireEvent.click(addButton());
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        expect.objectContaining({
          libraryId: pkgCheck.id,
          values: { provider: "Atlassian", cloudId: "abc" },
        }),
      ),
    );
  });

  it("Pick a check says what each check uses, and Free or AI (CHK-007 AC14)", async () => {
    window.mainApi.checkLibrary.list = jest.fn(async () => [
      { ...pkgCheck, uses: { by: "provider", name: "Jira" } },
      {
        ...pkgCheck,
        id: "pkg:node-tests-pass",
        name: "Node tests pass",
        pkg: { id: "node-tests-pass", where: "Ships with Dash" },
        uses: { by: "script" },
      },
      {
        id: "chk_j",
        name: "Reads well",
        source: "yours",
        kind: "bot",
        uses: { by: "ai" },
        used: [],
      },
    ]);
    await openNew();
    const rowOf = async (name) =>
      (await screen.findByRole("button", { name })).closest(
        "[data-testid='check-picker-group'] > div",
      );
    expect(await rowOf(pkgCheck.name)).toHaveTextContent(
      /Jira · @trops\/dash-check.*Free/,
    );
    // Dash's own starter is built in, not from a package.
    const [, packages, builtIn] = screen.getAllByTestId("check-picker-group");
    expect(within(packages).queryByText("Node tests pass")).toBeNull();
    expect(within(builtIn).getByText("Node tests pass")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Node tests pass" }));
    expect(screen.getByText(/^Built in: read only/)).toBeInTheDocument();
    fireEvent.click(button("Back to All checks"));
    expect(await rowOf("Reads well")).toHaveTextContent(/A bot judges.*AI/);
  });

  it("a setting's i says what it means, read only or not (CHK-007 AC15)", async () => {
    withPackage();
    window.mainApi.checkLibrary.list = jest.fn(async () => [
      {
        ...pkgCheck,
        inputs: [
          {
            key: "strict",
            label: "Strict",
            default: "false",
            help: "Off: no.",
          },
          { key: "other", label: "Other", default: "x" },
        ],
      },
    ]);
    await openNew();
    fireEvent.click(await screen.findByRole("button", { name: pkgCheck.name }));
    expect(screen.queryByRole("button", { name: "About Other" })).toBeNull();
    fireEvent.click(button("About Strict"));
    expect(screen.getByText("Off: no.")).toBeInTheDocument();
  });

  it("renaming one of yours saves, and says who else uses it (AC25)", async () => {
    const mine = {
      ...pkgCheck,
      id: "chk_m1",
      name: "Mine",
      source: "yours",
      kind: "helper",
      check: { kind: "helper", use: "git.noNewMatches" },
      inputs: [],
      used: [
        { botId: "triage", stepId: "step_c1", stepName: "Mine" },
        { botId: "coder", stepId: "step_c9", stepName: "Mine" },
      ],
    };
    withPackage();
    window.mainApi.checkLibrary.list = jest.fn(async () => [mine]);
    const list = [
      bot("triage", {
        checks: {
          steps: [
            {
              id: "step_c1",
              kind: "check",
              name: "Mine",
              libraryId: "chk_m1",
              check: mine.check,
            },
          ],
        },
      }),
    ];
    render(
      <WorkflowView
        workspace={{ id: 1, name: "Code Factory", layout: [] }}
        team={{ ...team, bots: list, members: list }}
      />,
    );
    openCheck(0, /^Mine/);
    const name = await screen.findByLabelText("Name");
    expect(screen.queryByText(/other step/)).toBeNull();
    fireEvent.change(name, { target: { value: "Better" } });
    expect(
      screen.getByText(
        "1 other step uses this check: the name changes there too.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(button("Save"));
    await waitFor(() =>
      expect(window.mainApi.checkLibrary.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: "chk_m1", name: "Better" }),
      ),
    );
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        expect.objectContaining({ insert: false, libraryId: "chk_m1" }),
      ),
    );
  });

  it("Duplicate on a bot's package check: the copy takes its place on Save (AC24)", async () => {
    withPackage();
    const list = [
      bot("triage", {
        checks: {
          steps: [
            {
              id: "step_c1",
              kind: "check",
              name: pkgCheck.name,
              libraryId: pkgCheck.id,
              values: { pattern: "TODO" },
              check: { kind: "helper", use: "git.noNewMatches" },
            },
          ],
        },
      }),
    ];
    render(
      <WorkflowView
        workspace={{ id: 1, name: "Code Factory", layout: [] }}
        team={{ ...team, bots: list, members: list }}
      />,
    );
    openCheck(0, /^No added line/);
    fireEvent.click(await screen.findByRole("button", { name: "Duplicate" }));
    expect(await screen.findByLabelText("Name")).toHaveValue(
      "No added line matches (copy)",
    );
    expect(put).not.toHaveBeenCalled();
    fireEvent.click(button("Save"));
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        expect.objectContaining({
          index: 0,
          insert: false,
          libraryId: "chk_copy",
          values: { pattern: "TODO" },
        }),
      ),
    );
  });
});

it("a check step's Send back To names another bot of the team (CHK-006)", async () => {
  window.mainApi.checkLibrary = {
    list: jest.fn(async () => []),
    putOnStep: jest.fn(),
    onChanged: () => () => {},
  };
  draw();
  openCheck(0, SIZE);
  fireEvent.change(screen.getByLabelText("Send back to"), {
    target: { value: "coder" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0].checks.steps[0].backTo).toBe("coder");
});

// TEAM-018 AC18 (screen map mark 99): a bot's checks and its limits are in
// its step panel.
describe("a bot's step panel (AC18)", () => {
  const rule = (id, name, extra = {}) => ({
    id,
    kind: "check",
    name,
    check: { kind: "rules", rules: [] },
    ...extra,
  });
  const three = [
    bot("coder", {
      checks: {
        steps: [
          rule("a", "Lint"),
          rule("b", "CI", { onFail: "stop" }),
          rule("c", "Review", { held: true }),
        ],
        maxTries: 3,
      },
    }),
    bot("reporter", { subscriptions: [after("coder")] }),
  ];
  const drawThree = (list = three) =>
    render(
      <WorkflowView
        workspace={{ id: 1, name: "Code Factory", layout: [] }}
        team={{ ...team, bots: list, members: list }}
      />,
    );
  const orders = () => saves.map((x) => x.checks.steps.map((y) => y.name));

  it("lists its checks as they run: cost, and where a failed one goes", () => {
    drawThree();
    pick(row(0));
    const rows = within(checkList()).getAllByTestId("workflow-bot-check");
    expect(rows[0]).toHaveTextContent(/Lint.*Free · instant rule.*↺ Coder/);
    expect(rows[1]).toHaveTextContent(/CI.*✕ stop/);
    expect(rows[2]).toHaveTextContent("Review (off)");
    expect(screen.getByLabelText("Move Lint up")).toBeDisabled();
    expect(screen.getByLabelText("Move Review down")).toBeDisabled();
  });

  it("↑ ↓ and a drag reorder them; quick clicks each build on the last", async () => {
    drawThree();
    pick(row(0));
    fireEvent.click(screen.getByLabelText("Move Review up"));
    fireEvent.click(screen.getByLabelText("Move Review up"));
    expect(checkNames()).toEqual(["Review (off)", "Lint", "CI"]);
    await waitFor(() => expect(saves).toHaveLength(2));
    expect(orders()).toEqual([
      ["Lint", "Review", "CI"],
      ["Review", "Lint", "CI"],
    ]);
  });

  it("a drag puts it where it's dropped", async () => {
    drawThree();
    pick(row(0));
    const rows = within(checkList()).getAllByTestId("workflow-bot-check");
    fireEvent.dragStart(rows[0]);
    fireEvent.dragOver(rows[2]);
    fireEvent.drop(rows[2]);
    await waitFor(() => expect(orders()).toEqual([["CI", "Review", "Lint"]]));
  });

  it("a check opens here, says its place, and Remove check goes back, with Undo", async () => {
    drawThree();
    openCheck(0, /^CI/);
    expect(screen.getByText("Coder · check 2 of 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove check" }));
    expect(screen.getByText(/^Step 1 of/)).toBeInTheDocument();
    expect(await screen.findByText("Removed Coder's check: CI.")).toBeTruthy();
    await waitFor(() => expect(orders()).toEqual([["Lint", "Review"]]));
    fireEvent.click(screen.getByText("Undo"));
    await waitFor(() => expect(orders()[1]).toEqual(["Lint", "CI", "Review"]));
  });

  it("no checks: it says so, tries is off; + Add a stop goes on the bot", async () => {
    drawThree();
    pick(row(1));
    expect(
      screen.getByText("No checks yet: Reporter's work goes straight on."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More tries" })).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Add a stop for my OK" }),
    );
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0]).toMatchObject({
      id: "reporter",
      checks: { steps: [{ kind: "you", name: "You approve" }] },
    });
    // The list stays, no message (AC20).
    expect(screen.getByText(/^Step 2 of/)).toBeInTheDocument();
    expect(screen.queryByText(/^Added/)).toBeNull();
    expect(screen.queryByText("Undo")).toBeNull();
  });

  it("the trash on a row removes that check, with Undo; the list stays", async () => {
    drawThree();
    pick(row(0));
    fireEvent.click(screen.getByRole("button", { name: "Remove CI" }));
    await waitFor(() => expect(orders()).toEqual([["Lint", "Review"]]));
    expect(screen.getByText(/^Step 1 of/)).toBeInTheDocument();
    expect(screen.getByText(/^Removed .*'s check: CI\.$/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Undo"));
    await waitFor(() => expect(orders()[1]).toEqual(["Lint", "CI", "Review"]));
  });

  it("ten checks is the most: the buttons say so", () => {
    const full = [
      bot("coder", {
        checks: {
          steps: Array.from({ length: 10 }, (_, i) => rule(`s${i}`, `C${i}`)),
        },
      }),
    ];
    drawThree(full);
    pick(row(0));
    expect(screen.getByRole("button", { name: "Add a check" })).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: "Add a step at the end" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Check the work" }));
    expect(
      screen.getByText(
        "Coder has 10 checks and stops, the most a bot can have.",
      ),
    ).toBeInTheDocument();
  });

  it("Number of tries saves on its checks; Max turns is its own, or the Dash default", async () => {
    window.mainApi.bots.getSettings = jest.fn(async () => ({
      aiResolved: { limits: { steps: 30 } },
    }));
    drawThree();
    pick(row(0));
    const limits = screen.getByRole("group", { name: "Limits" });
    const turns = within(limits).getByRole("group", {
      name: "Max turns per try",
    });
    await waitFor(() => expect(turns).toHaveTextContent("30"));
    expect(limits).toHaveTextContent("Dash default");
    fireEvent.click(screen.getByRole("button", { name: "More tries" }));
    fireEvent.click(screen.getByRole("button", { name: "More turns" }));
    fireEvent.click(screen.getByRole("button", { name: "More turns" }));
    expect(turns).toHaveTextContent("40");
    await waitFor(() => expect(saves).toHaveLength(3));
    expect(saves[0].checks.maxTries).toBe(4);
    expect(saves[0].checks.steps).toHaveLength(3);
    expect(saves[2]).toEqual({ id: "coder", runLimits: { steps: 40 } });
  });

  it("Use Dash default takes its own max turns off, its other limits kept", async () => {
    window.mainApi.bots.getSettings = jest.fn(async () => ({
      aiResolved: { limits: { steps: 25 } },
    }));
    drawThree([bot("coder", { runLimits: { steps: 60, minutes: 10 } })]);
    pick(row(0));
    fireEvent.click(
      await screen.findByRole("button", { name: "Use Dash default (25)" }),
    );
    await waitFor(() =>
      expect(saves).toEqual([{ id: "coder", runLimits: { minutes: 10 } }]),
    );
  });

  it("a save that's refused says so and shows what's saved", async () => {
    window.mainApi.bots.save = jest.fn(async () => {
      throw new Error("the dashboard is being edited");
    });
    drawThree();
    pick(row(0));
    fireEvent.click(screen.getByLabelText("Move CI up"));
    expect(
      await screen.findByText("Not saved: the dashboard is being edited"),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(checkNames()).toEqual(["Lint", "CI", "Review (off)"]),
    );
  });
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

it("a bot on a provider profile shows its name as the model", () => {
  const { botSummary, stepSummary } = require("./WorkflowParts");
  const model = (rows) => Object.fromEntries(rows).Model;
  expect(model(botSummary({}, "Everyday"))).toBe("Everyday");
  expect(model(stepSummary({}, null, "Everyday"))).toEqual(["Everyday"]);
  expect(model(botSummary({ model: "opus" }))).toBe("opus");
});

// TEAM-018 AC34 (John 2026-12-25): the brief is the line's first row.
it("Read the brief is above What starts a job; unsaved words ask first", async () => {
  const onSaveBrief = jest.fn(async () => ({}));
  render(
    <WorkflowView
      workspace={{ id: 1, name: "Code Factory", brief: { goal: "Ship fixes" } }}
      team={team}
      onSaveBrief={onSaveBrief}
    />,
  );
  const row = screen.getByTestId("workflow-brief-row");
  expect(row).toHaveTextContent("Ship fixesThe brief.");
  expect(
    row.compareDocumentPosition(screen.getByTestId("workflow-start")) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  pick(row);
  fireEvent.change(screen.getByLabelText(/^What do you want/), {
    target: { value: "New" },
  });
  pick(screen.getByTestId("workflow-start"));
  expect(screen.getByText("Discard unsaved changes?")).toBeInTheDocument();
  expect(screen.getByLabelText(/^What do you want/)).toHaveValue("New");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(onSaveBrief).toHaveBeenCalledWith({ goal: "New" }),
  );
});
