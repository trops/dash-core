import {
  themeRows,
  filterThemes,
  groupThemes,
  themeKind,
  duplicateTheme,
  paint,
  canPublishTheme,
} from "./themeSummary";

describe("canPublishTheme", () => {
  it("a theme the user made, or one they published before", () => {
    expect(canPublishTheme({ name: "Mine" })).toBe(true);
    expect(
      canPublishTheme({
        _registryMeta: {
          packageName: "trops/ocean",
          lastPublishedVersion: "1.0.1",
        },
      }),
    ).toBe(true);
    expect(
      canPublishTheme({
        _registryMeta: { packageName: "trops/ocean" },
        registryRef: { package: "@trops/ocean", origin: "published" },
      }),
    ).toBe(true);
  });

  it("not one installed from the registry", () => {
    expect(
      canPublishTheme({
        _registryMeta: { source: "registry", packageName: "alice/ocean" },
      }),
    ).toBe(false);
    expect(
      canPublishTheme({ name: "x" }, { _registryMeta: { source: "registry" } }),
    ).toBe(false);
  });
});

const themes = {
  "theme-a": { name: "Aurora", primary: "indigo" },
  "theme-b": { name: "Bravo", primary: "sky" },
  "theme-c": { name: "Coral", primary: "rose" },
  "theme-d": { primary: "gray" },
};
const workspaces = [
  { id: 1, name: "Kitchen Sink", themeKey: "theme-b" },
  { id: 2, name: "Mail", themeKey: "theme-b" },
  { id: 3, name: "Plain" },
];

describe("themeRows (app-navigation NAV-009 AC1)", () => {
  const rows = themeRows(themes, { appThemeKey: "theme-c", workspaces });

  it("lists the app theme first, then A-Z by name (key when unnamed)", () => {
    expect(rows.map((r) => r.key)).toEqual([
      "theme-c",
      "theme-a",
      "theme-b",
      "theme-d",
    ]);
    expect(rows[3].name).toBe("theme-d");
  });

  it("marks the app theme and the dashboards using each theme", () => {
    expect(rows[0].isApp).toBe(true);
    expect(rows[1].isApp).toBe(false);
    expect(rows[2].usedBy).toEqual([
      { workspaceId: 1, workspaceName: "Kitchen Sink" },
      { workspaceId: 2, workspaceName: "Mail" },
    ]);
    expect(rows[1].usedBy).toEqual([]);
  });

  it("is empty without themes", () => {
    expect(themeRows(null, {})).toEqual([]);
  });
});

describe("filterThemes (NAV-009 AC1)", () => {
  const rows = themeRows(themes, { appThemeKey: "theme-c", workspaces });
  const keys = (out) => out.map((r) => r.key);

  it("searches names", () => {
    expect(keys(filterThemes(rows, { query: "BRA" }))).toEqual(["theme-b"]);
  });

  it("All / Yours / Marketplace: where each came from (DASH-304)", () => {
    const rawThemes = {
      "theme-b": {
        registryRef: { package: "@ann/bravo", origin: "installed" },
      },
    };
    expect(
      keys(filterThemes(rows, { source: "marketplace", rawThemes })),
    ).toEqual(["theme-b"]);
    expect(keys(filterThemes(rows, { source: "yours", rawThemes }))).toEqual([
      "theme-c",
      "theme-a",
      "theme-d",
    ]);
    expect(keys(filterThemes(rows, { source: "all", rawThemes }))).toHaveLength(
      4,
    );
  });
});

describe("groupThemes (DASH-304)", () => {
  it("In use = the app theme or used by a dashboard; then Not used", () => {
    const rows = themeRows(themes, { appThemeKey: "theme-c", workspaces });
    const groups = groupThemes(rows);
    expect(groups.map((g) => g.label)).toEqual(["In use", "Not used"]);
    expect(groups[0].items.map((r) => r.key)).toEqual(["theme-c", "theme-b"]);
    expect(groups[1].items.map((r) => r.key)).toEqual(["theme-a", "theme-d"]);
  });

  it("leaves an empty group out", () => {
    expect(groupThemes([])).toEqual([]);
  });
});

describe("themeKind (DASH-304)", () => {
  it("yours, yours · published, or marketplace", () => {
    expect(themeKind({ name: "Mine" })).toBe("yours");
    expect(
      themeKind({
        registryRef: { package: "@me/mine", origin: "published" },
      }),
    ).toBe("yours · published");
    expect(
      themeKind({
        registryRef: { package: "@ann/dusk", origin: "installed" },
      }),
    ).toBe("marketplace");
  });
});

describe("duplicateTheme (NAV-009 AC3)", () => {
  it("copies the raw theme under a new key and name, without registry metadata", () => {
    const raw = {
      id: "theme-b",
      name: "Bravo",
      primary: "sky",
      dark: { "bg-primary-dark": "bg-sky-900" },
      _registryMeta: { package: "@trops/bravo" },
      registryRef: {
        package: "@trops/bravo",
        kind: "theme",
        version: "1.0.0",
        origin: "installed",
      },
    };
    const { key, theme } = duplicateTheme(raw, "theme-b", 1234);
    expect(key).toBe("theme-1234");
    expect(theme).toEqual({
      id: "theme-1234",
      name: "Bravo (Copy)",
      primary: "sky",
      dark: { "bg-primary-dark": "bg-sky-900" },
      // Still credited to the theme it copies (publishing it is a remix).
      remixedFrom: { package: "@trops/bravo", version: "1.0.0" },
    });
    // A real copy — editing it leaves the original alone.
    theme.dark["bg-primary-dark"] = "x";
    expect(raw.dark["bg-primary-dark"]).toBe("bg-sky-900");
  });

  it("a copy of the user's own published theme has nothing to credit", () => {
    const own = {
      name: "Mine",
      _registryMeta: {
        packageName: "trops/mine",
        lastPublishedVersion: "1.2.0",
      },
      registryRef: { package: "@trops/mine", origin: "published" },
    };
    expect(duplicateTheme(own, "Mine", 1).theme.remixedFrom).toBeUndefined();
  });

  it("names an unnamed theme after its key", () => {
    expect(duplicateTheme({}, "theme-d", 1).theme.name).toBe("theme-d (Copy)");
  });
});

describe("paint", () => {
  it("returns the token's colour as an inline style value", () => {
    const variant = { cssValue: { "bg-primary-dark": "#312e81" } };
    expect(paint(variant, "bg-primary-dark")).toBe("#312e81");
    expect(paint(variant, "bg-primary-light")).toBeUndefined();
    expect(paint(undefined, "bg-primary-dark")).toBeUndefined();
  });
});
