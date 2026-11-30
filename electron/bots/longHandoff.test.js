/**
 * longHandoff.test.js (DASH-216): an answer whose ```json handoff is longer
 * than the 8 KB a run keeps still has its handoff whole, for the checks and
 * for the next bot.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  PAYLOAD_TEXT_LIMIT,
  HANDOFF_KEEP_LIMIT,
  truncateText,
  truncateAnswer,
  completedPayload,
} = require("./botEvents");
const { handoffCheck, readHandoff } = require("./botHandoff");
const { answerOf } = require("./checkJobs");

/** An answer like Triage's on DASH-194: 1 KB of prose, then a 8.4 KB handoff. */
function longAnswer(handoffChars = 8400) {
  const prose = "DASH-194 goes to dash-react. ".repeat(40);
  const plan = {
    status: "ok",
    summary: "DASH-194 → dash-react",
    repo: "dash-react",
    plan: { fix: "" },
  };
  const base = JSON.stringify(plan, null, 2).length + 20;
  plan.plan.fix = "x".repeat(Math.max(0, handoffChars - base));
  return `${prose}\n\n\`\`\`json\n${JSON.stringify(plan, null, 2)}\n\`\`\``;
}

describe("a handoff over 8 KB (DASH-216)", () => {
  it("truncateText cuts its start, which is why the checks saw no handoff", () => {
    const a = longAnswer();
    assert.ok(a.length > PAYLOAD_TEXT_LIMIT);
    assert.equal(readHandoff(truncateText(a)).found, false);
  });

  it("truncateAnswer keeps the whole handoff, so the Handoff check passes", () => {
    const a = longAnswer();
    const cut = truncateAnswer(a);
    assert.ok(cut.startsWith("…[truncated]"));
    assert.equal(readHandoff(cut).found, true);
    assert.equal(handoffCheck(cut, {}).pass, true);
    assert.equal(readHandoff(cut).summary, "DASH-194 → dash-react");
  });

  it("an answer under the limit is kept exactly as before", () => {
    const a = longAnswer(2000);
    assert.ok(a.length <= PAYLOAD_TEXT_LIMIT);
    assert.equal(truncateAnswer(a), a);
  });

  it("a long answer with a short handoff is cut the same as truncateText", () => {
    const a = `${"word ".repeat(4000)}\n\n\`\`\`json\n{"summary":"ok"}\n\`\`\``;
    assert.equal(truncateAnswer(a), truncateText(a));
    assert.equal(readHandoff(truncateAnswer(a)).found, true);
  });

  it("an answer with no handoff, or one past the keep limit, falls back to the last 8 KB", () => {
    const plain = "z".repeat(PAYLOAD_TEXT_LIMIT * 2);
    assert.equal(truncateAnswer(plain), truncateText(plain));
    const huge = longAnswer(HANDOFF_KEEP_LIMIT + 1000);
    assert.equal(truncateAnswer(huge), truncateText(huge));
  });

  it("the completed event carries the whole handoff to the next bot", () => {
    const bot = { id: "bot_1", name: "Triage" };
    const p = completedPayload(bot, { trigger: "event", output: longAnswer() });
    assert.equal(readHandoff(p.output).found, true);
  });

  it("the checks read the run's whole answer, not its cut output", () => {
    const a = longAnswer();
    const record = { output: truncateText(a), wholeAnswer: a };
    assert.equal(answerOf(record), a);
    assert.equal(handoffCheck(answerOf(record), {}).pass, true);
    assert.equal(answerOf({ output: "short" }), "short");
    assert.equal(answerOf(null), "");
  });
});
