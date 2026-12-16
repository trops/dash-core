/**
 * Dashboard settings pages' theming pins (DASH-289, superseding the
 * Providers/Listeners tab pins): every page sits on the window's surface
 * and draws its lists in dash-react's outline Card (a flat hairline box on
 * the well fill, as the mockup), never in Card2, whose contrasting fill
 * read as "a different window". Nothing on a page scrolls on its own: the
 * page scrolls (design guide "no scroll inside a scroll").
 */
const fs = require("fs");
const path = require("path");

const read = (rel) => fs.readFileSync(path.join(__dirname, rel), "utf8");
const PAGES = {
  Providers: read("SettingsPages/ProvidersPage.js"),
  Listeners: read("SettingsPages/ListenersPage.js"),
  General: read("SettingsPages/GeneralPage.js"),
  Notifications: read("SettingsPages/NotificationsPage.js"),
  Dependencies: read("SettingsPages/DependenciesPage.js"),
  Widgets: read("WidgetsTab.js"),
  Permissions: read("PermissionsTab.js"),
  // DASH-334: the Bots page is Team.
  Team: read("SettingsPages/TeamPage.js"),
};

describe("Dashboard settings pages — theming", () => {
  for (const [name, src] of Object.entries(PAGES)) {
    it(`${name}: no Card2 wrapper`, () => {
      expect(src).not.toMatch(/<Card2\b/);
    });
    it(`${name}: nothing scrolls inside the page`, () => {
      expect(src).not.toMatch(/overflow-y-auto|overflow-auto/);
    });
  }

  for (const name of [
    "Providers",
    "Listeners",
    "Notifications",
    "Dependencies",
    "Widgets",
    "Team",
  ]) {
    it(`${name}: its list is an outline Card`, () => {
      expect(PAGES[name]).toMatch(/<Card\s[^>]*?variant="outline"/);
    });
  }

  // Wiring (was Listeners, DASH-333): the screen map draws two outline
  // cards side by side, "When this happens" and "Tell these", the second
  // pinned while the page scrolls.
  it("Listeners (Wiring): two outline cards side by side, the second pinned", () => {
    expect(PAGES.Listeners).toMatch(/grid grid-cols-2/);
    expect(PAGES.Listeners).toMatch(/title="When this happens"/);
    expect(PAGES.Listeners).toMatch(/title="Tell these"/);
    expect(PAGES.Listeners).toMatch(/sticky top-0/);
  });

  for (const name of ["Providers", "Widgets"]) {
    it(`${name}: two columns in one box, the detail pinned`, () => {
      expect(PAGES[name]).toMatch(/grid grid-cols-\d/);
      expect(PAGES[name]).toMatch(/sticky top-0/);
      // overflow-clip keeps the rounded box without making it a scroll
      // container (overflow-hidden would unpin the detail).
      expect(PAGES[name]).toMatch(/className="overflow-clip"/);
    });
  }
});
