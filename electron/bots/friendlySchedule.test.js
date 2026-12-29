/**
 * friendlySchedule.test.js — every N minutes/hours or at a time on picked
 * days, made into a bot's cron (DASH-67).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { cronFromSchedule } = require("./friendlySchedule");

describe("cronFromSchedule", () => {
  it("every N minutes or hours", () => {
    assert.deepEqual(cronFromSchedule({ every: 10, unit: "minutes" }), {
      cron: "*/10 * * * *",
    });
    assert.deepEqual(cronFromSchedule({ every: 1, unit: "minutes" }), {
      cron: "* * * * *",
    });
    assert.deepEqual(cronFromSchedule({ every: 1, unit: "hours" }), {
      cron: "0 * * * *",
    });
    assert.deepEqual(
      cronFromSchedule({ every: 2, unit: "Hour", days: "weekdays" }),
      { cron: "0 */2 * * 1-5" },
    );
  });

  it("at a time", () => {
    assert.deepEqual(cronFromSchedule({ at: "07:30", days: ["sat", "sun"] }), {
      cron: "30 7 * * 0,6",
    });
    assert.deepEqual(cronFromSchedule({ at: "9:05" }), { cron: "5 9 * * *" });
  });

  it("day names in any case, short or long, and weekdays", () => {
    const at = (days) => cronFromSchedule({ at: "08:00", days }).cron;
    assert.equal(at(["Mon", "WEDNESDAY", "fri"]), "0 8 * * 1,3,5");
    assert.equal(at(["mon", "tue", "wed", "thu", "fri"]), "0 8 * * 1-5");
    assert.equal(at(["weekdays", "saturday", "sunday"]), "0 8 * * *");
    assert.equal(at("mon, wed"), "0 8 * * 1,3");
  });

  it("a raw cron is kept as it is", () => {
    assert.deepEqual(cronFromSchedule({ cron: " 0 8 * * * " }), {
      cron: "0 8 * * *",
    });
  });

  it("refuses what isn't one schedule", () => {
    const err = (s) => cronFromSchedule(s).error;
    assert.match(err({}), /exactly one of cron, every/);
    assert.match(err({ cron: "0 8 * * *", every: 5 }), /exactly one/);
    assert.match(err({ every: 5, at: "07:00" }), /exactly one/);
    assert.match(err({ every: 90, unit: "minutes" }), /1 to 59/);
    assert.match(err({ every: 24, unit: "hours" }), /1 to 23/);
    assert.match(err({ every: 1.5, unit: "hours" }), /whole number/);
    assert.match(err({ every: 5 }), /needs a unit/);
    assert.match(err({ every: 5, unit: "days" }), /needs a unit/);
    assert.match(err({ at: "25:00" }), /time like 07:30/);
    assert.match(
      err({ at: "07:00", days: ["funday"] }),
      /"funday" isn't a day/,
    );
    assert.match(err({ at: "07:00", days: [] }), /at least one day/);
    assert.match(err({ at: "07:00", unit: "hours" }), /unit goes with every/);
    assert.match(err({ cron: "0 8 * * *", days: ["mon"] }), /not cron/);
    assert.match(err(null), /exactly one/);
  });
});
