/**
 * stepLogEvents.test.js — a run's stream events as its job step's log keeps
 * them (DASH-168), and the bots still to come in a chain.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { logEventOf, endEventOf } = require("./stepLogEvents");
const { chainAfter } = require("./chainJobs");
const { botEventType } = require("../bots/botEvents");

describe("logEventOf", () => {
  it("keeps tool calls, results, words, refusals and warnings", () => {
    assert.deepEqual(
      logEventOf(
        { type: "tool_call", id: 7, name: "Bash", input: { command: "ls" } },
        "Coder",
      ),
      {
        type: "tool",
        who: "Coder",
        id: "7",
        name: "Bash",
        input: { command: "ls" },
      },
    );
    assert.deepEqual(
      logEventOf(
        { type: "tool_result", id: "7", output: "x", isError: true },
        "Coder",
      ),
      { type: "result", who: "Coder", id: "7", ok: false, output: "x" },
    );
    assert.deepEqual(logEventOf({ type: "text", text: "Done." }, "C"), {
      type: "text",
      who: "C",
      text: "Done.",
    });
    const r = logEventOf(
      {
        type: "refused",
        refusal: {
          kind: "command",
          what: "npx prettier --write src/",
          why: "it isn't in the bot's allowed commands",
          fix: "Add it",
          message: "long",
        },
      },
      "Coder",
    );
    assert.equal(r.type, "refused");
    assert.equal(r.refusal.what, "npx prettier --write src/");
    assert.equal(r.refusal.message, undefined);
    assert.equal(
      logEventOf({ type: "warning", message: "m" }, "C").type,
      "warning",
    );
    assert.equal(
      logEventOf({ type: "skipped", reason: "paused" }, "C").status,
      "skipped",
    );
  });

  it("leaves out the engine's own bookkeeping", () => {
    assert.equal(logEventOf({ type: "session", session: {} }, "C"), null);
    assert.equal(logEventOf({ type: "done", usage: {} }, "C"), null);
    assert.equal(logEventOf({ type: "text", text: "" }, "C"), null);
    assert.equal(logEventOf(null, "C"), null);
  });

  it("says how a run ended", () => {
    assert.deepEqual(endEventOf({ status: "completed" }, "C"), {
      type: "end",
      who: "C",
      status: "completed",
      error: null,
    });
    assert.equal(
      endEventOf({ status: "failed", error: "boom" }, "C").error,
      "boom",
    );
    assert.equal(
      endEventOf({ skipped: true, reason: "busy" }, "C").status,
      "skipped",
    );
    assert.equal(endEventOf(null, "C").status, "stopped");
  });
});

describe("chainAfter", () => {
  const bot = (id, name, after) => ({
    id,
    name,
    workspaceId: "ws",
    subscriptions: after
      ? [{ eventType: botEventType(after, "completed") }]
      : [],
  });
  it("follows who hands on to whom, in order", () => {
    const ticket = bot("t", "Ticket Bot");
    const triage = bot("tr", "Triage", ticket);
    const coder = bot("c", "Coder", triage);
    const pr = bot("p", "PR Bot", coder);
    // A loop back never repeats a bot.
    const loop = {
      ...ticket,
      subscriptions: [{ eventType: botEventType(pr, "completed") }],
    };
    const other = { ...bot("o", "Elsewhere", ticket), workspaceId: "ws2" };
    const store = { list: () => [loop, triage, coder, pr, other] };
    assert.deepEqual(
      chainAfter(store, ticket).map((b) => b.botName),
      ["Triage", "Coder", "PR Bot"],
    );
    assert.deepEqual(
      chainAfter(store, coder).map((b) => b.botId),
      ["p", "t", "tr"],
    );
    assert.deepEqual(chainAfter(store, null), []);
  });
});

// DASH-177: a self-test's planned skip keeps its mark in the step log.
describe("logEventOf — a skipped tool (DASH-177)", () => {
  it("keeps skipped on the result", () => {
    const e = logEventOf(
      {
        type: "tool_result",
        id: "t1",
        output: "Skipped in a test: …",
        isError: false,
        skipped: "self-test",
      },
      "Ticket Bot",
    );
    assert.equal(e.skipped, "self-test");
    assert.equal(e.ok, true);
  });
  it("a plain result has no skipped", () => {
    const e = logEventOf({ type: "tool_result", id: "t1", output: "x" }, "B");
    assert.equal("skipped" in e, false);
  });
});
