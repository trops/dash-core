/**
 * networkListener.test.js — Dash's MCP server for other computers (DASH-371).
 *
 * Mostly what must be refused. The listener runs for real on 127.0.0.1,
 * standing in for this computer's network address (the address picker and the
 * list are given stand-ins for that); the last part runs the real
 * mcpDashServerController with Electron stubbed.
 */
"use strict";

const { describe, it, before, after, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const https = require("https");
const net = require("net");
const path = require("path");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const userData = tempDir("zz-electron-networklistener-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_networklistener__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_networklistener__"] = {
  id: "__stub_electron_networklistener__",
  filename: "__stub_electron_networklistener__",
  loaded: true,
  exports: {
    app: {
      getPath: () => userData,
      getAppPath: () => userData,
      isPackaged: false,
      getVersion: () => "0.0.0",
    },
    BrowserWindow: { getAllWindows: () => [] },
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (s) => Buffer.from(`x${s}`),
      decryptString: (b) => b.toString().slice(1),
    },
  },
};

const {
  NETWORK_TOOLS,
  createNetworkListener,
  pickAddress,
} = require("./networkListener");
const { getOrCreateCert, getOrCreateNetworkCert } = require("./tlsCert");

const HERE = "127.0.0.1";
const certsDir = tempDir("zz-network-certs-");
const certFor = (address) => getOrCreateNetworkCert(certsDir, address);

const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, HERE, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

function request(
  port,
  { key, method = "POST", url = "/mcp", body, headers = {}, ca } = {},
) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        host: HERE,
        port,
        method,
        path: url,
        ca: ca || certFor(HERE).cert,
        agent: false,
        headers: {
          "Content-Type": "application/json",
          ...(key ? { Authorization: `Bearer ${key}` } : {}),
          ...headers,
        },
      },
      (res) => {
        let text = "";
        res.on("data", (d) => (text += d));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            type: res.headers["content-type"],
            text,
          }),
        );
      },
    );
    req.on("error", reject);
    req.end(typeof body === "string" ? body : JSON.stringify(body || {}));
  });
}

// A list with one computer at 127.0.0.1 (the real one refuses loopback).
function fakeList({ on = true, address = HERE, key = "right" } = {}) {
  const state = { on, list: [{ id: "1", address, key }], used: [] };
  return {
    state,
    list: () => ({ on: state.on, computers: state.list }),
    allows: (a) => state.list.some((c) => c.address === a),
    check: (a, k) =>
      state.list.find((c) => c.address === a && c.key === k) || null,
    used: (id, ours) => state.used.push([id, ours]),
  };
}

const wifi = (address) => ({
  en0: [{ family: "IPv4", address, netmask: "255.255.255.0", internal: false }],
});

describe("pickAddress", () => {
  const v4 = (address, netmask = "255.255.255.0", internal = false) => ({
    family: "IPv4",
    address,
    netmask,
    internal,
  });
  it("never picks a public, loopback or IPv6 address", () => {
    assert.equal(
      pickAddress({
        lo0: [v4("127.0.0.1", "255.0.0.0", true)],
        en0: [v4("81.2.3.4"), { family: "IPv6", address: "fe80::1" }],
      }),
      null,
    );
  });
  it("prefers the network an allowed computer is on, then Wi-Fi or a cable", () => {
    const nets = {
      bridge100: [v4("192.168.64.1")],
      en0: [v4("192.168.1.31")],
      en5: [v4("10.0.5.2")],
    };
    assert.equal(pickAddress(nets), "192.168.1.31");
    assert.equal(pickAddress(nets, ["10.0.5.9"]), "10.0.5.2");
    assert.equal(pickAddress(nets, ["172.16.0.1"]), "192.168.1.31");
  });
});

describe("networkListener", () => {
  let listener = null;
  const listen = net.Server.prototype.listen;
  afterEach(async () => {
    net.Server.prototype.listen = listen;
    if (listener) await listener.stop();
    listener = null;
  });

  // The picker only takes private addresses: a stand-in one is swapped for
  // 127.0.0.1 where the certificate and the socket need a real one.
  async function start(computers, { handle, port, now } = {}) {
    const p = port || (await freePort());
    net.Server.prototype.listen = function (pt, host, ...rest) {
      return listen.call(
        this,
        pt,
        host === "192.168.9.9" ? HERE : host,
        ...rest,
      );
    };
    listener = createNetworkListener({
      computers,
      certFor: () => certFor(HERE),
      interfaces: () => wifi("192.168.9.9"),
      port: p,
      now,
      handle:
        handle ||
        (async (_req, res, body) => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ got: body }));
        }),
    });
    await listener.start();
    return p;
  }
  const closed = (port) => assert.rejects(request(port, { key: "right" }));

  it("answers the right key from a listed address", async () => {
    const computers = fakeList();
    const port = await start(computers);
    const r = await request(port, { key: "right", body: { a: 1 } });
    assert.equal(r.status, 200);
    assert.deepEqual(JSON.parse(r.text), { got: { a: 1 } });
    assert.deepEqual(computers.state.used, [["1", "192.168.9.9"]]);
  });

  it("closes an unlisted address before anything is exchanged", async () => {
    const port = await start(fakeList({ address: "192.168.9.50" }));
    const got = await new Promise((resolve) => {
      const s = net.connect(port, HERE);
      let bytes = 0;
      s.on("data", (d) => (bytes += d.length));
      s.on("error", () => {});
      s.on("close", () => resolve(bytes));
    });
    assert.equal(got, 0);
    await closed(port);
    assert.equal(listener.status().listening, true); // still up for others
  });

  it("refuses a missing or wrong key", async () => {
    const computers = fakeList();
    const port = await start(computers);
    for (const opts of [
      {},
      { key: "wrong" },
      { headers: { Authorization: "right" } },
      { headers: { Authorization: "Basic right" } },
    ]) {
      assert.equal((await request(port, opts)).status, 401);
    }
    assert.deepEqual(computers.state.used, []);
  });

  it("has one address and one method, and takes one small request", async () => {
    const port = await start(fakeList());
    const status = async (o) =>
      (await request(port, { key: "right", ...o })).status;
    assert.equal(await status({ url: "/health" }), 404);
    assert.equal(await status({ url: "/mcp/x" }), 404);
    assert.equal(await status({ url: "/mcp?a=1" }), 404);
    assert.equal(await status({ method: "GET", body: "" }), 405);
    assert.equal(await status({ method: "DELETE" }), 405);
    assert.equal(await status({ body: "not json" }), 400);
    assert.equal(await status({ body: "[]" }), 400);
    assert.equal(await status({ body: JSON.stringify([{}, {}]) }), 400);
    const big = JSON.stringify({ a: "x".repeat(70 * 1024) });
    assert.equal(await status({ body: big }), 413);
  });

  it("stops at 60 requests a minute, wrong keys included", async () => {
    let t = 1000;
    const port = await start(fakeList(), { now: () => t });
    for (let i = 0; i < 60; i += 1) await request(port, { key: "wrong" });
    assert.equal((await request(port, { key: "right" })).status, 429);
    t += 61 * 1000;
    assert.equal((await request(port, { key: "right" })).status, 200);
  });

  it("listens only while it's on, with someone on the list", async () => {
    const computers = fakeList({ on: false });
    const port = await start(computers);
    assert.equal(listener.status().listening, false);
    await closed(port);
    computers.state.list = [];
    computers.state.on = true;
    await listener.sync();
    assert.equal(listener.status().listening, false);
    await closed(port);
  });

  it("turning it off, or removing a computer, ends what's open", async () => {
    const computers = fakeList();
    let reached;
    const waiting = new Promise((r) => (reached = r));
    const port = await start(computers, { handle: async () => reached() });
    const open = assert.rejects(request(port, { key: "right" }));
    await waiting;
    listener.drop(HERE);
    await open;
    computers.state.on = false;
    await listener.sync();
    await closed(port);
  });

  it("one computer can hold only 8 connections open", async () => {
    const port = await start(fakeList());
    const open = [];
    const connect = () =>
      new Promise((resolve) => {
        const s = net.connect(port, HERE, () => setTimeout(resolve, 50, s));
        s.on("error", () => {});
        s.on("close", () => (s.gone = true));
        s.resume();
      });
    for (let i = 0; i < 9; i += 1) open.push(await connect());
    assert.equal(open.filter((s) => s.gone).length, 1);
    assert.equal(open[8].gone, true);
    open[0].destroy();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal((await request(port, { key: "right" })).status, 200);
    open.forEach((s) => s.destroy());
  });

  it("says when its port is taken, and tries again", async () => {
    const port = await freePort();
    const other = net.createServer();
    await new Promise((r) => other.listen(port, HERE, r));
    const computers = fakeList();
    await start(computers, { port });
    assert.equal(listener.status().problem, "port");
    assert.equal(listener.status().listening, false);
    await new Promise((r) => other.close(r));
    await listener.sync();
    assert.equal(listener.status().problem, null);
    assert.equal((await request(port, { key: "right" })).status, 200);
  });

  it("says when our address isn't the one a computer last used", async () => {
    const computers = fakeList();
    await start(computers);
    assert.equal(listener.status().moved, false);
    computers.state.list[0].lastUsedOn = "192.168.9.8";
    assert.equal(listener.status().moved, true);
    computers.state.list[0].lastUsedOn = "192.168.9.9";
    assert.equal(listener.status().moved, false);
  });

  it("says when this computer isn't on a network", async () => {
    listener = createNetworkListener({
      computers: fakeList(),
      certFor,
      interfaces: () => ({}),
      handle: async () => {},
    });
    await listener.start();
    assert.equal(listener.status().problem, "network");
    assert.equal(listener.status().address, null);
  });
});

describe("the certificate other computers see", () => {
  it("is separate from the main one, kept per address", () => {
    const main = getOrCreateCert(certsDir);
    const a = getOrCreateNetworkCert(certsDir, "192.168.1.31");
    const b = getOrCreateNetworkCert(certsDir, "192.168.1.47");
    assert.notEqual(a.cert, main.cert);
    assert.notEqual(a.key, main.key);
    assert.notEqual(a.cert, b.cert);
    assert.equal(getOrCreateNetworkCert(certsDir, "192.168.1.31").cert, a.cert);
    assert.equal(getOrCreateCert(certsDir).cert, main.cert);
    const { X509Certificate } = require("crypto");
    const x = new X509Certificate(a.cert);
    assert.ok(x.checkIP("192.168.1.31"));
    assert.ok(!x.checkIP("127.0.0.1"));
  });
});

describe("mcpDashServerController with other computers", () => {
  const os = require("os");
  const controller = require("../controller/mcpDashServerController");
  const calls = [];
  const realInterfaces = os.networkInterfaces;

  before(() => {
    const tool = (name, more = {}) =>
      controller.registerTool({
        name,
        description: name,
        inputSchema: { type: "object", properties: {} },
        handler: async () => {
          calls.push(name);
          return { content: [{ type: "text", text: `did ${name}` }] };
        },
        ...more,
      });
    NETWORK_TOOLS.forEach((n) => tool(n));
    ["give_task", "confirm_task", "delete_dashboard", "list_bots"].forEach(
      (n) => tool(n),
    );
    controller.registerPrompt({
      name: "p",
      description: "p",
      handler: async () => ({ messages: [] }),
    });
    controller.registerResource({
      name: "r",
      uri: "dash://r",
      handler: async () => ({ contents: [] }),
    });
  });
  after(async () => {
    os.networkInterfaces = realInterfaces;
    await controller.stopServer(null);
  });

  it("offers exactly the four tools, and no others can be called", async () => {
    // Its answers, asked the way a request from another computer is.
    const http = require("http");
    const answer = controller._answerOtherComputer;
    const s = http.createServer(async (req, res) => {
      let text = "";
      for await (const c of req) text += c;
      await answer(req, res, JSON.parse(text));
    });
    await new Promise((r) => s.listen(0, HERE, r));
    // As a plain web request: no Accept for a stream.
    const ask = async (method, params = {}) => {
      const r = await fetch(`http://${HERE}:${s.address().port}/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "*/*" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      assert.match(r.headers.get("content-type"), /^application\/json/);
      return r.json();
    };
    try {
      const list = await ask("tools/list");
      assert.deepEqual(
        list.result.tools.map((t) => t.name).sort(),
        [...NETWORK_TOOLS].sort(),
      );
      const ok = await ask("tools/call", { name: "list_teams", arguments: {} });
      assert.equal(ok.result.content[0].text, "did list_teams");
      for (const name of ["give_task", "confirm_task", "delete_dashboard"]) {
        const r = await ask("tools/call", { name, arguments: {} });
        assert.ok(r.error || r.result.isError, name);
      }
      assert.deepEqual(calls, ["list_teams"]);
      assert.ok((await ask("prompts/list")).error);
      assert.ok((await ask("resources/list")).error);

      // Turned off under Tools: off here too.
      controller.setToolOn(null, "ask_team_lead", false);
      const less = await ask("tools/list");
      assert.ok(!less.result.tools.some((t) => t.name === "ask_team_lead"));
      controller.setToolOn(null, "ask_team_lead", true);
    } finally {
      s.closeAllConnections();
      await new Promise((r) => s.close(r));
    }
  });

  it("runs with the main server; neither's key opens the other", async (t) => {
    const ours = Object.values(realInterfaces())
      .flat()
      .find((i) => pickAddress({ en0: [i] }));
    if (!ours) return t.skip("this computer has no private network address");
    os.networkInterfaces = () => ({ en0: [ours] });

    const on = await controller.setOtherComputersOn(true);
    assert.equal(on.on, true);
    assert.equal(on.running, false);
    assert.equal(on.listening, false);
    // This computer's own network address: the one connection we can make.
    const added = await controller.addOtherComputer({
      name: "Us",
      address: ours.address,
    });
    assert.equal(added.ok, true);
    assert.equal(added.state.listening, false);

    const port = await freePort();
    const started = await controller.startServer(null, { port });
    assert.equal(started.success, true);
    const state = controller.getOtherComputers();
    if (state.problem === "port") return t.skip("port 3143 is in use here");
    assert.equal(state.listening, true);
    assert.equal(state.url, `https://${ours.address}:3143/mcp`);
    const { id } = state.computers[0];
    const { token: key } = controller.getOtherComputerKey(id);
    assert.ok(!JSON.stringify(state).includes(key));

    const call = (where, secret, ca) =>
      new Promise((resolve, reject) => {
        const req = https.request(
          {
            ...where,
            method: "POST",
            path: "/mcp",
            ca,
            agent: false,
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json, text/event-stream",
              Authorization: `Bearer ${secret}`,
            },
          },
          (res) => {
            res.resume();
            res.on("end", () => resolve(res.statusCode));
          },
        );
        req.on("error", reject);
        req.end('{"jsonrpc":"2.0","id":1,"method":"tools/list"}');
      });
    const mainCert = fs.readFileSync(
      path.join(userData, "certs", "cert.pem"),
      "utf8",
    );
    const network = {
      host: ours.address,
      port: 3143,
      localAddress: ours.address,
    };
    const main = { host: HERE, port };
    const token = controller.getOrCreateToken(null);
    // The certificate Settings copies is enough to check who answers.
    assert.equal(await call(network, key, state.certificate), 200);
    assert.equal(await call(network, token, state.certificate), 401);
    assert.equal(await call(main, token, mainCert), 200);
    assert.equal(await call(main, key, mainCert), 401);

    await controller.newOtherComputerKey(id);
    assert.equal(await call(network, key, state.certificate), 401);
    const { token: fresh } = controller.getOtherComputerKey(id);
    assert.equal(await call(network, fresh, state.certificate), 200);

    const gone = await controller.removeOtherComputer(id);
    assert.equal(gone.listening, false);
    await assert.rejects(call(network, fresh, state.certificate));
    assert.equal(await call(main, token, mainCert), 200);

    // Dash closed, then opened again while it's still stopping: it waits,
    // then runs, as it was still saved as on.
    const stop = controller.stopServer(null);
    const again = await controller.autoStart(null);
    assert.equal((await stop).success, true);
    assert.equal(again.success, true);
    assert.equal(again.port, port);
    assert.equal(controller.getStatus(null).running, true);

    // Turned off by the user: opening Dash again leaves it off.
    await controller.stopServer({});
    assert.equal((await controller.autoStart(null)).success, false);
    assert.equal(controller.getStatus(null).running, false);

    // Nothing of it in the settings the app window reads.
    const files = fs.readdirSync(userData, { recursive: true });
    const settings = files.filter((f) => String(f).endsWith("settings.json"));
    assert.equal(settings.length, 1);
    const saved = fs.readFileSync(
      path.join(userData, String(settings[0])),
      "utf8",
    );
    assert.ok(!saved.includes(fresh) && !saved.includes(ours.address));
    return undefined;
  });
});
