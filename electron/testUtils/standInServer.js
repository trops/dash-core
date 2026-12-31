/**
 * standInServer.js — a model server on this computer for tests (DASH-360):
 * Ollama, LM Studio or any other, as each documents itself. Runs no model.
 *
 *   const s = await standInServer("ollama", { answers: [{ text: "Hi" }] });
 *   s.url, s.asked  [{ method, path, headers, body }], s.close()
 *
 * answers: what it says to each question, in order: { text?, call?: { name,
 * input }, wait? (a promise first) }. key: the one it needs. models: its own
 * list instead of the usual three.
 */
"use strict";

const http = require("node:http");

const LISTS = {
  ollama: [
    ["qwen3:32b", ["completion", "tools", "thinking"], 40960],
    ["llama3.3:70b", ["completion", "tools"], 8192],
    ["gemma3:27b", ["completion", "vision"], 131072],
    ["nomic-embed-text", ["embedding"], 2048],
  ],
  lmstudio: [
    {
      type: "llm",
      key: "qwen/qwen3-32b",
      display_name: "Qwen3 32B",
      max_context_length: 40960,
      loaded_instances: [{ id: "a", config: { context_length: 16384 } }],
      capabilities: { vision: false, trained_for_tool_use: true },
    },
    {
      type: "llm",
      key: "google/gemma-3-27b",
      display_name: "Gemma 3 27B",
      max_context_length: 131072,
      loaded_instances: [],
      capabilities: { vision: true, trained_for_tool_use: false },
    },
    { type: "embedding", key: "nomic", display_name: "Nomic" },
  ],
  openai: [{ id: "my-model", object: "model", max_model_len: 65536 }],
};

async function standInServer(kind, { answers = [], key, models } = {}) {
  const list = models || LISTS[kind];
  const asked = [];
  const json = (res, status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };

  const ollamaSays = (res, { text = "", call }) => {
    res.writeHead(200, { "content-type": "application/x-ndjson" });
    const tool_calls = call && [
      { function: { name: call.name, arguments: call.input } },
    ];
    const message = { role: "assistant", content: text };
    res.write(
      `${JSON.stringify({ message: { ...message, ...(call && { tool_calls }) } })}\n`,
    );
    res.end(
      `${JSON.stringify({ message: { content: "" }, done: true, done_reason: "stop", prompt_eval_count: 10, eval_count: 5 })}\n`,
    );
  };

  const openAISays = (res, { text = "", call }, streams) => {
    const made = call && {
      index: 0,
      id: "call_9",
      type: "function",
      function: { name: call.name, arguments: JSON.stringify(call.input) },
    };
    const usage = { prompt_tokens: 10, completion_tokens: 5 };
    if (!streams) {
      const message = { content: text, ...(call && { tool_calls: [made] }) };
      return json(res, 200, {
        choices: [{ message, finish_reason: "stop" }],
        usage,
      });
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);
    const piece = (delta) => send({ choices: [{ index: 0, delta }] });
    for (const word of text.split(/(?= )/)) if (word) piece({ content: word });
    if (call) {
      const args = made.function.arguments;
      const at = Math.floor(args.length / 2);
      piece({
        tool_calls: [
          {
            ...made,
            function: { name: call.name, arguments: args.slice(0, at) },
          },
        ],
      });
      piece({
        tool_calls: [{ index: 0, function: { arguments: args.slice(at) } }],
      });
    }
    // "stop" even after a tool call, as some servers say.
    send({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
    send({ choices: [], usage });
    return res.end("data: [DONE]\n\n");
  };

  async function answer(req, res, body) {
    if (key && req.headers.authorization !== `Bearer ${key}`) {
      return json(res, 401, { error: "unauthorized" });
    }
    const path = req.url;
    if (kind === "ollama") {
      if (path === "/api/tags") {
        return json(res, 200, { models: list.map(([name]) => ({ name })) });
      }
      if (path === "/api/show") {
        const [, capabilities, length] = list.find(([n]) => n === body.model);
        return json(res, 200, {
          capabilities,
          model_info: {
            "general.architecture": "x",
            "x.context_length": length,
          },
        });
      }
    }
    if (kind === "lmstudio" && path === "/api/v1/models") {
      return json(res, 200, { models: list });
    }
    if (kind === "openai" && path === "/v1/models") {
      return json(res, 200, { object: "list", data: list });
    }
    const chats = kind === "ollama" ? "/api/chat" : "/v1/chat/completions";
    if (path === chats) {
      const next = answers.shift();
      if (!next) return json(res, 400, { error: "nothing left to say" });
      if (next.wait) await next.wait;
      if (next.status) return json(res, next.status, { error: next.text });
      return kind === "ollama"
        ? ollamaSays(res, next)
        : openAISays(res, next, body.stream);
    }
    // LM Studio answers an address it doesn't know with a 200.
    return json(res, kind === "lmstudio" ? 200 : 404, {
      error: "Unexpected endpoint",
    });
  }

  const server = http.createServer((req, res) => {
    let said = "";
    req.on("data", (d) => (said += d));
    req.on("end", () => {
      const body = said ? JSON.parse(said) : null;
      const { method, url: path, headers } = req;
      asked.push({ method, path, headers, body });
      answer(req, res, body);
    });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    asked,
    chats: () => asked.filter((a) => /chat/.test(a.path)),
    close: () => {
      server.closeAllConnections();
      return new Promise((ok) => server.close(ok));
    },
  };
}

module.exports = { standInServer };
