/**
 * stepCommand.js — one command of a bot's setup, teardown or always
 * (DASH-221): run in a folder, with a time limit, its output kept.
 *
 * The user wrote the command into the bot's settings, so — like a check's
 * command — that is the consent; only Dash's always-blocked commands are
 * refused. A self-test skips the outward ones (git push, gh pr …).
 */
"use strict";

const fs = require("fs");
const { spawn: nodeSpawn } = require("child_process");
const { blockedBy } = require("../checks/commandRules");
const { TEST_BLOCKED } = require("./selfTest");

const MAX_OUTPUT = 200 * 1024;

/** The self-test rule a command matches ("git push"), or null. */
function testBlockOf(command) {
  const c = String(command || "")
    .trim()
    .replace(/\s+/g, " ");
  return (
    TEST_BLOCKED.find((rule) => c === rule || c.startsWith(`${rule} `)) || null
  );
}

/**
 * @param {string} command
 * @param {{ cwd?: string|null, timeoutSec?: number, env?: object,
 *           secret?: string|null, spawn?: Function }} opts
 * @returns {Promise<{ code: number, stdout: string, stderr: string,
 *                     timedOut?: true }>}
 */
function runStepCommand(command, opts = {}) {
  const blocked = blockedBy(command);
  if (blocked) {
    return Promise.resolve({
      code: 126,
      stdout: "",
      stderr: `Dash never runs ${blocked.label || "this command"}.`,
    });
  }
  const cwd = opts.cwd || null;
  if (cwd && !fs.existsSync(cwd)) {
    return Promise.resolve({
      code: 1,
      stdout: "",
      stderr: `The folder it runs in isn't there: ${cwd}`,
    });
  }
  const timeoutSec = Math.max(1, Number(opts.timeoutSec) || 600);
  const hide = (t) =>
    opts.secret ? String(t).split(String(opts.secret)).join("***") : String(t);
  const spawn = opts.spawn || nodeSpawn;
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let done = false;
    let child;
    try {
      child = spawn(command, {
        cwd: cwd || undefined,
        shell: true,
        env: opts.env || process.env,
      });
    } catch (e) {
      resolve({ code: 127, stdout: "", stderr: (e && e.message) || String(e) });
      return;
    }
    const keep = (buf, add) =>
      buf.length >= MAX_OUTPUT ? buf : (buf + add).slice(0, MAX_OUTPUT);
    if (child.stdout)
      child.stdout.on("data", (d) => (stdout = keep(stdout, String(d))));
    if (child.stderr)
      child.stderr.on("data", (d) => (stderr = keep(stderr, String(d))));
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGKILL");
      } catch (_e) {
        // Already gone.
      }
    }, timeoutSec * 1000);
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({
        code: typeof code === "number" ? code : timedOut ? 124 : 1,
        stdout: hide(stdout),
        stderr: hide(stderr),
        ...(timedOut ? { timedOut: true } : {}),
      });
    };
    child.on("error", (e) => {
      stderr += (e && e.message) || String(e);
      finish(e && e.code === "ENOENT" ? 127 : 1);
    });
    child.on("close", (code) => finish(code));
  });
}

module.exports = { runStepCommand, testBlockOf };
