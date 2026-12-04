/**
 * finalAnswer.js — a run's final answer: the text it wrote after its last
 * tool call (DASH-249). A job's step summary is that, not the progress
 * notes it wrote along the way ("Tests pass; now committing…"). Pure.
 */
"use strict";

const { PAYLOAD_TEXT_LIMIT } = require("./botEvents");

/**
 * Where the final answer starts in a run's whole answer: `from` when the
 * text after its last tool call says something and the answer isn't cut
 * (over the limit it's truncated, and the index means nothing), else 0.
 */
function finalAnswerFrom(answer, from, limit = PAYLOAD_TEXT_LIMIT) {
  const s = typeof answer === "string" ? answer : "";
  if (!(from > 0) || from >= s.length || s.length > limit) return 0;
  return s.slice(from).trim() ? from : 0;
}

/** A run record's final answer; its whole output when it has none. */
function finalAnswerOf(record) {
  const out =
    (record && typeof record.output === "string" && record.output) || "";
  const from = record ? Number(record.answerFrom) : 0;
  if (!(from > 0) || from >= out.length) return out;
  const tail = out.slice(from);
  return tail.trim() ? tail : out;
}

module.exports = { finalAnswerFrom, finalAnswerOf };
