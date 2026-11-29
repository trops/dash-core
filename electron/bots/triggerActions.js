/**
 * triggerActions.js — what a subscription does when its event fires
 * (DASH-187).
 *
 * A subscription lives on the bot it acts on (the target), as before:
 *   { eventType, label?, note?, source?,
 *     action?: "handOn" | "run" | "pause" | "resume" | "notify",
 *     when?: "outcome = pr-open", maxPerHour?: number }
 *
 * - handOn (the default, and every subscription saved before DASH-187):
 *   the target runs in the SAME job, handed the answer and the work item.
 * - run: the target runs fresh, as a NEW job with no handoff and no work
 *   item, asked `note` (or a plain "you were started by …"). Queued behind
 *   the team's current job like any job. Guarded: it doesn't start when the
 *   bot before ended "nothing to do" (handoff status "none"), nor past
 *   `maxPerHour` fresh runs of the target in the last hour.
 * - pause / resume: the target is paused or turned on. Nothing runs.
 * - notify: a notice with the source bot's summary. Nothing runs.
 * Widget events need no action here: a widget listening to a bot event
 * already gets it, with the handoff as data (the dashboard's listeners).
 *
 * `when` is an optional condition on how the source bot ended: one
 * `key = value` or `key != value` on its handoff (dotted keys reach in:
 * `item.id`), plus `event` ("completed" / "failed"). No handoff: only
 * `event` and `status` (failed for a failed run) are known.
 *
 * Every action but handOn runs at most once per job for each subscription
 * (failure actions once per failed job, not once per try).
 *
 * A bot may subscribe to its own event for any action but handOn (a
 * hand-on to itself is a loop): "notify me when it fails", "run it fresh
 * again" (guarded as above).
 *
 * Pure: no Electron, no I/O.
 */
"use strict";

const { lastJsonObject } = require("./answerJson");

const ACTIONS = ["handOn", "run", "pause", "resume", "notify"];
const DEFAULT_ACTION = "handOn";
/** Fresh runs of one bot an action may start per hour, unless it says. */
const DEFAULT_MAX_PER_HOUR = 6;
const MAX_PER_HOUR_CAP = 60;
const HOUR_MS = 60 * 60 * 1000;
const MAX_WHEN = 200;
const WHEN_RE =
  /^\s*([A-Za-z_$][\w$-]*(?:\.[A-Za-z_$][\w$-]*)*)\s*(!=|=)\s*(.*?)\s*$/;

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** The subscription's action: its own when valid, else handOn. */
function actionOf(sub) {
  const a = sub && sub.action;
  return ACTIONS.includes(a) ? a : DEFAULT_ACTION;
}

const isHandOn = (sub) => actionOf(sub) === DEFAULT_ACTION;

/** The fresh runs per hour a run action allows. */
function maxPerHourOf(sub) {
  const n = Math.floor(Number(sub && sub.maxPerHour));
  if (!Number.isFinite(n) || n < 1) return DEFAULT_MAX_PER_HOUR;
  return Math.min(n, MAX_PER_HOUR_CAP);
}

/** "outcome = pr-open" → { key, op, value }, or null. Quotes are dropped. */
function parseWhen(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  const m = WHEN_RE.exec(text);
  if (!m) return null;
  const value = m[3].replace(/^(["'])(.*)\1$/, "$2");
  return { key: m[1], op: m[2], value };
}

/** What's wrong with a subscription's action settings, or null. */
function subscriptionActionError(sub) {
  if (!sub || typeof sub !== "object") return null;
  if (sub.action != null && !ACTIONS.includes(sub.action)) {
    return `a subscription's action must be one of ${ACTIONS.join(", ")}`;
  }
  if (sub.when != null && sub.when !== "") {
    if (typeof sub.when !== "string" || sub.when.length > MAX_WHEN) {
      return `a subscription's "only when" must be text of at most ${MAX_WHEN} characters`;
    }
    if (!parseWhen(sub.when)) {
      return `"${sub.when.slice(0, 60)}" isn't a condition: write key = value or key != value (e.g. outcome = pr-open)`;
    }
  }
  if (sub.maxPerHour != null) {
    const n = Number(sub.maxPerHour);
    if (!Number.isInteger(n) || n < 1 || n > MAX_PER_HOUR_CAP) {
      return `maxPerHour must be a whole number from 1 to ${MAX_PER_HOUR_CAP}`;
    }
  }
  return null;
}

/** "completed" | "failed" | other, from an event type. */
function eventName(eventType) {
  const s = String(eventType || "");
  const at = s.lastIndexOf("].");
  return at >= 0 ? s.slice(at + 2) : s.split(".").pop() || "";
}

/**
 * What a condition can test on a fired bot event: the source's handoff
 * (the JSON its answer ended with), its `event`, and `status` ("failed"
 * for a failed run when its handoff doesn't say).
 */
function factsOf(event) {
  const c = (event && event.content) || {};
  const handoff =
    typeof c.output === "string" ? lastJsonObject(c.output) || {} : {};
  const name = eventName(event && event.eventType);
  const facts = { ...handoff, event: name };
  if (facts.status === undefined && name === "failed") facts.status = "failed";
  return facts;
}

function valueAt(obj, key) {
  let at = obj;
  for (const part of String(key).split(".")) {
    if (!isObj(at) && !Array.isArray(at)) return undefined;
    at = at[part];
  }
  return at;
}

/** Does `when` hold for `event`? No condition: always. */
function whenHolds(when, event) {
  if (when == null || when === "") return true;
  const w = parseWhen(when);
  if (!w) return false;
  const got = valueAt(factsOf(event), w.key);
  const same =
    got !== undefined &&
    got !== null &&
    String(got).toLowerCase() === w.value.toLowerCase();
  return w.op === "=" ? same : !same;
}

/** The source bot ended "nothing to do" (its handoff's status is none). */
function endedWithNothing(event) {
  const s = factsOf(event).status;
  return typeof s === "string" && s.trim().toLowerCase() === "none";
}

/**
 * The fresh-run limit: how many fresh runs each bot had in the last hour.
 * `allow(botId, max)` counts one when it's under `max`.
 */
function createFreshRunGuard({ now = Date.now } = {}) {
  const runs = new Map(); // botId → [ms]
  const recent = (botId) => {
    const t = now();
    const list = (runs.get(botId) || []).filter((x) => t - x < HOUR_MS);
    runs.set(botId, list);
    return list;
  };
  return {
    allow(botId, max = DEFAULT_MAX_PER_HOUR) {
      const list = recent(botId);
      if (list.length >= max) return false;
      list.push(now());
      return true;
    },
    count: (botId) => recent(botId).length,
  };
}

/** The key that makes an action fire once per job. */
function onceKey(sub, botId, eventType) {
  return `${botId}|${eventType}|${actionOf(sub)}`;
}

/**
 * How the action reads, after the event ("→ run Ticket Bot (fresh)").
 * `targetName`: the bot it acts on; `self`: that's the source bot itself.
 */
function actionText(sub, targetName, { self = false } = {}) {
  const who = self ? "it" : targetName || "a bot";
  switch (actionOf(sub)) {
    case "run":
      return self ? "run it again (fresh)" : `run ${who} (fresh)`;
    case "pause":
      return `pause ${who}`;
    case "resume":
      return `turn on ${who}`;
    case "notify":
      return "notify you";
    default:
      return `hand on to ${who}`;
  }
}

/** The actions a UI offers, with their words. */
const ACTION_CHOICES = [
  { value: "handOn", label: "Hand on (same job)" },
  { value: "run", label: "Run fresh (new job)" },
  { value: "pause", label: "Pause it" },
  { value: "resume", label: "Turn it on" },
  { value: "notify", label: "Notify me" },
];

module.exports = {
  ACTIONS,
  ACTION_CHOICES,
  DEFAULT_ACTION,
  DEFAULT_MAX_PER_HOUR,
  MAX_PER_HOUR_CAP,
  actionOf,
  isHandOn,
  maxPerHourOf,
  parseWhen,
  subscriptionActionError,
  eventName,
  factsOf,
  whenHolds,
  endedWithNothing,
  createFreshRunGuard,
  onceKey,
  actionText,
};
