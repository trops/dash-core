"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { MAYBE_DONE, callWithRetry } = require("./stepRetry");

/** Calls answering in turn; notes waits, lines and reconnects. */
function run(answers, opts = {}) {
  const seen = { calls: 0, waits: [], lines: [], reconnects: 0 };
  return callWithRetry(
    async () => {
      const a = answers[Math.min(seen.calls++, answers.length - 1)];
      if (a instanceof Error) throw a;
      return typeof a === "string" ? { text: a, isError: true } : a;
    },
    {
      changes: false,
      sleep: async (ms) => seen.waits.push(ms),
      random: () => 0.5,
      onRetry: (l) => seen.lines.push(l),
      reconnect: async () => seen.reconnects++,
      ...opts,
    },
  ).then((r) => ({ ...seen, r }));
}

describe("a fixed step's call, tried again (AC41)", () => {
  it("waits longer each time and goes on when it's back", async () => {
    const s = await run([
      "Server not connected: x",
      "fetch failed",
      { text: "ok" },
    ]);
    assert.equal(s.r.text, "ok");
    assert.equal(s.calls, 3);
    assert.deepEqual(s.waits, [2000, 8000]);
    assert.deepEqual(s.lines, [
      "Connection down, trying again (2 of 3)",
      "Connection dropped, trying again (3 of 3)",
    ]);
    assert.equal(s.reconnects, 1);
  });

  it("gives up after 3 and says so", async () => {
    const s = await run(["503 service unavailable"]);
    assert.equal(s.calls, 3);
    assert.match(s.r.text, /tried 3 times/);
    assert.equal(s.r.isError, true);
  });

  it("a real no fails at once", async () => {
    for (const no of [
      "Issue does not exist",
      "403 forbidden",
      "status must be one of A, B",
    ]) {
      const s = await run([no]);
      assert.equal(s.calls, 1, no);
      assert.equal(s.r.text, no);
    }
  });

  it("a change that may have gone through is never sent twice", async () => {
    for (const lost of [
      "request timed out",
      "MCP error -32000: Connection closed",
      "502 bad gateway",
    ]) {
      const s = await run([lost], { changes: true });
      assert.equal(s.calls, 1, lost);
      assert.ok(s.r.text.includes(MAYBE_DONE));
    }
  });

  it("a change that never got there is sent again", async () => {
    for (const none of [
      "Server not connected: x",
      new Error("connect ECONNREFUSED 1.2.3.4"),
      "429 too many requests",
    ]) {
      const s = await run([none, { text: "made" }], { changes: true });
      assert.equal(s.r.text, "made");
      assert.equal(s.calls, 2);
    }
  });

  it("stops trying when its job was stopped", async () => {
    const s = await run(["fetch failed"], { goOn: () => false });
    assert.equal(s.calls, 1);
  });
});
