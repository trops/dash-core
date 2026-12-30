/**
 * ownServerFetch.js — how Dash calls a model server of the user's own
 * (DASH-360). Like fetch, with three differences:
 *
 *   - no time limit on an answer: a big model on a small machine can take
 *     more than fetch's five minutes to say its first word. The run's own
 *     time limit stops it. Connecting has one: a machine that's off.
 *   - it follows no redirect, so a prompt or a key goes only to the address
 *     the user gave.
 *   - when nothing answers, the error says where and what to check.
 */
"use strict";

const http = require("node:http");
const https = require("node:https");
const { Readable } = require("node:stream");

const CONNECT_MS = 10000;

/** Why nothing answers at an address, and what to check. */
function cannotReach(url, err) {
  const { host } = new URL(url);
  const code = (err && (err.code || (err.cause && err.cause.code))) || "";
  if (/CERT|TLS|SSL|SELF_SIGNED|ERR_TLS/.test(code)) {
    return `Dash can't make a secure connection to ${host} (${code}). Check its certificate, or use http:// on your own network.`;
  }
  // What macOS answers when it keeps an app off the local network.
  const mac =
    process.platform === "darwin" && code === "EHOSTUNREACH"
      ? " If it is, allow Dash in System Settings › Privacy & Security › Local Network."
      : "";
  return `Dash can't reach ${host}. Check that the machine is on, and that its server accepts other computers on your network.${mac}`;
}

/** Nothing answered. Its code says how; retryPolicy knows them. */
class OwnServerError extends Error {
  constructor(message, cause) {
    super(message, { cause });
    this.name = "OwnServerError";
    this.code = (cause && cause.code) || "ECONNREFUSED";
  }
}

/**
 * @param {string|URL} url
 * @param {{ method?: string, headers?: object|Headers, body?: string,
 *   signal?: AbortSignal }} [init]
 * @returns {Promise<Response>}
 */
function longFetch(url, init = {}) {
  const at = new URL(String(url));
  const headers = Object.fromEntries(new Headers(init.headers || {}));
  const { signal } = init;
  return new Promise((resolve, reject) => {
    let connecting = null;
    const lib = at.protocol === "https:" ? https : http;
    const body = init.body == null ? null : Buffer.from(String(init.body));
    const req = lib.request(
      at,
      {
        method: init.method || "GET",
        headers: {
          ...headers,
          ...(body ? { "content-length": String(body.length) } : {}),
        },
        agent: false, // its own connection: a kept one may be long gone
        ...(signal ? { signal } : {}),
      },
      (res) => {
        const empty = [204, 205, 304].includes(res.statusCode);
        if (empty) res.resume();
        resolve(
          new Response(empty ? null : Readable.toWeb(res), {
            status: res.statusCode,
            headers: Object.entries(res.headers).flatMap(([k, v]) =>
              [].concat(v).map((one) => [k, one]),
            ),
          }),
        );
      },
    );
    const connected = () => clearTimeout(connecting);
    connecting = setTimeout(
      () =>
        req.destroy(
          Object.assign(new Error("no answer"), { code: "ETIMEDOUT" }),
        ),
      CONNECT_MS,
    );
    req.on("socket", (socket) =>
      socket.once(
        at.protocol === "https:" ? "secureConnect" : "connect",
        connected,
      ),
    );
    req.on("close", connected);
    req.on("error", (e) => {
      connected();
      if (signal && signal.aborted) return reject(signal.reason || e);
      return reject(new OwnServerError(cannotReach(at, e), e));
    });
    req.end(body || undefined);
  });
}

module.exports = { cannotReach, longFetch, OwnServerError };
