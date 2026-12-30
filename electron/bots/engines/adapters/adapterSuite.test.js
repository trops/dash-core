/**
 * adapterSuite.test.js — the one suite every adapter passes (DASH-355,
 * bot-factory US-006 AC8/AC9).
 *
 * Each adapter runs in the real tool-loop engine, with its real SDK, against
 * a mock server on this computer that speaks its protocol. No model is
 * called. A new adapter adds its server to SERVERS; without one, the suite
 * fails.
 */
"use strict";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const util = require("node:util");
const engine = require("../toolLoopEngine");
const { PROVIDERS } = require("../../../llm/providerTypes");

const KEY = "sk-test-never-show-me-1234567890";
const PICTURE = "iVBORw0KGgoAAAANSUhEUg==";
const TOOL = {
  name: "get_weather",
  description: "The weather in a city",
  inputSchema: { type: "object", properties: { city: { type: "string" } } },
};

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

/**
 * How each protocol says the same things:
 *   path               where a turn is sent (under the mock's address)
 *   base(url)          the adapter's baseURL for a mock at `url`
 *   keyIn(headers)     the key as the server got it
 *   answer(res, turn)  a turn: { text?, call?: { id, name, input } }. Its
 *                      usage is always 7 new, 3 cached, 5 out; a protocol
 *                      that doesn't count cached ones says 10 (`uncached`)
 *   refuse(res, msg)   a 401 with this message
 */
const SERVERS = {
  anthropic: {
    path: "/v1/messages",
    base: (url) => url,
    keyIn: (h) => h["x-api-key"],
    answer(res, { text, call }) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      const send = (type, data) =>
        res.write(
          `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`,
        );
      send("message_start", {
        message: {
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "mock",
          content: [],
          stop_reason: null,
          usage: {
            input_tokens: 7,
            cache_read_input_tokens: 3,
            output_tokens: 1,
          },
        },
      });
      let index = 0;
      const block = (start, delta) => {
        send("content_block_start", { index, content_block: start });
        send("content_block_delta", { index, delta });
        send("content_block_stop", { index });
        index++;
      };
      if (text) {
        block({ type: "text", text: "" }, { type: "text_delta", text });
      }
      if (call) {
        block(
          { type: "tool_use", id: call.id, name: call.name, input: {} },
          {
            type: "input_json_delta",
            partial_json: JSON.stringify(call.input),
          },
        );
      }
      send("message_delta", {
        delta: { stop_reason: call ? "tool_use" : "end_turn" },
        usage: { output_tokens: 5 },
      });
      send("message_stop", {});
      res.end();
    },
    refuse: (res, message) =>
      json(res, 401, {
        type: "error",
        error: { type: "authentication_error", message },
      }),
  },

  "openai-compatible": {
    path: "/v1/chat/completions",
    base: (url) => `${url}/v1`,
    keyIn: (h) => String(h.authorization || "").replace(/^Bearer /, ""),
    answer: (res, { text, call }) =>
      json(res, 200, {
        id: "c1",
        object: "chat.completion",
        choices: [
          {
            index: 0,
            finish_reason: call ? "tool_calls" : "stop",
            message: {
              role: "assistant",
              content: text || null,
              ...(call
                ? {
                    tool_calls: [
                      {
                        id: call.id,
                        type: "function",
                        function: {
                          name: call.name,
                          arguments: JSON.stringify(call.input),
                        },
                      },
                    ],
                  }
                : {}),
            },
          },
        ],
        usage: {
          prompt_tokens: 10,
          completion_tokens: 5,
          prompt_tokens_details: { cached_tokens: 3 },
        },
      }),
    refuse: (res, message) =>
      json(res, 401, { error: { message, type: "invalid_request_error" } }),
  },

  ollama: {
    path: "/api/chat",
    base: (url) => url,
    keyIn: (h) => String(h.authorization || "").replace(/^Bearer /, ""),
    uncached: true,
    answer(res, { text, call }) {
      res.writeHead(200, { "content-type": "application/x-ndjson" });
      const send = (line) => res.write(`${JSON.stringify(line)}\n`);
      const said = (more) => ({
        message: { role: "assistant", content: "", ...more },
        done: false,
      });
      for (const word of (text || "").split(/(?= )/)) {
        if (word) send(said({ content: word }));
      }
      if (call) {
        const { id, name, input } = call;
        send(
          said({ tool_calls: [{ id, function: { name, arguments: input } }] }),
        );
      }
      send({
        ...said({}),
        done: true,
        done_reason: "stop",
        prompt_eval_count: 10,
        eval_count: 5,
      });
      res.end();
    },
    refuse: (res, message) => json(res, 401, { error: message }),
  },
};

const kindsOn = (adapterId) =>
  Object.values(PROVIDERS).filter((k) => k.adapter === adapterId);

describe("every adapter is in the suite", () => {
  it("has a mock server", () => {
    assert.deepEqual(
      Object.keys(engine.ADAPTERS).sort(),
      Object.keys(SERVERS).sort(),
    );
  });

  it("every kind's adapter is one the engine has", () => {
    for (const kind of Object.values(PROVIDERS)) {
      if (kind.engine !== "tool-loop") continue;
      assert.ok(engine.ADAPTERS[kind.adapter], `${kind.id}: ${kind.adapter}`);
    }
  });
});

for (const [adapterId, speaks] of Object.entries(SERVERS)) {
  describe(`the ${adapterId} adapter`, () => {
    let server;
    let url;
    let requests;
    // What the server does with each request, in order.
    let turns;

    before(async () => {
      server = http.createServer((req, res) => {
        let body = "";
        req.on("data", (d) => (body += d));
        req.on("end", () => {
          requests.push({
            url: req.url,
            headers: req.headers,
            body: body ? JSON.parse(body) : null,
          });
          const turn = turns.shift();
          if (!turn) return json(res, 400, { error: { message: "no turn" } });
          return turn(res);
        });
      });
      await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
      url = `http://127.0.0.1:${server.address().port}`;
    });
    after(() => {
      server.closeAllConnections();
      server.close();
    });

    async function run(script, ctx = {}, onEvent = () => {}) {
      requests = [];
      turns = script.slice();
      const events = [];
      for await (const ev of engine.run({
        adapterId,
        credentials: { apiKey: KEY },
        baseURL: speaks.base(url),
        model: "mock",
        systemPrompt: "You are a test.",
        prompt: "How is Athens?",
        tools: [TOOL],
        requestPermission: async () => ({ allow: true }),
        executeTool: async () => ({ text: "Sunny" }),
        ...ctx,
      })) {
        events.push(ev);
        onEvent(ev);
      }
      return events;
    }
    const answer = (turn) => (res) => speaks.answer(res, turn);
    const lastOf = (events, type) =>
      events.filter((e) => e.type === type).pop();
    const asksWeather = {
      call: { id: "call_1", name: "get_weather", input: { city: "Athens" } },
    };

    it("a chat turn: sends the words, gives back the answer and its usage", async () => {
      const events = await run([answer({ text: "Hello there" })]);
      assert.equal(requests.length, 1);
      assert.equal(requests[0].url.split("?")[0], speaks.path);
      assert.equal(speaks.keyIn(requests[0].headers), KEY);
      const sent = JSON.stringify(requests[0].body);
      for (const part of ["You are a test.", "How is Athens?", "get_weather"]) {
        assert.ok(sent.includes(part), `the request has "${part}"`);
      }
      const text = events.filter((e) => e.type === "text").map((e) => e.text);
      assert.equal(text.join(""), "Hello there");
      const done = lastOf(events, "done");
      assert.equal(done.stopReason, "end_turn");
      assert.equal(done.usage.inputTokens, speaks.uncached ? 10 : 7);
      assert.equal(done.usage.cacheReadTokens, speaks.uncached ? 0 : 3);
      assert.equal(done.usage.outputTokens, 5);
    });

    it("a tool call: runs it, sends its result back, adds up the usage", async () => {
      const ran = [];
      const events = await run(
        [answer(asksWeather), answer({ text: "It is sunny" })],
        {
          executeTool: async (name, input) => {
            ran.push([name, input]);
            return { text: "Sunny, 31 degrees" };
          },
        },
      );
      assert.deepEqual(ran, [["get_weather", { city: "Athens" }]]);
      assert.equal(requests.length, 2);
      const second = JSON.stringify(requests[1].body);
      assert.ok(second.includes("Sunny, 31 degrees"));
      assert.ok(second.includes("call_1"));
      const done = lastOf(events, "done");
      assert.equal(done.usage.inputTokens, speaks.uncached ? 20 : 14);
      assert.equal(done.usage.outputTokens, 10);
    });

    it("a refused tool doesn't run, and the model is told why", async () => {
      let ran = false;
      await run([answer(asksWeather), answer({ text: "All right" })], {
        requestPermission: async () => ({ allow: false, reason: "Not today" }),
        executeTool: async () => {
          ran = true;
          return { text: "" };
        },
      });
      assert.equal(ran, false);
      assert.ok(JSON.stringify(requests[1].body).includes("Not today"));
    });

    it("stopping ends a turn the server hasn't answered", async () => {
      const stop = new AbortController();
      const events = await run([() => stop.abort()], { signal: stop.signal });
      assert.equal(requests.length, 1);
      assert.ok(!events.some((e) => e.type === "text"));
      assert.ok(["error", "done"].includes(events[events.length - 1].type));
    });

    // Ollama has no kind of its own: "Your own model" uses it.
    if (
      adapterId === "ollama" ||
      kindsOn(adapterId).some((k) => k.can.images)
    ) {
      it("pictures: the user's, and one a tool returns", async () => {
        await run([answer(asksWeather), answer({ text: "A map" })], {
          images: [{ mimeType: "image/png", data: PICTURE }],
          executeTool: async () => ({
            text: "",
            images: [{ mimeType: "image/png", data: `${PICTURE}TOOL` }],
          }),
        });
        assert.ok(JSON.stringify(requests[0].body).includes(PICTURE));
        assert.ok(JSON.stringify(requests[1].body).includes(`${PICTURE}TOOL`));
      });
    }

    it("the key is in no event, error or log line, even if the server repeats it", async () => {
      const logged = [];
      const real = {};
      for (const m of ["log", "info", "warn", "error", "debug"]) {
        real[m] = console[m];
        console[m] = (...a) => logged.push(util.format(...a));
      }
      let events;
      let thrown;
      try {
        const refuse = (res) =>
          speaks.refuse(res, `Incorrect API key provided: ${KEY}.`);
        events = await run([refuse]);
        // And straight from the adapter, for whoever else catches it.
        turns = [refuse];
        thrown = await engine.ADAPTERS[adapterId]
          .runTurn({
            credentials: { apiKey: KEY },
            baseURL: speaks.base(url),
            model: "mock",
            messages: [{ role: "user", content: "hi" }],
          })
          .then(
            () => null,
            (e) => e,
          );
      } finally {
        Object.assign(console, real);
      }
      const error = lastOf(events, "error");
      assert.equal(error.status, 401);
      assert.match(error.message, /Incorrect API key provided/);
      assert.ok(thrown, "the adapter throws");
      const seen = [
        JSON.stringify(events),
        util.inspect(thrown, { depth: 10, showHidden: true }),
        JSON.stringify(thrown),
        ...logged,
      ].join("\n");
      assert.ok(!seen.includes(KEY), "the key shows");
    });
  });
}
