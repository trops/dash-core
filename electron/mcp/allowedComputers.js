/**
 * allowedComputers.js — the computers the user lets connect to Dash from the
 * home network (DASH-371, Settings › MCP Server › Other computers).
 *
 * Each has a name, one private IPv4 address and its own key. A key works only
 * from its own computer's address. The switch is off until the user turns it
 * on. All of it belongs to this computer: it's kept in its own file, never in
 * settings.json (the app window reads that) or a profile.
 *
 * Keys are sealed at rest (secretBox). list() never holds one; keyOf() is for
 * Settings' Copy key.
 *
 * Pure: the file, the keychain, the clock and the random source are passed in.
 */
"use strict";

const { createHash, randomBytes, timingSafeEqual } = require("crypto");

const MAX_COMPUTERS = 20;
const MAX_NAME = 60;
// "Last used" is for the user's eyes: written at most once a minute.
const TOUCH_EVERY_MS = 60 * 1000;

/** An IPv4 address as its four numbers, or null. */
function parseIPv4(text) {
  const parts = String(text || "").split(".");
  if (parts.length !== 4) return null;
  // No leading zeros: some programs read "010" as 8.
  if (!parts.every((p) => /^(0|[1-9]\d{0,2})$/.test(p))) return null;
  const nums = parts.map(Number);
  return nums.every((n) => n <= 255) ? nums : null;
}

/** Is this an address on a home or office network (RFC 1918)? */
function isPrivateIPv4(text) {
  const n = parseIPv4(text);
  if (!n) return false;
  return (
    n[0] === 10 ||
    (n[0] === 172 && n[1] >= 16 && n[1] <= 31) ||
    (n[0] === 192 && n[1] === 168)
  );
}

const sameKey = (a, b) => {
  const hash = (v) => createHash("sha256").update(String(v)).digest();
  return timingSafeEqual(hash(a), hash(b));
};

const newRandomKey = () => randomBytes(32).toString("base64url");

/**
 * @param {{
 *   read: () => object|null,
 *   write: (data: object) => void,
 *   secretBox?: { seal: (s: string) => string, open: (s: string) => string|null },
 *   now?: () => number,
 *   newKey?: () => string,
 *   newId?: () => string,
 * }} deps
 */
function createAllowedComputers({
  read,
  write,
  secretBox = null,
  now = () => Date.now(),
  newKey = newRandomKey,
  newId = () => randomBytes(8).toString("hex"),
}) {
  const seal = (k) => (secretBox ? secretBox.seal(k) : k);
  const open = (k) => (secretBox ? secretBox.open(k) : k);

  let data = null;
  const load = () => {
    if (data) return data;
    let saved = null;
    try {
      saved = read();
    } catch (_e) {
      // Unreadable: nobody is let in.
      saved = null;
    }
    const s = saved && typeof saved === "object" ? saved : {};
    const seen = new Set();
    data = {
      on: s.on === true,
      computers: (Array.isArray(s.computers) ? s.computers : []).filter((c) => {
        const ok =
          c &&
          typeof c.id === "string" &&
          typeof c.key === "string" &&
          c.key &&
          isPrivateIPv4(c.address) &&
          !seen.has(c.address);
        if (ok) seen.add(c.address);
        return ok;
      }),
    };
    return data;
  };
  // Saved first: a change that couldn't be written isn't in force either.
  const save = (next) => {
    write(next);
    data = next;
  };

  const shown = (c) => ({
    id: c.id,
    name: c.name || "",
    address: c.address,
    lastUsedAt: c.lastUsedAt || null,
    lastUsedOn: c.lastUsedOn || null,
  });
  const byId = (id) => load().computers.find((c) => c.id === id) || null;
  const byAddress = (address) =>
    load().computers.find((c) => c.address === address) || null;

  return {
    /** { on, computers: [{ id, name, address, lastUsedAt, lastUsedOn }] } */
    list() {
      const d = load();
      return { on: d.on, computers: d.computers.map(shown) };
    },

    setOn(on) {
      save({ ...load(), on: on === true });
    },

    /** { ok: true, computer } or { ok: false, field, error }. */
    add({ name, address } = {}) {
      const d = load();
      const n = String(name || "")
        .trim()
        .slice(0, MAX_NAME);
      const a = String(address || "").trim();
      const no = (field, error) => ({ ok: false, field, error });
      if (!n) return no("name", "Enter a name.");
      if (!parseIPv4(a)) {
        return no("address", "Enter an address like 192.168.1.60.");
      }
      if (!isPrivateIPv4(a)) {
        return no("address", "Use an address on your own network.");
      }
      if (byAddress(a)) {
        return no("address", "That computer is already on the list.");
      }
      if (d.computers.length >= MAX_COMPUTERS) {
        return no("address", `You can add up to ${MAX_COMPUTERS} computers.`);
      }
      const computer = {
        id: newId(),
        name: n,
        address: a,
        key: seal(newKey()),
      };
      save({ ...d, computers: [...d.computers, computer] });
      return { ok: true, computer: shown(computer) };
    },

    /** Take one off the list; returns it, or null when it isn't there. */
    remove(id) {
      const gone = byId(id);
      if (!gone) return null;
      const d = load();
      save({ ...d, computers: d.computers.filter((c) => c.id !== id) });
      return shown(gone);
    },

    /** Give one a new key (the old one stops working); returns it or null. */
    renewKey(id) {
      const found = byId(id);
      if (!found) return null;
      const d = load();
      const key = seal(newKey());
      save({
        ...d,
        computers: d.computers.map((c) => (c.id === id ? { ...c, key } : c)),
      });
      return shown(found);
    },

    /** The key itself, for Copy key. Null when it can't be read any more. */
    keyOf(id) {
      const found = byId(id);
      return (found && open(found.key)) || null;
    },

    /** Is a computer with this address on the list? */
    allows(address) {
      return !!byAddress(address);
    },

    /** The computer this address and key belong to, or null. */
    check(address, key) {
      const found = byAddress(address);
      if (!found || typeof key !== "string" || !key) return null;
      const own = open(found.key);
      return own && sameKey(own, key) ? shown(found) : null;
    },

    /** It connected, on this address of ours. */
    used(id, ourAddress) {
      const found = byId(id);
      if (!found) return;
      const t = now();
      const last = Date.parse(found.lastUsedAt || "") || 0;
      if (found.lastUsedOn === ourAddress && t - last < TOUCH_EVERY_MS) return;
      const d = load();
      const next = {
        ...d,
        computers: d.computers.map((c) =>
          c.id === id
            ? {
                ...c,
                lastUsedAt: new Date(t).toISOString(),
                lastUsedOn: ourAddress,
              }
            : c,
        ),
      };
      try {
        save(next);
      } catch (_e) {
        // Only the "last used" note is lost; the request still goes on.
        data = next;
      }
    },
  };
}

/** The list's file: readable by this user only, replaced in one step. */
function fileStore(filename) {
  const fs = require("fs");
  const path = require("path");
  return {
    read: () => {
      if (!fs.existsSync(filename)) return null;
      const text = fs.readFileSync(filename, "utf8");
      try {
        return JSON.parse(text);
      } catch (err) {
        // Kept, so the next change doesn't write over the list.
        fs.renameSync(filename, `${filename}.unreadable`);
        throw err;
      }
    },
    write: (data) => {
      fs.mkdirSync(path.dirname(filename), { recursive: true });
      const tmp = `${filename}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, filename);
    },
  };
}

module.exports = {
  MAX_COMPUTERS,
  createAllowedComputers,
  fileStore,
  isPrivateIPv4,
  parseIPv4,
};
