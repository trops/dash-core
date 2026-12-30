/**
 * aiProviderNames.js — what each AI provider is called (DASH-355). The only
 * place these names are written: the screens and the main process
 * (electron/llm/providerTypes) both read it. Pure, no imports.
 *
 *   name     on its own: "Anthropic"
 *   label    its full name: "xAI (Grok)"
 *   source   as the AI a bot runs on: "Claude Code (CLI)"
 *   billed   as what the user pays: "Anthropic API"
 *   inText   inside a sentence: "the Anthropic API"
 */

const NAMES = {
  "claude-code": {
    name: "Claude Code",
    label: "Claude Code (CLI)",
    source: "Claude Code (CLI)",
  },
  anthropic: {
    name: "Anthropic",
    billed: "Anthropic API",
    inText: "the Anthropic API",
  },
  openai: { name: "OpenAI" },
  xai: { name: "xAI", label: "xAI (Grok)" },
  "own-model": { name: "Your own model", inText: "your own model" },
};

/** Every name of a provider; one Dash doesn't know goes by its id. */
export function aiProviderNames(id) {
  const known = Object.prototype.hasOwnProperty.call(NAMES, id)
    ? NAMES[id]
    : { name: id };
  const { name } = known;
  return { label: name, source: name, billed: name, inText: name, ...known };
}

/** The providers a user adds with an API key, in the order lists show them. */
export const API_KEY_PROVIDERS = ["anthropic", "openai", "xai"];
