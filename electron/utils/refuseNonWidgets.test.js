const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { tempDir } = require("../testUtils/tempDir");
const { refuseNonWidgets } = require("./refuseNonWidgets");

const folder = (manifest) => {
  const dir = tempDir("refuse-");
  if (manifest)
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
  return dir;
};

test("a dashboard is refused by name, even though it lists widgets", () => {
  const dir = folder({
    type: "dashboard",
    displayName: "Kitchen Sink",
    widgets: [{ name: "SlackWidget" }],
  });
  assert.throws(
    () => refuseNonWidgets(dir),
    /Kitchen Sink is a dashboard, not widgets\. Add it from \+ › Dashboard\./,
  );
});

test("a theme is refused", () => {
  assert.throws(() => refuseNonWidgets(folder({ type: "theme" })), /theme/);
});

test("widget packages, and ones that don't say, go through", () => {
  refuseNonWidgets(folder({ type: "widget" }));
  refuseNonWidgets(folder({ name: "old" }));
  refuseNonWidgets(folder(null));
});

test("the registry download checks before the package is put in place", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "..", "widgetRegistry.js"),
    "utf8",
  );
  assert.match(
    src,
    /zip\.extractAllTo\(staged, true\);\s*refuseNonWidgets\(staged\);/,
  );
});
