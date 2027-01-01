/**
 * allowedComputers.test.js — the computers allowed to connect from the home
 * network (DASH-371): what can be added, whose key works where, and what is
 * written to the file.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { tempDir } = require("../testUtils/tempDir");
const {
  MAX_COMPUTERS,
  createAllowedComputers,
  fileStore,
  isPrivateIPv4,
} = require("./allowedComputers");

const secretBox = {
  seal: (s) => `sealed:${Buffer.from(s).toString("base64")}`,
  open: (s) => Buffer.from(s.replace("sealed:", ""), "base64").toString(),
};

function make(saved = null, extra = {}) {
  const disk = { data: saved, writes: 0 };
  const clock = { t: Date.parse("2026-12-31T12:00:00Z") };
  const computers = createAllowedComputers({
    read: () => disk.data,
    write: (d) => {
      disk.data = JSON.parse(JSON.stringify(d));
      disk.writes += 1;
    },
    secretBox,
    now: () => clock.t,
    ...extra,
  });
  return { computers, disk, clock };
}

describe("allowedComputers", () => {
  it("is off, with nobody on the list, until the user changes it", () => {
    assert.deepEqual(make().computers.list(), { on: false, computers: [] });
  });

  it("takes only private IPv4 addresses", () => {
    for (const a of ["10.0.0.1", "172.16.0.1", "172.31.255.9", "192.168.1.5"]) {
      assert.equal(isPrivateIPv4(a), true, a);
    }
    for (const a of [
      "8.8.8.8",
      "172.15.0.1",
      "172.32.0.1",
      "127.0.0.1",
      "169.254.1.1",
      "0.0.0.0",
      "192.168.1",
      "192.168.1.256",
      "192.168.01.5",
      "192.168.1.0/24",
      "192.168.1.*",
      "::1",
      "ha.local",
      "",
      null,
    ]) {
      assert.equal(isPrivateIPv4(a), false, String(a));
    }
  });

  it("says why one can't be added, and adds nothing", () => {
    const { computers, disk } = make();
    const why = (name, address) => {
      const r = computers.add({ name, address });
      assert.equal(r.ok, false);
      return [r.field, r.error];
    };
    assert.deepEqual(why(" ", "192.168.1.5"), ["name", "Enter a name."]);
    assert.equal(why("A", "nope")[0], "address");
    assert.match(why("A", "8.8.8.8")[1], /your own network/);
    assert.equal(disk.writes, 0);
    assert.equal(computers.add({ name: "A", address: "192.168.1.5" }).ok, true);
    assert.match(why("B", " 192.168.1.5 ")[1], /already on the list/);
  });

  it(`holds at most ${MAX_COMPUTERS}`, () => {
    const { computers } = make();
    for (let i = 1; i <= MAX_COMPUTERS; i += 1) {
      assert.equal(
        computers.add({ name: "c", address: `10.0.0.${i}` }).ok,
        true,
      );
    }
    assert.equal(computers.add({ name: "c", address: "10.0.1.1" }).ok, false);
  });

  it("a key works only from its own computer's address", () => {
    const { computers } = make();
    const a = computers.add({ name: "A", address: "192.168.1.5" }).computer;
    const b = computers.add({ name: "B", address: "192.168.1.6" }).computer;
    const [ka, kb] = [computers.keyOf(a.id), computers.keyOf(b.id)];
    assert.notEqual(ka, kb);
    assert.ok(ka.length >= 40);
    assert.equal(computers.check("192.168.1.5", ka).id, a.id);
    assert.equal(computers.check("192.168.1.5", kb), null);
    assert.equal(computers.check("192.168.1.6", ka), null);
    assert.equal(computers.check("192.168.1.7", ka), null);
    for (const bad of ["", null, undefined, `${ka} `, ka.slice(0, -1)]) {
      assert.equal(computers.check("192.168.1.5", bad), null);
    }
  });

  it("a new key ends the old one; removing ends access", () => {
    const { computers } = make();
    const { id } = computers.add({ name: "A", address: "10.0.0.2" }).computer;
    const old = computers.keyOf(id);
    computers.renewKey(id);
    assert.equal(computers.check("10.0.0.2", old), null);
    const fresh = computers.keyOf(id);
    assert.equal(computers.check("10.0.0.2", fresh).id, id);
    assert.equal(computers.remove(id).address, "10.0.0.2");
    assert.equal(computers.allows("10.0.0.2"), false);
    assert.equal(computers.check("10.0.0.2", fresh), null);
    assert.equal(computers.keyOf(id), null);
    assert.equal(computers.remove(id), null);
    assert.equal(computers.renewKey(id), null);
  });

  it("seals keys in the file and never lists them", () => {
    const { computers, disk } = make();
    const r = computers.add({ name: "A", address: "10.0.0.2" });
    const key = computers.keyOf(r.computer.id);
    assert.ok(!JSON.stringify(disk.data).includes(key));
    assert.match(disk.data.computers[0].key, /^sealed:/);
    for (const shown of [r, computers.list()]) {
      assert.ok(!/"key"|sealed:/.test(JSON.stringify(shown)));
    }
  });

  it("lets nobody in with a key it can't unseal", () => {
    const { disk } = (() => {
      const m = make();
      m.computers.add({ name: "A", address: "10.0.0.2" });
      return m;
    })();
    const { computers } = make(disk.data, {
      secretBox: { seal: secretBox.seal, open: () => null },
    });
    const { id } = computers.list().computers[0];
    assert.equal(computers.keyOf(id), null);
    assert.equal(computers.check("10.0.0.2", "null"), null);
    assert.equal(computers.check("10.0.0.2", disk.data.computers[0].key), null);
  });

  it("a broken file or entry lets nobody in", () => {
    const broken = createAllowedComputers({
      read: () => {
        throw new Error("bad JSON");
      },
      write: () => {},
    });
    assert.deepEqual(broken.list(), { on: false, computers: [] });
    const { computers } = make({
      on: "yes",
      computers: [
        null,
        { id: "x", address: "8.8.8.8", key: "k" },
        { id: "y", address: "10.0.0.1" },
      ],
    });
    assert.deepEqual(computers.list(), { on: false, computers: [] });
  });

  it("keeps a file it can't read, and starts an empty list", () => {
    const file = path.join(tempDir("zz-other-computers-"), "list.json");
    fs.writeFileSync(file, "{ broken");
    const computers = createAllowedComputers({ ...fileStore(file), secretBox });
    assert.deepEqual(computers.list(), { on: false, computers: [] });
    computers.setOn(true);
    assert.equal(fs.readFileSync(`${file}.unreadable`, "utf8"), "{ broken");
  });

  it("a change that couldn't be saved isn't in force", () => {
    const { computers } = make(null, {
      write: () => {
        throw new Error("disk full");
      },
    });
    assert.throws(() => computers.setOn(true), /disk full/);
    assert.throws(() => computers.add({ name: "A", address: "10.0.0.2" }));
    assert.deepEqual(computers.list(), { on: false, computers: [] });
  });

  it("notes when it was last used, at most once a minute", () => {
    const { computers, disk, clock } = make();
    const { id } = computers.add({ name: "A", address: "10.0.0.2" }).computer;
    const before = disk.writes;
    computers.used(id, "10.0.0.9");
    clock.t += 30 * 1000;
    computers.used(id, "10.0.0.9");
    assert.equal(disk.writes, before + 1);
    clock.t += 31 * 1000;
    computers.used(id, "10.0.0.9");
    assert.equal(disk.writes, before + 2);
    // A new address of ours is noted at once.
    computers.used(id, "10.0.0.10");
    assert.equal(computers.list().computers[0].lastUsedOn, "10.0.0.10");
  });

  it("the file is readable by this user only, and read back", () => {
    const file = path.join(tempDir("zz-other-computers-"), "a", "list.json");
    const first = createAllowedComputers({ ...fileStore(file), secretBox });
    first.setOn(true);
    first.add({ name: "A", address: "10.0.0.2" });
    if (process.platform !== "win32") {
      assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    }
    const again = createAllowedComputers({ ...fileStore(file), secretBox });
    assert.deepEqual(again.list(), first.list());
  });
});
