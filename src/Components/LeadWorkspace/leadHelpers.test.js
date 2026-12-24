/** The outputs column's Expand (useLeadContacts: dragged 320–900). */
import { expandedWidth, SIDE_MAX, SIDE_MIN } from "./leadHelpers";

describe("expandedWidth", () => {
  const was = window.innerWidth;
  afterEach(() => {
    window.innerWidth = was;
  });

  test("half the window", () => {
    window.innerWidth = 2560;
    expect(expandedWidth(SIDE_MIN)).toBe(1280);
    // A column dragged wide still grows (John, 2026-12-24).
    expect(expandedWidth(868)).toBe(1280);
  });

  test("never narrower than the user dragged it", () => {
    window.innerWidth = 1440;
    expect(expandedWidth(SIDE_MAX)).toBe(SIDE_MAX);
  });
});
