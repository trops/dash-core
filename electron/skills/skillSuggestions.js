/**
 * skillSuggestions.js — suggested skills (bot-skills PRD, DASH-273): the
 * failure patterns (failurePatterns.js) as suggestions you act on, kept in
 * <userData>/skills/.suggestions.json:
 *
 *   { dismissed: { [key]: until ISO }, started: { [key]: { at, botId,
 *     botName, check, skillsBefore } } }
 *
 * Start = you're making a skill for it (Create opens with the evidence).
 * Once that bot has a skill it didn't have then, the suggestion is
 * "added", and its outcome compares the bot's episodes before and after:
 * first-try fails of that check and tokens per piece of work. Dismiss hides
 * a suggestion for 30 days. Nothing is saved or attached here.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { findPatterns, outcomeSince } = require("./failurePatterns");

const FILE = ".suggestions.json";
const DISMISS_DAYS = 30;

function read(dir) {
  try {
    const o = JSON.parse(fs.readFileSync(path.join(dir, FILE), "utf8"));
    return {
      dismissed: (o && o.dismissed) || {},
      started: (o && o.started) || {},
    };
  } catch (_e) {
    return { dismissed: {}, started: {} };
  }
}

function write(dir, state) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, FILE), JSON.stringify(state, null, 2));
}

/**
 * @returns {{ open: object[], added: object[] }}
 */
function suggestionsFor({ dir, bots, runsOf, now = Date.now() }) {
  const state = dir ? read(dir) : { dismissed: {}, started: {} };
  const byId = new Map((bots || []).map((b) => [b.id, b]));
  const open = [];
  const added = [];
  const done = new Set();
  // Ones you started: added once the bot has a new skill.
  for (const [key, s] of Object.entries(state.started)) {
    const bot = byId.get(s.botId);
    if (!bot) continue;
    const now_ = Array.isArray(bot.skills) ? bot.skills : [];
    const fresh = now_.filter((n) => !(s.skillsBefore || []).includes(n));
    if (!fresh.length) continue;
    done.add(key);
    let runs = [];
    try {
      runs = runsOf(bot.id) || [];
    } catch (_e) {
      runs = [];
    }
    added.push({
      key,
      botId: bot.id,
      botName: bot.name || s.botName || "",
      check: s.check,
      skills: fresh,
      since: s.at,
      outcome: outcomeSince(runs, s.check, s.at),
    });
  }
  for (const p of findPatterns(bots, runsOf)) {
    if (done.has(p.key)) continue;
    const until = state.dismissed[p.key];
    if (until && Date.parse(until) > now) continue;
    open.push({ ...p, started: !!state.started[p.key] });
  }
  return { open, added };
}

/** "start" or "dismiss" a suggestion. */
function actOn({ dir, key, action, bots, now = Date.now() }) {
  if (!dir || typeof key !== "string" || !key)
    return { error: "No suggestion." };
  const state = read(dir);
  if (action === "dismiss") {
    state.dismissed[key] = new Date(
      now + DISMISS_DAYS * 86400000,
    ).toISOString();
    write(dir, state);
    return { dismissed: true };
  }
  if (action === "start") {
    const botId = key.split("|")[0];
    const bot = (bots || []).find((b) => b.id === botId);
    if (!bot) return { error: "That bot is gone." };
    state.started[key] = {
      at: new Date(now).toISOString(),
      botId,
      botName: bot.name || "",
      check: key.split("|")[1] || "",
      skillsBefore: Array.isArray(bot.skills) ? [...bot.skills] : [],
    };
    write(dir, state);
    return { started: true };
  }
  return { error: `Unknown action ${action}.` };
}

module.exports = { suggestionsFor, actOn, DISMISS_DAYS };
