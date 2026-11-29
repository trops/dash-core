/**
 * triggerActions.test.js — what a subscription does when its event fires
 * (DASH-187): its action, its "only when", the fresh-run guard, the words.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  actionOf,
  isHandOn,
  maxPerHourOf,
  parseWhen,
  subscriptionActionError,
  factsOf,
  whenHolds,
  endedWithNothing,
  createFreshRunGuard,
  actionText,
  DEFAULT_MAX_PER_HOUR,
} = require("./triggerActions");
const { validateBotDefinition } = require("./botSchema");

const done = (handoff, type = "bot:local/reporter[r1].completed") => ({
  eventType: type,
  content: {
    output: `Done.\n\n\`\`\`json\n${JSON.stringify(handoff)}\n\`\`\``,
  },
});

describe("actionOf", () => {
  it("is handOn for a subscription saved before actions", () => {
    assert.equal(actionOf({ eventType: "e" }), "handOn");
    assert.equal(isHandOn({ eventType: "e" }), true);
    assert.equal(actionOf({ eventType: "e", action: "nonsense" }), "handOn");
  });

  it("reads each action", () => {
    for (const a of ["run", "pause", "resume", "notify"]) {
      assert.equal(actionOf({ eventType: "e", action: a }), a);
      assert.equal(isHandOn({ eventType: "e", action: a }), false);
    }
  });

  it("maxPerHour defaults, and is capped", () => {
    assert.equal(maxPerHourOf({}), DEFAULT_MAX_PER_HOUR);
    assert.equal(maxPerHourOf({ maxPerHour: 2 }), 2);
    assert.equal(maxPerHourOf({ maxPerHour: 999 }), 60);
  });
});

describe("only when", () => {
  it("parses key = value and key != value", () => {
    assert.deepEqual(parseWhen("outcome = pr-open"), {
      key: "outcome",
      op: "=",
      value: "pr-open",
    });
    assert.deepEqual(parseWhen('status != "ok"'), {
      key: "status",
      op: "!=",
      value: "ok",
    });
    assert.equal(parseWhen("just words"), null);
  });

  it("holds on the handoff the source ended with", () => {
    const ev = done({ status: "ok", outcome: "pr-open", item: { id: "D-1" } });
    assert.equal(whenHolds("outcome = pr-open", ev), true);
    assert.equal(whenHolds("outcome = merged", ev), false);
    assert.equal(whenHolds("outcome != merged", ev), true);
    assert.equal(whenHolds("item.id = D-1", ev), true);
    assert.equal(whenHolds("status = OK", ev), true);
    assert.equal(whenHolds("", ev), true);
    assert.equal(whenHolds(undefined, ev), true);
  });

  it("a failure is status failed when its handoff doesn't say", () => {
    const ev = { eventType: "bot:local/a[a].failed", content: { error: "x" } };
    assert.equal(factsOf(ev).status, "failed");
    assert.equal(whenHolds("status = failed", ev), true);
    assert.equal(whenHolds("event = failed", ev), true);
    assert.equal(whenHolds("outcome = pr-open", ev), false);
  });

  it("nothing to do is a handoff with status none", () => {
    assert.equal(endedWithNothing(done({ status: "none" })), true);
    assert.equal(endedWithNothing(done({ status: "ok" })), false);
    assert.equal(endedWithNothing({ eventType: "x.completed" }), false);
  });
});

describe("validation", () => {
  it("refuses an unknown action, a bad condition, a bad limit", () => {
    assert.match(subscriptionActionError({ action: "explode" }), /one of/);
    assert.match(subscriptionActionError({ when: "words" }), /key = value/);
    assert.match(subscriptionActionError({ maxPerHour: 0 }), /whole number/);
    assert.equal(
      subscriptionActionError({
        action: "run",
        when: "outcome = pr-open",
        maxPerHour: 3,
      }),
      null,
    );
    assert.equal(subscriptionActionError({ eventType: "e" }), null);
  });

  it("a bot saved with a bad action is refused; old ones still save", () => {
    const base = {
      id: "b1",
      name: "B",
      instructions: "x",
      approvalPolicy: "ask",
      whilePaused: "queue",
    };
    const bad = validateBotDefinition({
      ...base,
      subscriptions: [{ eventType: "e", action: "explode" }],
    });
    assert.equal(bad.valid, false);
    const old = validateBotDefinition({
      ...base,
      subscriptions: [{ eventType: "e", label: "E", note: "hi" }],
    });
    assert.equal(old.valid, true, JSON.stringify(old.errors));
  });
});

describe("the fresh-run guard", () => {
  it("allows maxPerHour in an hour, then again after it", () => {
    let t = 0;
    const g = createFreshRunGuard({ now: () => t });
    assert.equal(g.allow("a", 2), true);
    assert.equal(g.allow("a", 2), true);
    assert.equal(g.allow("a", 2), false);
    assert.equal(g.allow("b", 2), true);
    t = 60 * 60 * 1000 + 1;
    assert.equal(g.allow("a", 2), true);
  });
});

describe("actionText", () => {
  it("reads the action plainly", () => {
    assert.equal(actionText({}, "Triage"), "hand on to Triage");
    assert.equal(
      actionText({ action: "run" }, "Ticket Bot"),
      "run Ticket Bot (fresh)",
    );
    assert.equal(
      actionText({ action: "pause" }, "Ticket Bot"),
      "pause Ticket Bot",
    );
    assert.equal(
      actionText({ action: "resume" }, "Ticket Bot"),
      "turn on Ticket Bot",
    );
    assert.equal(actionText({ action: "notify" }, "X"), "notify you");
    assert.equal(
      actionText({ action: "run" }, "A", { self: true }),
      "run it again (fresh)",
    );
  });
});
