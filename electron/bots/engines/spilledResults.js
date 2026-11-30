/**
 * spilledResults.js — a run's own oversized tool results (DASH-203).
 *
 * When a tool result is over Claude Code's limit, the CLI saves it to a file
 * of the run's session and tells the model to Read it in parts:
 *
 *   <config dir>/projects/<cwd slug>/<session id>/tool-results/<file>
 *
 * (config dir: CLAUDE_CONFIG_DIR, else ~/.claude). Every bot may Read those
 * files, whatever its built-in tools or folders — and only those: the path
 * is resolved through `..` and symlinks first, and must sit directly in the
 * tool-results folder of a session this run is on.
 */
"use strict";

const os = require("os");
const path = require("path");
const { realPath } = require("./folderFence");

// Claude Code's session ids are UUIDs; anything else never names a folder.
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** Claude Code's config folder for a run with this environment. */
function claudeConfigDir(env = process.env) {
  const dir = env && env.CLAUDE_CONFIG_DIR;
  return typeof dir === "string" && path.isAbsolute(dir)
    ? dir
    : path.join(os.homedir(), ".claude");
}

/**
 * Whether `filePath` is a file Claude Code saved for one of this run's
 * sessions' oversized tool results.
 * @param {string} filePath
 * @param {{ sessionIds: Iterable<string>, configDir: string }} run
 */
function isSpilledResult(filePath, run) {
  if (typeof filePath !== "string" || !path.isAbsolute(filePath)) return false;
  const ids = new Set(
    [...((run && run.sessionIds) || [])].filter(
      (id) => typeof id === "string" && SESSION_ID.test(id),
    ),
  );
  if (!ids.size || !run.configDir) return false;
  const projects = realPath(path.join(run.configDir, "projects"));
  const rel = path.relative(projects, realPath(filePath));
  if (!rel || path.isAbsolute(rel)) return false;
  const parts = rel.split(path.sep);
  if (parts.some((p) => p === ".." || p === "." || p === "")) return false;
  // <cwd slug>/<session id>/tool-results/<file>
  return parts.length === 4 && ids.has(parts[1]) && parts[2] === "tool-results";
}

module.exports = { claudeConfigDir, isSpilledResult };
