/**
 * budgetPeriod.test.js — reading every saved cap shape, and the day / week /
 * month windows in local time (DASH-324). Dates are built with local-time
 * constructors so the tests hold in any time zone.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  readBudget,
  dayKey,
  monthKey,
  periodWindow,
  capText,
} = require("./budgetPeriod");

const local = (y, m, d, h = 12, min = 0) =>
  new Date(y, m - 1, d, h, min).getTime();

describe("readBudget — every shape a cap was saved in", () => {
  it("a bare number is that amount a month (US-019, DASH-313 presets)", () => {
    assert.deepEqual(readBudget(5), { amount: 5, period: "month" });
    assert.deepEqual(readBudget(20), { amount: 20, period: "month" });
    assert.deepEqual(readBudget(12.5), { amount: 12.5, period: "month" });
  });

  it("a numeric string, from an older field, is a month too", () => {
    assert.deepEqual(readBudget("7.25"), { amount: 7.25, period: "month" });
  });

  it("{ amount, period } is read as it is", () => {
    for (const period of ["day", "week", "month"]) {
      assert.deepEqual(readBudget({ amount: 3, period }), {
        amount: 3,
        period,
      });
    }
  });

  it("no period, or one it doesn't know, is a month", () => {
    assert.deepEqual(readBudget({ amount: 4 }), { amount: 4, period: "month" });
    assert.deepEqual(readBudget({ amount: 4, period: "year" }), {
      amount: 4,
      period: "month",
    });
    assert.deepEqual(readBudget({ monthlyUsd: 9 }), {
      amount: 9,
      period: "month",
    });
  });

  it("rounds to cents", () => {
    assert.deepEqual(readBudget({ amount: 2.499, period: "day" }), {
      amount: 2.5,
      period: "day",
    });
  });

  it("nothing, zero, negatives and junk are no cap", () => {
    for (const v of [
      null,
      undefined,
      0,
      -5,
      NaN,
      Infinity,
      "",
      "abc",
      true,
      [],
      { amount: 0, period: "day" },
      { amount: -1, period: "week" },
      { amount: "x", period: "day" },
      { period: "day" },
      0.001,
    ]) {
      assert.equal(readBudget(v), null, `${JSON.stringify(v)}`);
    }
  });
});

describe("dayKey / monthKey — local time", () => {
  it("uses the local date, not UTC", () => {
    assert.equal(dayKey(local(2026, 12, 31, 23, 59)), "2026-12-31");
    assert.equal(dayKey(local(2027, 1, 1, 0, 0)), "2027-01-01");
    assert.equal(monthKey(local(2026, 12, 31, 23, 59)), "2026-12");
    assert.equal(monthKey(local(2027, 1, 1, 0, 0)), "2027-01");
  });
});

describe("periodWindow", () => {
  it("day: local midnight to local midnight", () => {
    const w = periodWindow("day", local(2026, 12, 10, 15));
    assert.equal(w.start, local(2026, 12, 10, 0));
    assert.equal(w.end, local(2026, 12, 11, 0));
    assert.equal(w.key, "d:2026-12-10");
    assert.deepEqual(w.days, ["2026-12-10"]);
  });

  it("week: starts Monday, whatever day it is", () => {
    // Mon 2026-12-07 … Sun 2026-12-13.
    for (let d = 7; d <= 13; d++) {
      const w = periodWindow("week", local(2026, 12, d, 18));
      assert.equal(w.start, local(2026, 12, 7, 0), `Dec ${d}`);
      assert.equal(w.end, local(2026, 12, 14, 0), `Dec ${d}`);
      assert.equal(w.key, "w:2026-12-07");
      assert.equal(w.days.length, d - 6);
      assert.equal(
        w.days[w.days.length - 1],
        `2026-12-${String(d).padStart(2, "0")}`,
      );
    }
  });

  it("week: Sunday 23:59 is the old week, Monday 00:00 the new one", () => {
    assert.equal(
      periodWindow("week", local(2026, 12, 13, 23, 59)).key,
      "w:2026-12-07",
    );
    assert.equal(
      periodWindow("week", local(2026, 12, 14, 0, 0)).key,
      "w:2026-12-14",
    );
  });

  it("week: across a month's end and a year's end", () => {
    // Mon 2026-11-30 … Sun 2026-12-06.
    const w = periodWindow("week", local(2026, 12, 2));
    assert.equal(w.key, "w:2026-11-30");
    assert.deepEqual(w.days, ["2026-11-30", "2026-12-01", "2026-12-02"]);
    // Mon 2026-12-28 … Sun 2027-01-03.
    const y = periodWindow("week", local(2027, 1, 3));
    assert.equal(y.key, "w:2026-12-28");
    assert.equal(y.end, local(2027, 1, 4, 0));
    assert.deepEqual(y.days, [
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
  });

  it("month: the 1st to the 1st, February and leap years too", () => {
    const m = periodWindow("month", local(2026, 12, 31, 23, 59));
    assert.equal(m.key, "2026-12");
    assert.equal(m.start, local(2026, 12, 1, 0));
    assert.equal(m.end, local(2027, 1, 1, 0));
    assert.equal(m.days.length, 31);
    assert.equal(periodWindow("month", local(2027, 1, 1, 0)).key, "2027-01");
    assert.equal(periodWindow("month", local(2027, 2, 28)).days.length, 28);
    assert.equal(periodWindow("month", local(2028, 2, 29)).days.length, 29);
    assert.equal(
      periodWindow("month", local(2028, 2, 29)).end,
      local(2028, 3, 1, 0),
    );
  });

  it("a month key matches the overrides saved before (YYYY-MM)", () => {
    assert.equal(periodWindow("month", local(2026, 9, 15)).key, "2026-09");
  });
});

describe("capText", () => {
  it("says the cap as the page shows it", () => {
    assert.equal(capText({ amount: 5, period: "day" }), "$5 a day");
    assert.equal(capText({ amount: 30, period: "week" }), "$30 a week");
    assert.equal(capText({ amount: 7.5, period: "month" }), "$7.50 a month");
    assert.equal(capText(20), "$20 a month");
    assert.equal(capText(null), "No cap");
  });
});
