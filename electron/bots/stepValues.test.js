"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { dateValue, fillValues } = require("./stepValues");

const now = new Date(2026, 11, 29, 14, 30, 5);
const at = (name) => new Date(dateValue(name, now)).getTime();

describe("dates in a step (AC39)", () => {
  it("days start at midnight, spans keep the time", () => {
    assert.equal(at("today"), new Date(2026, 11, 29).getTime());
    assert.equal(at("tomorrow"), new Date(2026, 11, 30).getTime());
    assert.equal(at("in_7_days"), new Date(2027, 0, 5, 14, 30, 5).getTime());
    assert.equal(
      at("2_weeks_ago"),
      new Date(2026, 11, 15, 14, 30, 5).getTime(),
    );
    assert.equal(at("in_1_hour"), now.getTime() + 3600e3);
    assert.equal(at("in_30_minutes"), now.getTime() + 1800e3);
    assert.match(dateValue("now", now), /^2026-12-29T14:30:05[+-]\d\d:\d\d$/);
  });
  it("one that isn't a date has no value", () => {
    assert.equal(dateValue("someday", now), null);
    assert.deepEqual(fillValues("{date.someday}", {}).missing, [
      "{date.someday}",
    ]);
  });
  it("only its day, and beside other text", () => {
    const r = fillValues(
      { a: "{date.today|day}", b: "By {date.tomorrow|day}: {before.answer}" },
      { now, before: { answer: "Done" } },
    );
    assert.deepEqual(r, {
      value: { a: "2026-12-29", b: "By 2026-12-30: Done" },
      missing: [],
    });
  });
});
