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
const { isOnTeam } = require("../bots/teams");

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
      isOnTeam(o, ws) &&
      // Only a hand-on joins the job (DASH-187): run fresh, pause and
      // notify don't make a chain.
      (o.subscriptions || []).some(
        (s) => s && types.has(s.eventType) && isHandOn(s),
      ),
  );
}

/** A chain's job's title: the ticket it's about, else what was asked. */
function chainTitle(bot, asked, item = null) {
  if (item && item.id) return [item.id, item.title].filter(Boolean).join(" ");
  return asked ? `${bot.name}: ${asked}` : bot.name;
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
  const team = store.list().filter((o) => o && o.id && isOnTeam(o, ws));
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
    out.push({
      botId: next.id,
      botName: next.name || next.id,
      // What it does, in its own sentence (TEAM-018 AC37).
      ...(typeof next.says === "string" && next.says.trim()
        ? { says: next.says.trim() }
        : {}),
    });
    at = next;
  }
  return out;
}

/**
 * chainAfter without the bots already in the job; the very next one runs
 * even when it's been in it (sent back).
 */
function aheadOf(store, fromBot, steps) {
  const there = new Set(steps.map((s) => s.botId));
  return chainAfter(store, fromBot).filter((b, i) => !i || !there.has(b.botId));
}

/**
 * Is this lead's run a step in its team's workflow line (DASH-312)? It was
 * handed on by another bot on its team (the board's Triage → Planner), so
 * its work goes on like any bot's: its checks (an approval stop), then its
 * `completed` to the next step. A lead's chat in Dash (the Planner rail), a
 * task or ask, a widget event, a fresh run, or a hand-on from another
 * dashboard's bot isn't: those stay a conversation, as before.
 */
function leadInLine(store, bot, opts = {}) {
  if (!bot || bot.role !== "lead" || bot.workspaceId == null) return false;
  if (!opts || opts.trigger !== "event") return false;
  const src = opts.source;
  if (!src || src.fresh || !src.originBotId || src.originBotId === bot.id) {
    return false;
  }
  const from =
    store && typeof store.get === "function"
      ? store.get(src.originBotId)
      : null;
  // A bot on several teams (DASH-347) is on the lead's team if it's one
  // of its teams.
  return !!from && isOnTeam(from, bot.workspaceId);
}

/**
 * A lead's run that is a conversation, not team work: any lead's run but a
 * step in its team's line (leadInLine), or that step's next try after its
 * checks sent it back (`ownWork`). Its answer stays off the bus.
 */
function leadTalks(store, botId, opts = {}) {
  const bot =
    store && typeof store.get === "function" ? store.get(botId) : null;
  if (!bot || bot.role !== "lead") return false;
  if (opts && opts.trigger === "flow" && opts.ownWork === true) return false;
  return !leadInLine(store, bot, opts);
}

module.exports = {
  chainTitle,
  startsChain,
  chainStartedBy,
  aheadOf,
  chainAfter,
  leadInLine,
  leadTalks,
};
