/**
 * Copy one of your dashboards, its team included (Create, mark 72).
 */
import { copyDashboardWithTeam, swapBots, teamOf } from "./dashboardTeamCopy";

const ev = (ref, id) => `bot:${ref}[${id}].completed`;
const WS = {
  id: 1,
  name: "Code Factory",
  themeKey: "blue",
  workflow: { first: "b_tri" },
  pages: [
    {
      layout: [
        {
          id: 5,
          type: "widget",
          component: "dash.BotResults",
          userPrefs: { botId: "b_cod" },
        },
      ],
    },
  ],
};
const BOTS = [
  {
    id: "b_lead",
    name: "Planner",
    workspaceId: 1,
    role: "lead",
    instructions: "Lead it",
  },
  { id: "b_tri", name: "Triage", workspaceId: 1, instructions: "Sort tickets" },
  {
    id: "b_cod",
    name: "Coder",
    workspaceId: 1,
    instructions: "Write code",
    skills: ["open-pr"],
    subscriptions: [
      {
        eventType: ev("local/triage", "b_tri"),
        source: {
          kind: "bot",
          ref: "local/triage",
          instanceId: "b_tri",
          event: "completed",
        },
      },
    ],
    checks: { steps: [{ kind: "approve", sendBackTo: "b_tri" }] },
  },
  { id: "b_other", name: "Elsewhere", workspaceId: 2 },
  { id: "dash", name: "Planner role", system: "dash-team", workspaceId: 1 },
];

function saver() {
  const saves = [];
  let n = 0;
  const save = jest.fn(async (def) => {
    saves.push(def);
    if (def.id) return { ...def };
    n += 1;
    return { ...def, id: `new_${n}` };
  });
  return { save, saves };
}

test("the team: the dashboard's own bots, lead included, never the Dash team", () => {
  expect(teamOf(WS, BOTS).map((b) => b.id)).toEqual([
    "b_lead",
    "b_tri",
    "b_cod",
  ]);
});

test("every bot is copied onto the new dashboard with its role; hand-ons, checks, the workflow and a results widget point at the copies", async () => {
  const { save, saves } = saver();
  const r = await copyDashboardWithTeam(WS, { bots: BOTS, save, now: 99 });
  // Three new bots on dashboard 99 (as text, like botCopy), their own names; the lead stays the lead.
  const made = saves.filter((d) => !d.id);
  expect(made.map((d) => [d.name, d.workspaceId, d.role])).toEqual([
    ["Planner", "99", "lead"],
    ["Triage", "99", undefined],
    ["Coder", "99", undefined],
  ]);
  expect(made[2].skills).toEqual(["open-pr"]);
  // Then Coder's hand-on from Triage points at Triage's copy, and its check.
  const coder = saves.find((d) => d.id === "new_3");
  expect(coder.subscriptions[0].eventType).toBe(ev("local/triage", "new_2"));
  expect(coder.subscriptions[0].source.instanceId).toBe("new_2");
  expect(coder.checks.steps[0].sendBackTo).toBe("new_2");
  // The dashboard: its own id, the workflow's first and the widget swapped.
  expect(r.workspace.id).toBe(99);
  expect(r.workspace.name).toBe("Code Factory (Copy)");
  expect(r.workspace.workflow.first).toBe("new_2");
  expect(r.workspace.pages[0].layout[0].userPrefs.botId).toBe("new_3");
  expect(r.bots.map((b) => b.id)).toEqual(["new_1", "new_2", "new_3"]);
  // The original is untouched.
  expect(WS.workflow.first).toBe("b_tri");
});

test("one id inside another is never half-swapped", () => {
  const pairs = [
    { from: { id: "b_1", name: "A" }, to: { id: "x", name: "A" } },
    { from: { id: "b_10", name: "B" }, to: { id: "y", name: "B" } },
  ];
  expect(swapBots({ a: "b_1", b: "b_10" }, pairs)).toEqual({ a: "x", b: "y" });
});

test("its team's shared values come along", async () => {
  const { save } = saver();
  const setTeamValues = jest.fn(async () => ({}));
  await copyDashboardWithTeam(WS, {
    bots: BOTS,
    save,
    now: 7,
    getTeamValues: async () => ({
      declared: [{ name: "repoUrl" }],
      values: { repoUrl: "x" },
    }),
    setTeamValues,
  });
  expect(setTeamValues).toHaveBeenCalledWith(7, {
    declare: [{ name: "repoUrl" }],
    values: { repoUrl: "x" },
  });
});

test("its workflow's name comes along", async () => {
  const { save } = saver();
  const setWorkflowName = jest.fn(async () => ({}));
  await copyDashboardWithTeam(WS, {
    bots: BOTS,
    save,
    now: 8,
    getTeamSettings: async (id) =>
      id === 1 ? { workflowName: "Fix DASH bugs" } : {},
    setWorkflowName,
  });
  expect(setWorkflowName).toHaveBeenCalledWith(8, "Fix DASH bugs");
});
