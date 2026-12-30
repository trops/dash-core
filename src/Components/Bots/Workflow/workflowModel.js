/**
 * workflowModel.js — the Workflow screen's line (DASH-307, the approved
 * Workflow board), read from and written to what the engine already keeps.
 *
 * A dashboard's workflow is its team:
 *
 *   the line      the team's bots in hand-on order: each bot after the first
 *                 runs when the one before it completes (a `completed`
 *                 subscription, electron/bots/botEvents.js)
 *   a bot step    one of those bots
 *   a check step  one of that bot's own checks (bot-checks: a check or a
 *                 reviewer); a fail goes back to that bot (↺ <bot>)
 *   a stop step   one of its checks of kind "you" (it waits for your OK)
 *   what starts   the first bot's schedules and its subscriptions to events
 *   a job         from anything outside the line (a widget event, another
 *                 dashboard's bot finishing)
 *
 * Every change here is a list of bot saves ({ id, …fields }) the screen
 * hands to bots.save, so the line is always what is stored.
 *
 * Pure: no React, no IPC.
 */
import { addTrigger, botRefOf, parseBotEventType } from "../teamDiagram";
import { actionOf } from "../triggerActionView";
import { isJobStep, shownBots } from "../teamUtils";

export const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
export const DAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
// Cron's day numbers for Monday … Sunday.
const CRON_DAY = [1, 2, 3, 4, 5, 6, 0];
export const WEEKDAYS = [1, 1, 1, 1, 1, 0, 0];
export const DEFAULT_TIME = "09:00";
// What a scheduled start asks the first bot (a schedule needs words).
export const SCHEDULE_PROMPT = "Start the workflow: take the next item.";

const list = (v) => (Array.isArray(v) ? v : []);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// What makes a link part of the line: the next bot starts when a team bot
// does something. "hand on" and "run (fresh)" both start it; teams wired
// before the Workflow screen (the old team diagram) mostly used "run" and
// their own events, and showing only their first bot hid the rest.
const LINE_ACTIONS = new Set(["handOn", "run"]);

/**
 * A subscription that starts this bot when a team bot finishes or sends an
 * event. A failure isn't a hand-on (it's a way back), so it doesn't count.
 * The bot is matched by its id or, when the id isn't a team bot's (a bot
 * made again keeps its ref but gets a new id), by its ref (DASH-318).
 * `refs`: ref → id of the bots that count.
 */
function chainSource(sub, ids, refs = null) {
  if (!sub || !LINE_ACTIONS.has(actionOf(sub))) return null;
  const p = parseBotEventType(sub.eventType);
  if (!p || p.event === "failed") return null;
  if (ids.has(p.botId)) return p.botId;
  const byRef = refs ? refs.get(p.ref) : null;
  return byRef && ids.has(byRef) ? byRef : null;
}

/** ref → id for the bots given (a ref two bots share counts for neither). */
function refMap(bots = []) {
  const out = new Map();
  const twice = new Set();
  for (const b of list(bots).filter(Boolean)) {
    const r = botRefOf(b);
    if (out.has(r)) twice.add(r);
    else out.set(r, b.id);
  }
  for (const r of twice) out.delete(r);
  return out;
}

/**
 * Who hands on to whom inside the team (the lead too): `{ from, to }`.
 * A bot listening to itself doesn't count.
 */
export function teamEdges(bots = []) {
  const all = list(bots).filter(Boolean);
  const ids = new Set(all.map((b) => b.id));
  const refs = refMap(all);
  const out = [];
  for (const to of all) {
    for (const sub of list(to.subscriptions)) {
      const from = chainSource(sub, ids, refs);
      if (from && from !== to.id) out.push({ from, to: to.id });
    }
  }
  return out;
}

/**
 * Where the dashboard keeps its workflow's first bot (`workspace.workflow`,
 * DASH-321): a botId, null for a workflow emptied on the Workflow screen,
 * or undefined when it was never set (a team from before it).
 */
export function storedFirst(workspace) {
  const wf = workspace && workspace.workflow;
  if (!wf || typeof wf !== "object" || !("first" in wf)) return undefined;
  return typeof wf.first === "string" && wf.first ? wf.first : null;
}

/**
 * The longest walk along the hand-ons from `startId`, nobody twice: at a
 * fork it takes the branch that goes furthest (the first one on a tie).
 */
function longestFrom(startId, edges) {
  const next = new Map();
  for (const e of edges) {
    if (!next.has(e.from)) next.set(e.from, []);
    if (!next.get(e.from).includes(e.to)) next.get(e.from).push(e.to);
  }
  const walk = (id, seen) => {
    seen.add(id);
    let best = [];
    for (const to of next.get(id) || []) {
      if (seen.has(to)) continue;
      const rest = walk(to, seen);
      if (rest.length > best.length) best = rest;
    }
    seen.delete(id);
    return [id, ...best];
  };
  return walk(startId, new Set());
}

/**
 * The bots in the workflow, in order (DASH-318): the longest chain of
 * hand-ons, from a bot that hands on and is handed nothing (in a loop,
 * where the last bot hands back to the first: any bot but the lead that
 * hands on), taking the furthest branch at a fork. Nobody twice. On a tie
 * the team's order decides. Bots off the chain aren't in it
 * (`outsideBots`). A team with no hand-ons is a line of one, or none: the
 * bot kept as the workflow's first (`first`, storedFirst) — the lead too —
 * else, when nothing was kept, its first bot that isn't the lead.
 */
export function lineBots(bots = [], first = undefined) {
  const all = list(bots).filter(Boolean);
  const edges = teamEdges(all);
  const byId = new Map(all.map((b) => [b.id, b]));
  const into = new Set(edges.map((e) => e.to));
  const from = new Set(edges.map((e) => e.from));
  const roots = all.filter((b) => from.has(b.id) && !into.has(b.id));
  const starts = roots.length
    ? roots
    : all.filter((b) => b.role !== "lead" && from.has(b.id));
  if (!starts.length) {
    if (first !== undefined) {
      const kept = first ? byId.get(first) : null;
      if (kept || first === null) return kept ? [kept] : [];
    }
    const solo = shownBots(all).find((b) => b.role !== "lead");
    return solo ? [solo] : [];
  }
  let best = [];
  for (const s of starts) {
    const ids = longestFrom(s.id, edges);
    if (ids.length > best.length) best = ids;
  }
  return best.map((id) => byId.get(id)).filter(Boolean);
}

/** The team's bots that aren't in the workflow's line. */
export function outsideBots(bots = [], line = []) {
  const ids = new Set(list(line).map((b) => b && b.id));
  return list(bots).filter((b) => b && !ids.has(b.id) && !isJobStep(b));
}

/** What a check does when it fails: back (to its bot), ask, stop. */
export function failOf(step, checks) {
  const f = (step && step.onFail) || (checks && checks.onFail) || "retry";
  if (f === "keep") return "keep";
  return f === "you" ? "ask" : f === "stop" ? "stop" : "back";
}

/** "↺ Triage", "⏸ ask me", "✕ stop": the mark at a check's right. */
export function loopText(step) {
  if (step.fail === "ask") return "⏸ ask me";
  if (step.fail === "stop") return "✕ stop";
  // Keep going (DASH-350): the job goes on.
  if (step.fail === "keep") return "→ keep going";
  return `↺ ${step.back}`;
}

/**
 * The line's steps, top to bottom: each bot, then its own checks.
 * `{ k: "bot"|"check"|"stop", name, botId, bot, index? (its place in the
 * bot's checks), back?, fail? }`.
 */
export function lineSteps(line = []) {
  const out = [];
  // A check's Send back → To (DASH-337): ↺ that bot, else its own.
  const nameOf = (id) => {
    const b = list(line).find((x) => x && String(x.id) === String(id));
    return b ? b.name || "Bot" : null;
  };
  for (const bot of line) {
    out.push({ k: "bot", name: bot.name || "Bot", botId: bot.id, bot });
    const checks = bot.checks || null;
    list(checks && checks.steps).forEach((s, index) => {
      out.push({
        k: s.kind === "you" ? "stop" : "check",
        name: s.name || (s.kind === "you" ? "You approve" : "Check"),
        botId: bot.id,
        bot,
        index,
        back: (s.backTo && nameOf(s.backTo)) || bot.name || "Bot",
        fail: s.kind === "you" ? null : failOf(s, checks),
      });
    });
  }
  return out;
}

/**
 * Where a step added at gap `at` (0 = before the first step) goes: the
 * nearest bot above it and the place in that bot's checks. Null above the
 * first bot (a check needs work to check).
 */
export function ownerAt(steps = [], at = 0) {
  for (let i = Math.min(at, steps.length) - 1; i >= 0; i--) {
    const s = steps[i];
    if (s.k === "bot") {
      const index = steps
        .slice(i + 1, at)
        .filter((x) => x.botId === s.botId && x.k !== "bot").length;
      return { botId: s.botId, bot: s.bot, index };
    }
  }
  return null;
}

/** A bot's checks and stops on the line, in the order they run (AC18). */
export function checksOf(steps = [], botId) {
  return steps.filter((s) => s.k !== "bot" && s.botId === botId);
}

/** A bot's number on the line: only bots are numbered (AC18). 0: not on it. */
export function botNumber(line = [], botId) {
  return list(line).findIndex((b) => b && b.id === botId) + 1;
}

/**
 * Every place a bot has on the line, from 1: a helper has one for each step
 * that does one of its jobs (AC36).
 */
export const botPlaces = (line = [], bot) =>
  list(line).flatMap((b, i) =>
    b && bot && (b.id === bot.id || b.doesJob?.bot === bot.id) ? [i + 1] : [],
  );

/** "Coder · check 2 of 8", "Triage · stop for my OK": a check's place. */
export function checkPlace(steps = [], botId, index) {
  const mine = checksOf(steps, botId);
  const at = mine.find((s) => s.index === index);
  if (!at) return "";
  if (at.k === "stop") return `${at.bot.name || "Bot"} · stop for my OK`;
  const checks = mine.filter((s) => s.k === "check");
  return `${at.bot.name || "Bot"} · check ${checks.indexOf(at) + 1} of ${checks.length}`;
}

/** A bot's checks with the one at `from` moved to `to` (a drag, or ↑ ↓). */
export function movedCheck(checks, from, to) {
  const steps = list(checks && checks.steps).slice();
  if (from === to || !steps[from] || to < 0 || to >= steps.length)
    return checks;
  const [it] = steps.splice(from, 1);
  steps.splice(to, 0, it);
  return { ...checks, steps };
}

// ---- Schedules -------------------------------------------------------------

/** The first bot's schedule: `{ index, cron, prompt }` or null. */
export function scheduleOf(bot) {
  const i = list(bot && bot.schedules).findIndex((s) => s && s.cron);
  return i < 0 ? null : { index: i, ...bot.schedules[i] };
}

const pad = (n) => String(n).padStart(2, "0");

export const EVERY_DAY = [1, 1, 1, 1, 1, 1, 1];
// "Every N" takes only numbers that repeat evenly through the hour or day;
// everyWords says them for a unit: "1, 2, 3, 4, 6, 8 or 12".
const MINUTES_OK = [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30];
const EVERY_OK = { minutes: MINUTES_OK, hours: [1, 2, 3, 4, 6, 8, 12] };
export const everyWords = (unit) =>
  (EVERY_OK[unit] || []).join(", ").replace(/, (\d+)$/, " or $1");

/** Days (Monday … Sunday, 1/0) from a cron's day field, or null. */
function parseDow(dow) {
  const on = new Set(dow === "*" ? CRON_DAY : []);
  for (const piece of dow === "*" ? [] : String(dow).split(",")) {
    const r = piece.match(/^(\d)(?:-(\d))?$/);
    if (!r) return null;
    const [a, b] = [Number(r[1]), Number(r[2] ?? r[1])];
    if (a > 7 || b > 7 || b < a) return null;
    for (let d = a; d <= b; d++) on.add(d === 7 ? 0 : d);
  }
  return CRON_DAY.map((d) => (on.has(d) ? 1 : 0));
}

/** A cron's day field for days (Monday … Sunday): *, 1-5, 1,3,5; null: none. */
function dowFor(days = []) {
  const picked = CRON_DAY.filter((_, i) => days[i]);
  if (!picked.length) return null;
  if (picked.length === 7) return "*";
  if (same(days.map(Number), WEEKDAYS)) return "1-5";
  return picked.sort((a, b) => a - b).join(",");
}

const cronParts = (cron) => {
  const parts = String(cron || "").match(/\S+/g) || [];
  return parts.length === 5 ? parts : null;
};

/**
 * Days (Monday … Sunday, 1/0) and "HH:MM" from a cron "m h * * dow", or
 * null when it isn't one the board's days and time can show.
 */
export function parseCron(cron) {
  const parts = cronParts(cron);
  if (!parts) return null;
  const [m, h, dom, mon, dow] = parts;
  if (!/^\d+$/.test(m) || !/^\d+$/.test(h) || dom !== "*" || mon !== "*")
    return null;
  if (Number(m) > 59 || Number(h) > 23) return null;
  const days = parseDow(dow);
  return days ? { days, time: `${pad(h)}:${pad(m)}` } : null;
}

/** The cron for days (Monday … Sunday) at "HH:MM"; null with no day. */
export function cronFor(days = WEEKDAYS, time = DEFAULT_TIME) {
  const t = String(time || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!t || Number(t[1]) > 23 || Number(t[2]) > 59) return null;
  const dow = dowFor(days);
  return dow ? `${Number(t[2])} ${Number(t[1])} * * ${dow}` : null;
}

/** Whether `n` is a number an "every N <unit>" schedule may take (EVERY_OK). */
export const everyOk = (n, unit) =>
  String(n).trim() !== "" && (EVERY_OK[unit] || []).includes(Number(n));

/** "*\/N * * * dow" / "0 *\/N * * dow" ("*": N = 1); null: no day, N not in EVERY_OK. */
export function cronEvery(n, unit, days = EVERY_DAY) {
  const dow = everyOk(n, unit) ? dowFor(days) : null;
  if (!dow) return null;
  const step = Number(n) === 1 ? "*" : `*/${Number(n)}`;
  return unit === "minutes" ? `${step} * * * ${dow}` : `0 ${step} * * ${dow}`;
}

/** "*" → 1, "*\/N" → N, else null. */
const stepOf = (f) =>
  f === "*" ? 1 : /^\*\/\d+$/.test(f) ? Number(f.slice(2)) : null;

/**
 * What the board can show of a cron: `{ kind: "days", days, time }`,
 * `{ kind: "every", n, unit, days }`, or null (keep it as a cron).
 */
export function parseSchedule(cron) {
  const p = parseCron(cron);
  if (p) return { kind: "days", ...p };
  const [m, h, dom, mon, dow] = cronParts(cron) || [];
  const days = dom === "*" && mon === "*" ? parseDow(dow) : null;
  if (!days) return null;
  const mins = stepOf(m);
  if (mins !== null && h === "*" && everyOk(mins, "minutes"))
    return { kind: "every", n: mins, unit: "minutes", days };
  const hours = stepOf(h);
  if (m === "0" && hours !== null && everyOk(hours, "hours"))
    return { kind: "every", n: hours, unit: "hours", days };
  return null;
}

/** Whether text looks like a cron: five fields of digits and * , / -. */
export function isCron(text) {
  const parts = cronParts(text);
  return !!parts && parts.every((f) => /^[\d*,/-]+$/.test(f));
}

/** "Weekdays", "Every day", "M W F", "No days picked". */
export function daysText(days = []) {
  const n = days.reduce((a, b) => a + (b ? 1 : 0), 0);
  if (n === 7) return "Every day";
  if (n === 5 && !days[5] && !days[6]) return "Weekdays";
  if (n === 0) return "No days picked";
  return DAY_LETTERS.filter((_, i) => days[i]).join(" ");
}

/**
 * "Weekdays at 09:00", "Every 10 minutes", "Every 2 hours on weekdays", or
 * the cron itself when the board can't show it.
 */
export function scheduleText(cron) {
  const p = parseSchedule(cron);
  if (!p) return `on the schedule ${cron}`;
  if (p.kind === "days") return `${daysText(p.days)} at ${p.time}`;
  const one = p.unit === "minutes" ? "minute" : "hour";
  const every = p.n === 1 ? `Every ${one}` : `Every ${p.n} ${p.unit}`;
  const d = daysText(p.days);
  if (d === "Every day") return every;
  return `${every} on ${d === "Weekdays" ? "weekdays" : d}`;
}

/** The first bot with its schedule set (days and time), or removed. */
export function withSchedule(bot, cron) {
  const schedules = list(bot && bot.schedules).slice();
  const cur = scheduleOf(bot);
  if (!cron) {
    if (cur) schedules.splice(cur.index, 1);
    return { id: bot.id, schedules };
  }
  if (cur) schedules[cur.index] = { ...schedules[cur.index], cron };
  else schedules.push({ cron, prompt: SCHEDULE_PROMPT });
  return { id: bot.id, schedules };
}

// ---- What starts a job --------------------------------------------------------

/**
 * The first bot's triggers from outside the line: widget events
 * (`kind: "event"`) and other dashboards' bots finishing (`kind: "after"`).
 */
export function entryTriggers(entry, teamIds = new Set()) {
  const out = [];
  for (const sub of list(entry && entry.subscriptions)) {
    if (!sub || !sub.eventType) continue;
    const p = parseBotEventType(sub.eventType);
    if (p) {
      if (teamIds.has(p.botId)) continue;
      if (p.event === "completed" || p.event === "failed")
        out.push({ kind: "after", sub, botId: p.botId, event: p.event });
      continue;
    }
    out.push({ kind: "event", sub });
  }
  return out;
}

/** "workRequested" → "work requested": an event with no words of its own. */
const plainEvent = (name) =>
  String(name || "an event")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase();

/** "Ticket", from a trigger's "Code Factory › Ticket › workRequested". */
const widgetOf = (sub) => String((sub && sub.label) || "").split(" › ")[1];

/**
 * The start row's words (AC37): what starts a job, in a sentence, then "or
 * when you ask". `names(botId)` → the workflow a bot finishing belongs to.
 * `says(sub)` → a widget's own words for its event ("you press Start on a
 * ticket"). `byHand` false (DASH-321): only its schedule and triggers.
 */
export function triggerLine({
  entry,
  teamIds,
  names = () => null,
  says = () => null,
  byHand = true,
}) {
  const parts = [];
  const sched = scheduleOf(entry);
  if (sched) {
    const text = scheduleText(sched.cron);
    parts.push(text.charAt(0).toLowerCase() + text.slice(1));
  }
  for (const t of entryTriggers(entry, teamIds)) {
    if (t.kind === "event") {
      const from = widgetOf(t.sub);
      parts.push(
        `when ${
          says(t.sub) ||
          `${from ? `${from} says` : "a widget says"} "${plainEvent(t.sub.source?.event)}"`
        }`,
      );
    } else if (t.event === "completed")
      parts.push(`after ${names(t.botId) || "another workflow"} finishes`);
  }
  if (byHand) parts.push("when you ask");
  const all = [...new Set(parts)];
  if (!all.length) return "Nothing starts it";
  const last = all.pop();
  return `Starts ${all.length ? `${all.join(", ")}, or ` : ""}${last}`;
}

// ---- Changing the line --------------------------------------------------------

/**
 * The saves that make `next` the line (was `prev`): each bot in it hands
 * on to the one after it and to no other line bot; a bot taken out stops
 * listening to line bots. The first bot's triggers (schedules, events from
 * outside the line) follow the first place. `checks`: `{ [botId]: checks }`
 * to save too. Only bots that change are saved.
 */
export function rewire(bots = [], prev = [], next = [], checks = {}) {
  const all = list(bots).filter(Boolean);
  const byId = new Map(all.map((b) => [b.id, b]));
  const touched = new Set([...prev, ...next].map((b) => b.id));
  const lineIds = new Set(touched);
  const refs = refMap(all);
  const out = new Map();
  const cur = (id) => out.get(id) || { ...byId.get(id) };

  // Every bot involved hands on only from the bot before it in `next`
  // (a link it already has is kept as it is; one found only by its ref,
  // with an old id, is made again with the bot's id so it runs).
  const before = new Map(next.map((b, i) => [b.id, i ? next[i - 1].id : null]));
  for (const id of touched) {
    const want = before.get(id) || null;
    const b = cur(id);
    let has = false;
    b.subscriptions = list(b.subscriptions).filter((s) => {
      const src = chainSource(s, lineIds, refs);
      if (!src) return true;
      const exact = (parseBotEventType(s.eventType) || {}).botId === src;
      if (src === want && !has && exact) {
        has = true;
        return true;
      }
      return false;
    });
    out.set(
      id,
      want && !has
        ? addTrigger(
            b,
            byId.get(want) || { id: want },
            "completed",
            "Completed",
            "",
          )
        : b,
    );
  }
  // The first bot's own triggers go with the first place.
  const oldFirst = prev[0] && prev[0].id;
  const newFirst = next[0] && next[0].id;
  if (oldFirst && newFirst && oldFirst !== newFirst) {
    const from = cur(oldFirst);
    const to = cur(newFirst);
    const outside = list(from.subscriptions).filter(
      (s) => !chainSource(s, lineIds, refs),
    );
    const outsideKeys = new Set(outside.map((s) => s.eventType));
    to.schedules = [...list(to.schedules), ...list(from.schedules)];
    to.subscriptions = [
      ...list(to.subscriptions).filter((s) => !outsideKeys.has(s.eventType)),
      ...outside,
    ];
    from.schedules = [];
    from.subscriptions = list(from.subscriptions).filter(
      (s) => !outsideKeys.has(s.eventType),
    );
    out.set(oldFirst, from);
    out.set(newFirst, to);
  }
  for (const [id, c] of Object.entries(checks || {})) {
    if (!byId.has(id) && !out.has(id)) continue;
    const b = cur(id);
    b.checks = c;
    out.set(id, b);
  }
  const saves = [];
  for (const [id, b] of out) {
    const was = byId.get(id) || {};
    const save = { id };
    for (const f of ["subscriptions", "schedules", "checks"]) {
      if (b[f] !== undefined && !same(b[f] ?? null, was[f] ?? null))
        save[f] = b[f];
    }
    if (Object.keys(save).length > 1) saves.push(save);
  }
  return saves;
}

/** A bot's checks with steps cut out at `from` (the rest stay), or null. */
function cutChecks(checks, from) {
  const steps = list(checks && checks.steps);
  const kept = steps.slice(0, from);
  return {
    kept: kept.length ? { ...checks, steps: kept } : null,
    moved: steps.slice(from),
  };
}

const withSteps = (checks, steps) =>
  steps.length
    ? {
        onFail: "retry",
        maxTries: 3,
        handsOn: "answer",
        ...(checks || {}),
        steps,
      }
    : null;

/** The line with `bot` put in at gap `at` (after the bot above it). */
export function lineWith(line, steps, at, bot) {
  const owner = ownerAt(steps, at);
  const without = line.filter((b) => b.id !== bot.id);
  const pos = owner ? without.findIndex((b) => b.id === owner.botId) + 1 : 0;
  return [...without.slice(0, pos), bot, ...without.slice(pos)];
}

/** The line with a bot swapped with the one before (-1) or after (+1). */
export function lineMoved(line, botId, d) {
  const i = line.findIndex((b) => b.id === botId);
  const j = i + d;
  if (i < 0 || j < 0 || j >= line.length) return line;
  const next = line.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/**
 * The workflow's first bot to keep on the dashboard after a change that
 * makes `next` the line: `{ first }`, or null when nothing needs saving. A
 * line of one (or none) has no hand-ons, so only this keeps it; a longer
 * line is its hand-ons, and the dashboard isn't written.
 */
export function firstToKeep(kept, next = []) {
  if (next.length > 1) return null;
  const first = next[0] ? next[0].id : null;
  return kept === first ? null : { first };
}

/**
 * Put `bot` in the line at gap `at`: after the bot above it (whose checks
 * below the gap now check the new bot's work), else first.
 */
export function insertBot(bots, line, steps, at, bot) {
  const owner = ownerAt(steps, at);
  const next = lineWith(line, steps, at, bot);
  const checks = {};
  if (owner) {
    const { kept, moved } = cutChecks(owner.bot.checks, owner.index);
    if (moved.length) {
      checks[owner.botId] = kept;
      checks[bot.id] = withSteps(bot.checks, [
        ...list(bot.checks && bot.checks.steps),
        ...moved,
      ]);
    }
  }
  // A bot just made may not be in the team's list yet.
  const all = list(bots).some((b) => b && b.id === bot.id)
    ? bots
    : [...list(bots), bot];
  return rewire(all, line, next, checks);
}

/** The bot before step `i` whose checks a removed step's would join. */
const takesChecks = (line, i) =>
  line
    .slice(0, i)
    .reverse()
    .find((b) => !isJobStep(b)) || null;

/**
 * What removing a bot's step changes, for the question that asks first
 * (drawing 34): [{ title, text }].
 */
export function removalSays(line, botId) {
  const i = line.findIndex((b) => String(b.id) === String(botId));
  if (i < 0) return [];
  const named = (b) => b.name || "a bot";
  const own = list(line[i].checks && line[i].checks.steps);
  const names = (l, none) => l.map((s) => `“${s.name || none}”`).join(", ");
  const to = takesChecks(line, i);
  const [prev, next] = [line[i - 1], line[i + 1]];
  const out = [];
  const stops = own.filter((s) => s.kind === "you");
  if (stops.length) {
    const many = stops.length > 1;
    out.push({
      title: `Your ${many ? "approvals" : "approval"} ${to ? (many ? "stay" : "stays") : many ? "go with it" : "goes with it"}`,
      text: to
        ? `${names(stops, "You approve")} ${many ? "move" : "moves"} to ${named(to)}'s step. You're still asked, after ${named(to)} finishes.`
        : `${names(stops, "You approve")} ${many ? "are" : "is"} on this step. Without it, the work goes on without asking you.`,
    });
  }
  const checks = own.filter((s) => s.kind !== "you");
  if (checks.length) {
    const many = checks.length > 1;
    out.push({
      title: many
        ? `Its ${checks.length} checks ${to ? "move" : "go with it"}`
        : `Its check ${to ? "moves" : "goes with it"}`,
      text: to
        ? `${names(checks, "Check")} ${many ? "check" : "checks"} ${named(to)}'s work instead.`
        : names(checks, "Check"),
    });
  }
  if (prev && next)
    out.push({
      title: "The line joins back up",
      text: `${named(next)} gets its work from ${named(prev)}, the step before.`,
    });
  else if (next)
    out.push({
      title: "The job starts at the next step",
      text: `${named(next)} gets the job first.`,
    });
  else if (prev)
    out.push({
      title: "The workflow ends sooner",
      text: `${named(prev)}'s step is the last one.`,
    });
  if (next)
    out.push({
      title: "Later steps may count on its work",
      text: "Dash can't tell. Do a dry run before the first real job.",
    });
  return out;
}

/**
 * Take a bot out of the line. Its checks and stops stay in the line, on the
 * bot before it that can have them: never a helper's step, which has none
 * and would hide them (AC36). `moved` says how many now send work back
 * there. With no such bot they stay on the one taken out.
 */
export function removeBot(bots, line, botId) {
  const i = line.findIndex((b) => b.id === botId);
  if (i < 0) return { saves: [], line, moved: 0, to: null };
  const bot = line[i];
  const next = line.filter((b) => b.id !== botId);
  const prevBot = takesChecks(line, i);
  const own = list(bot.checks && bot.checks.steps);
  const checks = {};
  if (prevBot && own.length) {
    checks[prevBot.id] = withSteps(prevBot.checks, [
      ...list(prevBot.checks && prevBot.checks.steps),
      ...own,
    ]);
    checks[bot.id] = null;
  }
  return {
    saves: rewire(bots, line, next, checks),
    line: next,
    // Checks that sent work back to it (its stops send nothing back).
    moved: prevBot ? own.filter((x) => x.kind !== "you").length : 0,
    to: prevBot ? prevBot.name : null,
  };
}

/** Swap a bot with the one before (-1) or after (+1) it; its checks go too. */
export function moveBot(bots, line, botId, d) {
  const next = lineMoved(line, botId, d);
  return next === line ? [] : rewire(bots, line, next);
}

/** An id for a step added to a bot's checks, unused in them. */
export function newStepId(steps = []) {
  const ids = new Set(steps.map((s) => s.id));
  let n = steps.length + 1;
  while (ids.has(`step_c${n}`)) n++;
  return `step_c${n}`;
}

/** A stop ("You approve") added to `owner`'s checks at `index`. */
export function insertStop(owner, index) {
  const steps = list(owner.checks && owner.checks.steps).slice();
  steps.splice(Math.max(0, Math.min(index, steps.length)), 0, {
    id: newStepId(steps),
    kind: "you",
    name: "You approve",
  });
  return { id: owner.id, checks: withSteps(owner.checks, steps) };
}

/** What to save to put bots back as they were (Undo). */
export function restoreOf(bots = [], saves = []) {
  const byId = new Map(list(bots).map((b) => [b.id, b]));
  return saves
    .map((s) => {
      const was = byId.get(s.id);
      if (!was) return null;
      const back = { id: s.id };
      for (const f of Object.keys(s)) {
        if (f !== "id") back[f] = was[f] === undefined ? null : was[f];
      }
      if (back.subscriptions === null) back.subscriptions = [];
      if (back.schedules === null) back.schedules = [];
      return back;
    })
    .filter(Boolean);
}

/** "1 step" / "2 steps". */
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
