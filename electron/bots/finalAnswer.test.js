/**
 * finalAnswer.test.js — a run's final answer is its text after its last
 * tool call (DASH-249).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { finalAnswerFrom, finalAnswerOf } = require("./finalAnswer");

describe("finalAnswerFrom", () => {
  const answer = "Tests pass; now committing.\n\nI fixed formatCount.";
  const from = "Tests pass; now committing.\n\n".length;

  it("is where the text after its last tool starts", () => {
    assert.equal(finalAnswerFrom(answer, from), from);
  });

  it("is 0 with no tool, or nothing after it", () => {
    assert.equal(finalAnswerFrom(answer, 0), 0);
    assert.equal(finalAnswerFrom("Notes.\n\n  ", "Notes.\n\n".length), 0);
  });

  it("moves with a long answer's cut, to where the final answer is kept", () => {
    const kept = `…[truncated]committing.\n\nI fixed formatCount.`;
    const at = finalAnswerFrom(answer, from, kept);
    assert.equal(kept.slice(at), "I fixed formatCount.");
  });

  it("is 0 when the cut took the start of the final answer", () => {
    assert.equal(finalAnswerFrom(answer, from, "…[truncated]Count."), 0);
  });
});

describe("finalAnswerOf", () => {
  it("is the final answer when the record marks one", () => {
    const output = "Tests pass; now committing.\n\nI fixed formatCount.";
    const answerFrom = "Tests pass; now committing.\n\n".length;
    assert.equal(finalAnswerOf({ output, answerFrom }), "I fixed formatCount.");
  });

  it("is the whole output otherwise", () => {
    assert.equal(finalAnswerOf({ output: "All of it." }), "All of it.");
    assert.equal(finalAnswerOf({ output: "Short", answerFrom: 99 }), "Short");
    assert.equal(finalAnswerOf(null), "");
  });
});
