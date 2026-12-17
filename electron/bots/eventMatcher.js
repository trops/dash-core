/**
 * eventMatcher.js
 *
 * Given a fired event and the set of bots, returns the bots that subscribe to
 * it (PRD FR-009 / US-010). A bot subscribes via `subscriptions: [{ eventType }]`.
 *
 * Workspace scoping is designed in but not yet exercised: when an event carries
 * a `workspaceId`, a bot only matches if it's unscoped (`workspaceId` falsy) or
 * its `workspaceId` equals the event's. Events aren't stamped with a workspace
 * yet (a follow-up slice), so today every subscribed bot matches — but the
 * scoping "just works" once stamping lands, with no matcher change.
 *
 * Pure (NFR-006): no Electron, no I/O.
 */
"use strict";

const { isHandOn } = require("./triggerActions");
const { teamIdsOf, asTeamMember } = require("./teams");

/**
 * Copied dashboards reuse widget ids, so one eventType can come from several
 * dashboards. A subscription picked in the bot form records its dashboard
 * (`source.workspaceId`); it then only matches events published from that
 * dashboard. Unstamped events and dashboard-less subscriptions still match.
 */
function sameDashboard(sub, event) {
  const want = sub.source && sub.source.workspaceId;
  const got = event.workspaceId;
  if (want == null || want === "" || got == null || got === "") return true;
  return String(want) === String(got);
}

/**
 * Widgets built into an app from the template moved from the "local" scope
 * to "app". Dashboards migrate their ids on load, but a bot's saved
 * subscription keeps the old one — so `local.pkg.Comp[5].clicked` still
 * hears `app.pkg.Comp[5].clicked`.
 */
const appScoped = (eventType) => eventType.replace(/^local\./, "app.");

function sameEventType(subType, eventType) {
  if (typeof subType !== "string") return false;
  return subType === eventType || appScoped(subType) === appScoped(eventType);
}

/**
 * Every matching subscription, with its bot (DASH-187): a bot may hear one
 * event through subscriptions with different actions. The origin bot
 * (`excludeBotId`) is never handed on to itself, but its own subscription
 * with another action (notify, pause, run fresh) matches.
 * @param {Array<object>} bots  bot definitions (each may have `subscriptions`)
 * @param {{ eventType: string, workspaceId?: string }} event
 * @param {{ excludeBotId?: string }} [opts]  loop guard for hand-ons
 * @returns {Array<{ bot: object, sub: object }>}
 */
function matchSubscriptions(bots, event, opts = {}) {
  if (!Array.isArray(bots) || !event || !event.eventType) return [];
  const excludeBotId = opts.excludeBotId || null;
  const eventWorkspace = event.workspaceId || null;
  const out = [];
  for (const bot of bots) {
    if (!bot) continue;
    // Team scoping: a bot on a dashboard's team only hears events stamped
    // with that dashboard. An unassigned bot (no workspaceId) listens
    // everywhere. Ids compare as strings (older saves may hold numeric ids).
    // A bot on several teams (DASH-347) hears each of them, and runs for
    // the one the event came from.
    const teams = teamIdsOf(bot);
    if (eventWorkspace && teams.length) {
      if (!teams.includes(String(eventWorkspace))) continue;
    }
    const member = eventWorkspace ? asTeamMember(bot, eventWorkspace) : bot;
    const subs = Array.isArray(bot.subscriptions) ? bot.subscriptions : [];
    for (const s of subs) {
      if (!s || !sameEventType(s.eventType, event.eventType)) continue;
      if (!sameDashboard(s, event)) continue;
      if (bot.id === excludeBotId && isHandOn(s)) continue;
      out.push({ bot: member, sub: s });
    }
  }
  return out;
}

/**
 * The bots a fired event hands on to (their subscription's action is
 * handOn, the default), each once.
 * @param {Array<object>} bots  bot definitions (each may have `subscriptions`)
 * @param {{ eventType: string, workspaceId?: string }} event
 * @param {{ excludeBotId?: string }} [opts]  loop guard — never match this bot
 * @returns {Array<object>} the subscribing bots
 */
function matchSubscribedBots(bots, event, opts = {}) {
  const seen = new Set();
  const out = [];
  for (const { bot, sub } of matchSubscriptions(bots, event, opts)) {
    if (!isHandOn(sub) || bot.id === (opts.excludeBotId || null)) continue;
    if (seen.has(bot.id)) continue;
    seen.add(bot.id);
    out.push(bot);
  }
  return out;
}

module.exports = { matchSubscribedBots, matchSubscriptions };
