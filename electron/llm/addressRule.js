/**
 * addressRule.js — which addresses an AI provider may have (DASH-356).
 *
 * Plain http:// only on this Mac or a private network: a key or a prompt
 * sent over it can be read on the way. Anything else needs https://.
 *
 * `lookup` is injectable for tests. No Electron.
 */
"use strict";

const dns = require("dns");
const net = require("net");

const LOOKUP_MS = 5000;

function isPrivateV4(ip) {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 127 || // this Mac
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) // Tailscale
  );
}

/** Is this IP this Mac or on a private network? Unknown shapes: no. */
function isPrivateAddress(ip) {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateV4(ip);
  if (family !== 6) return false;
  // The URL parser writes every IPv6 address one way, so compare that.
  let host;
  try {
    host = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  } catch (_e) {
    return false; // one with a zone ("fe80::1%en0")
  }
  if (host === "::1") return true;
  const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(host);
  if (mapped) {
    const [hi, lo] = [parseInt(mapped[1], 16), parseInt(mapped[2], 16)];
    return isPrivateV4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  // fc00::/7, IPv6's own private range (Tailscale's names answer with it).
  return /^f[cd][0-9a-f]{2}:/.test(host);
}

/** Every address a name has, or [] when it has none or takes too long. */
function addressesOf(host, lookup) {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve([]), LOOKUP_MS);
  });
  return Promise.race([
    Promise.resolve()
      .then(() => lookup(host, { all: true }))
      .then((list) => list.map((a) => a.address))
      .catch(() => []),
    late,
  ]).finally(() => clearTimeout(timer));
}

const no = (code, message) => ({ ok: false, code, message });

/**
 * Check an address the user typed, and write it one way.
 *
 * "192.168.1.40:11434" works: with nothing in front, a private address gets
 * http:// and any other https://.
 *
 * @returns {Promise<{ ok: true, baseURL: string, plainHttp: boolean } |
 *   { ok: false, code: string, message: string }>}
 */
async function checkAddress(text, { lookup = dns.promises.lookup } = {}) {
  const typed = typeof text === "string" ? text.trim() : "";
  if (!typed) return no("address-missing", "Enter the server's address.");
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(typed);
  let url;
  try {
    url = new URL(scheme ? typed : `http://${typed}`);
  } catch (_e) {
    return no("address-invalid", "That isn't an address Dash can use.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return no("address-invalid", "The address must start with http or https.");
  }
  if (url.username || url.password) {
    return no(
      "address-invalid",
      "Leave the name and password out of the address.",
    );
  }
  if (url.search || url.hash) {
    return no("address-invalid", "Leave out everything after ? or #.");
  }
  if (url.protocol === "http:") {
    const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
    let isPrivate =
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local");
    if (!isPrivate && net.isIP(host)) isPrivate = isPrivateAddress(host);
    else if (!isPrivate) {
      const found = await addressesOf(host, lookup);
      if (!found.length) {
        return no("address-not-found", `Dash can't find ${host}.`);
      }
      isPrivate = found.every(isPrivateAddress);
    }
    if (!isPrivate && scheme) {
      return no(
        "address-needs-https",
        `${host} isn't on your own network, so its address must start with https://.`,
      );
    }
    if (!isPrivate) {
      // Read again as https, so ":443" and ":80" mean what they should.
      url = new URL(`https://${typed}`);
    }
  }
  return {
    ok: true,
    baseURL: `${url.origin}${url.pathname.replace(/\/+$/, "")}`,
    plainHttp: url.protocol === "http:",
  };
}

module.exports = { checkAddress, isPrivateAddress };
