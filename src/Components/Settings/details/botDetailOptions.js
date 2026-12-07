/**
 * The bot form's fixed options and labels (BotDetail and the Bot settings
 * pages, DASH-287): model sources, approval policies, built-in tools,
 * engines, provider and tool labels.
 */

// Friendly, Title-case provider labels for the dropdown.
// The Instructions box's floor (about three lines): an auto-growing box
// measured while its Settings section was closed would otherwise collapse
// to a sliver (DASH-127 follow-up).
export const INSTRUCTIONS_MIN_HEIGHT = { minHeight: "4.5rem" };

export const PROVIDER_LABELS = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  xai: "xAI",
};
export const AI_PROVIDER_TYPES = Object.keys(PROVIDER_LABELS);

export function presentProviderTypes(providers) {
  const present = [];
  for (const p of Object.values(providers || {})) {
    if (p && AI_PROVIDER_TYPES.includes(p.type) && !present.includes(p.type)) {
      present.push(p.type);
    }
  }
  return present;
}

// Model source of a bot with no AI model of its own (provider: null): it
// runs on what Settings › AI says — Claude Code (CLI) or the Anthropic API
// key (electron/bots/runProvider.js).
export const USE_DEFAULT_PROVIDER = "default";

export const backendProviderOf = (ai) =>
  ai && ai.backend === "api" ? "anthropic" : "claude-code";

export function defaultProviderOption(ai) {
  return {
    value: USE_DEFAULT_PROVIDER,
    label: `Default — ${
      backendProviderOf(ai) === "anthropic"
        ? "Anthropic API key"
        : "Claude Code (CLI)"
    } (from Settings › AI)`,
  };
}

// The job whose defaults a bot follows (electron/bots/aiDefaults.js jobOf).
export function jobOfBot(bot) {
  if (bot && bot.system === "dash-team") {
    return bot.role === "dashlead" ? "dashLead" : bot.role;
  }
  return bot && bot.role === "lead" ? "leads" : "bots";
}

// A run limit field's text → its saved value (empty = the default).
export const limitValue = (text, decimal) => {
  const t = String(text || "")
    .trim()
    .replace(/^\$/, "");
  if (!t) return undefined;
  const n = Number(t);
  return n > 0 && (decimal || Number.isInteger(n)) ? n : undefined;
};

export function providerOptionsFrom(providers) {
  return [
    ...presentProviderTypes(providers).map((t) => ({
      value: t,
      label: PROVIDER_LABELS[t] || t,
    })),
    // Auth via the logged-in Claude Code CLI — no API key needed. Runs on the
    // Claude Agent engine (native tools).
    { value: "claude-code", label: "Claude Code (CLI) — no API key" },
  ];
}

// The settings section a refusal's fix names (DASH-115), by its test id.
export const FOCUS_IDS = {
  commands: "bot-commands",
  folders: "bot-work-folders",
  tools: "bot-builtin-tools",
  providers: "bot-providers",
};

/**
 * The model source to pre-select for a new bot: the default (Settings › AI).
 * An API key of its own is used only when the user picks it for the bot.
 */
export function defaultProviderId() {
  return USE_DEFAULT_PROVIDER;
}

export const APPROVAL_HINTS = {
  ask: "Read-only tools run without asking; anything that sends, changes or deletes asks first, unless you chose Always allow.",
  "ask-every":
    "Asks before every tool, reads included, unless you chose Always allow.",
  allow:
    "Runs every tool without asking. When its team lead asks it, these still ask first: tools that delete or send (unless you chose Always allow), and file changes, shell commands and web fetches.",
  unattended:
    "Never asks, on any run, its lead's included: inside its folders it reads, writes, deletes and runs commands; anything outside them is refused. Its checks still hold its work. Needs at least one folder.",
};

// What a bot may do on the computer itself (DASH-27).
export const BUILTIN_OPTIONS = [
  { value: "none", label: "None" },
  { value: "read-only", label: "Read files" },
  { value: "all", label: "All" },
];
export const BUILTIN_HINTS = {
  none: "Uses only its providers' tools: no files, no shell commands, no web fetches.",
  "read-only":
    "Can read and search files (Read, Glob, Grep). It can't write files or run shell commands.",
  all: "Can read, write and edit files, run shell commands and fetch web pages, as its approval policy allows.",
};

export const APPROVAL_OPTIONS = [
  { value: "ask", label: "Ask before external actions" },
  { value: "ask-every", label: "Ask before every tool" },
  { value: "allow", label: "Allow without prompting" },
  { value: "unattended", label: "Unattended (never asks; only its folders)" },
];

// Events that arrive while the bot is paused or over budget (US-011 AC8).
export const WHILE_PAUSED_OPTIONS = [
  { value: "queue", label: "Run them when it's resumed" },
  { value: "drop", label: "Skip them" },
];

// "" → derive the engine from the provider (tool-loop). The Claude Agent engine
// gives the bot native file/shell/code tools.
export const ENGINE_OPTIONS = [
  { value: "", label: "Standard (default)" },
  { value: "claude-agent", label: "Claude Agent (native tools)" },
];

// Server ids are lower-case; show a friendlier label without changing the value
// the runner resolves against.
export const SERVER_LABELS = {
  github: "GitHub",
  gitlab: "GitLab",
  openai: "OpenAI",
  gmail: "Gmail",
  slack: "Slack",
  notion: "Notion",
  linear: "Linear",
};
export function prettyServer(name) {
  if (SERVER_LABELS[name]) return SERVER_LABELS[name];
  return String(name || "")
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

// "search_emails" / "list-calendars" → "Search emails" / "List calendars".
export function prettyTool(name) {
  const words = String(name || "")
    .split(/[-_\s]+/)
    .filter(Boolean)
    .join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
