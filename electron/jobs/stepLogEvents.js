/**
 * stepLogEvents.js — a bot run's stream events, as its job step's log keeps
 * them (DASH-168, jobLog.js): each tool call with its input, what it gave
 * back, the bot's words, what its setup refused, warnings and errors. The
 * engine's own bookkeeping (session, done, usage) isn't kept.
 *
 * Pure: no Electron, no I/O.
 */
"use strict";

/**
 * @param {object} event  a BotRunner stream event
 * @param {string} who    the bot's name
 * @returns {object|null} the log event, or null
 */
function logEventOf(event, who) {
  if (!event || typeof event.type !== "string") return null;
  const by = { who: String(who || "") };
  switch (event.type) {
    case "tool_call":
      if (!event.name) return null;
      return {
        type: "tool",
        ...by,
        id: event.id == null ? null : String(event.id),
        name: String(event.name).slice(0, 200),
        input: event.input ?? event.args ?? null,
      };
    case "tool_result":
      return {
        type: "result",
        ...by,
        id: event.id == null ? null : String(event.id),
        ok: !event.isError,
        output: event.output,
        // A self-test's planned skip (DASH-177): not a failure.
        ...(event.skipped ? { skipped: String(event.skipped) } : {}),
      };
    case "text":
      return event.text
        ? { type: "text", ...by, text: String(event.text) }
        : null;
    case "refused": {
      const r = event.refusal || {};
      return {
        type: "refused",
        ...by,
        refusal: {
          kind: r.kind || null,
          what: String(r.what || "").slice(0, 2000),
          why: String(r.why || "").slice(0, 1000),
          fix: String(r.fix || "").slice(0, 1000),
          ...(r.test ? { test: true } : {}),
        },
      };
    }
    case "warning":
      return event.message
        ? {
            type: "warning",
            ...by,
            message: String(event.message).slice(0, 1000),
          }
        : null;
    case "error":
      return event.message
        ? {
            type: "error",
            ...by,
            message: String(event.message).slice(0, 2000),
          }
        : null;
    case "skipped":
      return {
        type: "end",
        ...by,
        status: "skipped",
        error: event.reason ? String(event.reason).slice(0, 500) : null,
      };
    default:
      return null;
  }
}

/** A run record's end, as the log's `end` event. */
function endEventOf(record, who) {
  const r = record || {};
  return {
    type: "end",
    who: String(who || ""),
    status: r.skipped ? "skipped" : r.status || "stopped",
    error: r.error
      ? String(r.error).slice(0, 2000)
      : r.reason
        ? String(r.reason).slice(0, 500)
        : null,
  };
}

module.exports = { logEventOf, endEventOf };
