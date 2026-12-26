/**
 * dashboardBrief.js — a workflow's brief, its line's first row (bot-teams
 * TEAM-018 AC34): what you want from the workflow, in your own words, like
 * a prompt. Every bot in it reads it before its task, so a bot stays
 * general (its SOUL.md) and the brief says what it's for.
 *
 * Kept on the dashboard itself (workspace.brief = { goal }), so it travels
 * with it: a dashboard has one workflow.
 *
 * Pure, no imports: the renderer and the main process (BotRunner) both use
 * it.
 */

const MAX_GOAL = 8000;

const text = (v) => (typeof v === "string" ? v.trim() : "");

/**
 * What a brief says, or "". One saved before 2026-12-25 (DASH-316) had
 * house rules and done checks beside its goal: they follow it, in words.
 */
export function briefText(raw) {
  if (!raw || typeof raw !== "object") return "";
  const done = (Array.isArray(raw.checks) ? raw.checks : [])
    .filter((c) => c && typeof c === "object" && c.on !== false)
    .map((c) => text(c.label) || text(c.id))
    .filter(Boolean);
  return [
    text(raw.goal),
    text(raw.rules),
    done.length
      ? ["When it's done:", ...done.map((d) => `- ${d}`)].join("\n")
      : "",
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, MAX_GOAL);
}

/** A brief as it's kept: { goal }, or null when it says nothing. */
export function cleanBrief(raw) {
  const goal = briefText(raw);
  return goal ? { goal } : null;
}

/**
 * What a bot on the team is told before its task (BotRunner adds it after
 * the bot's own instructions), or null when there's no brief.
 */
export function briefPrompt(name, brief) {
  const said = briefText(brief);
  if (!said) return null;
  return [
    `What the user wants from this workflow ("${text(name) || "Dashboard"}"), in their words. Every bot in it reads this before its task: work toward it.`,
    `<workflow_brief>\n${said}\n</workflow_brief>`,
  ].join("\n");
}

/** The brief of a dashboard (workspace), for a bot's prompt, or null. */
export function briefPromptFor(workspace) {
  if (!workspace || typeof workspace !== "object") return null;
  return briefPrompt(workspace.name, workspace.brief);
}
