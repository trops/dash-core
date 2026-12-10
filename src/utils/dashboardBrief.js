/**
 * dashboardBrief.js — a dashboard's brief (DASH-316, the approved
 * DashboardBrief board): the goal, house rules and done checks shared by
 * every workflow on the dashboard. Every bot on its team reads it before
 * its task, so a bot stays general (its SOUL.md) and the dashboard says
 * what it's for.
 *
 * Kept on the dashboard itself (workspace.brief), so it travels with it:
 *
 *   { goal:   string,
 *     rules:  string, one house rule a line,
 *     checks: [{ id, label, on }]  done checks, by their dash-check id }
 *
 * Pure, no imports: the renderer and the main process (BotRunner) both use
 * it.
 */

const MAX_GOAL = 2000;
const MAX_RULES = 4000;
const MAX_CHECKS = 30;
const MAX_LABEL = 120;
const MAX_ID = 120;

const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

/** One done check, cleaned, or null. */
function cleanCheck(c) {
  if (!c || typeof c !== "object") return null;
  const id = str(c.id, MAX_ID).trim();
  const label = str(c.label, MAX_LABEL).trim();
  if (!id && !label) return null;
  return { id: id || label, label: label || id, on: c.on !== false };
}

/**
 * A brief as it's kept: { goal, rules, checks }, or null when it says
 * nothing (no goal, no rules, no checks).
 */
export function cleanBrief(raw) {
  if (!raw || typeof raw !== "object") return null;
  const seen = new Set();
  const checks = [];
  for (const c of Array.isArray(raw.checks) ? raw.checks : []) {
    const clean = cleanCheck(c);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    checks.push(clean);
    if (checks.length >= MAX_CHECKS) break;
  }
  const goal = str(raw.goal, MAX_GOAL).trim();
  const rules = str(raw.rules, MAX_RULES).trim();
  if (!goal && !rules && !checks.length) return null;
  return { goal, rules, checks };
}

/** An empty brief to edit. */
export const EMPTY_BRIEF = { goal: "", rules: "", checks: [] };

/** The brief to edit: what's kept, else an empty one. */
export function briefToEdit(raw) {
  const b = cleanBrief(raw);
  return b
    ? { goal: b.goal, rules: b.rules, checks: b.checks.map((c) => ({ ...c })) }
    : { ...EMPTY_BRIEF, checks: [] };
}

/** The house rules, one a line, blank lines and "- " bullets left out. */
export function ruleLines(rules) {
  return String(rules || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-*•]\s+/, "").trim())
    .filter(Boolean);
}

/** The done checks that are on. */
export function checksOn(brief) {
  return ((brief && brief.checks) || []).filter((c) => c && c.on !== false);
}

/**
 * The brief as a file (the board's "As a file"): Markdown with the
 * dashboard's name, Goal, House rules and "Done when (dash-check)".
 */
export function briefMarkdown(name, brief) {
  const b = cleanBrief(brief) || EMPTY_BRIEF;
  const out = [`# ${String(name || "Dashboard").trim() || "Dashboard"}`];
  if (b.goal) out.push("", "## Goal", b.goal);
  const rules = ruleLines(b.rules);
  if (rules.length)
    out.push("", "## House rules", ...rules.map((r) => `- ${r}`));
  const on = checksOn(b);
  if (on.length)
    out.push(
      "",
      "## Done when (dash-check)",
      ...on.map((c) => `- [x] ${c.id}`),
    );
  return out.join("\n");
}

/** "~350 tokens": about how much of a bot's prompt the brief takes. */
export function briefTokens(text) {
  const n = Math.ceil(String(text || "").length / 4);
  const rounded =
    n < 100 ? Math.max(10, Math.round(n / 10) * 10) : Math.round(n / 50) * 50;
  return `~${rounded} tokens`;
}

/**
 * What a bot on the team is told before its task (BotRunner adds it after
 * the bot's own instructions), or null when there's no brief.
 */
export function briefPrompt(name, brief) {
  if (!cleanBrief(brief)) return null;
  return [
    "This dashboard's brief. Every bot on its team reads it before its task: work toward its goal and keep its house rules. The done checks say when the work is done: leave it so they pass.",
    `<dashboard_brief>\n${briefMarkdown(name, brief)}\n</dashboard_brief>`,
  ].join("\n");
}

/** The brief of a dashboard (workspace), for a bot's prompt, or null. */
export function briefPromptFor(workspace) {
  if (!workspace || typeof workspace !== "object") return null;
  return briefPrompt(workspace.name, workspace.brief);
}

/** Has the brief changed from what's kept? */
export function briefChanged(edited, kept) {
  return (
    JSON.stringify(cleanBrief(edited)) !== JSON.stringify(cleanBrief(kept))
  );
}
