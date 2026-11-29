/**
 * commandOutput.js — a bot's long command output, where the failure is
 * (DASH-183).
 *
 * Claude Code shows a bot only the start of a long command's output: a
 * failed command's first ~10,000 characters, a passing one's first 30,000
 * (past that, a short preview and a file the bot's folders don't reach).
 * A failed `npm run ci` prints its failure and summary at the END, so the
 * bot never saw why it failed.
 *
 * So the agent engine runs each Bash command with its output also copied
 * to a file of the run's own (wrapCommand: the same command, in the same
 * shell, so `cd` still carries over and the exit code is the command's).
 * When the command is done, the full output is read back (readOutput), and
 * when it was too long for the bot to see whole, the bot is told its end
 * and the lines that mark a failure, and that the middle was cut
 * (longOutputNote). The job log keeps the full output (logOutput), so the
 * user can read and copy all of it.
 *
 * Pure but for the file helpers; no Electron.
 */
"use strict";

const fs = require("fs");
const path = require("path");

// What Claude Code shows the bot inline: a failed command's first ~10,000
// characters; a passing one's first 30,000. A bit under each, so an
// output near the limit still gets its end.
const SHOWN_FAILED = 9000;
const SHOWN_PASSED = 28000;
// What the bot is told about a long output.
const TAIL_LINES = 60;
const MAX_FAILURE_LINES = 30;
const MAX_LINE = 400;
// The most of one output read back (its end).
const MAX_READ = 4 * 1024 * 1024;

// Lines that say something failed: jest, node --test (TAP), mocha, npm,
// tsc/eslint, a thrown error, an exit code.
const FAILURE_MARKERS = [
  /\bFAIL(ED)?\b/,
  /^\s*not ok\b/,
  /\b\d+ (failing|failed)\b/i,
  /\bfailed\b.*\b(test|suite|check)s?\b/i,
  /\b([A-Z]\w*)?(Error|Exception)\b/,
  /\bERR!/,
  /[✕✗✖×]/,
  /\bexit(ed)? (with )?code [1-9]\d*/i,
  /\berror TS\d+/,
  /^\s*\d+:\d+\s+error\b/,
];
// Noise that only looks like a failure: jest's console.error/warn blocks
// (act() warnings) and lines saying nothing failed.
const NOT_FAILURE = [
  /console\.(error|warn)/,
  /\b0 (failing|failed)\b/i,
  /\bfail(ed|ures?)?:? 0\b/i,
  /^\s*# fail 0\b/,
];

/** Does this line mark a failure? */
function isFailureLine(line) {
  const l = String(line || "");
  if (!l.trim()) return false;
  if (NOT_FAILURE.some((re) => re.test(l))) return false;
  return FAILURE_MARKERS.some((re) => re.test(l));
}

const cut = (l) =>
  l.length > MAX_LINE ? `${l.slice(0, MAX_LINE)}… (line cut)` : l;

/**
 * The lines that mark a failure, with their line numbers (1-based), at
 * most `max` — the same line said again is listed once.
 */
function failureLines(text, max = MAX_FAILURE_LINES) {
  const out = [];
  const seen = new Set();
  const lines = String(text || "").split("\n");
  for (let i = 0; i < lines.length && out.length < max; i++) {
    const l = lines[i].replace(/\s+$/, "");
    if (!isFailureLine(l)) continue;
    const key = l.trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ n: i + 1, text: cut(l) });
  }
  return out;
}

/**
 * What the bot is told when a command's output was too long to see whole,
 * or "" when it saw all of it: how long it was, the lines that mark a
 * failure, its last lines, and which lines were cut.
 *
 * @param {string} text   the command's full output
 * @param {{ failed?: boolean }} [opts]  did the command fail
 */
function longOutputNote(text, { failed = false } = {}) {
  const t = String(text || "").replace(/\s+$/, "");
  const shown = failed ? SHOWN_FAILED : SHOWN_PASSED;
  if (t.length <= shown) return "";
  const lines = t.split("\n");
  const total = lines.length;
  // About how many lines the bot saw: those in its first `shown` chars.
  const seen = t.slice(0, shown).split("\n").length;
  const from = Math.max(seen + 1, total - TAIL_LINES + 1);
  const tail = lines.slice(from - 1).map(cut);
  const fails = failureLines(t).filter((f) => f.n > seen && f.n < from);
  const kb = Math.round(t.length / 1024);
  const parts = [
    `Dash: this command printed ${total} lines (${kb} KB), too long to show whole: you were shown only its start (about lines 1–${seen}).`,
  ];
  if (from > seen + 1) {
    parts.push(
      `Lines ${seen + 1}–${from - 1} (${from - 1 - seen} lines) were cut from the middle.`,
    );
  }
  if (fails.length) {
    parts.push(
      `Lines in the cut part that mark a failure:\n${fails
        .map((f) => `  ${f.n}: ${f.text}`)
        .join("\n")}`,
    );
  }
  parts.push(
    `Its last ${tail.length} line${tail.length === 1 ? "" : "s"} (lines ${from}–${total}):\n${tail.join("\n")}`,
  );
  parts.push(
    "Don't run it again to see the rest: this is its end. Fix what failed, then run it again.",
  );
  return parts.join("\n\n");
}

/** A path as one single-quoted shell word. */
const shellQuote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/**
 * The command, its output also kept in `file`: run in the same shell
 * (braces, not a subshell), so `cd` still carries over to the next call;
 * then its output printed, in order, and the command's exit code given
 * back — Claude Code sees what it would have. (Not `tee` in a process
 * substitution: the shell doesn't wait for it, so the last lines could
 * come after Claude Code stopped reading.) A newline before the brace ends
 * a trailing # comment or a here-document. Null when it can't be wrapped:
 * a background command, one that ends with &, or on Windows.
 */
function wrapCommand(
  command,
  file,
  { background = false, platform = process.platform } = {},
) {
  if (typeof command !== "string" || !command.trim() || !file) return null;
  if (background || platform === "win32") return null;
  if (/&\s*$/.test(command) && !/&&\s*$/.test(command)) return null;
  const f = shellQuote(file);
  return `{ ${command}\n} > ${f} 2>&1; __dash_rc=$?; cat ${f}; (exit $__dash_rc)`;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A finished command's full output from its file, then the file removed;
 * "" when there's none. Waits (up to `settleMs`) until the file stops
 * growing, in case something the command started is still writing. Only the end of a huge output is read.
 */
async function readOutput(file, { settleMs = 1000, stepMs = 40 } = {}) {
  let size = -1;
  for (let waited = 0; waited <= settleMs; waited += stepMs) {
    let now;
    try {
      now = fs.statSync(file).size;
    } catch (_e) {
      return "";
    }
    if (now === size) break;
    size = now;
    await wait(stepMs);
  }
  let text = "";
  try {
    const fd = fs.openSync(file, "r");
    try {
      const len = Math.min(size, MAX_READ);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      text = buf.toString("utf8");
      if (size > len)
        text = `…(the first ${size - len} bytes weren't kept)\n${text}`;
    } finally {
      fs.closeSync(fd);
    }
  } catch (_e) {
    text = "";
  }
  try {
    fs.unlinkSync(file);
  } catch (_e) {
    /* gone already */
  }
  return text;
}

/**
 * What the job log keeps for a command: Claude Code's first line when it's
 * the exit code ("Exit code 1"), then the full output.
 */
function logOutput(shown, full) {
  const first = String(shown || "").split("\n", 1)[0];
  const body = String(full || "").replace(/\s+$/, "");
  return /^Exit code \d+/.test(first) ? `${first}\n${body}` : body;
}

/**
 * One run's captured commands: a folder of its own, a file per tool call.
 */
function createCapture(root) {
  const dir = path.join(
    root,
    `dash-bot-output-${process.pid}-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 8)}`,
  );
  let made = false;
  const full = new Map();
  return {
    dir,
    /** The file for a tool call's output (made on first use). */
    fileFor(toolUseId) {
      const id = String(toolUseId || "").replace(/[^A-Za-z0-9_-]/g, "");
      if (!id) return null;
      if (!made) {
        try {
          fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
          made = true;
        } catch (_e) {
          return null;
        }
      }
      return path.join(dir, `${id}.log`);
    },
    /** Keep / take a tool call's full output (for the job log). */
    keep(toolUseId, text) {
      if (toolUseId && text) full.set(String(toolUseId), text);
    },
    take(toolUseId) {
      const id = String(toolUseId || "");
      const t = full.get(id);
      full.delete(id);
      return t;
    },
    /** Remove the folder and what's left in it. */
    cleanup() {
      full.clear();
      if (!made) return;
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch (_e) {
        /* best effort */
      }
    },
  };
}

module.exports = {
  SHOWN_FAILED,
  SHOWN_PASSED,
  TAIL_LINES,
  isFailureLine,
  failureLines,
  longOutputNote,
  wrapCommand,
  readOutput,
  logOutput,
  createCapture,
};
