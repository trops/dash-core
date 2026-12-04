/**
 * A revised widget's new setting defaults reach the copies already on
 * dashboards (DASH-181): an untouched setting follows the new default, one
 * the user set is kept and offered the new one, a removed field is fine.
 */
import {
  applyDefaultChanges,
  answerDefaultChange,
  markUserSet,
  defaultChangeText,
  defaultChangeSummary,
  ownPrefs,
} from "./defaultChanges";

const V1 = {
  buttonLabel: {
    type: "text",
    displayName: "Button label",
    defaultValue: "Send to Lead",
  },
  title: { type: "text", displayName: "Title", defaultValue: "Tickets" },
};
const V2 = {
  buttonLabel: {
    type: "text",
    displayName: "Button label",
    defaultValue: "Add factory-dash",
  },
  title: { type: "text", displayName: "Title", defaultValue: "Tickets" },
};

describe("applyDefaultChanges", () => {
  test("an unchanged value follows the new default", () => {
    const r = applyDefaultChanges({
      userConfig: V2,
      userPrefs: { buttonLabel: "Send to Lead", title: "Tickets" },
      savedPrefs: { buttonLabel: "Send to Lead", title: "Tickets" },
      recorded: { buttonLabel: "Send to Lead", title: "Tickets" },
    });
    expect(r.userPrefs.buttonLabel).toBe("Add factory-dash");
    expect(r.updated).toEqual(["buttonLabel"]);
    expect(r.userPrefsDefaults.buttonLabel).toBe("Add factory-dash");
    expect(r.defaultChanges).toEqual([]);
  });

  test("a value the user changed is kept and flagged", () => {
    const r = applyDefaultChanges({
      userConfig: V2,
      userPrefs: { buttonLabel: "Ship it", title: "Tickets" },
      savedPrefs: { buttonLabel: "Ship it", title: "Tickets" },
      recorded: { buttonLabel: "Send to Lead", title: "Tickets" },
    });
    expect(r.userPrefs.buttonLabel).toBe("Ship it");
    expect(r.defaultChanges).toEqual([
      {
        key: "buttonLabel",
        label: "Button label",
        value: "Ship it",
        from: "Send to Lead",
        to: "Add factory-dash",
      },
    ]);
    // Offered again until answered.
    expect(r.userPrefsDefaults.buttonLabel).toBe("Send to Lead");
  });

  test("typed the same text as the old default: still theirs", () => {
    const r = applyDefaultChanges({
      userConfig: V2,
      userPrefs: { buttonLabel: "Send to Lead" },
      savedPrefs: { buttonLabel: "Send to Lead" },
      recorded: { buttonLabel: "Send to Lead" },
      userSet: ["buttonLabel"],
    });
    expect(r.userPrefs.buttonLabel).toBe("Send to Lead");
    expect(r.defaultChanges).toHaveLength(1);
  });

  test("no record yet (saved before this): recorded now, nothing changed", () => {
    const r = applyDefaultChanges({
      userConfig: V2,
      userPrefs: { buttonLabel: "Send to Lead" },
      savedPrefs: { buttonLabel: "Send to Lead" },
    });
    expect(r.userPrefs.buttonLabel).toBe("Send to Lead");
    expect(r.userPrefsDefaults).toEqual({
      buttonLabel: "Add factory-dash",
      title: "Tickets",
    });
  });

  test("removed or renamed fields don't crash, and drop out of the record", () => {
    const r = applyDefaultChanges({
      userConfig: { label: { type: "text", defaultValue: "Go" } },
      userPrefs: { buttonLabel: "Send to Lead", label: "Go" },
      savedPrefs: { buttonLabel: "Send to Lead" },
      recorded: { buttonLabel: "Send to Lead" },
    });
    expect(r.userPrefsDefaults).toEqual({ label: "Go" });
    expect(r.defaultChanges).toEqual([]);
    expect(applyDefaultChanges()).toMatchObject({
      updated: [],
      defaultChanges: [],
    });
  });
});

describe("answering and marking", () => {
  const change = {
    key: "buttonLabel",
    label: "Button label",
    value: "Ship it",
    from: "Send to Lead",
    to: "Add factory-dash",
  };
  test("Use the new one: takes it and follows defaults again", () => {
    const r = answerDefaultChange(
      {
        userPrefs: { buttonLabel: "Ship it" },
        userPrefsDefaults: { buttonLabel: "Send to Lead" },
        userPrefsSet: ["buttonLabel", "title"],
      },
      change,
      true,
    );
    expect(r).toEqual({
      userPrefs: { buttonLabel: "Add factory-dash" },
      userPrefsDefaults: { buttonLabel: "Add factory-dash" },
      userPrefsSet: ["title"],
    });
  });
  test("Keep mine: kept, not offered again", () => {
    const r = answerDefaultChange(
      { userPrefs: { buttonLabel: "Ship it" }, userPrefsSet: ["buttonLabel"] },
      change,
      false,
    );
    expect(r.userPrefs.buttonLabel).toBe("Ship it");
    expect(r.userPrefsDefaults.buttonLabel).toBe("Add factory-dash");
    expect(r.userPrefsSet).toEqual(["buttonLabel"]);
  });
  test("markUserSet and the words", () => {
    expect(markUserSet(undefined, "a")).toEqual(["a"]);
    expect(markUserSet(["a"], "a")).toEqual(["a"]);
    expect(defaultChangeText(change)).toBe(
      "Your Button label is still 'Ship it'; the new default is 'Add factory-dash'.",
    );
  });
});

describe("defaultChangeSummary (DASH-252)", () => {
  const c = {
    key: "label",
    label: "Button label",
    from: "Read v1",
    to: "Read v2",
  };
  test("who follows, who keeps theirs", () => {
    expect(defaultChangeSummary([{ ...c, follow: 1, keep: 2 }])).toEqual([
      "Button label now defaults to 'Read v2' (was 'Read v1'): 1 copy shows it now; 2 keep their own values and offer the new one in their settings.",
    ]);
    expect(defaultChangeSummary([{ ...c, follow: 3, keep: 0 }])).toEqual([
      "Button label now defaults to 'Read v2' (was 'Read v1'): 3 copies show it now.",
    ]);
  });
  test("not placed anywhere, or nothing given", () => {
    expect(defaultChangeSummary([{ ...c, follow: 0, keep: 0 }])).toEqual([
      "Button label now defaults to 'Read v2' (was 'Read v1'). It isn't on a dashboard yet.",
    ]);
    expect(defaultChangeSummary()).toEqual([]);
  });
});

describe("ownPrefs: a change starts from what the copy owns (DASH-252)", () => {
  test("a value that only holds the default it follows is left out", () => {
    expect(
      ownPrefs({
        userPrefs: { folder: "Alpha", label: "Read v2" },
        userPrefsDefaults: { folder: "Alpha", label: "Read v2" },
        userPrefsSet: ["folder"],
      }),
    ).toEqual({ folder: "Alpha" });
  });
  test("saved before defaults were tracked: everything; none: null", () => {
    expect(ownPrefs({ userPrefs: { label: "x" } })).toEqual({ label: "x" });
    expect(ownPrefs({})).toBeNull();
  });
});
