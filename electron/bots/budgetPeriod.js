/**
 * budgetPeriod.js — spending caps by period (DASH-324).
 *
 * A cap is { amount, period }: dollars (cents allowed) per "day", "week" or
 * "month". Periods are counted in local time:
 *   day   — the calendar day, from local midnight;
 *   week  — the week starting Monday at local midnight;
 *   month — the calendar month, from the 1st at local midnight.
 *
 * readBudget() reads every shape a cap was ever saved in, so nothing saved
 * before is lost or changed: a bare number (the monthly limit from US-019,
 * DASH-313's $5 / $20 presets and the older "Limit (USD a month)" field) is
 * that amount a month.
 *
 * Pure, no Electron (NFR-006).
 */
"use strict";

const PERIODS = ["day", "week", "month"];

const pad = (n) => String(n).padStart(2, "0");

/** A positive dollar amount rounded to cents, or null. */
function toAmount(v) {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return null;
  const cents = Math.round(n * 100) / 100;
  return cents > 0 ? cents : null;
}

/**
 * Any saved cap → { amount, period } or null (no cap).
 *   5                               → { amount: 5, period: "month" }
 *   { amount: 5, period: "day" }    → { amount: 5, period: "day" }
 *   { amount: 5 } / unknown period  → { amount: 5, period: "month" }
 *   { monthlyUsd: 5 }               → { amount: 5, period: "month" }
 *   null, 0, negative, NaN, junk    → null
 */
function readBudget(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" || typeof value === "string") {
    const amount = toAmount(value);
    return amount === null ? null : { amount, period: "month" };
  }
  if (typeof value !== "object") return null;
  const amount = toAmount(
    value.amount !== undefined ? value.amount : value.monthlyUsd,
  );
  if (amount === null) return null;
  const period = PERIODS.includes(value.period) ? value.period : "month";
  return { amount, period };
}

/** "2026-12-10" — the local calendar day. */
function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "2026-12" — the local calendar month. */
function monthKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/**
 * The period `ms` falls in: { period, start, end, key, days }.
 *   start/end — epoch ms of its first instant and of the next period's
 *   key       — "2026-12" (month), "w:2026-12-07" (week, its Monday),
 *               "d:2026-12-10" (day)
 *   days      — the local day keys from its start up to and including the
 *               day of `ms`
 */
function periodWindow(period, ms) {
  const d = new Date(ms);
  let start;
  let end;
  if (period === "day") {
    start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  } else if (period === "week") {
    const back = (d.getDay() + 6) % 7; // days since Monday
    start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back);
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  } else {
    start = new Date(d.getFullYear(), d.getMonth(), 1);
    end = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  }
  const days = [];
  const today = dayKey(ms);
  for (
    let c = new Date(start.getTime());
    days.length < 32;
    c = new Date(c.getFullYear(), c.getMonth(), c.getDate() + 1)
  ) {
    const k = dayKey(c.getTime());
    days.push(k);
    if (k === today) break;
  }
  const key =
    period === "day"
      ? `d:${dayKey(start.getTime())}`
      : period === "week"
        ? `w:${dayKey(start.getTime())}`
        : monthKey(start.getTime());
  return {
    period: PERIODS.includes(period) ? period : "month",
    start: start.getTime(),
    end: end.getTime(),
    key,
    days,
  };
}

const PERIOD_WORD = { day: "a day", week: "a week", month: "a month" };
const PERIOD_NOW = { day: "today", week: "this week", month: "this month" };

/** "$5 a day", "$7.50 a week". */
function capText(cap) {
  const c = readBudget(cap);
  if (!c) return "No cap";
  const n = Number.isInteger(c.amount) ? String(c.amount) : c.amount.toFixed(2);
  return `$${n} ${PERIOD_WORD[c.period]}`;
}

module.exports = {
  PERIODS,
  PERIOD_NOW,
  readBudget,
  toAmount,
  dayKey,
  monthKey,
  periodWindow,
  capText,
};
