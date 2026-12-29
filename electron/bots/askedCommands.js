/**
 * askedCommands.js — the shell commands a downloaded bot asks to run (bot-teams
 * TEAM-018 AC11; drawing 34). A strict bot runs only the commands you allowed
 * it, and a package never grants any: it carries its author's list as a request
 * (`commandsAsked`), and Setup asks you. What the bot may never run comes along
 * in force.
 *
 *   commandsForFile(bot)      what the package carries, and what stays behind
 *   readCommands(raw)         a package's, read and checked
 *   commandsForInstall(file)  the installed bot's fields: asked, not allowed
 *   askOf(bot, team)          a strict bot's request, and whether you answered
 *
 * Pure.
 */
"use strict";

const { isStrict } = require("./strictMode");

const MOST = 100;
const LONGEST = 200;

const lines = (v) => [
  ...new Set(
    (Array.isArray(v) ? v : [])
      .map((c) => (typeof c === "string" ? c.trim() : ""))
      .filter(Boolean),
  ),
];
const any = (c) => (c.asks.length || c.blocked.length ? { commands: c } : {});
// A path on this computer means nothing on another, and names its user.
const HERE = /(^|[\s"'=:])(\/(Users|home)\/|~\/|[A-Za-z]:\\)/;

/** @returns {{ commands?: { asks, blocked } }} what stays behind is noted */
function commandsForFile(bot, notIncluded = []) {
  const c = (bot && bot.commands) || {};
  const allowed = lines(c.allowed);
  // Not answered yet: still what its package asked for.
  const asks = allowed.length ? allowed : lines(bot && bot.commandsAsked);
  const all = { asks, blocked: lines(c.blocked) };
  for (const x of [...all.asks, ...all.blocked].filter((y) => HERE.test(y)))
    notIncluded.push(
      `${bot.name}: the command "${x}" (it names a folder on this computer)`,
    );
  const keep = (list) =>
    list.filter((x) => !HERE.test(x) && x.length <= LONGEST).slice(0, MOST);
  const commands = { asks: keep(all.asks), blocked: keep(all.blocked) };
  return any(commands);
}

/** @returns {{ commands?: { asks, blocked } }} a broken list is an error */
function readCommands(raw, where, errors) {
  if (raw == null) return {};
  const ok = (v) =>
    v == null ||
    (Array.isArray(v) &&
      v.length <= MOST &&
      v.every(
        (c) =>
          typeof c === "string" && c.length <= LONGEST && !/[\r\n]/.test(c),
      ));
  if (
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    !ok(raw.asks) ||
    !ok(raw.blocked)
  ) {
    errors.push(`${where}: commands are malformed`);
    return {};
  }
  const commands = { asks: lines(raw.asks), blocked: lines(raw.blocked) };
  return any(commands);
}

function commandsForInstall(commands) {
  if (!commands) return {};
  return {
    commands: { allowed: [], blocked: [...commands.blocked] },
    ...(commands.asks.length ? { commandsAsked: [...commands.asks] } : {}),
  };
}

/**
 * A strict bot's request: { asks, blocked, allowed, answered }, or null for a
 * bot that asked for nothing, isn't strict, or can't run commands. Allowing
 * any of them (here, or in its settings) answers it.
 */
function askOf(bot, team = null) {
  const asks = lines(bot && bot.commandsAsked);
  if (!asks.length || !isStrict(bot, team)) return null;
  if (["none", "read-only"].includes(bot.builtinTools)) return null;
  const c = bot.commands || {};
  const allowed = lines(c.allowed);
  return {
    asks,
    blocked: lines(c.blocked),
    allowed,
    answered: allowed.length > 0,
  };
}

module.exports = { commandsForFile, readCommands, commandsForInstall, askOf };
