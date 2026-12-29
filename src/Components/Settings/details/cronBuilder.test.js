import { parseCron, TIME_OPTIONS, DAYS_OF_MONTH } from "./cronBuilder";

describe("parseCron", () => {
  it("empty → off", () => {
    expect(parseCron("")).toEqual({ frequency: "off" });
    expect(parseCron(null)).toEqual({ frequency: "off" });
  });

  it("recognizes hourly", () => {
    expect(parseCron("0 * * * *")).toEqual({ frequency: "hourly" });
  });

  it("recognizes daily / weekday / weekly / monthly", () => {
    expect(parseCron("0 7 * * *")).toEqual({
      frequency: "daily",
      time: "07:00",
    });
    expect(parseCron("0 9 * * 1-5")).toEqual({
      frequency: "weekday",
      time: "09:00",
    });
    expect(parseCron("15 8 * * 3")).toEqual({
      frequency: "weekly",
      time: "08:15",
      dayOfWeek: "3",
    });
    expect(parseCron("0 6 15 * *")).toEqual({
      frequency: "monthly",
      time: "06:00",
      dayOfMonth: "15",
    });
  });

  it("unrecognized expressions fall back to custom", () => {
    expect(parseCron("*/5 * * * *")).toEqual({ frequency: "custom" });
    expect(parseCron("0 0 1 1 *")).toEqual({ frequency: "custom" }); // month pinned
    expect(parseCron("not a cron")).toEqual({ frequency: "custom" });
  });
});

describe("option constants", () => {
  it("time options cover the day in half-hour steps with 12h labels", () => {
    expect(TIME_OPTIONS).toHaveLength(48);
    expect(TIME_OPTIONS[0]).toEqual({ value: "00:00", label: "12:00 AM" });
    expect(TIME_OPTIONS).toContainEqual({ value: "13:30", label: "1:30 PM" });
  });

  it("day-of-month is limited to 1–28", () => {
    expect(DAYS_OF_MONTH).toHaveLength(28);
    expect(DAYS_OF_MONTH[0]).toEqual({ value: "1", label: "1st" });
    expect(DAYS_OF_MONTH[1]).toEqual({ value: "2", label: "2nd" });
  });
});
