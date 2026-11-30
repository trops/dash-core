#!/usr/bin/env node
/**
 * plan-files (DASH-209): the Planner's file list leaves room for the work.
 *
 * dash/max-lines (scripts/eslint-rules/maxLines.js) fails a source file
 * over 800 lines, or over its cap, and the Coder may change only the files
 * the plan names. So when a planned source file is nearly full, the plan
 * must also name a new source file for the new code. This check reads the
 * plan's `files` and fails when one has under ROOM_NEEDED lines of room
 * and the plan names no new source file.
 *
 * Input: the Planner's answer in $DASH_INPUT (or stdin), its last ```json
 * block holding `files`. Runs in the job's workspace (DASH_WORKSPACE).
 * Exit 0 passes; the last line is {"reason", "details"}.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOM_NEEDED = 30;
const root = process.env.DASH_WORKSPACE || process.cwd();

// The limits, from the workspace's rule (fallbacks if it has none).
function limits() {
  try {
    const m = require(path.join(root, "scripts/eslint-rules/maxLines.js"));
    const caps = m.readCaps(
      path.join(root, "scripts/eslint-rules/max-lines-caps.json"),
    );
    return { lineCount: m.lineCount, limitOf: (f) => m.limitOf(f, caps) };
  } catch (_e) {
    return {
      lineCount: (t) =>
        t ? t.split(/\r?\n/).length - (/\r?\n$/.test(t) ? 1 : 0) : 0,
      limitOf: () => 800,
    };
  }
}

function readInput() {
  let raw = process.env.DASH_INPUT || "";
  if (!raw) {
    try {
      raw = fs.readFileSync(0, "utf8");
    } catch (_e) {
      raw = "";
    }
  }
  let j = {};
  try {
    j = JSON.parse(raw);
  } catch (_e) {
    j = { answer: raw };
  }
  return String(j.answer || (j.input && j.input.answer) || "");
}

function planFiles(answer) {
  const blocks = [...answer.matchAll(/```json\s*([\s\S]*?)```/g)];
  try {
    const plan = JSON.parse(blocks.length ? blocks[blocks.length - 1][1] : "");
    return Array.isArray(plan.files) ? plan.files.map(String) : null;
  } catch (_e) {
    return null;
  }
}

const isSource = (f) =>
  /^(src|electron)\/.*\.jsx?$/.test(f) &&
  !/\.(test|stories)\.jsx?$|__mocks__|testUtils|setupTests/.test(f);

const done = (pass, reason, details) => {
  console.log(JSON.stringify({ reason, details }));
  process.exit(pass ? 0 : 1);
};

const files = planFiles(readInput());
if (!files) done(true, "The plan names no files (nothing to measure)", {});

const { lineCount, limitOf } = limits();
const sources = [...new Set(files.map((f) => f.replace(/^\.\//, "")))].filter(
  isSource,
);
const fresh = sources.filter((f) => !fs.existsSync(path.join(root, f)));
const sized = sources
  .filter((f) => !fresh.includes(f))
  .map((f) => {
    const lines = lineCount(fs.readFileSync(path.join(root, f), "utf8"));
    const limit = limitOf(f);
    return { file: f, lines, limit, room: limit - lines };
  });
const tight = sized.filter((s) => s.room < ROOM_NEEDED);

if (tight.length && !fresh.length) {
  done(
    false,
    `No room for the work in: ${tight
      .map(
        (s) =>
          `${s.file} (${s.lines} lines, most ${s.limit}: room for ${Math.max(s.room, 0)})`,
      )
      .join(
        "; ",
      )}. The repo's lint (dash/max-lines) will fail it, and the Coder may only change files you list. Put the new code in a new file next to it: add that file (and its test) to "files" and say in the steps what moves there.`,
    { tight, sized },
  );
}

done(
  true,
  sized.length
    ? `Room for the work: ${sized.map((s) => `${s.file} ${s.room}`).join(", ")}${
        fresh.length ? `; new: ${fresh.join(", ")}` : ""
      }`
    : "No existing source files in the plan",
  { sized, fresh },
);
