/**
 * flowBotHooks.runBot — what a job's run is started with (DASH-352).
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { flowBotHooks } = require("./flowBotHooks");

function hooks() {
  const calls = [];
  const ctl = {
    _run: (botId, opts) => {
      calls.push({ botId, opts });
      return Promise.resolve({ status: "completed" });
    },
    _runner: { listActive: () => [] },
  };
  return { calls, hooks: flowBotHooks(ctl) };
}

describe("flowBotHooks.runBot", () => {
  it("a checks job's run keeps its team (DASH-347: a bot on several teams)", async () => {
    const { calls, hooks: h } = hooks();
    await h.runBot("bot_w", {
      prompt: "Try again",
      trigger: "flow",
      goal: { goalId: "g1", taskId: "t1" },
      ownWork: true,
      workspaceId: "ws2",
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].opts.workspaceId, "ws2");
    assert.equal(calls[0].opts.ownWork, true);
  });

  it("a run with no team names none", async () => {
    const { calls, hooks: h } = hooks();
    await h.runBot("bot_w", { prompt: "Go", trigger: "flow" });
    assert.equal("workspaceId" in calls[0].opts, false);
  });
});
