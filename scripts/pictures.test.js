/**
 * pictures.test.js — which screen a job wants pictured, the list it's
 * checked against, and reading GitHub's zip (docs/PICTURES.md).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { spawnSync } = require("child_process");
const { screenNames, screenProblem, screenOf } = require("./lib/pictureAsk");
const { filesInZip } = require("./lib/unzip");

const NAMES = screenNames(
  fs.readFileSync(path.join(__dirname, "../docs/PICTURES.md"), "utf8"),
);

/** A zip of { name: text }; the first is stored, the others are packed. */
function zip(files) {
  const parts = [];
  const list = [];
  let at = 0;
  Object.entries(files).forEach(([name, body], i) => {
    const data = i ? zlib.deflateRawSync(Buffer.from(body)) : Buffer.from(body);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(name.length, 26);
    head.writeUInt16LE(4, 28); // extras the list doesn't have
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(i ? 8 : 0, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    const file = [head, Buffer.from(name), Buffer.alloc(4), data];
    parts.push(...file);
    list.push(entry, Buffer.from(name));
    at += Buffer.concat(file).length;
  });
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...list, end]);
}

describe("pictures", () => {
  it("lists each screen once", () => {
    assert.ok(NAMES.includes("dashsettings/Permissions/widget"));
    assert.ok(NAMES.includes("settings/Bots & teams"));
    assert.equal(new Set(NAMES).size, NAMES.length);
  });

  it("a screen that isn't there: the ones it may have meant", () => {
    assert.equal(screenProblem(NAMES, "workflow"), null);
    assert.match(
      screenProblem(NAMES, "settings/permissions"),
      /no screen called "settings\/permissions"\. Did you mean .*dashsettings\/Permissions/,
    );
    assert.match(screenProblem(NAMES, "zzz"), /PICTURES\.md lists them/);
  });

  it("finds the screen in the newest handoff that names one", () => {
    const old = { screen: { name: "create" } };
    const newer = {
      screen: { name: " workflow ", title: "Workflow", press: ["A", " B "] },
    };
    assert.deepEqual(
      screenOf({
        handedOn: {
          handoff: { summary: "opened" },
          job: { entries: [{ handoff: old }, { handoff: newer }, {}] },
        },
      }),
      { name: "workflow", title: "Workflow", press: "A > B" },
    );
    assert.equal(
      screenOf({ handedOn: { handoff: { screen: "words" } } }),
      null,
    );
    assert.equal(screenOf({}), null);
  });

  it("reads a zip's files, stored or packed", () => {
    const files = filesInZip(zip({ "a.txt": "one", "b.json": "{}" }));
    assert.equal(String(files["a.txt"]), "one");
    assert.equal(String(files["b.json"]), "{}");
    assert.throws(() => filesInZip(Buffer.from("<html>nope</html>....")));
  });

  it("no screen: no pictures, and nothing asked of GitHub", () => {
    const r = spawnSync(
      process.execPath,
      [path.join(__dirname, "pictures.js"), "before-after"],
      { encoding: "utf8", env: { PATH: process.env.PATH } },
    );
    assert.equal(r.status, 0);
    assert.deepEqual(JSON.parse(r.stdout), {
      reason: "No pictures: this change isn't on a screen.",
    });
  });
});
