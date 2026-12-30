/**
 * DASH-307 — the Workflow screen's line, read from the team and written
 * back as bot saves.
 */
import {
  WEEKDAYS,
  cronEvery,
  cronFor,
  daysText,
  everyOk,
  everyWords,
  isCron,
  parseSchedule,
  scheduleText,
  entryTriggers,
  firstToKeep,
  insertBot,
  insertStop,
  lineBots,
  lineSteps,
  loopText,
  failOf,
  outsideBots,
  moveBot,
  ownerAt,
  parseCron,
  removalSays,
  removeBot,
  restoreOf,
  rewire,
  storedFirst,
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
    // Keep going (DASH-350): the job goes on.
    expect(loopText({ ...steps[5], fail: "keep" })).toBe("→ keep going");
    expect(failOf({ onFail: "keep" }, null)).toBe("keep");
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

  it("takes only numbers that repeat evenly through the hour or day (DASH-67)", () => {
    const ok = {
      minutes: [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30],
      hours: [1, 2, 3, 4, 6, 8, 12],
    };
    for (const unit of ["minutes", "hours"]) {
      for (let n = 1; n <= 60; n++) {
        expect([n, everyOk(n, unit)]).toEqual([n, ok[unit].includes(n)]);
        expect(cronEvery(n, unit) !== null).toBe(ok[unit].includes(n));
      }
    }
    expect(cronEvery(7, "minutes")).toBeNull();
    expect(cronEvery(45, "minutes")).toBeNull();
    expect(cronEvery(5, "hours")).toBeNull();
    expect(cronEvery(8, "hours")).toBe("0 */8 * * *");
    expect(everyWords("minutes")).toBe(
      "1, 2, 3, 4, 5, 6, 10, 12, 15, 20 or 30",
    );
    expect(everyWords("hours")).toBe("1, 2, 3, 4, 6, 8 or 12");
    // A saved uneven one isn't shown as every N: it stays a cron.
    expect(parseSchedule("*/7 * * * *")).toBeNull();
    expect(scheduleText("0 */5 * * *")).toBe("on the schedule 0 */5 * * *");
  });

  it("writes and reads every N minutes or hours on days (DASH-67)", () => {
    expect(cronEvery(10, "minutes")).toBe("*/10 * * * *");
    expect(cronEvery(2, "hours", WEEKDAYS)).toBe("0 */2 * * 1-5");
    expect(cronEvery(1, "hours")).toBe("0 * * * *");
    expect(cronEvery(1, "minutes", [1, 0, 1, 0, 1, 0, 0])).toBe(
      "* * * * 1,3,5",
    );
    expect(cronEvery("15", "minutes")).toBe("*/15 * * * *");
    expect(cronEvery(60, "minutes")).toBeNull();
    expect(cronEvery(24, "hours")).toBeNull();
    expect(cronEvery(0, "minutes")).toBeNull();
    expect(cronEvery(1.5, "hours")).toBeNull();
    expect(cronEvery(10, "minutes", [0, 0, 0, 0, 0, 0, 0])).toBeNull();
    expect(cronEvery(10, "days")).toBeNull();

    expect(parseSchedule("*/10 * * * *")).toEqual({
      kind: "every",
      n: 10,
      unit: "minutes",
      days: [1, 1, 1, 1, 1, 1, 1],
    });
    expect(parseSchedule("0 */2 * * 1-5")).toEqual({
      kind: "every",
      n: 2,
      unit: "hours",
      days: WEEKDAYS,
    });
    expect(parseSchedule("0 * * * *")).toMatchObject({ n: 1, unit: "hours" });
    expect(parseSchedule("0 9 * * 1-5")).toEqual({
      kind: "days",
      days: WEEKDAYS,
      time: "09:00",
    });
    expect(parseSchedule("0 9 1 * *")).toBeNull();
    expect(parseSchedule("*/90 * * * *")).toBeNull();
    expect(parseSchedule("15 */2 * * *")).toBeNull();

    expect(scheduleText("*/10 * * * *")).toBe("Every 10 minutes");
    expect(scheduleText("0 * * * *")).toBe("Every hour");
    expect(scheduleText("0 */2 * * 1-5")).toBe("Every 2 hours on weekdays");
    expect(scheduleText("*/15 * * * 1,3,5")).toBe("Every 15 minutes on M W F");
    expect(scheduleText("0 9 * * 1-5")).toBe("Weekdays at 09:00");
    expect(scheduleText("0 9 1 * *")).toBe("on the schedule 0 9 1 * *");

    expect(isCron("*/10 * * * 1-5")).toBe(true);
    expect(isCron("0 9 1 * *")).toBe(true);
    expect(isCron("every morning")).toBe(false);
    expect(isCron("0 9 * *")).toBe(false);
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
      "Starts weekdays at 09:00, or when you ask",
    );
    expect(triggerLine({ entry: bot("x"), teamIds: ids })).toBe(
      "Starts when you ask",
    );
    const other = bot("x", { subscriptions: [after("elsewhere")] });
    expect(entryTriggers(other, ids)).toHaveLength(1);
    expect(
      triggerLine({ entry: other, teamIds: ids, names: () => "Release notes" }),
    ).toBe("Starts after Release notes finishes, or when you ask");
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

  it("never onto a helper's step, which can't show them (AC36)", () => {
    const stop = { id: "s", kind: "you", name: "You approve the drawing" };
    const bots = [
      bot("planner"),
      bot("vc", {
        doesJob: { bot: "h", job: "copy" },
        subscriptions: [after("planner")],
      }),
      bot("designer", {
        subscriptions: [after("vc")],
        checks: { steps: [stop], onFail: "back", maxTries: 3 },
      }),
      bot("coder", { subscriptions: [after("designer")] }),
    ];
    const line = lineBots(bots);
    const r = removeBot(bots, line, "designer");
    expect(save(r.saves, "vc")?.checks).toBeUndefined();
    expect(save(r.saves, "planner").checks.steps.map((s) => s.name)).toEqual([
      "You approve the drawing",
    ]);
    expect(save(r.saves, "coder").subscriptions[0].eventType).toBe(ev("vc"));
    expect(removalSays(line, "designer").map((x) => x.title)).toEqual([
      "Your approval stays",
      "The line joins back up",
      "Later steps may count on its work",
    ]);
    // No bot before it to keep the stop: it goes, and that's said.
    expect(removalSays(line.slice(1), "designer")[0].title).toBe(
      "Your approval goes with it",
    );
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

// DASH-321 (#12): a line of one bot has no hand-ons, so the dashboard keeps
// its first bot (workspace.workflow.first).
describe("a line of one bot", () => {
  const lead = bot("lead", { role: "lead" });

  it("is the bot kept as first, the lead too", () => {
    expect(lineBots([lead], "lead").map((b) => b.id)).toEqual(["lead"]);
    expect(lineBots([lead, bot("solo")], "lead").map((b) => b.id)).toEqual([
      "lead",
    ]);
  });

  it("a lead-only team with nothing kept is empty; null keeps it empty", () => {
    expect(lineBots([lead])).toEqual([]);
    expect(lineBots([lead, bot("solo")], null)).toEqual([]);
  });

  it("a kept bot that left the team falls back to the first bot", () => {
    expect(lineBots([lead, bot("solo")], "gone").map((b) => b.id)).toEqual([
      "solo",
    ]);
  });

  it("hand-ons win over what's kept", () => {
    expect(lineBots(team(), "tester").map((b) => b.id)).toEqual([
      "triage",
      "planner",
      "coder",
    ]);
  });

  it("storedFirst reads the dashboard: undefined, null or the bot", () => {
    expect(storedFirst({ id: 1 })).toBeUndefined();
    expect(storedFirst({ workflow: { first: null } })).toBeNull();
    expect(storedFirst({ workflow: { first: "lead" } })).toBe("lead");
  });

  it("adding the first bot to an empty workflow keeps it as first", () => {
    const bots = [lead];
    const saves = insertBot(bots, [], [], 0, lead);
    // No hand-on to save: only the dashboard's first bot says it's there.
    expect(saves).toEqual([]);
    expect(firstToKeep(undefined, [lead])).toEqual({ first: "lead" });
    expect(firstToKeep("lead", [lead])).toBeNull();
    // A longer line is its hand-ons: the dashboard isn't written.
    expect(firstToKeep(undefined, [lead, bot("x")])).toBeNull();
  });

  it("a bot added after it hands on from it; the first stays", () => {
    const bots = [lead, bot("helper")];
    const line = lineBots(bots, "lead");
    const saves = insertBot(bots, line, lineSteps(line), 1, bots[1]);
    expect(
      saves
        .find((s) => s.id === "helper")
        .subscriptions.map((s) => s.eventType),
    ).toEqual([ev("lead")]);
  });

  it("a bot just made (not in the team's list yet) is placed too", () => {
    const bots = [bot("solo")];
    const line = lineBots(bots);
    const made = bot("made");
    const saves = insertBot(bots, line, lineSteps(line), 1, made);
    expect(
      saves.find((s) => s.id === "made").subscriptions.map((s) => s.eventType),
    ).toEqual([ev("solo")]);
  });

  it("removing down to one bot keeps the one left as first; the last one empties it", () => {
    const bots = [bot("a"), bot("b", { subscriptions: [after("a")] })];
    const r = removeBot(bots, lineBots(bots), "a");
    expect(r.line.map((b) => b.id)).toEqual(["b"]);
    expect(firstToKeep("a", r.line)).toEqual({ first: "b" });
    expect(firstToKeep("b", [])).toEqual({ first: null });
  });
});

// DASH-321: "By hand, or by asking the lead" off.
describe("the trigger row when only the schedule starts it", () => {
  it("no 'or when you ask'", () => {
    const t = team();
    const ids = new Set(t.map((b) => b.id));
    const entry = t.find((b) => b.id === "triage");
    expect(triggerLine({ entry, teamIds: ids })).toBe(
      "Starts weekdays at 09:00, or when you ask",
    );
    expect(triggerLine({ entry, teamIds: ids, byHand: false })).toBe(
      "Starts weekdays at 09:00",
    );
    expect(triggerLine({ entry: bot("x"), teamIds: ids, byHand: false })).toBe(
      "Nothing starts it",
    );
  });

  it("a workflow setting with no first bot doesn't empty the line", () => {
    expect(storedFirst({ workflow: { byHand: false } })).toBeUndefined();
  });
});

// DASH-318: the line came up short three ways.
describe("the line's whole chain (DASH-318)", () => {
  const names = (l) => l.map((b) => b.id);
  it("starts at the root with the longest chain, not the first root", () => {
    const bots = [
      bot("probe"),
      bot("note", { subscriptions: [after("probe")] }),
      bot("triage"),
      bot("plan", { subscriptions: [after("triage")] }),
      bot("code", { subscriptions: [after("plan")] }),
    ];
    expect(names(lineBots(bots))).toEqual(["triage", "plan", "code"]);
    expect(names(outsideBots(bots, lineBots(bots)))).toEqual(["probe", "note"]);
  });
  it("takes the longest branch at a fork", () => {
    const bots = [
      bot("triage"),
      bot("notify", { subscriptions: [after("triage")] }),
      bot("plan", { subscriptions: [after("triage")] }),
      bot("code", { subscriptions: [after("plan")] }),
    ];
    expect(names(lineBots(bots))).toEqual(["triage", "plan", "code"]);
  });
  it("matches a link by its ref when the bot's id changed", () => {
    const stale = {
      ...after("triage"),
      eventType: "bot:local/triage[old_triage_id].completed",
    };
    const bots = [bot("triage"), bot("plan", { subscriptions: [stale] })];
    expect(names(lineBots(bots))).toEqual(["triage", "plan"]);
    // A change to the line writes the link again with the bot's id.
    const saves = rewire(
      bots,
      lineBots(bots),
      lineBots(bots).concat(bot("code")),
    );
    const plan = saves.find((x) => x.id === "plan");
    expect(plan.subscriptions.map((x) => x.eventType)).toEqual([ev("triage")]);
  });
  it("a ref two bots share matches neither", () => {
    const stale = {
      ...after("triage"),
      eventType: "bot:local/twin[gone].completed",
    };
    const bots = [
      bot("a", { ref: "local/twin" }),
      bot("b", { ref: "local/twin" }),
      bot("plan", { subscriptions: [stale] }),
    ];
    expect(names(lineBots(bots))).toEqual(["a"]);
  });
});

// A check's Send back → To (DASH-337): ↺ names that bot.
describe("lineSteps: a check sent back to another bot", () => {
  it("says ↺ <that bot>", () => {
    const coder = { id: "c", name: "Coder" };
    const rev = {
      id: "r",
      name: "Reviewer",
      checks: {
        steps: [
          {
            id: "step_c1",
            kind: "check",
            name: "Review approved",
            backTo: "c",
          },
        ],
      },
    };
    const steps = lineSteps([coder, rev]);
    expect(steps.find((s) => s.name === "Review approved").back).toBe("Coder");
  });
});

// TEAM-018 AC37: a widget's own words for its event, else the event's name
// as words; never "workRequested".
describe("the start row for a widget's event", () => {
  const sub = {
    eventType: "x.FactoryTicket[4].workRequested",
    source: { kind: "widget", ref: "x.FactoryTicket", event: "workRequested" },
    label: "Code Factory › Ticket › workRequested",
  };
  const entry = bot("x", { subscriptions: [sub] });
  const line = (extra) =>
    triggerLine({ entry, teamIds: new Set(["x"]), ...extra });
  it("says it in words", () => {
    expect(line({ says: () => "you press Start on a ticket" })).toBe(
      "Starts when you press Start on a ticket, or when you ask",
    );
    expect(line()).toBe(
      'Starts when Ticket says "work requested", or when you ask',
    );
  });
});
