/**
 * openConnectorKeys.test.js — the sidecar's keys are made once, sealed with
 * the keychain, read back the same, and refused without a real keychain.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { loadOrCreateKeys, FILE } = require("./openConnectorKeys");
const { createSecretBox } = require("../bots/secretBox");
const { connectorsEnabled } = require("./flag");

function fakeSafeStorage({ available = true, backend = "keychain" } = {}) {
  return {
    isEncryptionAvailable: () => available,
    getSelectedStorageBackend: () => backend,
    encryptString: (s) => Buffer.from("X" + s, "utf8"),
    decryptString: (buf) => {
      const s = buf.toString("utf8");
      if (!s.startsWith("X")) throw new Error("bad key");
      return s.slice(1);
    },
  };
}

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "oc-keys-"));

describe("openConnectorKeys", () => {
  it("makes three keys once, saved sealed, and reads the same ones back", () => {
    const dir = tmp();
    try {
      const secretBox = createSecretBox(fakeSafeStorage());
      const first = loadOrCreateKeys({ dir, secretBox });
      assert.deepEqual(Object.keys(first).sort(), [
        "adminToken",
        "encryptionKey",
        "runtimeToken",
      ]);
      const onDisk = fs.readFileSync(path.join(dir, FILE), "utf8");
      for (const value of Object.values(first)) {
        assert.ok(!onDisk.includes(value), "a key is on disk in plain text");
      }
      assert.deepEqual(loadOrCreateKeys({ dir, secretBox }), first);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses when the keychain isn't available or is the weak Linux backend", () => {
    for (const opts of [{ available: false }, { backend: "basic_text" }]) {
      const dir = tmp();
      try {
        const secretBox = createSecretBox(fakeSafeStorage(opts));
        assert.throws(() => loadOrCreateKeys({ dir, secretBox }), /keychain/);
        assert.equal(fs.existsSync(path.join(dir, FILE)), false);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it("says so when saved keys can't be unlocked, instead of making new ones", () => {
    const dir = tmp();
    try {
      loadOrCreateKeys({ dir, secretBox: createSecretBox(fakeSafeStorage()) });
      const otherMac = createSecretBox({
        ...fakeSafeStorage(),
        decryptString: () => {
          throw new Error("other keychain");
        },
      });
      assert.throws(
        () => loadOrCreateKeys({ dir, secretBox: otherMac }),
        /can't be unlocked/,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("connectors flag", () => {
  it("is on only for DASH_EXPERIMENTAL_CONNECTORS=1", () => {
    assert.equal(connectorsEnabled({}), false);
    assert.equal(
      connectorsEnabled({ DASH_EXPERIMENTAL_CONNECTORS: "0" }),
      false,
    );
    assert.equal(
      connectorsEnabled({ DASH_EXPERIMENTAL_CONNECTORS: "1" }),
      true,
    );
  });
});
