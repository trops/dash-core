/** One question at a time per server (DASH-360). */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { takeTurn } = require("./ownServerTurns");

const HOME = "http://10.0.0.5:11434";
const later = () => {
  let go;
  const wait = new Promise((ok) => (go = ok));
  return { wait, go };
};
const tick = () => new Promise((ok) => setImmediate(ok));

describe("turns at the user's own server", () => {
  it("one at a time, in order; another server doesn't wait", async () => {
    const log = [];
    const first = later();
    const a = takeTurn(HOME, undefined, async () => {
      log.push("a");
      await first.wait;
      log.push("a done");
    });
    const b = takeTurn(`${HOME}/v1`, undefined, async () => log.push("b"));
    const c = takeTurn(HOME, undefined, async () => log.push("c"));
    await takeTurn("http://10.0.0.6:1", undefined, async () => log.push("x"));
    await tick();
    assert.deepEqual(log, ["a", "x"]);
    first.go();
    await Promise.all([a, b, c]);
    assert.deepEqual(log, ["a", "x", "a done", "b", "c"]);
  });

  it("one that fails gives its turn to the next", async () => {
    const bad = takeTurn(HOME, undefined, async () => {
      throw new Error("no");
    });
    const next = takeTurn(HOME, undefined, async () => "yes");
    await assert.rejects(bad, /no/);
    assert.equal(await next, "yes");
  });

  it("one stopped while waiting leaves, and the next still waits its turn", async () => {
    const first = later();
    const stop = new AbortController();
    const log = [];
    const a = takeTurn(HOME, undefined, () => first.wait);
    const b = takeTurn(HOME, stop.signal, async () => log.push("b"));
    const c = takeTurn(HOME, undefined, async () => log.push("c"));
    stop.abort();
    await assert.rejects(b, { name: "AbortError" });
    await tick();
    assert.deepEqual(log, []);
    first.go();
    await Promise.all([a, c]);
    assert.deepEqual(log, ["c"]);
  });
});
