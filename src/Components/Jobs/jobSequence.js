/**
 * jobSequence.js — a job told top to bottom, like a bot's own run
 * (live-job-view LJV-003 AC5, John's drawing 27, 2026-12-28): who asked
 * whom, each bot's tries, the check that failed or passed, what was handed
 * on. Pure.
 *
 *   sequenceOf  the job's steps in the order to tell them: a lead that
 *               asked its bots starts, then they work, then it finishes
 *   startOf     who started a step, or null when the row before says it
 *   partsOf     a step's rows, with the one that opens to its log
 */
import { isBotJob, jobTimeline } from "../Goals/jobTimeline";
import { youCheckOf } from "./needsYouView";

const msOf = (v) => {
  const t = typeof v === "number" ? v : Date.parse(v || "");
  return Number.isFinite(t) ? t : null;
};
const whyOf = (step) => (step && step.why) || {};
const LIVE = ["running", "checking"];

/** How long a step took, in ms, once it's over. */
export function stepMs(step) {
  const a = msOf(step && (step.startedAt || step.runAt));
  const b = msOf(step && step.endedAt);
  return a != null && b != null && b >= a ? b - a : null;
}

/**
 * @param {object} job
 * @param {Array}  rows  jobScreenSteps rows (the bots to come have no step)
 * @returns {Array<{ kind: "start"|"step"|"ahead", row, next? }>}
 */
export function sequenceOf(job, rows) {
  const out = [];
  const steps = rows.filter((r) => r.step);
  const lead = job && job.leadId;
  const within = (l, s) => {
    const end = msOf(l.endedAt);
    const at = msOf(s.startedAt || s.runAt);
    return end == null || at == null || at < end;
  };
  for (let i = 0; i < steps.length; i++) {
    const row = steps[i];
    out.push({ kind: "start", row, first: i === 0 });
    let j = i + 1;
    if (lead && row.step.botId === lead) {
      while (
        j < steps.length &&
        steps[j].step.botId !== lead &&
        (whyOf(steps[j].step).kind === "asked" || j > i + 1) &&
        within(row.step, steps[j].step)
      ) {
        out.push({ kind: "start", row: steps[j], first: false });
        out.push({ kind: "step", row: steps[j] });
        j += 1;
      }
    }
    out.push({ kind: "step", row });
    i = j - 1;
  }
  const ahead = rows.filter((r) => !r.step);
  // Who its work went to: the bot that asked for it, or the one handed on to.
  for (const item of out) {
    if (item.kind !== "step") continue;
    const why = whyOf(item.row.step);
    const after = steps[steps.indexOf(item.row) + 1];
    // A bot you sent back (or ran again) still got its work from the one
    // before; a lead's turns follow each other without handing on.
    const onward =
      after &&
      (whyOf(after.step).kind === "handon" ||
        (["you", "manual"].includes(whyOf(after.step).kind) &&
          ![item.row, after].some((r) => lead && r.step.botId === lead)));
    if (onward) item.next = after.name;
    else if (why.kind === "asked") item.next = why.by || job.leadName || null;
    else if (!after && ahead.length) item.next = ahead[0].name;
  }
  return [...out, ...ahead.map((row) => ({ kind: "ahead", row }))];
}

/** { who, did, at }: "You" " asked Coder". Null: the row before says it. */
export function startOf(job, item) {
  const { step, name } = item.row;
  const why = whyOf(step);
  const by = (job && job.startedBy) || {};
  const at = msOf(step.startedAt || step.runAt);
  const say = (who, did) => ({ who, did, at });
  if (why.kind === "asked")
    return say(why.by || job.leadName || "The lead", ` asked ${name}`);
  if (why.kind === "fresh")
    return say(name, ` was run fresh after ${why.by || "a bot"}`);
  if (!item.first) return null;
  if (job.test) return say("You", ` started the test with ${name}`);
  if (why.kind === "task")
    return say(name, ` got the task${why.label ? ` from ${why.label}` : ""}`);
  if (why.kind === "mcp") return say("An app", ` asked ${name}, over MCP`);
  if (why.kind === "schedule" || why.kind === "catch-up")
    return say("Its schedule", ` started ${name}`);
  if (why.kind === "manual") return say("You", ` ran ${name}`);
  if (why.kind === "you") return say("You", ` asked ${name}`);
  if (by.kind === "trigger") return say("An event", ` started ${name}`);
  if (by.kind === "schedule") return say("Its schedule", ` started ${name}`);
  return say(name, " started");
}

const WORD = {
  running: "is working",
  checking: "is being checked",
  "needs-you": "is waiting on you",
  failed: "failed",
  stopped: "stopped",
  skipped: "was skipped",
};

/**
 * A step's rows. One of them has `log: true`: its button opens the step's
 * whole log (told, activity, checks, handoff, files).
 *   { type: "work", words, state, at, ms, log, said?, again? }
 *     (again: it's redoing its work, so what it said before is old)
 *   { type: "try", … as jobTimeline, log? } · failed · passed · you · came
 *   { type: "now", state: "done"|"wait"|"stop"|"run", words }
 */
export function partsOf(step, goal) {
  const live = LIVE.includes(step.status);
  const work = {
    type: "work",
    words: WORD[step.status] || "finished",
    state: step.status,
    at: msOf(step.endedAt) || (live ? msOf(step.startedAt) : null),
    ms: stepMs(step),
    log: true,
  };
  if (!isBotJob(goal)) return [work];
  const all = jobTimeline(goal);
  const now = all[all.length - 1];
  const rows = all.slice(1, -1).map((r) => ({ ...r }));
  const tries = rows.filter((r) => r.type === "try");
  // Working on its first try, or trying again (its step stays "checking" while
  // it does what you answered): that's the row to open.
  if (!tries.length || (live && now.state === "working")) {
    return [
      ...rows,
      tries.length
        ? {
            ...work,
            words: `is trying again, try ${tries.length + 1}`,
            again: true,
          }
        : work,
    ];
  }
  const latest = tries[tries.length - 1];
  latest.log = true;
  if (latest.ms == null && tries.length === 1) latest.ms = work.ms;
  const end = (state, words) => [...rows, { type: "now", state, words }];
  if (step.status === "stopped") return end("stop", "Stopped");
  if (now.state === "done")
    return end(
      "done",
      now.approved ? "Approved and handed on" : "Passed and handed on",
    );
  if (now.state === "closed")
    return end(
      "stop",
      now.failedOut
        ? `Failed after try ${Math.max(1, now.tries)}: nothing was handed on`
        : "Closed: nothing was handed on",
    );
  if (now.state === "waiting") {
    const stop = youCheckOf(goal);
    return end(
      "wait",
      stop ? `Waiting for you: ${stop.name}` : "Waiting for you",
    );
  }
  if (now.state === "needs-you") {
    const said = rows[rows.length - 1];
    if (now.asks) return end("wait", "It asks you a question");
    return said && said.type === "came" ? rows : end("wait", "It came to you");
  }
  return live ? end("run", `Checking try ${tries.length}…`) : rows;
}
