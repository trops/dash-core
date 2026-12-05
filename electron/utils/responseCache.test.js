/**
 * responseCache.test.js — the main process's response cache stays bounded
 * (DASH-262): expired entries are swept as new ones are stored, and the
 * oldest go past MAX_ENTRIES. A Dash left open for days kept one entry per
 * distinct call.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const responseCache = require("./responseCache");

const quiet = (fn) => async () => {
  const log = console.log;
  console.log = () => {};
  try {
    await fn();
  } finally {
    console.log = log;
  }
};

test(
  "a hit is served from the cache",
  quiet(async () => {
    responseCache.clear();
    let calls = 0;
    const fetch = async () => ({ n: ++calls });
    await responseCache.get("k", fetch, { ttl: 60000 });
    const again = await responseCache.get("k", fetch, { ttl: 60000 });
    assert.strictEqual(again.n, 1);
  }),
);

test(
  "never more than MAX_ENTRIES: the oldest go",
  quiet(async () => {
    responseCache.clear();
    const max = responseCache.MAX_ENTRIES;
    for (let i = 0; i < max + 50; i++) {
      await responseCache.get(`call:${i}`, async () => ({ i }), {
        ttl: 60000,
      });
    }
    const { entries, keys } = responseCache.stats();
    assert.strictEqual(entries, max);
    assert.ok(!keys.includes("call:0"), "the oldest went");
    assert.ok(keys.includes(`call:${max + 49}`), "the newest stayed");
  }),
);

test(
  "expired entries are swept when something new is stored",
  quiet(async () => {
    // The stores after clear() set the sweep clock; the next sweep is a
    // minute later.
    responseCache.clear();
    for (let i = 0; i < 20; i++) {
      await responseCache.get(`old:${i}`, async () => ({ i }), { ttl: 1 });
    }
    await new Promise((r) => setTimeout(r, 5));
    const real = Date.now;
    Date.now = () => real() + 61 * 1000;
    try {
      await responseCache.get("new", async () => ({ ok: true }), {
        ttl: 60000,
      });
    } finally {
      Date.now = real;
    }
    assert.deepStrictEqual(responseCache.stats().keys, ["new"]);
  }),
);
