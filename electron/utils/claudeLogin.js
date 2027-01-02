/**
 * claudeLogin.js — the command that signs Claude in where Dash looks for it.
 *
 * Claude Code keeps its sign-in per config folder. A profile with its own
 * (dash-profiles PRD, US-6) runs Claude with CLAUDE_CONFIG_DIR set; a plain
 * `claude auth login` in a terminal would sign in the computer's instead.
 */
"use strict";

function claudeLoginCommand({
  env = process.env,
  platform = process.platform,
} = {}) {
  const dir = env.CLAUDE_CONFIG_DIR;
  if (!dir) return "claude auth login";
  return platform === "win32"
    ? `$env:CLAUDE_CONFIG_DIR='${dir.replace(/'/g, "''")}'; claude auth login`
    : `CLAUDE_CONFIG_DIR='${dir.replace(/'/g, "'\\''")}' claude auth login`;
}

module.exports = { claudeLoginCommand };
