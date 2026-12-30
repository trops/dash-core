/**
 * openAICompatibleAdapter.js
 *
 * One adapter for every OpenAI-compatible provider — OpenAI itself and xAI
 * (Grok), which exposes an OpenAI-compatible API at a different base URL. The
 * `baseURL` comes from the provider registry (electron/llm/providerTypes), so
 * adding another OpenAI-compatible vendor is a file there, not new code.
 *
 * Implements the same adapter contract as anthropicAdapter (see that file).
 *
 * OpenAI and xAI answer in one piece, given to `onText` once (DASH-361 streams
 * them). A server of the user's own (`ownServer`, DASH-360) streams: it can
 * take minutes, and may have no key.
 */
"use strict";

const { randomUUID } = require("node:crypto");
const { longFetch, OwnServerError } = require("../../../llm/ownServerFetch");
const { hidingKey } = require("./hideKey");

/**
 * MCP tool { name, description, inputSchema } -> OpenAI function-tool shape.
 */
function mcpToolToOpenAI(tool) {
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description || "",
      parameters: tool.inputSchema || { type: "object", properties: {} },
    },
  };
}

// OpenAI finish_reason -> normalized stopReason the engine understands.
function normalizeStopReason(finishReason) {
  if (finishReason === "tool_calls") return "tool_use";
  if (finishReason === "stop") return "end_turn";
  return finishReason || "end_turn";
}

// The run's own time limit stops a slow answer, not the SDK's.
const OWN_SERVER_MS = 24 * 60 * 60 * 1000;

/** What the SDK is made with. */
function clientOptions({ apiKey, baseURL, ownServer }) {
  if (!ownServer) return { apiKey, baseURL: baseURL || undefined };
  return {
    apiKey: apiKey || "none", // the SDK won't start without one
    ...(apiKey ? {} : { defaultHeaders: { Authorization: null } }),
    baseURL,
    fetch: longFetch,
    timeout: OWN_SERVER_MS,
    maxRetries: 0, // the runner tries again
  };
}

/** A streamed answer put together as the one-piece answer would be. */
async function collect(stream, onText) {
  const message = { role: "assistant", content: "" };
  const calls = [];
  let finish = null;
  let usage = null;
  for await (const chunk of stream) {
    if (chunk.usage) usage = chunk.usage;
    const choice = chunk.choices && chunk.choices[0];
    if (!choice) continue;
    if (choice.finish_reason) finish = choice.finish_reason;
    const delta = choice.delta || {};
    if (delta.content) {
      message.content += delta.content;
      if (typeof onText === "function") onText(delta.content);
    }
    for (const part of delta.tool_calls || []) {
      const at = part.index || 0;
      const call = (calls[at] = calls[at] || {
        id: "",
        type: "function",
        function: { name: "", arguments: "" },
      });
      const fn = part.function || {};
      // Said once; some servers repeat them with every piece.
      if (part.id && !call.id) call.id = part.id;
      if (fn.name && !call.function.name) call.function.name = fn.name;
      if (fn.arguments) call.function.arguments += fn.arguments;
    }
  }
  if (!finish) throw new Error("The server's stream ended early.");
  const made = calls.filter(Boolean);
  made.forEach((c) => (c.id = c.id || `call_${randomUUID()}`));
  if (made.length) message.tool_calls = made;
  return {
    // Some servers say "stop" after a tool call too.
    choices: [{ message, finish_reason: made.length ? "tool_calls" : finish }],
    usage,
  };
}

const openAICompatibleAdapter = {
  id: "openai-compatible",

  /** The user's message: words, with pictures when there are any. */
  formatPrompt(text, images) {
    if (!images || !images.length) return text || "";
    return [
      ...(text ? [{ type: "text", text }] : []),
      ...images.map((img) => ({
        type: "image_url",
        image_url: { url: `data:${img.mimeType};base64,${img.data}` },
      })),
    ];
  },

  toProviderTools(mcpTools) {
    return (mcpTools || []).map(mcpToolToOpenAI);
  },

  async runTurn({
    credentials,
    client,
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
    let c = client;
    if (!c) {
      // Lazy require so the provider registry (which references this adapter by
      // id) never pulls the OpenAI SDK in just to hold metadata.
      const OpenAI = require("openai");
      c = new OpenAI(clientOptions({ apiKey, baseURL, ownServer }));
    }

    // OpenAI carries the system prompt as a leading system message rather than a
    // top-level field.
    const reqMessages = system
      ? [{ role: "system", content: system }, ...messages]
      : messages;

    const params = { model, messages: reqMessages };
    if (tools && tools.length) params.tools = tools;

    if (ownServer) {
      params.stream = true;
      params.stream_options = { include_usage: true };
    }

    const resp = await hidingKey(apiKey, async () => {
      try {
        const answer = await c.chat.completions.create(
          params,
          signal ? { signal } : undefined,
        );
        return ownServer ? await collect(answer, onText) : answer;
      } catch (e) {
        // The SDK's "Connection error." hides which machine to look at.
        throw e && e.cause instanceof OwnServerError ? e.cause : e;
      }
    });

    const choice = (resp.choices && resp.choices[0]) || {};
    const message = choice.message || { role: "assistant", content: "" };

    if (!ownServer && typeof onText === "function" && message.content) {
      onText(message.content);
    }

    const toolCalls = (message.tool_calls || []).map((tc) => {
      let input = {};
      try {
        input = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
      } catch (e) {
        input = { __raw: tc.function.arguments };
      }
      return { id: tc.id, name: tc.function.name, input };
    });

    return {
      assistantMessage: message,
      toolCalls,
      stopReason: normalizeStopReason(choice.finish_reason),
      usage: resp.usage
        ? {
            // prompt_tokens includes cached ones; count them as cache reads.
            inputTokens:
              (resp.usage.prompt_tokens || 0) -
              ((resp.usage.prompt_tokens_details &&
                resp.usage.prompt_tokens_details.cached_tokens) ||
                0),
            outputTokens: resp.usage.completion_tokens,
            cacheReadTokens:
              (resp.usage.prompt_tokens_details &&
                resp.usage.prompt_tokens_details.cached_tokens) ||
              0,
          }
        : null,
    };
  },

  /**
   * OpenAI takes each tool result as its own `role: "tool"` message keyed by
   * tool_call_id. Tool messages can only carry text, so images (CAP-001)
   * follow in one user message, each group labelled with the call it came from.
   * @param {Array<{id: string, name: string, text: string, images?: Array<{data: string, mimeType: string}>, isError: boolean}>} results
   */
  formatToolResults(results) {
    const messages = results.map((r) => {
      const hasImages = Array.isArray(r.images) && r.images.length > 0;
      const text =
        r.text ||
        (hasImages
          ? `Returned ${r.images.length} image(s), attached below.`
          : "");
      return {
        role: "tool",
        tool_call_id: r.id,
        content: r.isError ? `Error: ${text}` : text,
      };
    });
    const parts = [];
    for (const r of results) {
      if (!Array.isArray(r.images) || !r.images.length) continue;
      parts.push({
        type: "text",
        text: `Images returned by ${r.name} (call ${r.id}):`,
      });
      for (const img of r.images) {
        parts.push({
          type: "image_url",
          image_url: { url: `data:${img.mimeType};base64,${img.data}` },
        });
      }
    }
    if (parts.length) messages.push({ role: "user", content: parts });
    return messages;
  },
};

module.exports = openAICompatibleAdapter;
