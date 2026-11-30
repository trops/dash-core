/**
 * scripts/maxLinesCaps.js (DASH-209): dash/max-lines caps only go down.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { rises, lowered } = require("./maxLinesCaps");

describe("max-lines caps (DASH-209)", () => {
  it("a raised or new cap is a rise; a lowered or dropped one isn't", () => {
    const base = { "a.js": 1000, "b.js": 900, "c.js": 850 };
    const now = { "a.js": 1001, "b.js": 880, "d.js": 1500 };
    assert.deepEqual(rises(base, now), [
      { file: "a.js", base: 1000, now: 1001 },
      { file: "d.js", base: null, now: 1500 },
    ]);
    assert.deepEqual(rises(base, {}), []);
  });

  it("--update lowers to length + 50, never raises, and drops small or gone files", () => {
    const caps = {
      "big.js": 1000,
      "shrunk.js": 1000,
      "small.js": 900,
      "gone.js": 900,
    };
    const lines = {
      "big.js": 990,
      "shrunk.js": 850,
      "small.js": 700,
      "gone.js": null,
    };
    assert.deepEqual(
      lowered(caps, (f) => lines[f]),
      { "big.js": 1000, "shrunk.js": 900 },
    );
  });
});
