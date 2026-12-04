"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  changedDefaults,
  copiesOf,
  withCopies,
  defaultChangesOf,
} = require("./widgetDefaults");

const V1 = `export default {
  component: FsProbe,
  type: "widget",
  userConfig: {
    folder: { type: "text", defaultValue: "Alpha", displayName: "Folder" },
    label: { type: "text", defaultValue: "Read v1", displayName: "Button label" },
  },
};`;
const V2 = V1.replace('"Read v1"', '"Read v2"');

describe("changedDefaults (DASH-252)", () => {
  it("names each setting whose default changed", () => {
    assert.deepEqual(changedDefaults(V1, V2), [
      { key: "label", label: "Button label", from: "Read v1", to: "Read v2" },
    ]);
  });
  it("nothing changed, or unreadable: none", () => {
    assert.deepEqual(changedDefaults(V1, V1), []);
    assert.deepEqual(changedDefaults("not js {", V2), []);
    assert.deepEqual(
      changedDefaults(V1, V1.replace(/label: [^\n]+\n/, "")),
      [],
    );
  });
});

describe("copies on dashboards", () => {
  const ws = [
    {
      id: 1,
      layout: [
        { id: 2, component: "e2e.fsprobe.FsProbe", userPrefsSet: [] },
        { id: 3, component: "FsProbe", userPrefsSet: ["label"] },
        { id: 4, component: "Clock" },
      ],
      pages: [
        {
          layout: [
            { id: 2, component: "e2e.fsprobe.FsProbe", userPrefsSet: [] },
          ],
        },
      ],
    },
  ];
  it("every copy once, the bare name too", () => {
    assert.deepEqual(
      copiesOf(ws, "e2e.fsprobe.FsProbe").map((c) => c.id),
      [2, 3],
    );
  });
  it("who follows the new default and who keeps theirs", () => {
    const [c] = withCopies(
      [{ key: "label", label: "Button label", from: "Read v1", to: "Read v2" }],
      copiesOf(ws, "e2e.fsprobe.FsProbe"),
    );
    assert.equal(c.follow, 1);
    assert.equal(c.keep, 1);
  });
  it("defaultChangesOf reads both configs and the dashboards", async () => {
    const deps = {
      previewConfig: async ({ draft }) => ({ configCode: draft ? V2 : V1 }),
      workspaces: () => ws,
    };
    const out = await defaultChangesOf(deps, {
      draft: "d1",
      component: "e2e.fsprobe.FsProbe",
    });
    assert.deepEqual(out, [
      {
        key: "label",
        label: "Button label",
        from: "Read v1",
        to: "Read v2",
        follow: 1,
        keep: 1,
      },
    ]);
    assert.deepEqual(
      await defaultChangesOf({}, { draft: "d", component: "x" }),
      [],
    );
    const broken = {
      previewConfig: async () => {
        throw new Error("x");
      },
    };
    assert.deepEqual(
      await defaultChangesOf(broken, { draft: "d", component: "x" }),
      [],
    );
  });
});

describe("ownSettings: a preview starts from what the copy owns (DASH-252)", () => {
  const { ownSettings } = require("./widgetDefaults");
  it("drops a value that only holds the default it follows", () => {
    assert.deepEqual(
      ownSettings({
        userPrefs: { folder: "Alpha", label: "Read v2" },
        userPrefsDefaults: { folder: "Alpha", label: "Read v2" },
        userPrefsSet: [],
      }),
      {},
    );
  });
  it("keeps what the user set, even when it equals the default", () => {
    assert.deepEqual(
      ownSettings({
        userPrefs: { folder: "Beta", label: "Read v2" },
        userPrefsDefaults: { folder: "Alpha", label: "Read v2" },
        userPrefsSet: ["label"],
      }),
      { folder: "Beta", label: "Read v2" },
    );
  });
  it("a copy saved before defaults were tracked keeps everything", () => {
    assert.deepEqual(ownSettings({ userPrefs: { label: "Read v2" } }), {
      label: "Read v2",
    });
    assert.equal(ownSettings({}), null);
  });
});
