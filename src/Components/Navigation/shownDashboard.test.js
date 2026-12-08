import { needsByDashboard, restoreShown, syncShown } from "./shownDashboard";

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

  it("restores the dashboard that was shown, else the last one still there", () => {
    expect(restoreShown({ openTabIds: [1, 2], activeTabId: 1 }, WS)).toBe(
      WS[0],
    );
    // A session saved with a page tab active (before DASH-292).
    expect(
      restoreShown(
        { openTabIds: [2, "page:bots"], activeTabId: "page:bots" },
        WS,
      ),
    ).toBe(WS[1]);
    expect(restoreShown({ openTabIds: [7], activeTabId: 7 }, WS)).toBeNull();
    expect(restoreShown(null, WS)).toBeNull();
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
