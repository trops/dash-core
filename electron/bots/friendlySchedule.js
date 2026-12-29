/**
 * friendlySchedule.js — a bot's schedule in words an MCP client can send
 * (DASH-67): every N minutes or hours, or at a time, on picked days, made
 * into the cron a bot keeps. A raw cron still works (Advanced).
 *
 *   cronFromSchedule({ every: 10, unit: "minutes" })        → "*\/10 * * * *"
 *   cronFromSchedule({ every: 2, unit: "hours", days: "weekdays" })
 *                                                           → "0 *\/2 * * 1-5"
 *   cronFromSchedule({ at: "07:30", days: ["sat", "sun"] }) → "30 7 * * 0,6"
 *
 * Returns `{ cron }` or `{ error }`. The same crons as the Workflow screen
 * (src/Components/Bots/Workflow/workflowModel.js cronEvery / cronFor),
 * which this CommonJS side can't import.
 */
"use strict";

// Cron's day numbers, by name.
const DAY_NUMBER = {
  mon: 1,
  monday: 1,
  tue: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
  sun: 0,
  sunday: 0,
};
const UNITS = { minutes: 59, hours: 23 };
const given = (v) => v !== undefined && v !== null && v !== "";

/** A cron's day field for day names, or `{ error }`. Left out: every day. */
function dowOf(days) {
  if (!given(days)) return { dow: "*" };
  const names = (Array.isArray(days) ? days : String(days).split(/[\s,]+/))
    .map((d) =>
      String(d || "")
        .trim()
        .toLowerCase(),
    )
    .filter(Boolean);
  if (!names.length) return { error: "days needs at least one day." };
  const on = new Set();
  for (const name of names) {
    if (name === "weekdays") [1, 2, 3, 4, 5].forEach((d) => on.add(d));
    else if (name in DAY_NUMBER) on.add(DAY_NUMBER[name]);
    else
      return {
        error: `"${name}" isn't a day: use mon … sun, monday … sunday or weekdays.`,
      };
  }
  const picked = [...on].sort((a, b) => a - b);
  if (picked.length === 7) return { dow: "*" };
  if (picked.join(",") === "1,2,3,4,5") return { dow: "1-5" };
  return { dow: picked.join(",") };
}

/**
 * The cron for one schedule: exactly one of `cron` (as it is), `every`
 * (with `unit`: minutes 1–59 or hours 1–23) or `at` ("HH:MM"), with
 * `days` for every or at.
 */
function cronFromSchedule(s = {}) {
  const { cron, every, unit, days, at } = s || {};
  const ways = [cron, every, at].filter(given).length;
  if (ways !== 1)
    return {
      error: "Give each schedule exactly one of cron, every (with unit) or at.",
    };
  if (given(cron)) {
    if (given(days) || given(unit))
      return { error: "days and unit go with every or at, not cron." };
    const c = String(cron).trim();
    return c ? { cron: c } : { error: "cron is empty." };
  }
  const d = dowOf(days);
  if (d.error) return { error: d.error };
  if (given(every)) {
    const u = String(unit || "").toLowerCase();
    const max = UNITS[u] || UNITS[`${u}s`];
    const name = UNITS[u] ? u : `${u}s`;
    if (!max) return { error: "every needs a unit: minutes or hours." };
    const n = Number(every);
    if (!Number.isInteger(n) || n < 1 || n > max)
      return { error: `every ${name} must be a whole number, 1 to ${max}.` };
    const step = n === 1 ? "*" : `*/${n}`;
    return {
      cron:
        name === "minutes"
          ? `${step} * * * ${d.dow}`
          : `0 ${step} * * ${d.dow}`,
    };
  }
  if (given(unit)) return { error: "unit goes with every, not at." };
  const t = String(at).match(/^(\d{1,2}):(\d{2})$/);
  if (!t || Number(t[1]) > 23 || Number(t[2]) > 59)
    return { error: `at must be a time like 07:30, not "${at}".` };
  return { cron: `${Number(t[2])} ${Number(t[1])} * * ${d.dow}` };
}

/**
 * A bot's schedules as sent over MCP, each made into `{ cron, prompt }`
 * (the cron alone is kept, as the Workflow screen keeps it). What can't be
 * one is added to `problems`.
 */
function cleanSchedules(list, problems) {
  const out = [];
  list.forEach((s, i) => {
    const r = cronFromSchedule(s && typeof s === "object" ? s : {});
    if (r.error) problems.push(`schedules[${i}]: ${r.error}`);
    else
      out.push({ cron: r.cron, prompt: String((s && s.prompt) || "").trim() });
  });
  return out;
}

/** The MCP tools' schedules field (create_bot, update_bot). */
const SCHEDULES_FIELD = {
  type: "array",
  items: {
    type: "object",
    properties: {
      every: {
        type: "number",
        description:
          "Runs every N minutes (1-59) or hours (1-23); give unit too.",
      },
      unit: {
        type: "string",
        enum: ["minutes", "hours"],
        description: "What every counts.",
      },
      at: {
        type: "string",
        description: "Runs at this time each picked day, 'HH:MM'.",
      },
      days: {
        type: "array",
        items: { type: "string" },
        description:
          "Days for every or at: mon … sun, monday … sunday, or 'weekdays'. Left out: every day.",
      },
      cron: {
        type: "string",
        description:
          "Advanced: a cron expression, e.g. '0 8 * * *', instead of every or at.",
      },
      prompt: { type: "string", description: "What to ask it each time." },
    },
  },
  description:
    "When it runs on its own (replaces the list). Each one takes exactly one of every (with unit), at, or cron.",
};

module.exports = { cronFromSchedule, cleanSchedules, SCHEDULES_FIELD };
