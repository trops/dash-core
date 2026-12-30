/**
 * ownServerTurns.js — one question at a time for a model server of the
 * user's own (DASH-360): a home machine asked two at once runs both slowly,
 * or loads a second model it has no memory for.
 *
 * A turn is one question, not one run: a lead that asks a bot on the same
 * server would otherwise wait for itself forever.
 */
"use strict";

/** The last turn taken or waited for at each address. */
const last = new Map();

/** The signal's own reason, as fetch gives it. */
const stopped = (signal) => signal.reason || new Error("aborted");

/**
 * Wait for this server's turn, then ask.
 * @param {string} address
 * @param {AbortSignal|undefined} signal  stops the wait too
 * @param {() => Promise<any>} question
 */
async function takeTurn(address, signal, question) {
  const { host } = new URL(address);
  const before = last.get(host) || Promise.resolve();
  let done;
  const mine = new Promise((resolve) => (done = resolve));
  // The next waits for whoever is before this one too, if this one gives up.
  const tail = before.then(() => mine);
  last.set(host, tail);
  let onAbort;
  try {
    if (signal) {
      if (signal.aborted) throw stopped(signal);
      await Promise.race([
        before,
        new Promise((_resolve, reject) => {
          onAbort = () => reject(stopped(signal));
          signal.addEventListener("abort", onAbort, { once: true });
        }),
      ]);
    } else {
      await before;
    }
    return await question();
  } finally {
    if (onAbort) signal.removeEventListener("abort", onAbort);
    done();
    if (last.get(host) === tail) {
      tail.then(() => last.get(host) === tail && last.delete(host));
    }
  }
}

module.exports = { takeTurn };
