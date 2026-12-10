import {
  NO_TRIGGERS,
  applyTriggers,
  eventTypeOf,
  stageTrigger,
  triggerChanges,
  triggerFor,
  triggerOn,
} from "./workflowListeners";

jest.mock("../../../ComponentManager", () => ({
  ComponentManager: { config: jest.fn().mockReturnValue(null) },
}));

// The workflow as a listener (DASH-316, the Wiring board's "▶ Fix DASH
// bugs · trigger"): its first bot's widget-event subscriptions.
const WS = { id: 1, name: "Code Factory" };
const EVENT = {
  key: "trops.jira.OpenTickets|5|ticketSelected",
  component: "trops.jira.OpenTickets",
  itemId: 5,
  eventName: "ticketSelected",
  sender: "Open tickets",
};
const TYPE = "trops.jira.OpenTickets[5].ticketSelected";

describe("triggerFor", () => {
  it("a widget's event: the subscription Workflow › What starts a job makes", () => {
    expect(triggerFor(EVENT, WS)).toEqual({
      eventType: TYPE,
      source: {
        kind: "widget",
        ref: "trops.jira.OpenTickets",
        instanceId: "5",
        event: "ticketSelected",
        workspaceId: "1",
      },
      label: "Code Factory › Open tickets › ticketSelected",
    });
    expect(eventTypeOf(EVENT)).toBe(TYPE);
  });
  it("none for a bot's event, a removed sender, or what every widget sends", () => {
    expect(
      triggerFor({ ...EVENT, component: "bot:local/rev", itemId: "b" }, WS),
    ).toBeNull();
    expect(triggerFor({ ...EVENT, removed: "source-missing" }, WS)).toBeNull();
    expect(triggerFor({ ...EVENT, reserved: true }, WS)).toBeNull();
  });
});

describe("staging", () => {
  const sub = triggerFor(EVENT, WS);
  const other = { eventType: "x[1].y", source: { kind: "widget" } };

  it("ticking adds it; unticking it again drops the add", () => {
    const entry = { id: "t", subscriptions: [other] };
    let st = stageTrigger(NO_TRIGGERS, entry, sub, true);
    expect(st).toEqual({ adds: [sub], removes: [] });
    expect(triggerOn(entry, st, TYPE)).toBe(true);
    expect(triggerChanges(st)).toBe(1);
    st = stageTrigger(st, entry, sub, false);
    expect(st).toEqual({ adds: [], removes: [] });
  });
  it("unticking a saved one removes it; Save keeps the rest", () => {
    const entry = { id: "t", subscriptions: [other, sub] };
    expect(triggerOn(entry, NO_TRIGGERS, TYPE)).toBe(true);
    const st = stageTrigger(NO_TRIGGERS, entry, sub, false);
    expect(st).toEqual({ adds: [], removes: [TYPE] });
    expect(triggerOn(entry, st, TYPE)).toBe(false);
    expect(applyTriggers(entry, st)).toEqual([other]);
  });
  it("Save adds the new one after what it had", () => {
    const entry = { id: "t", subscriptions: [other] };
    const st = stageTrigger(NO_TRIGGERS, entry, sub, true);
    expect(applyTriggers(entry, st)).toEqual([other, sub]);
  });
});
