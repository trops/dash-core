/**
 * commandOutput.test.js — a bot's long command output (DASH-183): the bot
 * is told its end and the lines that mark a failure; the command runs with
 * its output copied to a file, in the same shell, its exit code kept.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const {
  SHOWN_FAILED,
  isFailureLine,
  failureLines,
  longOutputNote,
  wrapCommand,
  readOutput,
  logOutput,
  createCapture,
} = require("./commandOutput");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "cmdout-"));

// A long failing `npm run ci`: thousands of warning lines, the failure and
// the summary at the end.
function ciOutput() {
  const lines = ["> ci", "Running tests"];
  for (let i = 0; i < 3000; i++)
    lines.push(
      `  console.error Warning: An update inside a test was not wrapped in act(...) ${i}`,
    );
  lines.push("FAIL src/Components/Jobs/JobLog.test.js");
  lines.push("  ● copies the log › expected Copied");
  for (let i = 0; i < 100; i++) lines.push(`    at frame ${i}`);
  lines.push("Tests:       1 failed, 2416 passed, 2417 total");
  lines.push("npm ERR! code 1");
  return lines.join("\n");
}

describe("failure lines (DASH-183)", () => {
  it("marks jest, TAP, npm and exit-code failures, not console.error noise", () => {
    for (const l of [
      "FAIL src/a.test.js",
      "not ok 3 - copies the log",
      "Tests: 2 failed, 10 passed",
      "npm ERR! code 1",
      "  ✕ copies the log (20 ms)",
      "TypeError: x is not a function",
      "Process exited with code 1",
      "src/a.ts(3,1): error TS2304: Cannot find name",
    ])
      assert.equal(isFailureLine(l), true, l);
    for (const l of [
      "  console.error Warning: not wrapped in act(...)",
      "# fail 0",
      "Tests: 0 failed, 3 passed",
      "PASS src/a.test.js",
      "",
    ])
      assert.equal(isFailureLine(l), false, l);
  });

  it("lists each failure line once, with its line number", () => {
    const f = failureLines("ok\nFAIL a\nok\nFAIL a\nnot ok 2 - b");
    assert.deepEqual(f, [
      { n: 2, text: "FAIL a" },
      { n: 5, text: "not ok 2 - b" },
    ]);
  });
});

describe("longOutputNote (DASH-183)", () => {
  it("says nothing when the bot saw the whole output", () => {
    assert.equal(longOutputNote("short\nFAIL x", { failed: true }), "");
    assert.equal(longOutputNote("x".repeat(SHOWN_FAILED + 10)), "");
  });

  it("gives a long failed command's end and its failure lines, and says the middle was cut", () => {
    const out = ciOutput();
    const note = longOutputNote(out, { failed: true });
    const total = out.split("\n").length;
    assert.match(note, new RegExp(`printed ${total} lines`));
    assert.match(note, /you were shown only its start/);
    assert.match(note, /were cut from the middle/);
    // The failure in the cut part, with its line number.
    assert.match(note, /\d+: FAIL src\/Components\/Jobs\/JobLog\.test\.js/);
    // Its end: the summary.
    assert.match(note, /Tests: {7}1 failed, 2416 passed/);
    assert.match(note, /npm ERR! code 1$/m);
    assert.match(note, /Its last 60 lines/);
    // The act() noise isn't listed as a failure.
    assert.doesNotMatch(
      note,
      /Lines in the cut part[^]*console\.error[^]*Its last/,
    );
    assert.ok(note.length < 20000);
  });
});

describe("wrapCommand (DASH-183)", () => {
  it("leaves background commands, a trailing &, and Windows alone", () => {
    assert.equal(wrapCommand("npm start", "/f", { background: true }), null);
    assert.equal(wrapCommand("npm start &", "/f"), null);
    assert.equal(wrapCommand("ls", "/f", { platform: "win32" }), null);
    assert.equal(wrapCommand("", "/f"), null);
    assert.ok(wrapCommand("a &&", "/f", { platform: "darwin" }));
  });

  it("runs the command in the same shell: its output copied, its exit code and cd kept", () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, "sub"));
    const file = path.join(dir, "it's.log");
    const cmd = wrapCommand(
      `cd sub # a comment\nseq 1 5000; echo "FAIL boom" >&2; false`,
      file,
      { platform: "linux" },
    );
    const r = spawnSync("bash", ["-c", `${cmd}\necho "rc=$?"; pwd`], {
      cwd: dir,
      encoding: "utf8",
    });
    // What Claude Code sees is unchanged: the output, then the exit code.
    assert.match(r.stdout, /^1\n2\n/);
    assert.match(r.stdout, /FAIL boom\nrc=1\n/);
    assert.match(r.stdout.trim(), /\/sub$/);
    const kept = fs.readFileSync(file, "utf8");
    assert.equal(kept.split("\n")[4999], "5000");
    assert.match(kept, /FAIL boom\n$/);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("readOutput, logOutput, createCapture (DASH-183)", () => {
  it("reads a finished command's output and removes its file", async () => {
    const dir = tmp();
    const file = path.join(dir, "a.log");
    fs.writeFileSync(file, "one\ntwo\n");
    assert.equal(
      await readOutput(file, { settleMs: 50, stepMs: 10 }),
      "one\ntwo\n",
    );
    assert.equal(fs.existsSync(file), false);
    assert.equal(await readOutput(file), "");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("keeps Claude Code's exit code line before the full output", () => {
    assert.equal(
      logOutput("Exit code 1\nline 0", "line 0\nline 1\n"),
      "Exit code 1\nline 0\nline 1",
    );
    assert.equal(logOutput("line 0", "line 0\nline 1"), "line 0\nline 1");
  });

  it("gives each tool call a file in a folder of the run's, and removes it", () => {
    const root = tmp();
    const c = createCapture(root);
    const f = c.fileFor("toolu_1/../x");
    assert.equal(path.dirname(f), c.dir);
    assert.equal(path.basename(f), "toolu_1x.log");
    assert.equal(c.fileFor(""), null);
    c.keep("toolu_1", "all of it");
    assert.equal(c.take("toolu_1"), "all of it");
    assert.equal(c.take("toolu_1"), undefined);
    c.cleanup();
    assert.equal(fs.existsSync(c.dir), false);
    fs.rmSync(root, { recursive: true, force: true });
  });
});
