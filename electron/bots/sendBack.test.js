/**
 * sendBack.test.js — a check's "If it fails → Send back → To: <bot>"
 * (DASH-337): which bot a failed event goes back to, with what chain, at
 * most MAX_SENDS times; and the controller's dispatch.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { sendBack, sendBackTarget, MAX_SENDS } = require("./sendBack");

const BOTS = {
  coder: { id: "coder", name: "Coder", workspaceId: "1" },
  rev: { id: "rev", name: "Reviewer", workspaceId: "1" },
  lead: { id: "lead", name: "Lead", workspaceId: "1", role: "lead" },
  other: { id: "other", name: "Other", workspaceId: "2" },
};
const getBot = (id) => BOTS[id] || null;
const failed = (extra = {}) => ({
  eventType: "bot:local/reviewer[rev].failed",
  originBotId: "rev",
  chain: ["triage", "coder", "rev"],
  depth: 3,
  jobId: "job_1",
  sendBackTo: "coder",
  content: { error: 'Didn\'t pass "Review approved"' },
  ...extra,
});

describe("sendBackTarget", () => {
  it("names the bot, with the chain from before it ran", () => {
    const t = sendBackTarget(failed(), getBot, new Map());
    assert.equal(t.bot.id, "coder");
    assert.deepEqual(t.event.chain, ["triage"]);
    assert.equal(t.event.depth, 1);
    assert.equal(t.event.content.error, 'Didn\'t pass "Review approved"');
  });

  it("only for a failed event naming a bot on the same team, never a lead or itself", () => {
    const none = (e) => sendBackTarget(e, getBot, new Map());
    assert.equal(none(failed({ sendBackTo: null })), null);
    assert.equal(
      none(failed({ eventType: "bot:local/reviewer[rev].completed" })),
      null,
    );
    assert.equal(none(failed({ sendBackTo: "other" })), null);
    assert.equal(none(failed({ sendBackTo: "lead" })), null);
    assert.equal(none(failed({ sendBackTo: "rev" })), null);
    assert.equal(none(failed({ sendBackTo: "nobody" })), null);
  });

  it(`stops after ${MAX_SENDS} sends in one job`, () => {
    const counts = new Map();
    const t = sendBackTarget(failed(), getBot, counts);
    counts.set(t.key, MAX_SENDS);
    assert.equal(sendBackTarget(failed(), getBot, counts), null);
  });
});

describe("sendBack (the controller's dispatch)", () => {
  const ctl = (over = {}) => {
    const calls = [];
    return {
      calls,
      _store: { get: getBot },
      _isHeld: () => false,
      _mustWait: () => false,
      _dispatcher: { note: (id) => calls.push(["note", id]) },
      _runEvent: (bot, ev) => calls.push(["run", bot.id, ev.chain]),
      _holdEvent: (bot) => calls.push(["hold", bot.id]),
      _queueHandOn: (bot) => calls.push(["queue", bot.id]),
      ...over,
    };
  };
  it("runs the bot it goes back to, held while paused, queued while busy", () => {
    const a = ctl();
    sendBack(a, failed());
    assert.deepEqual(a.calls, [
      ["note", "coder"],
      ["run", "coder", ["triage"]],
    ]);
    const b = ctl({ _isHeld: () => true });
    sendBack(b, failed());
    assert.deepEqual(b.calls, [["hold", "coder"]]);
    const c = ctl({ _mustWait: () => true });
    sendBack(c, failed());
    assert.deepEqual(c.calls, [["queue", "coder"]]);
  });

  it("does nothing for any other event, and never throws", () => {
    const a = ctl();
    sendBack(a, failed({ sendBackTo: null }));
    sendBack(a, null);
    sendBack(null, failed());
    sendBack(
      ctl({
        _runEvent: () => {
          throw new Error("boom");
        },
      }),
      failed(),
    );
    assert.deepEqual(a.calls, []);
  });
});
