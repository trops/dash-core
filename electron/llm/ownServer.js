/**
 * ownServer.js — what is at the address of a model of the user's own
 * (DASH-360): which server it is, its models, and what each can do.
 *
 *   Ollama     GET /api/tags, then POST /api/show for each model
 *   LM Studio  GET /api/v1/models
 *   any other  GET /v1/models, then one small question with a tool
 *
 * What it answers is read as data and only the fields below are kept.
 * No Electron. Never logs: an answer may repeat the key.
 */
"use strict";

const { cannotReach, longFetch } = require("./ownServerFetch");

const ASK_MS = 10000;
// The question with a tool may have to load the model first.
const TRY_MS = 60000;
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_MODELS = 100;
const AT_ONCE = 4;
// Asking each model a question loads it, so only on a server with a few.
const MAX_TRIED = 3;
// More needs more memory on the user's machine, and can be much slower.
const CONTEXT = 32768;

const SERVER_NAMES = {
  ollama: "Ollama",
  lmstudio: "LM Studio",
  openai: "OpenAI-style server",
};

/** The address without the "/v1" the user may have pasted. */
const rootOf = (baseURL) =>
  String(baseURL).replace(/\/+$/, "").replace(/\/v1$/, "");

/** Where a run sends its questions. */
const runAddress = ({ baseURL, server }) =>
  server === "ollama" ? rootOf(baseURL) : `${rootOf(baseURL)}/v1`;

/**
 * One request. `body` is null when the answer isn't JSON or is too big.
 * Throws only when nothing answers.
 */
async function ask(url, { apiKey, post, ms = ASK_MS } = {}) {
  const res = await longFetch(url, {
    method: post ? "POST" : "GET",
    headers: {
      accept: "application/json",
      ...(post ? { "content-type": "application/json" } : {}),
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    },
    ...(post ? { body: JSON.stringify(post) } : {}),
    signal: AbortSignal.timeout(ms),
  });
  const chunks = [];
  let size = 0;
  if (res.body) {
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > MAX_BYTES) return { status: res.status, body: null };
      chunks.push(chunk);
    }
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return { status: res.status, body };
  } catch (_e) {
    return { status: res.status, body: null };
  }
}

const text = (v) => (typeof v === "string" && v && v.length <= 200 ? v : null);
const count = (v) => (Number.isInteger(v) && v > 0 ? v : null);

/**
 * A model as Dash keeps it. contextLength: what a run gets, if known.
 * thinks: whether it can think first, on a server that says (DASH-369).
 */
const model = (value, { label, tools, images, thinks, contextLength }) => ({
  value,
  label: text(label) || value,
  can: {
    tools: tools !== false,
    images: images === true,
    ...(typeof thinks === "boolean" ? { thinks } : {}),
  },
  contextLength: count(contextLength),
});

const listOf = (body, key) =>
  body && Array.isArray(body[key])
    ? body[key].filter((m) => m && typeof m === "object").slice(0, MAX_MODELS)
    : null;

/** fn over the items, a few at a time, in their order. */
async function eachFew(items, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += AT_ONCE) {
    out.push(...(await Promise.all(items.slice(i, i + AT_ONCE).map(fn))));
  }
  return out;
}

async function ollamaModels(root, tags, apiKey) {
  const names = tags.map((m) => text(m.name)).filter(Boolean);
  const found = await eachFew(names, async (name) => {
    const { body } = await ask(`${root}/api/show`, {
      apiKey,
      post: { model: name },
    }).catch(() => ({ body: null }));
    // An older Ollama doesn't say: left as it may.
    const can = body && Array.isArray(body.capabilities) && body.capabilities;
    if (can && !can.includes("completion")) return null; // embeddings
    const info = (body && body.model_info) || {};
    const most = count(info[`${info["general.architecture"]}.context_length`]);
    return model(name, {
      tools: can ? can.includes("tools") : true,
      images: !!can && can.includes("vision"),
      thinks: can ? can.includes("thinking") : undefined,
      contextLength: most ? Math.min(most, CONTEXT) : CONTEXT,
    });
  });
  return found.filter(Boolean);
}

function lmStudioModels(list) {
  return list
    .filter((m) => m.type === "llm" && text(m.key))
    .map((m) => {
      const can = m.capabilities || {};
      const loaded = Array.isArray(m.loaded_instances)
        ? m.loaded_instances[0]
        : null;
      return model(m.key, {
        label: m.display_name,
        tools: can.trained_for_tool_use,
        images: can.vision,
        contextLength:
          (loaded && loaded.config && loaded.config.context_length) ||
          m.max_context_length,
      });
    });
}

/** Does it call a tool when asked to? Can't tell: true, a run finds out. */
async function callsTools(root, id, apiKey) {
  const { status, body } = await ask(`${root}/v1/chat/completions`, {
    apiKey,
    ms: TRY_MS,
    post: {
      model: id,
      max_tokens: 1000, // a model that thinks first needs room
      messages: [
        { role: "user", content: 'Call the tool "ping". Say nothing else.' },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "ping",
            description: "Checks that tools work.",
            parameters: { type: "object", properties: {} },
          },
        },
      ],
    },
  }).catch(() => ({ status: 0, body: null }));
  // It was asked something it doesn't take.
  if ([400, 422, 501].includes(status)) return false;
  const choice = body && Array.isArray(body.choices) && body.choices[0];
  if (status !== 200 || !choice || !choice.message) return true;
  const { tool_calls: calls } = choice.message;
  if (Array.isArray(calls) && calls.length) return true;
  return choice.finish_reason === "length";
}

async function otherModels(root, list, apiKey) {
  const seen = list.filter((m) => text(m.id));
  const out = [];
  // One after another: each may have to be loaded.
  for (const m of seen) {
    out.push(
      model(m.id, {
        tools:
          seen.length <= MAX_TRIED
            ? await callsTools(root, m.id, apiKey)
            : true,
        images: false,
        contextLength: m.max_model_len, // vLLM
      }),
    );
  }
  return out;
}

const no = (code, message) => ({ ok: false, code, message });

/**
 * Which server is at an address, and its models.
 * @param {{ baseURL: string, apiKey?: string|null }} at  a checked address
 * @returns {Promise<{ ok: true, server: "ollama"|"lmstudio"|"openai",
 *   models: { value: string, label: string,
 *     can: { tools: boolean, images: boolean },
 *     contextLength: number|null }[] } |
 *   { ok: false, code: string, message: string }>}
 */
async function findServer({ baseURL, apiKey = null }) {
  const root = rootOf(baseURL);
  const refused = ({ status }) => status === 401 || status === 403;
  let server;
  let models;
  try {
    const tags = await ask(`${root}/api/tags`, { apiKey });
    const ollama = listOf(tags.body, "models");
    if (ollama && ollama.every((m) => text(m.name))) {
      server = "ollama";
      models = await ollamaModels(root, ollama, apiKey);
    } else {
      const own = await ask(`${root}/api/v1/models`, { apiKey });
      const studio = listOf(own.body, "models");
      if (studio && studio.every((m) => text(m.key))) {
        server = "lmstudio";
        models = lmStudioModels(studio);
      } else {
        const v1 = await ask(`${root}/v1/models`, { apiKey });
        const other = listOf(v1.body, "data");
        if (!other) {
          return [tags, own, v1].some(refused)
            ? no(
                "key-refused",
                apiKey
                  ? "That server didn't accept the key."
                  : "That server needs a key. Enter it under Its key.",
              )
            : no(
                "not-a-model-server",
                "Something answers there, but not a model server Dash knows. Check the address and its port.",
              );
        }
        server = "openai";
        models = await otherModels(root, other, apiKey);
      }
    }
  } catch (e) {
    return no("unreachable", cannotReach(root, e));
  }
  if (!models.length) {
    return no(
      "no-models",
      `Dash found ${SERVER_NAMES[server]} there, but it has no models that chat yet. Add one on that machine, then connect again.`,
    );
  }
  return { ok: true, server, models };
}

const LIST_PATHS = {
  ollama: "/api/tags",
  lmstudio: "/api/v1/models",
  openai: "/v1/models",
};

/**
 * Is a saved server there, and does it take its key? One quick question.
 * @param {{ baseURL: string, server: string }} config
 * @returns {Promise<{ ok: boolean, problem?: string, fix?: string }>}
 */
async function isServerUp({ baseURL, server }, apiKey = null) {
  const root = rootOf(baseURL);
  try {
    const { status } = await ask(
      `${root}${LIST_PATHS[server] || LIST_PATHS.openai}`,
      { apiKey },
    );
    if (status === 401 || status === 403) {
      return {
        ok: false,
        problem: `refused its key (HTTP ${status})`,
        fix: "enter its key again in Settings › AI models",
      };
    }
    return { ok: true };
  } catch (_e) {
    return {
      ok: false,
      problem: `can't be reached at ${new URL(root).host}`,
      fix: "check that the machine is on and its server is running",
    };
  }
}

module.exports = {
  CONTEXT,
  SERVER_NAMES,
  findServer,
  isServerUp,
  rootOf,
  runAddress,
};
