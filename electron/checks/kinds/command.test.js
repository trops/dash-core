/**
 * command.test.js — a command check (frame 18): the step's input arrives
 * as the same JSON on standard input and in $DASH_INPUT; exit code 0
 * passes; a {"reason","details"} last line is the proof; always-blocked
 * commands never run; a hang is stopped.
 */
"use strict";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { runCommand, proofLine, scriptOf } = require("./command");

let dir;
before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-cmd-test-"));
  // Echoes back what it got both ways, then passes or fails on input.ok.
  fs.writeFileSync(
    path.join(dir, "check.js"),
    [
      'const fs = require("fs");',
      'let stdin = "";',
      'process.stdin.on("data", (d) => (stdin += d));',
      'process.stdin.on("end", () => {',
      '  const file = fs.readFileSync(process.env.DASH_INPUT, "utf8");',
      "  const input = JSON.parse(file);",
      '  console.log(JSON.stringify({ reason: input.input.ok ? "fine" : "not fine", details: { same: stdin === file } }));',
      "  process.exit(input.input.ok ? 0 : 1);",
      "});",
    ].join("\n"),
  );
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("runCommand", () => {
  it("gets the same JSON on stdin and in $DASH_INPUT; exit 0 passes", async () => {
    const r = await runCommand(
      { command: "node check.js" },
      { input: { ok: true } },
      { cwd: dir },
    );
    assert.equal(r.pass, true);
    assert.equal(r.reason, "fine");
    assert.deepEqual(r.details, { same: true });
    assert.equal(r.exitCode, 0);
  });

  const lines = (...all) =>
    runCommand({ command: all.join("\n") }, {}, { cwd: dir });

  it("several lines stop and fail at the first that fails (AC12)", async () => {
    const r = await lines("echo one", "false", "echo two");
    assert.equal(r.pass, false);
    assert.equal(r.exitCode, 1);
    assert.match(r.output, /one/);
    assert.doesNotMatch(r.output, /two/);
  });

  it("several lines pass when each does, in one shell", async () => {
    const r = await lines("cd /", "WHO=dash", "", "echo $WHO in $PWD", "");
    assert.equal(r.pass, true);
    assert.match(r.output, /dash in \//);
  });

  it("a line may be let fail, and a \\ or an if keeps a command whole", async () => {
    const r = await lines(
      "false || true",
      "echo a \\",
      "  b",
      "if false; then",
      "  echo no",
      "fi",
    );
    assert.equal(r.pass, true);
    assert.match(r.output, /a b/);
  });

  it("an always-blocked command on a later line never runs", async () => {
    const r = await lines("echo first", "git push --force");
    assert.equal(r.pass, false);
    assert.match(r.reason, /always blocked/);
    assert.equal(r.output, undefined);
  });

  it("one line runs as it's written", () => {
    assert.equal(scriptOf("npm test"), "npm test");
    assert.equal(scriptOf("a\nb", "win32"), "a\nb");
  });

  it("a non-zero exit fails, with its proof line", async () => {
    const r = await runCommand(
      { command: "node check.js" },
      { input: { ok: false } },
      { cwd: dir },
    );
    assert.equal(r.pass, false);
    assert.equal(r.reason, "not fine");
    assert.equal(r.exitCode, 1);
  });

  it("passes on what its output contains, when set", async () => {
    const r = await runCommand(
      {
        command: "echo all good",
        passWhen: { type: "contains", text: "good" },
      },
      {},
      { cwd: dir },
    );
    assert.equal(r.pass, true);
  });

  it("never runs an always-blocked command", async () => {
    const r = await runCommand(
      { command: "git push --force" },
      {},
      { cwd: dir },
    );
    assert.equal(r.pass, false);
    assert.match(r.reason, /always blocked/);
  });

  it("is stopped at its time limit", async () => {
    const r = await runCommand(
      { command: 'node -e "setTimeout(() => {}, 60000)"', timeoutSec: 1 },
      {},
      { cwd: dir },
    );
    assert.equal(r.pass, false);
    assert.match(r.reason, /Stopped after 1 seconds/);
  });

  it("a folder that isn't there fails before anything runs", async () => {
    const r = await runCommand(
      { command: "ls" },
      {},
      { cwd: path.join(dir, "nope") },
    );
    assert.equal(r.pass, false);
  });

  it("proofLine reads the last JSON line only", () => {
    assert.deepEqual(proofLine('hello\n{"reason":"x"}\n'), { reason: "x" });
    assert.equal(proofLine("no json here"), null);
  });
});

describe("runCommand's environment (DASH-53)", () => {
  it("a command that isn't installed says so", async () => {
    const r = await runCommand(
      { command: "dash-no-such-tool-xyz --version" },
      { input: {} },
      { cwd: dir },
    );
    assert.equal(r.pass, false);
    assert.equal(r.exitCode, 127);
    assert.match(r.reason, /^Needs `dash-no-such-tool-xyz`: /);
  });

  it("runs with the user's PATH, Homebrew's folders included", async () => {
    const r = await runCommand(
      { command: 'printf %s "$PATH"' },
      { input: {} },
      { cwd: dir },
    );
    assert.equal(r.pass, true);
    assert.match(r.output, /\/opt\/homebrew\/bin/);
  });
});

describe("a command check never sees Dash's esbuild (DASH-188)", () => {
  it("has no ESBUILD_BINARY_PATH even when Dash's process has it; DASH_* and GH_TOKEN are there", async () => {
    const saved = process.env.ESBUILD_BINARY_PATH;
    process.env.ESBUILD_BINARY_PATH = "/Applications/Dash.app/esbuild";
    try {
      const r = await runCommand(
        {
          command:
            'printf "%s|%s|%s" "${ESBUILD_BINARY_PATH-unset}" "$DASH_STEP" "$GH_TOKEN"',
        },
        { input: {} },
        { cwd: dir, env: { DASH_STEP: "Build", GH_TOKEN: "ghp_x" } },
      );
      assert.equal(r.pass, true);
      assert.match(r.output, /unset\|Build\|ghp_x/);
    } finally {
      if (saved === undefined) delete process.env.ESBUILD_BINARY_PATH;
      else process.env.ESBUILD_BINARY_PATH = saved;
    }
  });
});

describe("nothing to hand on (DASH-65)", () => {
  it("a passing command's last line can say handOn false", async () => {
    const res = await runCommand(
      { command: `echo '{"reason":"No ticket","handOn":false}'` },
      {},
      { cwd: os.tmpdir() },
    );
    assert.equal(res.pass, true);
    assert.equal(res.handOn, false);
    assert.equal(res.reason, "No ticket");
  });

  it("a failing command can't (it fails as before)", async () => {
    const res = await runCommand(
      { command: `echo '{"reason":"No","handOn":false}'; exit 1` },
      {},
      { cwd: os.tmpdir() },
    );
    assert.equal(res.pass, false);
    assert.equal(res.handOn, undefined);
  });
});
