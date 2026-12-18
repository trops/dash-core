/**
 * Buttons take their size from dash-react (`size="sm"` 28px, default 36px),
 * never from a hand-set `padding` prop. dash-react ignored `padding` until
 * DASH-284; now it applies and skips the standard heights, so one-off
 * padding would make buttons drift from the mockups again (DASH-285).
 */
const fs = require("fs");
const path = require("path");

const BUTTON_WITH_PADDING = /<Button\d?\b[^>]*?\bpadding=/gs;

// Files allowed a padding prop, each with why. The lead's icon in the right
// sidebar is an avatar that is the whole button (no padding), as the screen
// map's LeadDock draws it (dash-react Frame.js, padding "p-0"; DASH-330).
const ALLOWED = {
  [path.join("Components", "PlannerRail", "LeadDock.js")]:
    "the lead's avatar is the whole button (screen map LeadDock)",
};

function sources(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules") out.push(...sources(full));
    } else if (/\.js$/.test(e.name) && !/\.test\.js$/.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("Buttons use dash-react sizes, not padding", () => {
  test("no Button, Button2 or Button3 passes a padding prop", () => {
    const offenders = [];
    for (const file of sources(__dirname)) {
      if (ALLOWED[path.relative(__dirname, file)]) continue;
      const src = fs.readFileSync(file, "utf8");
      for (const m of src.matchAll(BUTTON_WITH_PADDING)) {
        const line = src.slice(0, m.index).split("\n").length;
        offenders.push(`${path.relative(__dirname, file)}:${line}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
