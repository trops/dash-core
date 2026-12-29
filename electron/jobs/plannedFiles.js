/**
 * plannedFiles.js — the plan a bot's changes are judged by: the files the
 * bots before it named, plus any it asked you for by name and you answered
 * (John, 2026-12-29: a Coder that adds a file to its own list isn't
 * following the plan). Pure.
 */
"use strict";

const PLAN_KEYS = ["files", "newFiles", "tests"];

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** Keys as a check's settings give them: a list, or "files, tests". */
function keysOf(planKeys) {
  const list = Array.isArray(planKeys)
    ? planKeys
    : String(planKeys || "").split(",");
  const keys = list.map((k) => String(k).trim()).filter(Boolean);
  return keys.length ? keys : PLAN_KEYS;
}

/** The paths a handoff names under these keys. */
function pathsIn(handoff, keys) {
  const out = [];
  for (const k of keys) {
    const v = isObj(handoff) ? handoff[k] : null;
    for (const x of Array.isArray(v) ? v : v ? [v] : []) {
      const p = isObj(x) ? x.file || x.path : x;
      if (typeof p === "string" && p.trim()) out.push(p.trim());
    }
  }
  return [...new Set(out)];
}

/**
 * What the bots before this one's first step in the job handed on, newest
 * first: [{ from, handoff }]. Later steps pass on this bot's own list, so
 * they never count as the plan.
 */
function plansBefore(job, botId) {
  const steps = (job && job.steps) || [];
  const first = steps.findIndex((s) => s && s.botId === botId);
  return steps
    .slice(0, first < 0 ? steps.length : first)
    .filter((s) => s && s.status === "done" && isObj(s.handoff))
    .map((s) => ({ from: s.botName || null, handoff: s.handoff }))
    .reverse();
}

const SAID_NO = /^\W*(no|nope|nah|don'?t|do not|stop|never)\b/i;

/** Questions a bot's work asked and you answered: [{ question, answer }]. */
function answeredIn(goals) {
  const out = [];
  for (const goal of goals || []) {
    for (const task of (goal && goal.tasks) || []) {
      let question = "";
      for (const r of task.history || []) {
        if (r && r.ask) question = String(r.ask);
        else if (r && r.by === "you" && r.status === "answer" && question) {
          out.push({ question, answer: String(r.summary || "") });
          question = "";
        }
      }
    }
  }
  return out;
}

const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const names = (text, path) =>
  new RegExp(`(^|[^\\w./-])(\\./)?${escaped(path)}(?![\\w/-]|\\.\\w)`).test(
    text,
  );

/** Files named in a question you answered, unless the answer was a no. */
function agreedFiles(paths, answered) {
  const base = (p) => p.split("/").pop();
  return paths.filter((p) => {
    const alone = paths.filter((x) => base(x) === base(p)).length === 1;
    return (answered || []).some(
      (a) =>
        !SAID_NO.test(a.answer) &&
        (names(a.question, p) || (alone && names(a.question, base(p)))),
    );
  });
}

/**
 * The handoff a planned-files check reads: the newest one before this bot
 * that names files, with the ones you agreed to added.
 * @returns {{ handoff: object, from: string|null, agreed: string[] }|null}
 */
function planFor({ plans, answered, own, planKeys }) {
  const keys = keysOf(planKeys);
  const plan = (plans || []).find((p) => pathsIn(p.handoff, keys).length);
  if (!plan) return null;
  const planned = pathsIn(plan.handoff, keys);
  const more = pathsIn(own, keys).filter((p) => !planned.includes(p));
  const agreed = agreedFiles(more, answered);
  const handoff = { ...plan.handoff };
  if (agreed.length) {
    handoff[keys[0]] = [...pathsIn(plan.handoff, [keys[0]]), ...agreed];
  }
  return { handoff, from: plan.from, agreed };
}

module.exports = { PLAN_KEYS, plansBefore, answeredIn, agreedFiles, planFor };
