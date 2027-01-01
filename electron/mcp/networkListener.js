/**
 * networkListener.js — Dash's MCP server for other computers on the home
 * network (DASH-371, Settings › MCP Server › Other computers).
 *
 * A second https server beside the main one, which stays on 127.0.0.1. It
 * listens on one private address of this computer, only while the switch is
 * on, the MCP server runs and at least one computer is on the list.
 *
 * Who gets in: a connection from an address that isn't on the list is closed
 * before the TLS handshake; then the computer's own key, and a limit of
 * requests per minute (wrong keys count). What they get: NETWORK_TOOLS, fixed
 * here, and nothing else. Answers are plain JSON.
 *
 * Never logs a key or a request.
 */
"use strict";

const https = require("https");
const os = require("os");
const { parseIPv4, isPrivateIPv4 } = require("./allowedComputers");

const NETWORK_PORT = 3143;
// Asking and looking only. Adding one here opens it to other computers.
const NETWORK_TOOLS = Object.freeze([
  "list_teams",
  "ask_team_lead",
  "list_tasks",
  "get_task_status",
]);
const RATE_LIMIT = 60; // requests a minute, per computer
const RATE_WINDOW = 60 * 1000;
const MAX_BODY = 64 * 1024;
const MAX_CONNECTIONS = 64;
// Of those, one computer's: it can't use them all up for the others.
const MAX_PER_COMPUTER = 8;
// Connected but silent: closed after this.
const SILENT_MS = 10 * 1000;
// This computer's address can change, and the port can come free.
const LOOK_AGAIN_MS = 30 * 1000;

/** "::ffff:192.168.1.5" is 192.168.1.5. */
const plainAddress = (a) => String(a || "").replace(/^::ffff:/i, "");

const sameNetwork = (a, b, mask) => {
  const [x, y, m] = [a, b, mask].map(parseIPv4);
  return (
    !!(x && y && m) && m.every((bits, i) => (x[i] & bits) === (y[i] & bits))
  );
};

/**
 * The address other computers use for this one: a private IPv4 address, on
 * the same network as an allowed computer if there is one, else Wi-Fi or a
 * cable before virtual networks. Null when this computer has none.
 */
function pickAddress(interfaces, allowed = []) {
  const found = [];
  for (const [name, list] of Object.entries(interfaces || {})) {
    for (const i of list || []) {
      const v4 = i.family === "IPv4" || i.family === 4;
      if (!v4 || i.internal || !isPrivateIPv4(i.address)) continue;
      const near = allowed.some((a) => sameNetwork(i.address, a, i.netmask));
      const real = /^(en|eth|wl|wi-?fi)/i.test(name);
      found.push({ address: i.address, rank: (near ? 0 : 2) + (real ? 0 : 1) });
    }
  }
  found.sort((a, b) => a.rank - b.rank);
  return found.length ? found[0].address : null;
}

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(JSON.stringify(body));
};

/** The request's JSON; throws { status } when it's too big or not JSON. */
async function readJson(req) {
  const fail = (status, message) =>
    Object.assign(new Error(message), { status });
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw fail(413, "Request too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (_e) {
    throw fail(400, "Not JSON");
  }
}

/**
 * @param {{
 *   computers: ReturnType<import("./allowedComputers").createAllowedComputers>,
 *   certFor: (address: string) => { cert: string, key: string },
 *   handle: (req: object, res: object, body: object) => Promise<void>,
 *   interfaces?: () => object,
 *   port?: number,
 *   now?: () => number,
 *   lookAgainMs?: number,
 * }} deps  `handle` answers one MCP request with NETWORK_TOOLS only.
 */
function createNetworkListener({
  computers,
  certFor,
  handle,
  interfaces = () => os.networkInterfaces(),
  port = NETWORK_PORT,
  now = () => Date.now(),
  lookAgainMs = LOOK_AGAIN_MS,
}) {
  let wanted = false; // the MCP server runs
  let server = null;
  let boundTo = null;
  let problem = null; // null | "port" | "network" | "failed"
  let timer = null;
  let queue = Promise.resolve();
  const sockets = new Map(); // socket -> the computer's address
  const buckets = new Map(); // address -> { count, resetAt }

  const limited = (address) => {
    const t = now();
    let b = buckets.get(address);
    if (!b || t > b.resetAt) {
      b = { count: 0, resetAt: t + RATE_WINDOW };
      buckets.set(address, b);
    }
    b.count += 1;
    return b.count > RATE_LIMIT;
  };

  const ourAddress = () =>
    pickAddress(
      interfaces(),
      computers.list().computers.map((c) => c.address),
    );

  const onConnection = (socket) => {
    const from = plainAddress(socket.remoteAddress);
    const open = [...sockets.values()].filter((a) => a === from).length;
    if (!computers.allows(from) || open >= MAX_PER_COMPUTER) {
      socket.destroy();
      return;
    }
    sockets.set(socket, from);
    socket.on("close", () => sockets.delete(socket));
  };

  const onRequest = async (req, res) => {
    const from = plainAddress(req.socket.remoteAddress);
    try {
      if (limited(from)) {
        return send(res, 429, { error: "Rate limit exceeded" });
      }
      const given = /^Bearer (\S+)$/.exec(req.headers.authorization || "");
      const computer = given && computers.check(from, given[1]);
      if (!computer) return send(res, 401, { error: "Unauthorized" });
      if (req.url !== "/mcp") return send(res, 404, { error: "Not found" });
      if (req.method !== "POST") {
        return send(res, 405, { error: "Use POST" }, { Allow: "POST" });
      }
      const body = await readJson(req);
      // One request at a time: a batch would get round the limit.
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return send(res, 400, { error: "Send one request at a time" });
      }
      // Its key may have changed while the body came in.
      if (!computers.check(from, given[1])) {
        return send(res, 401, { error: "Unauthorized" });
      }
      computers.used(computer.id, boundTo);
      await handle(req, res, body);
    } catch (err) {
      if (res.headersSent || res.destroyed) return undefined;
      if (err && err.status) {
        return send(
          res,
          err.status,
          { error: err.message },
          { Connection: "close" },
        );
      }
      console.error("[networkListener] Request failed:", err && err.message);
      return send(res, 500, { error: "Internal server error" });
    }
    return undefined;
  };

  const close = async () => {
    const s = server;
    server = null;
    boundTo = null;
    if (!s) return;
    const closed = new Promise((resolve) => s.close(() => resolve()));
    for (const socket of sockets.keys()) socket.destroy();
    s.closeAllConnections();
    await closed;
    buckets.clear();
  };

  const listen = async (address) => {
    const { cert, key } = certFor(address);
    const s = https.createServer(
      {
        cert,
        key,
        handshakeTimeout: SILENT_MS,
        headersTimeout: SILENT_MS,
        connectionsCheckingInterval: SILENT_MS / 2,
      },
      onRequest,
    );
    s.maxConnections = MAX_CONNECTIONS;
    // Before node's own listener, so an unlisted address gets no handshake.
    s.prependListener("connection", onConnection);
    await new Promise((resolve, reject) => {
      s.once("error", reject);
      s.listen(port, address, () => {
        s.removeListener("error", reject);
        resolve();
      });
    });
    s.on("error", (err) =>
      console.error("[networkListener] Server error:", err && err.message),
    );
    server = s;
    boundTo = address;
  };

  // Make what's listening match the switch, the list and our address.
  const syncNow = async () => {
    const { on, computers: list } = computers.list();
    if (!wanted || !on || !list.length) {
      problem = null;
      await close();
      return;
    }
    const address = ourAddress();
    if (server && boundTo === address) return;
    await close();
    if (!address) {
      problem = "network";
      return;
    }
    try {
      await listen(address);
      problem = null;
    } catch (err) {
      problem = err && err.code === "EADDRINUSE" ? "port" : "failed";
      if (problem === "failed") {
        console.error("[networkListener] Couldn't listen:", err && err.message);
      }
    }
  };
  const sync = () => {
    queue = queue.then(syncNow).catch((err) => {
      problem = "failed";
      console.error("[networkListener] Failed:", err && err.message);
    });
    return queue;
  };

  return {
    /** With the MCP server. Never throws: a problem is in status(). */
    async start() {
      wanted = true;
      if (!timer) {
        timer = setInterval(sync, lookAgainMs);
        if (timer.unref) timer.unref();
      }
      await sync();
    },
    async stop() {
      wanted = false;
      clearInterval(timer);
      timer = null;
      await sync();
    },
    /** After the switch or the list changed. */
    sync,
    /** End what a computer has open now (removed, or given a new key). */
    drop(address) {
      for (const [socket, from] of sockets) {
        if (from === address) socket.destroy();
      }
    },
    /**
     * { listening, problem, address, port, moved }. `moved`: a computer last
     * connected on another address of ours, so it has to be told the new one.
     */
    status() {
      const address = boundTo || ourAddress();
      const { on, computers: list } = computers.list();
      return {
        listening: !!server,
        problem,
        address,
        port,
        moved:
          on &&
          !!address &&
          list.some((c) => c.lastUsedOn && c.lastUsedOn !== address),
      };
    },
  };
}

module.exports = {
  NETWORK_PORT,
  NETWORK_TOOLS,
  createNetworkListener,
  pickAddress,
};
