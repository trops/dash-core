/**
 * ownModels.js — the models on the user's own servers (DASH-360), for every
 * model picker, and what the screens say about a server. A model of theirs is
 * picked as "<provider id>/<model>", so one choice sets both. Pure.
 */
import { choiceLabel, choiceNow, choiceText } from "../modelChoices";

const OWN_CHOICE = /^(aip_[^/]+)\/(.+)$/s;

export const isOwnServer = (p) => !!p && p.type === "own-model";

/** The picker's value for a saved provider and model. */
export const choiceOf = (provider, model) =>
  provider && /^aip_/.test(provider) && model
    ? `${provider}/${model}`
    : model || "";

/** A picker's value → what is saved: { provider, model }. */
export function readChoice(value) {
  const own = OWN_CHOICE.exec(value || "");
  return own
    ? { provider: own[1], model: own[2] }
    : { provider: null, model: value || "" };
}

const modelsOf = (p) => (p.config && p.config.models) || [];

/**
 * A choice in words: "Homelab · qwen3:32b", else as the model list has it.
 * `follows`: with what a family is now ("Latest Haiku, now Haiku 5.5").
 */
export function choiceName(value, models, servers, { follows = false } = {}) {
  const { provider, model } = readChoice(value);
  if (!provider) return (follows ? choiceText : choiceLabel)(models, model);
  const server = (servers || []).find((p) => p.id === provider);
  const known = server && modelsOf(server).find((m) => m.value === model);
  return `${server ? server.name : "A removed provider"} · ${known ? known.label : model}`;
}

/** What a picker says beside that name. */
export const choiceNote = (value, models) =>
  readChoice(value).provider
    ? "Free, on your machine"
    : choiceNow(models, value);

/**
 * The options for the user's servers, a group each.
 * @param {object[]} servers
 * @param {{ value?: string, why?: Record<string, string> }} [opts]
 *   why: the reason a choice can't be picked, by choice; it shows greyed
 */
export function ownModelOptions(servers, { value = "", why = {} } = {}) {
  const out = [];
  for (const p of servers || []) {
    for (const m of modelsOf(p)) {
      const id = choiceOf(p.id, m.value);
      out.push({
        value: id,
        label: value === id ? `${p.name} · ${m.label}` : m.label,
        description: why[id] || "Free, on your machine",
        group: p.name,
        ...(why[id] ? { muted: true, disabled: true } : {}),
      });
    }
  }
  // A saved one the server doesn't have now still says what's saved.
  if (readChoice(value).provider && !out.some((o) => o.value === value)) {
    out.push({
      value,
      label: choiceName(value, [], servers),
      description: "Not on that server now",
      group: "Not found",
      muted: true,
    });
  }
  return out;
}

/** "192.168.1.40:11434" */
export function hostOf(server) {
  try {
    return new URL(server.config.baseURL).host;
  } catch (_e) {
    return "";
  }
}

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "192.168.1.40:11434 · 3 models · free, on your machine" */
export const serverLine = (server) =>
  `${hostOf(server)} · ${count(modelsOf(server).length, "model")} · free, on your machine`;

/** What runs on it: "4 bots, 2 leads, Create". "" for nothing. */
export function usedByText(usedBy, { lead = "lead" } = {}) {
  const uses = usedBy || [];
  const of = (kind) => uses.filter((u) => u.kind === kind).length;
  const said = [
    of("bot") ? count(of("bot"), "bot") : "",
    of("lead") ? count(of("lead"), lead) : "",
    of("job") ? "Create" : "",
  ].filter(Boolean);
  // Picked for a job that nothing does yet.
  return (
    said.length ? said : uses.map((u) => u.name.replace(/ default$/, ""))
  ).join(", ");
}

/** "Uses tools · 8k context, short for a bot with tools" */
export function modelLine({ can, contextLength }) {
  const k = contextLength ? Math.round(contextLength / 1024) : 0;
  const parts = [];
  if (can.tools) parts.push("Uses tools");
  if (can.images) parts.push("Reads pictures");
  if (!can.tools)
    parts.push(parts.length ? "can't use tools" : "Can't use tools");
  if (k) {
    const short = can.tools && contextLength < 16384;
    parts.push(`${k}k context${short ? ", short for a bot with tools" : ""}`);
  }
  return parts.join(" · ");
}

export const SERVER_NAMES = {
  ollama: "Ollama",
  lmstudio: "LM Studio",
  openai: "OpenAI-style",
};
