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
jest.mock("../TeamBudgetDialog", () => ({ TeamBudgetDialog: () => null }));
jest.mock("./useTeamActions", () => ({
  useTeamActions: () => ({
    addBot: jest.fn(),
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

it("a bot row opens its settings window; a check or stop row its checks on that step", () => {
  draw();
  const rows = screen.getAllByTestId("workflow-step");
  fireEvent.click(rows[2]);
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

it("Remove step in the bot window takes it out; Undo puts it back", async () => {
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
