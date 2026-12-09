/**
 * DASH-187 — a link's action (hand on, run fresh, pause, turn on, notify),
 * its instructions and its "only when", in the team diagram and the bot's
 * side panel: how it reads, how it's saved, and that old links stay
 * hand-ons.
 */
import {
  actionChoices,
  actionOf,
  actionPatch,
  actionText,
  triggerLine,
  whenProblem,
} from "./triggerActionView";
import { addTrigger, diagramEdges, updateTrigger } from "./teamDiagram";
import { botConnections, lineSet, workOrder } from "./teamFlow";
import { actionRows } from "../Jobs/jobLogView";
import { whyText, startedByText } from "../Jobs/jobText";

const ev = (bot, event) => `bot:local/${bot}[${bot}].${event}`;
const reporter = { id: "reporter", name: "Reporter", subscriptions: [] };
const ticket = (subs = []) => ({
  id: "ticket",
  name: "Ticket Bot",
  subscriptions: subs,
});

describe("how an action reads", () => {
  it("old subscriptions are hand-ons", () => {
    expect(actionOf({ eventType: "e" })).toBe("handOn");
    expect(actionText({}, "Triage")).toBe("hand on to Triage");
  });

  it("the diagram's line says what it does", () => {
    expect(
      triggerLine("Reporter", "completed", { action: "run" }, "Ticket Bot"),
    ).toBe("Reporter › completed → run Ticket Bot (fresh)");
    expect(
      triggerLine(
        "Triage",
        "failed",
        { action: "pause", when: "status = failed" },
        "Ticket Bot",
      ),
    ).toBe("Triage › failed → pause Ticket Bot (only when status = failed)");
  });

  it("a bot's own row can't hand on to itself", () => {
    expect(actionChoices({ self: true }).map((c) => c.value)).not.toContain(
      "handOn",
    );
    expect(actionChoices().map((c) => c.value)).toEqual([
      "handOn",
      "run",
      "pause",
      "resume",
      "notify",
    ]);
  });

  it("only when must be key = value", () => {
    expect(whenProblem("")).toBeNull();
    expect(whenProblem("outcome = pr-open")).toBeNull();
    expect(whenProblem("status != ok")).toBeNull();
    expect(whenProblem("whenever")).toMatch(/key = value/);
    expect(actionPatch({ action: "run", note: " Go ", when: " " })).toEqual({
      action: "run",
      note: "Go",
      when: "",
    });
  });
});

describe("saving a link's action", () => {
  it("addTrigger keeps the action and condition; a hand-on saves none", () => {
    const t = addTrigger(
      ticket(),
      reporter,
      "completed",
      "Completed",
      "Take the next ticket",
      { action: "run", when: "outcome = pr-open" },
    );
    expect(t.subscriptions[0]).toMatchObject({
      eventType: ev("reporter", "completed"),
      note: "Take the next ticket",
      action: "run",
      when: "outcome = pr-open",
    });
    const plain = addTrigger(ticket(), reporter, "completed", "Completed", "");
    expect(plain.subscriptions[0].action).toBeUndefined();
    expect(plain.subscriptions[0].when).toBeUndefined();
  });

  it("updateTrigger changes the action in place, keeping a run's limit", () => {
    const t = ticket([
      {
        eventType: ev("reporter", "completed"),
        label: "Completed",
        action: "run",
        maxPerHour: 3,
      },
    ]);
    const paused = updateTrigger(
      t,
      ev("reporter", "completed"),
      reporter,
      "completed",
      "Completed",
      "",
      { action: "run", when: "status = ok" },
    );
    expect(paused.subscriptions).toHaveLength(1);
    expect(paused.subscriptions[0]).toMatchObject({
      action: "run",
      maxPerHour: 3,
      when: "status = ok",
    });
    const handOn = updateTrigger(
      t,
      ev("reporter", "completed"),
      reporter,
      "completed",
      "Completed",
      "",
      { action: "handOn" },
    );
    expect(handOn.subscriptions[0].action).toBeUndefined();
  });
});

describe("the diagram", () => {
  const team = [
    reporter,
    ticket([{ eventType: ev("reporter", "completed"), action: "run" }]),
  ];

  it("a run-fresh link isn't the work flow, but is drawn with its words", () => {
    const edges = diagramEdges(team);
    expect(edges[0].action).toBe("run");
    // Not a hand-on: each bot starts its own column.
    expect(workOrder(team, edges).length).toBe(2);
    const shown = lineSet({ mode: "flow", edges, members: team });
    expect(shown.lines).toHaveLength(1);
    expect(shown.lines[0].label).toBe(
      "Reporter › completed → run Ticket Bot (fresh)",
    );
  });

  it("the panel's rows say what each does, and offer Notify me", () => {
    const c = botConnections({
      bot: reporter,
      members: team,
      choices: [
        { event: "completed", label: "Completed" },
        { event: "failed", label: "Failed" },
      ],
    });
    const done = c.events.find((b) => b.event === "completed");
    expect(done.listeners[0]).toMatchObject({
      name: "Ticket Bot",
      action: "run",
      actionLine: "run Ticket Bot (fresh)",
    });
    expect(done.addChoices[0]).toEqual({
      value: "self:notify",
      label: "Notify me",
    });
  });

  it("a bot's own notify row shows in its panel", () => {
    const self = {
      ...reporter,
      subscriptions: [
        { eventType: ev("reporter", "failed"), action: "notify" },
      ],
    };
    const c = botConnections({ bot: self, members: [self] });
    const failed = c.events.find((b) => b.event === "failed");
    expect(failed.listeners[0]).toMatchObject({
      self: true,
      action: "notify",
      actionLine: "notify you",
    });
    expect(failed.addChoices.map((x) => x.value)).not.toContain("self:notify");
  });
});

describe("the job says which actions fired", () => {
  it("one row each; a skipped one is off", () => {
    const rows = actionRows({
      actions: [
        { text: "Reporter › completed → run Ticket Bot (fresh).", at: "x" },
        {
          text: "Reporter › completed → run Ticket Bot (fresh): not started, Reporter had nothing to do.",
          skipped: true,
        },
      ],
    });
    expect(rows.map((r) => [r.label, r.state])).toEqual([
      ["Reporter › completed → run Ticket Bot (fresh)", "done"],
      [
        "Reporter › completed → run Ticket Bot (fresh): not started, Reporter had nothing to do",
        "off",
      ],
    ]);
    expect(actionRows({})).toEqual([]);
  });

  it("a fresh run's job and step say so", () => {
    expect(whyText({ kind: "fresh", by: "Reporter" })).toBe(
      "Run fresh after Reporter",
    );
    expect(
      startedByText({
        startedBy: { kind: "fresh", label: "Ticket Bot", by: "Reporter" },
      }),
    ).toBe("Ticket Bot, run fresh after Reporter");
  });
});
