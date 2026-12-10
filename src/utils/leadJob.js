/**
 * leadJob.js — a dashboard lead offers a job on its workflow (DASH-316, the
 * approved LeadJob board). The lead picks the workflow; Dash starts it when
 * the user says so. Its answer ends with
 *
 *   <job>{"kind": "start", "task": string, "title"?: string,
 *         "summary"?: string, "from"?: bot name}</job>
 *        one clear match: a card with the workflow's steps and Start job
 *   <job>{"kind": "choose", "task": string,
 *         "choices": [{"label": string, "from"?: bot name}]}</job>
 *        several ways in: a pick (the workflow from its start, or from a
 *        later bot on)
 *   <job>{"kind": "once", "task": string, "bot": bot name}</job>
 *        nothing in the workflow does it: run one bot once
 *
 * Dash reads it (LeadJobCard) and never shows it. The rule the lead gets is
 * electron/bots/builtinInstructions.js LEAD_JOB_RULE.
 *
 * Pure, no imports.
 */

const KINDS = ["start", "choose", "once"];
const MAX_TASK = 2000;
const MAX_LINE = 300;
const MAX_CHOICES = 4;

const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** The job a lead's answer offers, or null. */
export function extractJob(answer) {
  const m = /<job>([\s\S]*?)<\/job>/i.exec(String(answer || ""));
  if (!m) return null;
  let raw;
  try {
    raw = JSON.parse(m[1].trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch (_e) {
    return null;
  }
  if (!raw || typeof raw !== "object" || !KINDS.includes(raw.kind)) return null;
  const task = text(raw.task, MAX_TASK);
  if (!task) return null;
  const job = { kind: raw.kind, task };
  const title = text(raw.title, MAX_LINE);
  const summary = text(raw.summary, MAX_LINE);
  if (title) job.title = title;
  if (summary) job.summary = summary;
  if (raw.kind === "start") {
    const from = text(raw.from, MAX_LINE);
    if (from) job.from = from;
  }
  if (raw.kind === "choose") {
    const choices = (Array.isArray(raw.choices) ? raw.choices : [])
      .map((c) => ({
        label: text(c && c.label, MAX_LINE),
        from: text(c && c.from, MAX_LINE),
      }))
      .filter((c) => c.label)
      .slice(0, MAX_CHOICES)
      .map((c) => (c.from ? c : { label: c.label }));
    if (!choices.length) return null;
    job.choices = choices;
  }
  if (raw.kind === "once") {
    const bot = text(raw.bot, MAX_LINE);
    if (!bot) return null;
    job.bot = bot;
  }
  return job;
}

/** The answer without its job — a half-streamed one included. */
export function withoutJob(answer) {
  return String(answer || "")
    .replace(/<job>[\s\S]*?<\/job>/gi, "")
    .replace(/<job>[\s\S]*$/i, "")
    .replace(/<(j(o(b)?)?)?$/i, "")
    .trim();
}

const same = (a, b) =>
  String(a || "")
    .trim()
    .toLowerCase() ===
  String(b || "")
    .trim()
    .toLowerCase();

/** A bot of the team by name (any case), or null. */
export function botNamed(bots = [], name) {
  if (!name) return null;
  return (bots || []).find((b) => b && same(b.name, name)) || null;
}

/**
 * The workflow's steps from `fromId` on, as the card's flow: bots and the
 * checks between them ({ k: "bot" | "check" | "stop", name }), the steps
 * before it marked skipped. `steps` is workflowModel.lineSteps.
 */
export function flowFrom(steps = [], fromId = null) {
  const at = fromId
    ? (steps || []).findIndex((s) => s.k === "bot" && s.botId === fromId)
    : 0;
  return (steps || []).map((s, i) => ({
    k: s.k,
    name: s.name,
    skipped: at > 0 && i < at,
  }));
}

/**
 * Where a "start" job starts: the bot it names when that bot is in the
 * line, else the line's first. And the bot a "Skip <first>" starts at:
 * the line's second bot (null with one bot).
 */
export function startBots(line = [], job = null) {
  const first = (line || [])[0] || null;
  const named = job && job.from ? botNamed(line, job.from) : null;
  return {
    start: named || first,
    skip: (line || [])[1] || null,
    first,
  };
}
