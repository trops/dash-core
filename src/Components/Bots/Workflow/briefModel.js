/**
 * briefModel.js — the brief window's "What a bot sees when a job starts"
 * (DASH-316, the DashboardBrief board), read from the workflow's line:
 *
 *   1 · Its SOUL.md   who the bot is (its own instructions)
 *   2 · This brief    the dashboard's brief (dashboardBrief.js)
 *   3 · The task      what the job hands it: the job's task for the first
 *                     bot, what the bot before it hands on for the rest
 *   Skills            the skills it may load
 *
 * Pure: no React, no IPC.
 */
import { initialsOf } from "../TeamStrip";

const list = (v) => (Array.isArray(v) ? v : []);

/**
 * The workflow's bots for the picker, in line order, each with its step
 * number in the line (checks and stops count as steps, as on the Workflow
 * screen): `{ id, name, av, step, bot }`.
 */
export function briefBots(steps = []) {
  const out = [];
  list(steps).forEach((s, i) => {
    if (s && s.k === "bot" && s.bot)
      out.push({
        id: s.botId,
        name: s.name,
        av: initialsOf(s.bot),
        step: i + 1,
        bot: s.bot,
      });
  });
  return out;
}

/** "Reviewer · step 7 of Fix DASH bugs" — the picker's words after the name. */
export function stepText(entry, workflowName) {
  if (!entry) return "";
  return workflowName
    ? `step ${entry.step} of ${workflowName}`
    : `step ${entry.step}`;
}

/** Layer 1: its SOUL.md's first line (a heading's words), or a note. */
export function soulLine(bot) {
  const first = String((bot && bot.instructions) || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^#+\s*/, "").trim())
    .find(Boolean);
  if (first) return first.length > 140 ? `${first.slice(0, 139)}…` : first;
  return "No SOUL.md yet.";
}

/** Layer 3: what the job hands this bot. */
export function taskLine(entry, bots = []) {
  const i = list(bots).findIndex((b) => b && entry && b.id === entry.id);
  if (i <= 0)
    return "The job's task: what you asked for, or what started the job.";
  return `What ${bots[i - 1].name} hands on when it's done.`;
}

/** The skills layer: its skills' names, or "None". */
export function skillsLine(bot) {
  const names = list(bot && bot.skills).filter(
    (s) => typeof s === "string" && s,
  );
  return names.length ? names.join(" · ") : "None";
}

/** The bot shown first: the line's last bot (the board's Reviewer). */
export function firstShown(bots = []) {
  const l = list(bots);
  return l.length ? l[l.length - 1].id : null;
}

/** The picker's bots that match what's typed in "Find a bot". */
export function findBots(bots = [], query = "") {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  if (!q) return list(bots);
  return list(bots).filter((b) =>
    String(b.name || "")
      .toLowerCase()
      .includes(q),
  );
}
