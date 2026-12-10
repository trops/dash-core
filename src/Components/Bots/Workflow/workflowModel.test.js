/**
 * DASH-307 — the Workflow screen's line, read from the team and written
 * back as bot saves.
 */
import {
  cronFor,
  daysText,
  entryTriggers,
  insertBot,
  insertStop,
  lineBots,
  lineSteps,
  loopText,
  moveBot,
  ownerAt,
  parseCron,
  removeBot,
  restoreOf,
  rewire,
  triggerLine,
  withSchedule,
} from "./workflowModel";

const ev = (id, event = "completed") => `bot:local/${id}[${id}].${event}`;
const after = (id) => ({
  eventType: ev(id),
  source: {
    kind: "bot",
    ref: `local/${id}`,
    instanceId: id,
    event: "completed",
  },
  label: `${id} › Completed`,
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
const check = (id, name, extra = {}) => ({
  id,
  kind: "check",
  name,
  check: { kind: "command", command: "npm run lint" },
  ...extra,
});

// The board's line: Triage → check → Planner (lead) → you → Coder → check.
const team = () => {
  const triage = bot("triage", {
    schedules: [{ cron: "0 9 * * 1-5", prompt: "Go" }],
    checks: {
      steps: [check("step_c1", "Ticket has a size and a label")],
      onFail: "retry",
    },
  });
  const planner = bot("planner", {
    role: "lead",
    subscriptions: [after("triage")],
    checks: {
      steps: [{ id: "step_c1", kind: "you", name: "You approve the plan" }],
    },
  });
  const coder = bot("coder", {
    subscriptions: [after("planner")],
    checks: { steps: [check("step_c1", "Lint passes")] },
  });
  const tester = bot("tester");
  return [planner, triage, coder, tester];
};

describe("the line", () => {
  it("follows the hand-ons from the first bot, the lead too", () => {
    expect(lineBots(team()).map((b) => b.id)).toEqual([
      "triage",
      "planner",
      "coder",
    ]);
  });

  it("a team with no hand-ons is its first bot that isn't the lead", () => {
    expect(
      lineBots([bot("lead", { role: "lead" }), bot("solo"), bot("two")]).map(
        (b) => b.id,
      ),
    ).toEqual(["solo"]);
    expect(lineBots([])).toEqual([]);
  });

  it("follows teams wired before the Workflow screen: run (fresh) and their own events", () => {
    // The old team diagram's wiring: "Reporter › completed → run Ticket Bot
    // (fresh)", a bot's own event, and a failure that goes back.
    const run = (id, event = "completed") => ({
      ...after(id),
      eventType: ev(id, event),
      action: "run",
    });
    const bots = [
      bot("reporter"),
      bot("ticket", { subscriptions: [run("reporter")] }),
      bot("planner", { subscriptions: [run("ticket", "tool.publish_event")] }),
      bot("coder", {
        subscriptions: [run("planner"), run("reviewer", "failed")],
      }),
      bot("reviewer", { subscriptions: [after("coder")] }),
    ];
    expect(lineBots(bots).map((b) => b.id)).toEqual([
      "reporter",
      "ticket",
      "planner",
      "coder",
      "reviewer",
    ]);
  });

  it("a line that loops back to its first bot still shows every bot", () => {
    const bots = [
      bot("a", { subscriptions: [after("c")] }),
      bot("b", { subscriptions: [after("a")] }),
      bot("c", { subscriptions: [after("b")] }),
    ];
    expect(lineBots(bots).map((b) => b.id)).toEqual(["a", "b", "c"]);
  });

  it("each bot, then its checks and stops, with where a fail goes", () => {
    const steps = lineSteps(lineBots(team()));
    expect(steps.map((s) => [s.k, s.name])).toEqual([
      ["bot", "Triage"],
      ["check", "Ticket has a size and a label"],
      ["bot", "Planner"],
      ["stop", "You approve the plan"],
      ["bot", "Coder"],
      ["check", "Lint passes"],
    ]);
    expect(loopText(steps[1])).toBe("↺ Triage");
    expect(loopText({ ...steps[5], fail: "ask" })).toBe("⏸ ask me");
    expect(loopText({ ...steps[5], fail: "stop" })).toBe("✕ stop");
  });

  it("a step added at a gap belongs to the bot above it", () => {
    const steps = lineSteps(lineBots(team()));
    expect(ownerAt(steps, 0)).toBeNull();
    expect(ownerAt(steps, 1)).toMatchObject({ botId: "triage", index: 0 });
    expect(ownerAt(steps, 2)).toMatchObject({ botId: "triage", index: 1 });
    expect(ownerAt(steps, 6)).toMatchObject({ botId: "coder", index: 1 });
  });
});

describe("schedules", () => {
  it("reads and writes the board's days and time", () => {
    expect(parseCron("0 9 * * 1-5")).toEqual({
      days: [1, 1, 1, 1, 1, 0, 0],
      time: "09:00",
    });
    expect(parseCron("30 7 * * *").days).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(parseCron("0 17 * * 1,3,5").days).toEqual([1, 0, 1, 0, 1, 0, 0]);
    expect(parseCron("0 9 1 * *")).toBeNull();
    expect(cronFor([1, 1, 1, 1, 1, 0, 0], "09:00")).toBe("0 9 * * 1-5");
    expect(cronFor([1, 1, 1, 1, 1, 1, 1], "07:30")).toBe("30 7 * * *");
    expect(cronFor([0, 0, 0, 0, 0, 1, 1], "17:00")).toBe("0 17 * * 0,6");
    expect(cronFor([0, 0, 0, 0, 0, 0, 0], "09:00")).toBeNull();
    expect(daysText([1, 1, 1, 1, 1, 0, 0])).toBe("Weekdays");
    expect(daysText([1, 0, 1, 0, 1, 0, 0])).toBe("M W F");
  });

  it("sets, changes and removes the first bot's schedule", () => {
    const [, triage] = team();
    expect(withSchedule(triage, "0 7 * * *").schedules).toEqual([
      { cron: "0 7 * * *", prompt: "Go" },
    ]);
    expect(withSchedule(triage, null).schedules).toEqual([]);
    expect(withSchedule(bot("x"), "0 9 * * 1-5").schedules[0].cron).toBe(
      "0 9 * * 1-5",
    );
  });

  it("the trigger row says what starts a job", () => {
    const bots = team();
    const ids = new Set(bots.map((b) => b.id));
    expect(triggerLine({ entry: bots[1], teamIds: ids })).toBe(
      "Weekdays at 09:00 · or when you ask",
    );
    expect(triggerLine({ entry: bot("x"), teamIds: ids })).toBe(
      "Only when you ask. Click to add a schedule or trigger.",
    );
    const other = bot("x", { subscriptions: [after("elsewhere")] });
    expect(entryTriggers(other, ids)).toHaveLength(1);
    expect(
      triggerLine({ entry: other, teamIds: ids, names: () => "Release notes" }),
    ).toBe("after Release notes · or when you ask");
  });
});

describe("changing the line", () => {
  const save = (saves, id) => saves.find((s) => s.id === id);

  it("a bot added after Triage takes the checks below the +", () => {
    const bots = team();
    const line = lineBots(bots);
    const steps = lineSteps(line);
    const tester = bots.find((b) => b.id === "tester");
    const saves = insertBot(bots, line, steps, 1, tester);
    expect(save(saves, "tester").subscriptions.map((s) => s.eventType)).toEqual(
      [ev("triage")],
    );
    expect(
      save(saves, "planner").subscriptions.map((s) => s.eventType),
    ).toEqual([ev("tester")]);
    expect(save(saves, "triage").checks).toBeNull();
    expect(save(saves, "tester").checks.steps[0].name).toBe(
      "Ticket has a size and a label",
    );
  });

  it("a bot added first takes the schedule", () => {
    const bots = team();
    const line = lineBots(bots);
    const saves = insertBot(bots, line, lineSteps(line), 0, bots[3]);
    expect(save(saves, "tester").schedules).toEqual([
      { cron: "0 9 * * 1-5", prompt: "Go" },
    ]);
    expect(save(saves, "triage").schedules).toEqual([]);
    expect(save(saves, "triage").subscriptions.map((s) => s.eventType)).toEqual(
      [ev("tester")],
    );
  });

  it("removing a bot joins its neighbours and keeps its checks on the bot before", () => {
    const bots = team();
    const r = removeBot(bots, lineBots(bots), "planner");
    // The stop moved too, but only checks send work back.
    expect(r.moved).toBe(0);
    expect(r.to).toBe("Triage");
    expect(
      save(r.saves, "coder").subscriptions.map((s) => s.eventType),
    ).toEqual([ev("triage")]);
    expect(save(r.saves, "planner").subscriptions).toEqual([]);
    expect(save(r.saves, "triage").checks.steps.map((s) => s.name)).toEqual([
      "Ticket has a size and a label",
      "You approve the plan",
    ]);
    // Undo puts every bot back as it was.
    const undo = restoreOf(bots, r.saves);
    expect(save(undo, "coder").subscriptions).toEqual(bots[2].subscriptions);
    expect(save(undo, "planner").checks).toEqual(bots[0].checks);
  });

  it("moving a bot swaps it with its neighbour", () => {
    const bots = team();
    const saves = moveBot(bots, lineBots(bots), "coder", -1);
    expect(save(saves, "coder").subscriptions.map((s) => s.eventType)).toEqual([
      ev("triage"),
    ]);
    expect(
      save(saves, "planner").subscriptions.map((s) => s.eventType),
    ).toEqual([ev("coder")]);
    expect(moveBot(bots, lineBots(bots), "triage", -1)).toEqual([]);
  });

  it("only bots that change are saved", () => {
    const bots = team();
    const line = lineBots(bots);
    expect(rewire(bots, line, line)).toEqual([]);
  });

  it("a stop goes into the bot's checks at its place", () => {
    const [, triage] = team();
    const s = insertStop(triage, 0);
    expect(s.checks.steps.map((x) => x.kind)).toEqual(["you", "check"]);
    expect(s.checks.steps[0].name).toBe("You approve");
    expect(insertStop(bot("x"), 0).checks.steps).toHaveLength(1);
  });
});
