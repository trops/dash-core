/**
 * pauseBroadcast.test.js — pausing or resuming a bot (or all of them) tells
 * every window (DASH-290): a dashboard's team strip reads who's paused again
 * however it was paused. The controller broadcasts a bot list change from
 * its PauseController's save, and PauseController saves on every change.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const PauseController = require("./PauseController");

describe("pause state is broadcast (DASH-290)", () => {
  it("botController broadcasts a bot list change when pause state is saved", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "..", "controller", "botController.js"),
      "utf8",
    );
    assert.match(
      src,
      /save: \(s\) =>\s*this\._broadcast\(BOT_LIST_CHANGED, this\._store\.setPauseState\(s\)\)/,
    );
  });

  for (const [name, args] of [
    ["pauseBot", ["b1"]],
    ["resumeBot", ["b1"]],
    ["pauseAll", []],
    ["resumeAll", []],
  ]) {
    it(`${name} saves (so it's broadcast)`, () => {
      const saved = [];
      const pause = new PauseController({
        persistence: { load: () => null, save: (s) => saved.push(s) },
      });
      pause[name](...args);
      assert.equal(saved.length, 1);
    });
  }
});
