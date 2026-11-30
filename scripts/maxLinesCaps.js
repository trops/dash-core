#!/usr/bin/env node
/**
 * The caps of dash/max-lines (DASH-209): files that were already over
 * 800 lines, each with the most lines it may have. Caps only go down.
 *
 *   node scripts/maxLinesCaps.js --check-base origin/master
 *       fail if a cap rose, or a file got a cap, since that ref (ci.sh)
 *   node scripts/maxLinesCaps.js --update
 *       after you shrink a file: lower its cap to its length + 50 (never
 *       up), and drop files back under 800
 *
 * Never raise a cap or add a file to make a change pass: put the new code
 * in a new file. A person who has decided otherwise edits the JSON by hand
 * and says why in the PR; ci.sh still shows the rise.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const {
  MAX_LINES,
  ROOM,
  CAPS_FILE,
  lineCount,
  readCaps,
} = require("./eslint-rules/maxLines");

const ROOT = path.resolve(__dirname, "..");
const CAPS_REL = path.relative(ROOT, CAPS_FILE).split(path.sep).join("/");

/** Caps that rose or are new in `now` vs `base`. -> [{file, base, now}] */
function rises(base, now) {
  const out = [];
  for (const [file, cap] of Object.entries(now || {})) {
    const was = (base || {})[file];
    if (typeof was !== "number" || cap > was) {
      out.push({ file, base: typeof was === "number" ? was : null, now: cap });
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Lowered caps: each file's length + ROOM when that's lower; files gone or
 * back under MAX_LINES are dropped. `linesOf(file)` -> number | null.
 */
function lowered(caps, linesOf) {
  const out = {};
  for (const file of Object.keys(caps || {}).sort()) {
    const lines = linesOf(file);
    if (lines === null || lines <= MAX_LINES) continue;
    out[file] = Math.min(caps[file], lines + ROOM);
  }
  return out;
}

function capsAt(ref, root = ROOT) {
  let text;
  try {
    text = execFileSync("git", ["show", `${ref}:${CAPS_REL}`], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch (_e) {
    // The ref has no caps file: the rule isn't there yet.
    return null;
  }
  try {
    return JSON.parse(text) || {};
  } catch (_e) {
    return {};
  }
}

function linesOnDisk(file, root = ROOT) {
  try {
    return lineCount(fs.readFileSync(path.join(root, file), "utf8"));
  } catch (_e) {
    return null;
  }
}

function writeCaps(caps, file = CAPS_FILE) {
  fs.writeFileSync(file, `${JSON.stringify(caps, null, 2)}\n`);
}

function main(argv) {
  const at = argv.indexOf("--check-base");
  if (at !== -1) {
    const ref = argv[at + 1] || "origin/master";
    const base = capsAt(ref);
    if (base === null) {
      console.log(`max-lines caps: ${ref} has none yet (they start here)`);
      return 0;
    }
    const up = rises(base, readCaps());
    if (!up.length) {
      console.log(`max-lines caps: none rose since ${ref}`);
      return 0;
    }
    console.error(`max-lines caps rose since ${ref} (${CAPS_REL}):`);
    for (const r of up) {
      console.error(
        `  ${r.file}: ${r.base === null ? "new" : r.base} → ${r.now}`,
      );
    }
    console.error(
      "\nCaps only go down. Put the new code in a new file instead of growing a big one.",
    );
    return 1;
  }
  if (argv.includes("--update")) {
    const before = readCaps();
    const after = lowered(before, (f) => linesOnDisk(f));
    writeCaps(after);
    const changed = Object.keys(before).filter((f) => before[f] !== after[f]);
    console.log(
      changed.length
        ? `max-lines caps lowered or dropped: ${changed.join(", ")}`
        : "max-lines caps: nothing to lower",
    );
    return 0;
  }
  console.error(
    "Usage: node scripts/maxLinesCaps.js --check-base <ref> | --update",
  );
  return 2;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { rises, lowered, capsAt, main };
