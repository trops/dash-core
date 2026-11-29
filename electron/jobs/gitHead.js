/**
 * gitHead.js — the commit a folder's git checkout is at (DASH-185): a
 * step's work is recorded at its commit when it passes, so a rerun reuses
 * a reviewer's verdict only while the work is still at that commit.
 * Resolves the full sha, or null (no folder, not a repo, git missing).
 */
"use strict";

const fs = require("fs");
const { execFile } = require("child_process");

const SHA = /^[0-9a-f]{7,64}$/i;

function gitHead(dir, { exec = execFile, timeoutMs = 5000 } = {}) {
  return new Promise((resolve) => {
    try {
      if (typeof dir !== "string" || !dir || !fs.statSync(dir).isDirectory()) {
        resolve(null);
        return;
      }
    } catch (_e) {
      resolve(null);
      return;
    }
    try {
      exec(
        "git",
        ["rev-parse", "HEAD"],
        { cwd: dir, timeout: timeoutMs, windowsHide: true },
        (err, stdout) => {
          const sha = String(stdout || "").trim();
          resolve(!err && SHA.test(sha) ? sha : null);
        },
      );
    } catch (_e) {
      resolve(null);
    }
  });
}

module.exports = { gitHead };
