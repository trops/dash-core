/**
 * .dash/checks/plan-files.js (DASH-209): the Planner's file list leaves
 * room for the work under dash/max-lines.
 */
"use strict";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const CHECK = path.join(__dirname, "..", ".dash", "checks", "plan-files.js");
const RULE = path.join(__dirname, "eslint-rules", "maxLines.js");
const dirs = [];
afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true });
});

const lines = (n) => "x\n".repeat(n);
function workspace(files, caps = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plan-files-"));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, "scripts", "eslint-rules"), { recursive: true });
  fs.copyFileSync(
    RULE,
    path.join(dir, "scripts", "eslint-rules", "maxLines.js"),
  );
  fs.writeFileSync(
    path.join(dir, "scripts", "eslint-rules", "max-lines-caps.json"),
    JSON.stringify(caps),
  );
  for (const [f, n] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), lines(n));
  }
  return dir;
}
// As Dash runs it (electron/checks/kinds/command.js): the input JSON in a
// file named by $DASH_INPUT, and on stdin.
function runWith(dir, input, { viaStdinOnly = false } = {}) {
  const json = JSON.stringify(input);
  const file = path.join(dir, "input.json");
  fs.writeFileSync(file, json);
  const env = { ...process.env, DASH_WORKSPACE: dir };
  delete env.DASH_INPUT;
  if (!viaStdinOnly) env.DASH_INPUT = file;
  const r = spawnSync(process.execPath, [CHECK], {
    env,
    input: json,
    encoding: "utf8",
  });
  const last = r.stdout.trim().split("\n").pop();
  return { pass: r.status === 0, ...JSON.parse(last) };
}
function run(dir, planFiles, opts) {
  const answer = `Plan.\n\`\`\`json\n${JSON.stringify({ status: "ok", files: planFiles })}\n\`\`\``;
  return runWith(dir, { input: { answer } }, opts);
}

describe("plan-files repo check (DASH-209)", () => {
  it("fails a nearly full file when the plan names no new file", () => {
    const dir = workspace({ "src/Bots/Chart.js": 790 });
    const r = run(dir, ["src/Bots/Chart.js", "src/Bots/Chart.test.js"]);
    assert.equal(r.pass, false);
    assert.match(
      r.reason,
      /src\/Bots\/Chart\.js \(790 lines, most 800: room for 10\)/,
    );
    assert.match(r.reason, /new file next to it/);
  });

  it("passes when the plan also names a new source file", () => {
    const dir = workspace({ "src/Bots/Chart.js": 790 });
    const r = run(dir, ["src/Bots/Chart.js", "src/Bots/ChartNotes.js"]);
    assert.equal(r.pass, true);
    assert.match(r.reason, /new: src\/Bots\/ChartNotes\.js/);
  });

  it("passes a file with room, and ignores tests and docs", () => {
    const dir = workspace({ "src/a.js": 500, "src/a.test.js": 2000 });
    const r = run(dir, ["src/a.js", "src/a.test.js", "docs/X.md"]);
    assert.equal(r.pass, true);
    assert.match(r.reason, /src\/a\.js 300/);
  });

  it("uses a big file's cap", () => {
    const dir = workspace(
      { "electron/big.js": 1200 },
      { "electron/big.js": 1210 },
    );
    assert.equal(run(dir, ["electron/big.js"]).pass, false);
    const roomy = workspace(
      { "electron/big.js": 1200 },
      { "electron/big.js": 1250 },
    );
    assert.equal(run(roomy, ["electron/big.js"]).pass, true);
  });

  it("reads the input from the file $DASH_INPUT names, or from stdin (DASH-210)", () => {
    const dir = workspace({ "src/Bots/Chart.js": 790 });
    assert.equal(run(dir, ["src/Bots/Chart.js"]).pass, false);
    assert.equal(
      run(dir, ["src/Bots/Chart.js"], { viaStdinOnly: true }).pass,
      false,
    );
    // The answer at the top level works too.
    const top = runWith(dir, {
      answer: '```json\n{"files":["src/Bots/Chart.js"]}\n```',
    });
    assert.equal(top.pass, false);
  });

  it("fails when it can't read the plan at all", () => {
    const dir = workspace({});
    const r = runWith(dir, { other: 1 });
    assert.equal(r.pass, false);
    assert.match(r.reason, /Couldn't read the plan/);
  });

  it("passes an answer with no files list", () => {
    const dir = workspace({});
    assert.equal(runWith(dir, { input: { answer: "No json." } }).pass, true);
  });
});
