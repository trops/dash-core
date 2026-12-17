/**
 * sendBack.js — a check's "If it fails → Send back → To: <bot>" (DASH-337,
 * the owner's call 2026-12-16: the step's own target).
 *
 * A check step can name the bot its failures go back to (`backTo`, kept by
 * botChecks.cleanCheckStep). When the step fails, its bot's job ends
 * (checksFlow gives it onFail "stop", nothing is handed on) and its
 * `failed` event names that bot (`sendBackTo`, checkJobs → publisher.fail).
 * Here the bot controller runs that bot again, in the same job, with the
 * failure as its input (the failed event's payload: what failed, and what
 * the work was given), as any hand-on runs. Its own checks run again, and
 * the work comes back through the line as before.
 *
 * Its chain starts again from before that bot (a send back is a way back,
 * not a loop), and a job sends work back at most MAX_SENDS times per
 * check's bot and target: then the failure stays a failure.
 *
 *   sendBackTarget(event, bots, counts)  the bot to run, and the event to
 *                                        run it with, or null (pure)
 *   sendBack(ctl, event)                 the controller's dispatch
 */
"use strict";

const { isLead } = require("./teamLeads");
const { teamIdsOf, isOnTeam } = require("./teams");

const MAX_SENDS = 3;

// On a team together (DASH-347: either can be on several teams).
const sameTeam = (a, b) =>
  !!a && !!b && teamIdsOf(a).some((ws) => isOnTeam(b, ws));

/**
 * Who a failed event sends its work back to, and how: { bot, event, key }
 * or null.
 * @param {object} event  a bot's `failed` event with `sendBackTo`
 * @param {(id) => object|null} getBot
 * @param {Map<string, number>} counts  key → sends so far
 */
function sendBackTarget(event, getBot, counts) {
  if (!event || !event.sendBackTo) return null;
  if (!/\.failed$/.test(String(event.eventType || ""))) return null;
  const from = event.originBotId ? getBot(event.originBotId) : null;
  const bot = getBot(String(event.sendBackTo));
  if (!bot || !from || bot.id === from.id || isLead(bot)) return null;
  if (!sameTeam(bot, from)) return null;
  const key = `${event.jobId || (event.chain || []).join(">")}|${from.id}|${bot.id}`;
  if ((counts.get(key) || 0) >= MAX_SENDS) return null;
  // The chain as it was before the bot it goes back to ran.
  const chain = Array.isArray(event.chain) ? event.chain : [];
  const at = chain.indexOf(bot.id);
  const before = at >= 0 ? chain.slice(0, at) : chain;
  return {
    bot,
    key,
    event: { ...event, chain: before, depth: before.length },
  };
}

/**
 * The controller's part: run the bot a failed event sends back to, as a
 * hand-on runs (held while paused, queued while busy). Never throws.
 * @param {object} ctl  the bot controller (`this`)
 * @param {object} event
 */
function sendBack(ctl, event) {
  try {
    if (!event || !event.sendBackTo || !ctl || !ctl._store) return;
    ctl._sendBacks = ctl._sendBacks || new Map();
    const t = sendBackTarget(event, (id) => ctl._store.get(id), ctl._sendBacks);
    if (!t) return;
    ctl._sendBacks.set(t.key, (ctl._sendBacks.get(t.key) || 0) + 1);
    if (ctl._isHeld && ctl._isHeld(t.bot.id)) {
      ctl._holdEvent(t.bot, t.event);
      return;
    }
    if (ctl._mustWait && ctl._mustWait(t.bot.id)) {
      ctl._queueHandOn(t.bot, t.event);
      return;
    }
    if (ctl._dispatcher && ctl._dispatcher.note) ctl._dispatcher.note(t.bot.id);
    ctl._runEvent(t.bot, t.event);
  } catch (_e) {
    // A send back that can't start leaves the failure as it is.
  }
}

module.exports = { sendBack, sendBackTarget, MAX_SENDS };
