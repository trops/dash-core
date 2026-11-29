/** gitHead.test.js — the commit a folder is at (DASH-185). */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const os = require("os");
const { gitHead } = require("./gitHead");

describe("gitHead (DASH-185)", () => {
  it("reads git's HEAD in the folder", async () => {
    const seen = [];
    const exec = (cmd, args, opts, cb) => {
      seen.push([cmd, args, opts.cwd]);
      cb(null, "0123456789abcdef0123456789abcdef01234567\n");
    };
    assert.equal(
      await gitHead(os.tmpdir(), { exec }),
      "0123456789abcdef0123456789abcdef01234567",
    );
    assert.deepEqual(seen, [["git", ["rev-parse", "HEAD"], os.tmpdir()]]);
  });

  it("null for no folder, a missing one, not a repo, or junk", async () => {
    const fail = (c, a, o, cb) => cb(new Error("not a git repository"), "");
    assert.equal(await gitHead(null), null);
    assert.equal(await gitHead("/no/such/folder/here"), null);
    assert.equal(await gitHead(os.tmpdir(), { exec: fail }), null);
    assert.equal(
      await gitHead(os.tmpdir(), { exec: (c, a, o, cb) => cb(null, "fatal") }),
      null,
    );
  });
});
