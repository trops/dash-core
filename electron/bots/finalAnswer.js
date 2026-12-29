/**
 * finalAnswer.js — a run's final answer: the text it wrote after its last
 * tool call (DASH-249). A job's step summary is that, not the progress
 * notes it wrote along the way ("Tests pass; now committing…"). Pure.
 */
"use strict";

/**
 * Where the final answer starts in a run's kept `output`: `from` is where
 * it starts in the whole answer. An answer over the limit is kept as its
 * end, so the start moves by what was cut. 0 when there's nothing after the
 * last tool, or the cut took the start of it too.
 */
function finalAnswerFrom(answer, from, output = answer) {
  const s = typeof answer === "string" ? answer : "";
  const kept = typeof output === "string" ? output : "";
  if (!(from > 0) || from >= s.length) return 0;
  const tail = s.slice(from);
  if (!tail.trim() || !kept.endsWith(tail)) return 0;
  return kept.length - tail.length;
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
