/**
 * refuseNonWidgets — a downloaded package is only installed as widgets when
 * it is one. A dashboard lists the widgets it uses, so it can look like one;
 * installed as widgets it leaves an empty package behind.
 */
const fs = require("fs");
const path = require("path");

const KINDS = ["dashboard", "theme"];

/** @throws when the package's manifest says it's a dashboard or a theme */
function refuseNonWidgets(folder) {
  let manifest;
  try {
    manifest = JSON.parse(
      fs.readFileSync(path.join(folder, "manifest.json"), "utf8"),
    );
  } catch (_e) {
    return; // not every widget package has one
  }
  const type = String((manifest && manifest.type) || "").toLowerCase();
  if (!KINDS.includes(type)) return;
  const name = manifest.displayName || manifest.name || "This package";
  throw new Error(
    `${name} is a ${type}, not widgets. Add it from + › ${type === "theme" ? "Theme" : "Dashboard"}.`,
  );
}

module.exports = { refuseNonWidgets };
