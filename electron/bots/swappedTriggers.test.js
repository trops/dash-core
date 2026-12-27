"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  swappedWidgets,
  followSwaps,
  followSwappedTriggers,
} = require("./swappedTriggers");

const ws = (component, more = []) => ({
  id: 7,
  pages: [
    { id: "p1", layout: [{ id: 5, component, componentName: component }] },
    { id: "p2", layout: more },
  ],
});
const sub = (component, workspaceId) => ({
  eventType: `${component}[5].saved`,
  label: `${component.split(".").pop()} › saved`,
  action: "notify",
  ...(workspaceId
    ? { source: { kind: "widget", ref: component, workspaceId } }
    : {}),
});
const SWAP = [{ id: "5", from: "a.b.Old", to: "c.d.New" }];

describe("bots follow a swapped widget (US-013 AC9)", () => {
  it("finds widgets that became another in their cell", () => {
    assert.deepEqual(swappedWidgets(ws("a.b.Old"), ws("c.d.New")), SWAP);
    assert.deepEqual(swappedWidgets(ws("a.b.Old"), ws("a.b.Old")), []);
    assert.deepEqual(swappedWidgets(null, ws("c.d.New")), []);
    // The same widget and id is still on another page.
    const other = [{ id: 5, component: "a.b.Old" }];
    assert.deepEqual(
      swappedWidgets(ws("a.b.Old", other), ws("c.d.New", other)),
      [],
    );
  });

  it("renames the trigger, keeping what it does", () => {
    const bot = { workspaceId: "7", subscriptions: [sub("a.b.Old", "7")] };
    assert.deepEqual(followSwaps(bot, 7, SWAP), [sub("c.d.New", "7")]);
  });

  it("leaves another dashboard's widget alone", () => {
    const bot = { teams: ["7", "8"], subscriptions: [sub("a.b.Old", "8")] };
    assert.equal(followSwaps(bot, 7, SWAP), bot.subscriptions);
    const away = { workspaceId: "8", subscriptions: [sub("a.b.Old")] };
    assert.equal(followSwaps(away, 7, SWAP), away.subscriptions);
  });

  it("on several teams with no dashboard named, hears both", () => {
    const bot = { teams: ["7", "8"], subscriptions: [sub("a.b.Old")] };
    assert.deepEqual(followSwaps(bot, 7, SWAP), [
      sub("a.b.Old"),
      sub("c.d.New"),
    ]);
  });

  it("updates only the bots it concerns", () => {
    const updates = [];
    const store = {
      list: () => [
        { id: "x", workspaceId: "7", subscriptions: [sub("a.b.Old", "7")] },
        { id: "y", workspaceId: "7", subscriptions: [] },
        { id: "z", workspaceId: "7" },
      ],
      update: (id, patch) => updates.push([id, patch]),
    };
    assert.deepEqual(followSwappedTriggers(store, 7, SWAP), ["x"]);
    assert.deepEqual(updates, [
      ["x", { subscriptions: [sub("c.d.New", "7")] }],
    ]);
    assert.deepEqual(followSwappedTriggers(store, 7, []), []);
  });
});
