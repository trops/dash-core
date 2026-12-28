/**
 * Copy one of your dashboards, its team included (Create, mark 72).
 */
import {
  copyDashboardWithTeam,
  duplicateWithTeam,
  swapBots,
  teamOf,
} from "./dashboardTeamCopy";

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
    ["Triage", "99", undefined],
    ["Coder", "99", undefined],
    ["Planner", "99", "lead"],
  ]);
  expect(made[1].skills).toEqual(["open-pr"]);
  // Then Coder's hand-on from Triage points at Triage's copy, and its check.
  const coder = saves.find((d) => d.id === "new_2");
  expect(coder.subscriptions[0].eventType).toBe(ev("local/triage", "new_1"));
  expect(coder.subscriptions[0].source.instanceId).toBe("new_1");
  expect(coder.checks.steps[0].sendBackTo).toBe("new_1");
  // The dashboard: its own id, the workflow's first and the widget swapped.
  expect(r.workspace.id).toBe(99);
  expect(r.workspace.name).toBe("Code Factory (Copy)");
  expect(r.workspace.workflow.first).toBe("new_1");
  expect(r.workspace.pages[0].layout[0].userPrefs.botId).toBe("new_2");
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

test("a bot comes whole: folders, fixed steps, permissions level, what it does after; never its sessions, ids or package", async () => {
  const { save, saves } = saver();
  const bot = {
    id: "b_cod",
    name: "Coder",
    ref: "trops/coder",
    workspaceId: 1,
    teams: ["1", "2"],
    instructions: "Write code",
    approvalPolicy: "unattended",
    projects: ["{workRoot}/app"],
    setup: [{ run: "npm ci" }],
    after: { pass: [{ do: "lead" }] },
    commands: { allow: ["npm"] },
    someSettingAddedLater: 1,
    session: { state: "s" },
    chatSession: { state: "c" },
    teamSessions: { 2: {} },
    installedFrom: { package: "trops/coder" },
    createdAt: "2026-01-01",
  };
  await copyDashboardWithTeam(WS, { bots: [bot], save, now: 99 });
  expect(saves).toEqual([
    {
      name: "Coder",
      workspaceId: "99",
      instructions: "Write code",
      approvalPolicy: "unattended",
      projects: ["{workRoot}/app"],
      setup: [{ run: "npm ci" }],
      after: { pass: [{ do: "lead" }] },
      commands: { allow: ["npm"] },
      someSettingAddedLater: 1,
      subscriptions: [],
    },
  ]);
});

test("a widget that starts a bot does so on the copy, not from the original dashboard", async () => {
  const { save, saves } = saver();
  const sub = {
    eventType: "trops.x.Board[5].picked",
    source: { kind: "widget", instanceId: "5", workspaceId: "1" },
  };
  await copyDashboardWithTeam(WS, {
    bots: [
      { id: "b_1", name: "Planner", workspaceId: 1, subscriptions: [sub] },
    ],
    save,
    now: 99,
  });
  expect(saves[1]).toEqual({
    id: "new_1",
    subscriptions: [{ ...sub, source: { ...sub.source, workspaceId: "99" } }],
  });
});

test("its team's settings are copied, each bot named with its copy", async () => {
  const { save } = saver();
  const copyTeamSettings = jest.fn(async () => ({ ok: true }));
  await copyDashboardWithTeam(WS, {
    bots: BOTS,
    save,
    now: 7,
    copyTeamSettings,
  });
  expect(copyTeamSettings).toHaveBeenCalledWith(1, 7, [
    { from: "b_tri", to: "new_1" },
    { from: "b_cod", to: "new_2" },
    { from: "b_lead", to: "new_3" },
  ]);
});

describe("duplicateWithTeam", () => {
  afterEach(() => delete window.mainApi);

  test("saves the bots, then the dashboard", async () => {
    const { save } = saver();
    window.mainApi = { bots: { save, list: async () => BOTS } };
    const saveDashboard = jest.fn(async (d) => d);
    const made = await duplicateWithTeam(WS, { saveDashboard });
    expect(made.name).toBe("Code Factory (Copy)");
    expect(made.workflow.first).toBe("new_1");
  });

  // Dash refuses a trigger from a widget whose dashboard isn't saved yet.
  const widgetSub = {
    eventType: "x.Ticket[5].workRequested",
    source: { kind: "widget", instanceId: "5", workspaceId: "1" },
  };
  const started = [
    BOTS[0],
    { ...BOTS[1], subscriptions: [widgetSub] },
    BOTS[2],
  ];

  test("a bot started by one of its widgets: its trigger is saved once the copy is", async () => {
    let onDisk = null;
    let n = 0;
    const save = jest.fn(async (d) => {
      for (const s of d.subscriptions || [])
        if (s.source.kind === "widget" && s.source.workspaceId !== onDisk)
          throw new Error("that widget isn't on that dashboard");
      return d.id ? d : { ...d, id: `new_${++n}` };
    });
    window.mainApi = { bots: { save, list: async () => started } };
    await duplicateWithTeam(WS, {
      saveDashboard: async (d) => {
        onDisk = String(d.id);
        return d;
      },
    });
    const wired = save.mock.calls
      .map((c) => c[0])
      .find((d) => d.id === "new_1");
    expect(wired.subscriptions[0].source.workspaceId).toBe(onDisk);
  });

  test("a trigger that can't be saved takes the copy away again: the dashboard, then its bots", async () => {
    const gone = [];
    let n = 0;
    const save = async (d) => {
      if (d.id) throw new Error("refused");
      return { ...d, id: `new_${++n}` };
    };
    window.mainApi = {
      bots: {
        save,
        delete: async (id) => gone.push(id),
        list: async () => started,
      },
    };
    let copyId = null;
    await expect(
      duplicateWithTeam(WS, {
        saveDashboard: async (d) => {
          copyId = d.id;
        },
        deleteDashboard: async (id) => gone.push(id),
      }),
    ).rejects.toThrow("refused");
    expect(gone).toEqual([copyId, "new_1", "new_2", "new_3"]);
  });

  test("leaves no bots behind when a bot or the dashboard can't be saved", async () => {
    const { save } = saver();
    const remove = jest.fn(async () => true);
    window.mainApi = { bots: { save, delete: remove, list: async () => BOTS } };
    const full = async () => {
      throw new Error("disk full");
    };
    await expect(
      duplicateWithTeam(WS, { saveDashboard: full }),
    ).rejects.toThrow("disk full");
    expect(remove.mock.calls.map((c) => c[0])).toEqual([
      "new_1",
      "new_2",
      "new_3",
    ]);

    remove.mockClear();
    let n = 0;
    window.mainApi.bots.save = async (d) => {
      n += 1;
      if (n === 2) throw new Error("no");
      return { ...d, id: "only" };
    };
    const saveDashboard = jest.fn();
    await expect(duplicateWithTeam(WS, { saveDashboard })).rejects.toThrow();
    expect(remove.mock.calls).toEqual([["only"]]);
    expect(saveDashboard).not.toHaveBeenCalled();
  });
});
