/**
 * triggerActionView.js — how a subscription's action reads in the team
 * diagram and the bot's side panel (DASH-187). The same words as
 * electron/bots/triggerActions.js (actionText), which runs them.
 *
 * A subscription lives on the bot it acts on; its action is "handOn" (the
 * default: same job, handed the answer and the item), "run" (a new job,
 * fresh), "pause", "resume" or "notify". `note` is its instructions, `when`
 * an optional "key = value" on the handoff.
 *
 * Pure: no React, no IPC.
 */

export const ACTIONS = ["handOn", "run", "pause", "resume", "notify"];

/** The choices a row's action picker offers. A bot's own row can't hand on. */
export function actionChoices({ self = false } = {}) {
  const all = [
    { value: "handOn", label: "Hand on (same job)" },
    { value: "run", label: "Run fresh (new job)" },
    { value: "pause", label: "Pause it" },
    { value: "resume", label: "Turn it on" },
    { value: "notify", label: "Notify me" },
  ];
  return self ? all.filter((c) => c.value !== "handOn") : all;
}

/** The subscription's action: its own when valid, else handOn. */
export function actionOf(sub) {
  const a = sub && sub.action;
  return ACTIONS.includes(a) ? a : "handOn";
}

export const isHandOnSub = (sub) => actionOf(sub) === "handOn";

/** "run Ticket Bot (fresh)", "pause Ticket Bot", "notify you", … */
export function actionText(sub, targetName, { self = false } = {}) {
  const who = self ? "it" : targetName || "a bot";
  switch (actionOf(sub)) {
    case "run":
      return self ? "run it again (fresh)" : `run ${who} (fresh)`;
    case "pause":
      return `pause ${who}`;
    case "resume":
      return `turn on ${who}`;
    case "notify":
      return "notify you";
    default:
      return `hand on to ${who}`;
  }
}

/** The line the diagram reads: "Reporter › completed → run Ticket Bot (fresh)". */
export function triggerLine(sourceName, event, sub, targetName, opts = {}) {
  const head = `${sourceName || "A bot"} › ${event}`;
  const when = sub && sub.when ? ` (only when ${sub.when})` : "";
  return `${head} → ${actionText(sub, targetName, opts)}${when}`;
}

/** A condition the row's "Only when" box can take, or why not. */
export function whenProblem(text) {
  const t = String(text || "").trim();
  if (!t) return null;
  if (t.length > 200) return "Keep it short (200 characters at most)";
  return /^[A-Za-z_$][\w$-]*(\.[A-Za-z_$][\w$-]*)*\s*(!=|=)\s*\S/.test(t)
    ? null
    : "Write key = value, e.g. outcome = pr-open";
}

/** The fields a row's edit changes on its subscription (others are kept). */
export function actionPatch({ action, note, when }) {
  const out = {};
  out.action = actionOf({ action });
  out.note = typeof note === "string" ? note.trim() : "";
  out.when = typeof when === "string" ? when.trim() : "";
  return out;
}
