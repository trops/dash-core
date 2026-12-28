/**
 * setupPrompt.js — what a bot's setup found (botSteps.js), as a part of its
 * prompt. Pure.
 */
"use strict";

// What the steps' values may hold in the prompt, at most.
const MAX_PROMPT_CHARS = 12000;

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * What setup found, for the bot's prompt (capped). Each step's result gets
 * a fair share of the cap (DASH-248): a big early result (a search, a list
 * a step went through with each) is cut, not the steps after it.
 */
function setupPromptSection(values) {
  if (!isObj(values) || !Object.keys(values).length) return "";
  let parts;
  try {
    parts = Object.entries(values).map(([name, v]) => ({
      name,
      text: JSON.stringify(v === undefined ? null : v, null, 2),
    }));
  } catch (_e) {
    return "";
  }
  // Small results whole; what's left is shared by the big ones.
  let left = MAX_PROMPT_CHARS;
  const bySize = [...parts].sort((a, b) => a.text.length - b.text.length);
  bySize.forEach((p, i) => {
    const share = Math.floor(left / (bySize.length - i));
    if (p.text.length > share) p.text = `${p.text.slice(0, share)}\n… (cut)`;
    left -= Math.min(p.text.length, share);
  });
  const body = parts
    .map((p) => `{setup.${p.name}}:\n\`\`\`json\n${p.text}\n\`\`\``)
    .join("\n\n");
  return `## What your setup found\nDash ran these steps before you started. Use them; don't fetch them again.\n\n${body}`;
}

module.exports = { setupPromptSection };
