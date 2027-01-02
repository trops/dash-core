import { needsByDashboard, syncShown } from "./shownDashboard";

const WS = [
  { id: 1, name: "Code Factory" },
  { id: 2, name: "Probe" },
];

describe("shownDashboard (DASH-292: one dashboard shown, no tabs)", () => {
  it("takes fresh data for the shown dashboard", () => {
    const shown = { id: 1, name: "Old", workspace: { id: 1, name: "Old" } };
    expect(syncShown(shown, WS)).toEqual({
      id: 1,
      name: "Code Factory",
      workspace: WS[0],
    });
  });

  it("a deleted dashboard stops showing; an unsaved one stays", () => {
    const shown = { id: 9, name: "Gone", workspace: { id: 9 } };
    expect(syncShown(shown, WS)).toBeNull();
    expect(syncShown(shown, WS, true)).toBe(shown);
    expect(syncShown(null, WS)).toBeNull();
  });

  it("counts what needs you on each dashboard", () => {
    expect(
      needsByDashboard([
        { dashboard: "1" },
        { dashboard: "1" },
        { dashboard: "2" },
        { dashboard: null },
        null,
      ]),
    ).toEqual({ 1: 2, 2: 1 });
  });
});
