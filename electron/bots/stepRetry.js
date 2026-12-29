/**
 * stepRetry.js — a fixed step's call tried again when its connection has a
 * passing problem (TEAM-018 AC41): it's down, busy or didn't answer. Up to
 * 3 tries, waiting a little longer each time (retryPolicy.js, as an AI
 * bot's run does). No AI reads the answer, so what's safe is decided here:
 *
 *   - a call that only looks may always be sent again;
 *   - one that changes something only when it never reached the service:
 *     a lost answer may mean it's done, and twice is worse than not at all.
 *
 * Pure: the caller hands in the call, how to start the connection again and
 * how to wait.
 */
"use strict";

const { MAX_ATTEMPTS, classifyError, retryDelay } = require("./retryPolicy");

// The connection isn't there: the call can't have been sent.
const NOT_THERE =
  /\bnot connected\b|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH/i;
// The service said no before doing anything.
const TURNED_AWAY = /\b429\b|rate[ _-]?limit|too many requests/i;
// Its program or link has gone: start it again before the next try.
const GONE = /\bnot connected\b|connection closed|ECONNREFUSED|EPIPE/i;

const MAYBE_DONE = "This may have gone through. Check before running it again.";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** What kind of trouble a failed call had: { passing, label, sent, gone }. */
function troubleOf(text) {
  const t = String(text || "");
  const there = !NOT_THERE.test(t);
  const c = there
    ? classifyError({ message: t })
    : { transient: true, label: "Connection down" };
  return {
    passing: c.transient,
    label: c.label,
    sent: there && !TURNED_AWAY.test(t),
    gone: GONE.test(t),
  };
}

/**
 * @param {() => Promise<{ text, isError?, refused? }>} call
 * @param {{
 *   changes: boolean,            // it could change something
 *   reconnect?: () => Promise,   // start its connection again
 *   onRetry?: (line: string) => void,
 *   goOn?: () => boolean,        // false: its job was stopped meanwhile
 *   sleep?: (ms) => Promise, random?: () => number,
 * }} deps
 * @returns the last answer; a failure says how often it was tried
 */
async function callWithRetry(call, deps) {
  const sleep = deps.sleep || wait;
  for (let n = 1; ; n++) {
    let r;
    try {
      r = (await call()) || {};
    } catch (e) {
      r = { text: (e && e.message) || String(e), isError: true };
    }
    if (!r.isError || r.refused) return r;
    const t = troubleOf(r.text);
    if (!t.passing) return r;
    if (deps.changes && t.sent) {
      return { ...r, text: `${r.text}\n${MAYBE_DONE}` };
    }
    if (n >= MAX_ATTEMPTS) {
      return { ...r, text: `${r.text} (tried ${n} times)` };
    }
    if (deps.onRetry) {
      deps.onRetry(`${t.label}, trying again (${n + 1} of ${MAX_ATTEMPTS})`);
    }
    await sleep(retryDelay(n, null, deps.random));
    if (deps.goOn && !deps.goOn()) return r;
    if (t.gone && deps.reconnect) {
      try {
        await deps.reconnect();
      } catch (_e) {
        // Still down: the next try says so.
      }
    }
  }
}

module.exports = { MAYBE_DONE, callWithRetry, troubleOf };
