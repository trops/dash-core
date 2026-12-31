/**
 * ollamaAdapter.js — Ollama's own chat call, POST /api/chat (DASH-360).
 *
 * Not its OpenAI-style one, because the context length can only be set here:
 * left alone, Ollama may give a bot 4k and quietly drop the start of its
 * instructions.
 *
 * The conversation is kept in OpenAI's form, like openAICompatibleAdapter's,
 * and put in Ollama's when it's sent. So pictures are kept out of the stored
 * session as they are there.
 */
"use strict";

const { randomUUID } = require("node:crypto");
const { longFetch } = require("../../../llm/ownServerFetch");
const { hidingKey, withoutKey } = require("./hideKey");
const openAI = require("./openAICompatibleAdapter");

const parsed = (args) => {
  if (args && typeof args === "object") return args;
  try {
    return JSON.parse(args || "{}");
  } catch (_e) {
    return {};
  }
};

/** Our messages in Ollama's form: words, pictures beside them. */
function toOllama(messages) {
  const toolOf = new Map();
  return messages.map((m) => {
    const parts = Array.isArray(m.content) ? m.content : [];
    const out = {
      role: m.role,
      content: parts.length
        ? parts
            .filter((p) => p.type === "text")
            .map((p) => p.text)
            .join("\n")
        : m.content || "",
    };
    const images = parts
      .filter((p) => p.type === "image_url")
      .map((p) => String(p.image_url.url).replace(/^data:[^,]*,/, ""));
    if (images.length) out.images = images;
    if (m.tool_calls) {
      out.tool_calls = m.tool_calls.map((tc) => {
        toolOf.set(tc.id, tc.function.name);
        return {
          id: tc.id,
          function: {
            name: tc.function.name,
            arguments: parsed(tc.function.arguments),
          },
        };
      });
    }
    if (m.role === "tool") {
      out.tool_call_id = m.tool_call_id;
      const name = toolOf.get(m.tool_call_id);
      if (name) out.tool_name = name;
    }
    return out;
  });
}

/** Each line of an answer, parsed. */
async function* linesOf(body) {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of body) {
    rest += decoder.decode(chunk, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop();
    for (const line of lines) if (line.trim()) yield JSON.parse(line);
  }
  if (rest.trim()) yield JSON.parse(rest);
}

async function refusal(res, apiKey) {
  const said = await res.text().catch(() => "");
  let message = said.slice(0, 500);
  try {
    message = JSON.parse(said).error || message;
  } catch (_e) {
    // As it was said.
  }
  if (message && typeof message === "object") message = message.message;
  const err = new Error(
    withoutKey(message || `Ollama answered ${res.status}`, apiKey),
  );
  err.status = res.status;
  err.headers = res.headers;
  return err;
}

const ollamaAdapter = {
  id: "ollama",
  formatPrompt: openAI.formatPrompt,
  toProviderTools: openAI.toProviderTools,
  formatToolResults: openAI.formatToolResults,

  runTurn({
    credentials,
    baseURL,
    model,
    system,
    messages,
    tools,
    signal,
    onText,
    ownServer,
  }) {
    const apiKey = credentials && credentials.apiKey;
    return hidingKey(apiKey, async () => {
      const contextLength = ownServer && ownServer.contextLength;
      const res = await longFetch(`${baseURL}/api/chat`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          model,
          messages: [
            ...(system ? [{ role: "system", content: system }] : []),
            ...toOllama(messages),
          ],
          stream: true,
          // Left out, a model that can think does. Never `true`: Ollama
          // refuses that for a model that can't.
          ...(ownServer && ownServer.thinks === false ? { think: false } : {}),
          ...(tools && tools.length ? { tools } : {}),
          ...(contextLength ? { options: { num_ctx: contextLength } } : {}),
        }),
        signal,
      });
      if (!res.ok) throw await refusal(res, apiKey);

      let content = "";
      const calls = [];
      let end = null;
      for await (const line of linesOf(res.body)) {
        if (line.error) throw new Error(String(line.error));
        const said = line.message || {};
        if (said.content) {
          content += said.content;
          if (typeof onText === "function") onText(said.content);
        }
        for (const tc of said.tool_calls || []) {
          calls.push({
            id: tc.id || `call_${randomUUID()}`,
            name: tc.function.name,
            input: parsed(tc.function.arguments),
          });
        }
        if (line.done) end = line;
      }
      if (!end) throw new Error("Ollama's stream ended early.");

      return {
        assistantMessage: {
          role: "assistant",
          content,
          ...(calls.length
            ? {
                tool_calls: calls.map((c) => ({
                  id: c.id,
                  type: "function",
                  function: {
                    name: c.name,
                    arguments: JSON.stringify(c.input),
                  },
                })),
              }
            : {}),
        },
        toolCalls: calls,
        // Ollama says "stop" after a tool call too.
        stopReason: calls.length
          ? "tool_use"
          : end.done_reason === "stop"
            ? "end_turn"
            : end.done_reason || "end_turn",
        usage: {
          inputTokens: end.prompt_eval_count || 0,
          outputTokens: end.eval_count || 0,
          cacheReadTokens: 0,
        },
      };
    });
  },
};

module.exports = ollamaAdapter;
