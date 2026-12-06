/**
 * failurePatterns.js — the bots that keep paying for the same lesson
 * (bot-skills PRD, DASH-273: suggested skills).
 *
 * When a bot's check fails (or a reviewer or the user sends its work back),
 * the bot runs again with the reason: its prompt ends with
 *   "<check>" failed: <reason>            (a check or a reviewer)
 *   The user sent it back: <reason>       (you)
 *   Fix that, then answer again in full.  (botChecks.js)
 * An episode is one piece of work: the runs that share its checks' goal
 * (run.checks.goalId) — its first try and the fix runs after it; it passed
 * when its last run's checks did (run.checks.state "passed"). A pattern is the same check failing (reasons alike) in at least MIN
 * of a bot's last WINDOW episodes, each one passing in the end — the bot
 * kept learning the same thing again. Deterministic: no AI here.
 *
 * Left out, since a skill can't fix them: provider retries (inside one run,
 * retryPolicy.js), refused tools, episodes that never passed, test runs.
 *
 * outcomeSince: after a skill was added for a pattern, the same numbers
 * for the episodes since — did first tries start passing?
 *
 * Pure: runs in, plain data out.
 */
"use strict";

const WINDOW = 10;
const MIN = 3;

const FIX_TAIL = /Fix that, then answer again in full\.\s*$/;
const CHECK_FAIL = /"([^"\n]{1,120})" failed: ([^\n]*)/;
const SENT_BACK = /The user sent it back: ([^\n]*)/;

/** A run's fix: { check, reason } when it re-ran to fix a failed check. */
function fixOf(run) {
  const p = String((run && run.prompt) || "");
  if (!FIX_TAIL.test(p)) return null;
  // The reason is at the end; the bot's last answer above it may quote
  // anything, so only the last match counts.
  const tail = p.slice(Math.max(0, p.length - 6000));
  const last = (re) => {
    let m = null;
    const g = new RegExp(re.source, "g");
    for (let x = g.exec(tail); x; x = g.exec(tail)) m = x;
    return m;
  };
  const c = last(CHECK_FAIL);
  const s = last(SENT_BACK);
  if (s && (!c || s.index > c.index)) {
    return { check: "You sent it back", reason: s[1].trim() };
  }
  if (c) return { check: c[1].trim(), reason: c[2].trim() };
  return null;
}

/** A reason with its specifics (numbers, quoted bits) taken out. */
function reasonKey(reason) {
  return String(reason || "")
    .toLowerCase()
    .replace(/"[^"]*"|'[^']*'|`[^`]*`/g, "…")
    .replace(/\d+(\.\d+)?/g, "#")
    .replace(/[^a-z#… ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 6)
    .join(" ");
}

const tokensOf = (run) => {
  const u = (run && run.usage) || {};
  return (
    (u.inputTokens || 0) +
    (u.outputTokens || 0) +
    (u.cacheReadTokens || 0) +
    (u.cacheWriteTokens || 0)
  );
};
const secondsOf = (run) => {
  const a = Date.parse(run && run.startedAt);
  const b = Date.parse(run && (run.endedAt || run.at));
  return Number.isFinite(a) && Number.isFinite(b) && b > a
    ? Math.round((b - a) / 1000)
    : 0;
};

/**
 * A bot's runs (oldest first) as episodes: { runs, fixes: [{ check,
 * reason, key }], passed, at }. A test run, or one that was stopped, isn't
 * part of any.
 */
function episodesOf(runs) {
  const list = (Array.isArray(runs) ? runs : []).filter(
    (r) => r && r.trigger !== "test" && r.status !== "stopped",
  );
  const out = [];
  const byGoal = new Map();
  for (const run of list) {
    const goal = run.checks && run.checks.goalId;
    let ep = goal ? byGoal.get(goal) : null;
    if (!ep) {
      ep = { runs: [], fixes: [], at: run.startedAt || run.at || null };
      out.push(ep);
      if (goal) byGoal.set(goal, ep);
    }
    ep.runs.push(run);
    const fix = ep.runs.length > 1 ? fixOf(run) : null;
    if (fix) {
      ep.fixes.push({ ...fix, key: `${fix.check}|${reasonKey(fix.reason)}` });
    }
  }
  for (const e of out) {
    const last = e.runs[e.runs.length - 1];
    e.passed =
      !!last &&
      last.status === "completed" &&
      (!last.checks || last.checks.state === "passed");
  }
  return out;
}

/**
 * The patterns in one bot's runs.
 * @param {object} bot  { id, name }
 * @param {object[]} runs  oldest first
 * @returns {Array<{ key, botId, botName, check, reasons: string[],
 *   episodes: number, hit: number, extraRuns: number, extraTokens: number,
 *   extraSeconds: number, lastAnswer: string }>}
 */
function patternsOf(bot, runs, { window = WINDOW, min = MIN } = {}) {
  const eps = episodesOf(runs).slice(-window);
  const byKey = new Map();
  for (const e of eps) {
    if (!e.passed) continue; // never passed: no known fix yet
    const seen = new Set();
    for (let i = 0; i < e.fixes.length; i++) {
      const f = e.fixes[i];
      if (seen.has(f.key)) continue;
      seen.add(f.key);
      let p = byKey.get(f.key);
      if (!p) {
        p = {
          key: `${bot.id}|${f.key}`,
          botId: bot.id,
          botName: bot.name || "",
          check: f.check,
          reasons: [],
          hit: 0,
          extraRuns: 0,
          extraTokens: 0,
          extraSeconds: 0,
          lastAnswer: "",
        };
        byKey.set(f.key, p);
      }
      p.hit += 1;
      if (!p.reasons.includes(f.reason) && p.reasons.length < 5) {
        p.reasons.push(f.reason);
      }
      // What the tries after the first cost: every fix run of the episode.
      for (const r of e.runs.slice(1)) {
        p.extraRuns += 1;
        p.extraTokens += tokensOf(r);
        p.extraSeconds += secondsOf(r);
      }
      const last = e.runs[e.runs.length - 1];
      p.lastAnswer = String((last && (last.output || last.answer)) || "").slice(
        0,
        1500,
      );
    }
  }
  return [...byKey.values()]
    .filter((p) => p.hit >= min)
    .map((p) => ({ ...p, episodes: eps.length }));
}

/**
 * Every bot's patterns, worst first.
 * @param {object[]} bots
 * @param {(botId) => object[]} runsOf  oldest first
 */
function findPatterns(bots, runsOf, opts = {}) {
  const out = [];
  for (const bot of bots || []) {
    if (!bot || !bot.id || bot.role === "lead" || bot.system) continue;
    let runs = [];
    try {
      runs = runsOf(bot.id) || [];
    } catch (_e) {
      runs = [];
    }
    out.push(...patternsOf(bot, runs, opts));
  }
  return out.sort((a, b) => b.extraTokens - a.extraTokens || b.hit - a.hit);
}

/**
 * After a fix for a pattern (a skill added at `since`): its episodes since,
 * and how many still failed that check on the first try — beside the same
 * numbers before.
 */
function outcomeSince(runs, check, since, { window = WINDOW } = {}) {
  const t = Date.parse(since);
  const eps = episodesOf(runs);
  const split = (list) => {
    const firstTryFails = list.filter((e) =>
      e.fixes.some((f) => f.check === check),
    ).length;
    const tokens = list.reduce(
      (n, e) => n + e.runs.reduce((m, r) => m + tokensOf(r), 0),
      0,
    );
    return {
      episodes: list.length,
      firstTryFails,
      tokensPerEpisode: list.length ? Math.round(tokens / list.length) : 0,
    };
  };
  const before = eps.filter((e) => Date.parse(e.at) < t).slice(-window);
  const after = eps.filter((e) => Date.parse(e.at) >= t);
  return { before: split(before), after: split(after) };
}

module.exports = {
  MIN,
  WINDOW,
  episodesOf,
  findPatterns,
  fixOf,
  outcomeSince,
  patternsOf,
  reasonKey,
};
