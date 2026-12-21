/**
 * openConnectorKeys.js — the three secrets the OpenConnector sidecar needs
 * (DASH-351 spike):
 *
 *   encryptionKey  encrypts the sidecar's credential store (SQLite)
 *   adminToken     management APIs (connections, OAuth configs, tokens)
 *   runtimeToken   /v1 actions and /mcp
 *
 * Made once per install, kept in `<userData>/connectors/keys.json`, each
 * sealed with the OS keychain through the injected secretBox
 * (`createSecretBox(safeStorage)`). If the keychain isn't really available
 * (no keychain, or Linux's hard-coded "basic_text" backend) this refuses:
 * the sidecar's store must never be readable from disk.
 *
 * No Electron here: fs, crypto and the secretBox are passed in.
 */
"use strict";

const path = require("path");
const nodeFs = require("fs");
const nodeCrypto = require("crypto");

const FILE = "keys.json";
const NAMES = ["encryptionKey", "adminToken", "runtimeToken"];

function makeKeys(randomBytes) {
  return {
    encryptionKey: randomBytes(32).toString("base64"),
    adminToken: randomBytes(32).toString("hex"),
    runtimeToken: randomBytes(32).toString("hex"),
  };
}

/**
 * Read the sidecar's keys, or make and save them on first use.
 * @param {{ dir: string,
 *           secretBox: { seal: Function, open: Function, status: Function },
 *           fs?: typeof import("fs"),
 *           randomBytes?: (n: number) => Buffer }} deps
 * @returns {{ encryptionKey: string, adminToken: string, runtimeToken: string }}
 */
function loadOrCreateKeys({
  dir,
  secretBox,
  fs = nodeFs,
  randomBytes = nodeCrypto.randomBytes,
}) {
  const status = secretBox && secretBox.status ? secretBox.status() : null;
  if (!status || !status.encrypted) {
    throw new Error(
      `Connectors need the system keychain to protect their keys (${
        (status && status.reason) || "unavailable"
      }).`,
    );
  }
  const file = path.join(dir, FILE);
  if (fs.existsSync(file)) {
    const sealed = JSON.parse(fs.readFileSync(file, "utf8"));
    const keys = {};
    for (const name of NAMES) {
      const value = secretBox.open(sealed[name]);
      // A value that won't open (keychain reset, another app identity)
      // means the old store can't be read either: say so, never guess.
      if (typeof value !== "string" || value === "") {
        throw new Error(
          `The connector key "${name}" can't be unlocked on this Mac.`,
        );
      }
      keys[name] = value;
    }
    return keys;
  }
  const keys = makeKeys(randomBytes);
  const sealed = {};
  for (const name of NAMES) sealed[name] = secretBox.seal(keys[name]);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ v: 1, ...sealed }, null, 2), {
    mode: 0o600,
  });
  return keys;
}

module.exports = { loadOrCreateKeys, FILE };
