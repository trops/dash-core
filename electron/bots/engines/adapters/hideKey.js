/**
 * hideKey.js — keep an API key out of anything Dash shows or saves
 * (DASH-355). Some servers repeat the key they were sent in their error
 * message, which would then land in the run's record, its log and Issues.
 */
"use strict";

const HIDDEN = "[key hidden]";
// A shorter "key" is a placeholder: blanking it would garble the message.
const MIN_LENGTH = 8;

/** The text without the key. */
function withoutKey(text, key) {
  const s = String(text == null ? "" : text);
  return typeof key === "string" && key.length >= MIN_LENGTH
    ? s.split(key).join(HIDDEN)
    : s;
}

/** A copy of an error's parsed body without the key. */
function scrub(value, key) {
  if (typeof value === "string") return withoutKey(value, key);
  if (Array.isArray(value)) return value.map((v) => scrub(v, key));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        withoutKey(k, key),
        scrub(v, key),
      ]),
    );
  }
  return value;
}

/**
 * Run a provider call; an error it throws comes out without the key. It
 * stays the same error, so its class, status and retry-after still work.
 */
async function hidingKey(key, call) {
  try {
    return await call();
  } catch (err) {
    for (let e = err, i = 0; e instanceof Error && i < 5; e = e.cause, i++) {
      e.message = withoutKey(e.message, key);
      e.stack = withoutKey(e.stack, key);
      if (e.error && !(e.error instanceof Error)) {
        e.error = scrub(e.error, key);
      }
    }
    throw err;
  }
}

module.exports = { withoutKey, hidingKey };
