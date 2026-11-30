/**
 * dash/max-lines (DASH-209): a source file has at most MAX_LINES lines.
 *
 * Files that were already bigger when the rule came in have a cap in
 * max-lines-caps.json (their length then + ROOM). A cap only goes down:
 * scripts/maxLinesCaps.js --check-base fails when one rose or a file was
 * added (ci.sh runs it), and --update lowers caps after a file shrinks.
 *
 * Tests and stories are exempt (eslint.config.mjs turns the rule off there).
 * .dash/checks/plan-files uses the same limits to tell the Planner when a
 * file it plans to change has no room left.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const MAX_LINES = 800;
// How much a capped file may still grow, and what --update leaves it.
const ROOM = 50;
const CAPS_FILE = path.join(__dirname, "max-lines-caps.json");

/** Lines in a text, as `wc -l` would count a file that ends in a newline. */
function lineCount(text) {
  const t = String(text || "");
  if (!t) return 0;
  return t.split(/\r?\n/).length - (/\r?\n$/.test(t) ? 1 : 0);
}

/** { "path/from/repo/root.js": cap } */
function readCaps(file = CAPS_FILE) {
  try {
    const caps = JSON.parse(fs.readFileSync(file, "utf8"));
    return caps && typeof caps === "object" ? caps : {};
  } catch (_e) {
    return {};
  }
}

/** The most lines `rel` may have. */
function limitOf(rel, caps = readCaps()) {
  const cap = caps[String(rel).split(path.sep).join("/")];
  return typeof cap === "number" && cap > MAX_LINES ? cap : MAX_LINES;
}

const rule = {
  meta: {
    type: "suggestion",
    docs: {
      description: `A source file has at most ${MAX_LINES} lines (bigger ones: their cap)`,
    },
    schema: [],
    messages: {
      tooLong:
        "{{file}} has {{lines}} lines; the most it may have is {{limit}}{{why}}. Put the new code in a new file next to it (a helper module or component), not here.",
    },
  },
  create(context) {
    const filename = context.filename || context.getFilename();
    const cwd = context.cwd || (context.getCwd && context.getCwd()) || "";
    const rel = path.relative(cwd, filename).split(path.sep).join("/");
    return {
      Program(node) {
        const source = context.sourceCode || context.getSourceCode();
        const lines = lineCount(source.text);
        const limit = limitOf(rel);
        if (lines <= limit) return;
        context.report({
          node,
          loc: { line: 1, column: 0 },
          messageId: "tooLong",
          data: {
            file: rel,
            lines: String(lines),
            limit: String(limit),
            why:
              limit > MAX_LINES
                ? ` (its cap in scripts/eslint-rules/max-lines-caps.json)`
                : "",
          },
        });
      },
    };
  },
};

module.exports = {
  MAX_LINES,
  ROOM,
  CAPS_FILE,
  lineCount,
  readCaps,
  limitOf,
  rule,
};
