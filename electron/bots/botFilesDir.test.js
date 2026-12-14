/**
 * botFilesDir.test.js — a bot's run folder is made when it's missing, so a
 * seeded or imported bot doesn't fail with "binary failed to launch".
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { botFilesDir } = require("./botFilesDir");

describe("botFilesDir", () => {
  let root;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "botfiles-"));
  });
  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("makes a missing bot folder and returns it", () => {
    const dir = botFilesDir(root, "bot_a");
    assert.equal(dir, path.join(root, "bot_a", "files"));
    assert.ok(fs.statSync(dir).isDirectory());
  });

  it("leaves an existing folder and its files alone", () => {
    const dir = path.join(root, "bot_b", "files");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "keep.txt"), "x");
    assert.equal(botFilesDir(root, "bot_b"), dir);
    assert.equal(fs.readFileSync(path.join(dir, "keep.txt"), "utf8"), "x");
  });

  it("no bots root or bot id: undefined, nothing made", () => {
    assert.equal(botFilesDir(undefined, "bot_c"), undefined);
    assert.equal(botFilesDir(root, ""), undefined);
  });
});
