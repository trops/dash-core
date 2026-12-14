"use strict";

const fs = require("fs");
const path = require("path");

/**
 * A bot's own folder, `<botsRoot>/<botId>/files`, where its runs start.
 *
 * Made here when it's missing: a bot imported, restored or seeded without
 * it would otherwise fail every run, and Claude Code reports a run that
 * starts in a missing folder as "native binary … failed to launch".
 * Returns undefined when there's no bots root, as before.
 */
function botFilesDir(botsRoot, botId) {
  if (!botsRoot || !botId) return undefined;
  const dir = path.join(botsRoot, String(botId), "files");
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (_e) {
    // Can't make it: the run says why when it starts there.
  }
  return dir;
}

module.exports = { botFilesDir };
