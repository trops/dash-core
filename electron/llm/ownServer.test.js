/** A model server of the user's own: found, listed, asked (DASH-360). */
"use strict";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { findServer, isServerUp, runAddress } = require("./ownServer");
const { standInServer } = require("../testUtils/standInServer");

const KEY = "sk-home-SECRET-1";
let open = [];
const start = async (...args) => {
  const s = await standInServer(...args);
  open.push(s);
  return s;
};
afterEach(async () => {
  await Promise.all(open.map((s) => s.close()));
  open = [];
});
const brief = (models) =>
  models.map((m) => [m.value, m.can.tools, m.can.images, m.contextLength]);

describe("what's at an address", () => {
  it("Ollama: its chat models, what each can do, at most 32k context", async () => {
    const s = await start("ollama");
    const res = await findServer({ baseURL: s.url });
    assert.equal(res.server, "ollama");
    assert.deepEqual(brief(res.models), [
      ["qwen3:32b", true, false, 32768],
      ["llama3.3:70b", true, false, 8192],
      ["gemma3:27b", false, true, 32768],
    ]);
    assert.deepEqual(
      res.models.map((m) => m.can.thinks),
      [true, false, false],
    );
    assert.equal(s.chats().length, 0, "no model is asked anything");
  });

  it("LM Studio: the context a model is loaded with, else its most", async () => {
    const s = await start("lmstudio");
    const res = await findServer({ baseURL: s.url });
    assert.equal(res.server, "lmstudio");
    assert.deepEqual(brief(res.models), [
      ["qwen/qwen3-32b", true, false, 16384],
      ["google/gemma-3-27b", false, true, 131072],
    ]);
    assert.equal(res.models[0].label, "Qwen3 32B");
  });

  it("any other: one small question says whether a model uses tools", async () => {
    const cases = [
      [{ call: { name: "ping", input: {} } }, true],
      [{ text: "pong" }, false],
      [{ status: 400, text: "no tools here" }, false],
      [{ status: 500, text: "loading" }, true], // can't tell
    ];
    for (const [answer, tools] of cases) {
      const s = await start("openai", { answers: [answer] });
      const res = await findServer({ baseURL: `${s.url}/v1` });
      assert.equal(res.server, "openai");
      assert.deepEqual(brief(res.models), [["my-model", tools, false, 65536]]);
      assert.equal(s.chats().length, 1);
    }
    const many = [1, 2, 3, 4].map((n) => ({ id: `m${n}` }));
    const s = await start("openai", { models: many });
    const res = await findServer({ baseURL: s.url });
    assert.equal(res.models.length, 4);
    assert.equal(s.chats().length, 0, "too many to load one by one");
  });

  it("the key goes with every question; a wrong or missing one is said", async () => {
    const s = await start("ollama", { key: KEY });
    assert.ok((await findServer({ baseURL: s.url, apiKey: KEY })).ok);
    const none = await findServer({ baseURL: s.url });
    assert.equal(none.code, "key-refused");
    assert.match(none.message, /needs a key/);
    const wrong = await findServer({ baseURL: s.url, apiKey: "nope" });
    assert.match(wrong.message, /didn't accept/);
    assert.ok(!JSON.stringify([none, wrong]).includes(KEY));
  });

  it("nothing there, not a model server, and no models", async () => {
    const s = await start("ollama", { models: [] });
    assert.equal((await findServer({ baseURL: s.url })).code, "no-models");
    await s.close();
    open = [];
    const off = await findServer({ baseURL: s.url });
    assert.equal(off.code, "unreachable");
    assert.match(off.message, /can't reach 127\.0\.0\.1:\d+\. Check/);

    const page = http.createServer((_q, res) => res.end("<html>hi</html>"));
    await new Promise((ok) => page.listen(0, "127.0.0.1", ok));
    const baseURL = `http://127.0.0.1:${page.address().port}`;
    const web = await findServer({ baseURL });
    page.closeAllConnections();
    page.close();
    assert.equal(web.code, "not-a-model-server");
  });

  it("never follows a redirect with the key or a prompt", async () => {
    const real = await start("ollama");
    const seen = [];
    const hop = http.createServer((q, res) => {
      seen.push(q.url);
      res.writeHead(307, { location: `${real.url}${q.url}` });
      res.end();
    });
    await new Promise((ok) => hop.listen(0, "127.0.0.1", ok));
    const baseURL = `http://127.0.0.1:${hop.address().port}`;
    const res = await findServer({ baseURL, apiKey: KEY });
    hop.closeAllConnections();
    hop.close();
    assert.equal(res.ok, false);
    assert.ok(seen.length);
    assert.equal(real.asked.length, 0);
  });

  it("is it up?", async () => {
    const s = await start("lmstudio", { key: KEY });
    const at = { baseURL: s.url, server: "lmstudio" };
    assert.deepEqual(await isServerUp(at, KEY), { ok: true });
    assert.match((await isServerUp(at)).problem, /refused its key/);
    await s.close();
    open = [];
    const off = await isServerUp(at, KEY);
    assert.equal(off.ok, false);
    assert.match(off.problem, /can't be reached at 127/);
  });

  it("a run asks Ollama itself, and the others under /v1", () => {
    const to = (server, baseURL) => runAddress({ server, baseURL });
    assert.equal(to("ollama", "http://h:1/v1"), "http://h:1");
    assert.equal(to("lmstudio", "http://h:1"), "http://h:1/v1");
    assert.equal(to("openai", "https://h/x/v1/"), "https://h/x/v1");
  });
});
