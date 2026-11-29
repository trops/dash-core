/**
 * chainJobs.js — a chain that starts from one of a team's bots is a job
 * (DASH-70).
 *
 * Jobs used to start only from a team lead's own run. A team like the Code
 * Factory starts from a scheduled Ticket Bot, so each bot's run showed on
 * its own. Now the first run of a chain (a bot whose completed or failed
 * starts another bot on its team) opens the job, and every hand-on, check
 * and retry after it joins.
 *
 * Pure: no Electron.
 */
"use strict";

const { botEventType } = require("../bots/botEvents");
const { isHandOn } = require("../bots/triggerActions");

/**
 * Does a run of this bot start a chain? Another bot on its team is started
 * by its completed or failed.
 */
function startsChain(store, bot) {
  if (!bot || !bot.id || bot.workspaceId == null) return false;
  if (!store || typeof store.list !== "function") return false;
  const ws = String(bot.workspaceId);
  const types = new Set([
    botEventType(bot, "completed"),
    botEventType(bot, "failed"),
  ]);
  return store.list().some(
    (o) =>
      o &&
      o.id !== bot.id &&
      o.workspaceId != null &&
      String(o.workspaceId) === ws &&
      // Only a hand-on joins the job (DASH-187): run fresh, pause and
      // notify don't make a chain.
      (o.subscriptions || []).some(
        (s) => s && types.has(s.eventType) && isHandOn(s),
      ),
  );
}

/**
 * Who started a chain's job: its schedule, a trigger, or `asked` (who ran
 * it by hand: you, MCP, a task).
 */
function chainStartedBy(bot, opts = {}, asked = { kind: "you" }) {
  const name = (bot && bot.name) || "";
  const t = opts.trigger;
  if (t === "schedule" || t === "catch-up") {
    return { kind: "schedule", label: name };
  }
  // Run fresh by another bot's trigger action (DASH-187).
  if (t === "event" && opts.source && opts.source.fresh) {
    return { kind: "fresh", label: name, by: opts.source.fromName || null };
  }
  if (t === "event") return { kind: "trigger", label: name };
  return { ...asked, label: asked.label || name };
}

/**
 * The bots a chain goes through after `fromBot`, in order (DASH-168): each
 * next bot is the one on its team whose run the one before's `completed`
 * starts (the first such, by name). Stops at a bot seen already, or after
 * `max`. Used to show a job's bots still to come.
 * @returns {{ botId, botName }[]}
 */
function chainAfter(store, fromBot, max = 20) {
  if (!fromBot || !fromBot.id || fromBot.workspaceId == null) return [];
  if (!store || typeof store.list !== "function") return [];
  const ws = String(fromBot.workspaceId);
  const team = store
    .list()
    .filter(
      (o) => o && o.id && o.workspaceId != null && String(o.workspaceId) === ws,
    );
  const out = [];
  const seen = new Set([fromBot.id]);
  let at = fromBot;
  while (out.length < max) {
    const done = botEventType(at, "completed");
    const next = team
      .filter(
        (o) =>
          !seen.has(o.id) &&
          (o.subscriptions || []).some(
            (s) => s && s.eventType === done && isHandOn(s),
          ),
      )
      .sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || "")),
      )[0];
    if (!next) break;
    seen.add(next.id);
    out.push({ botId: next.id, botName: next.name || next.id });
    at = next;
  }
  return out;
}

module.exports = { startsChain, chainStartedBy, chainAfter };
