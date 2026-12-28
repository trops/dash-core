/**
 * reuseStep.js — "Run again" re-checks each bot's passed work and reuses
 * it when its checks still pass (DASH-185).
 *
 * A job run again walks its whole chain from its first bot, as before
 * (DASH-165). For each bot, before it runs:
 *
 *   - its last try passed with a handoff → Dash re-runs its deterministic
 *     checks (no AI) on that handoff, against things as they are now. All
 *     pass: the handoff is reused (the bot isn't run) and handed on. Any
 *     fails: the bot runs for real, told what failed.
 *   - it never ran, failed, or has no handoff → it runs for real.
 *   - an approval (a "you" check) is reused: the handoff it approved is the
 *     one handed on. A reviewer's verdict is reused when the work it judged
 *     is unchanged (the same handoff, and the same commit when one was
 *     recorded); otherwise the bot runs for real.
 *   - a bot with no checks of its own reuses a passed handoff, unless an
 *     earlier bot in this try ran for real.
 *   - a check that only makes sense right after its bot runs (`once`, or
 *     one that runs without the workspace: "the ticket's folder is gone")
 *     means the bot always runs for real.
 *   - "Start over" (job.startOver) runs every bot for real.
 *
 * A bot that runs for real in a rerun still gets its approvals and
 * reviewer verdicts reused when its new handoff is the one approved or
 * reviewed before (reusedVerdict).
 *
 * Pure.
 */
"use strict";

const { WORK_STEP, HANDOFF_STEP } = require("../bots/botChecks");

const MAX_REASON = 300;

const str = (v) => (typeof v === "string" ? v.trim() : "");
const clip = (s, n) => {
  const t = str(s).replace(/\s+/g, " ");
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** JSON with its keys sorted, so two equal handoffs read the same. */
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (isObj(v)) {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v === undefined ? null : v);
}

/** Whether two handoffs say the same thing. */
function sameHandoff(a, b) {
  if (!isObj(a) || !isObj(b)) return false;
  return canonical(a) === canonical(b);
}

/** Whether two steps were started the same way (the same hand-on). */
function sameWhy(a, b) {
  const x = a || {};
  const y = b || {};
  return (
    (x.kind || null) === (y.kind || null) &&
    (x.by || null) === (y.by || null) &&
    (x.label || null) === (y.label || null)
  );
}

/**
 * The bot's step in the newest earlier try it was in, and that try's
 * number (where the work was really done, for a step that was itself
 * reused): { step, fromTry } or null.
 */
function earlierStep(job, botId) {
  const tries = (job && Array.isArray(job.tries) && job.tries) || [];
  for (let i = tries.length - 1; i >= 0; i--) {
    const t = tries[i];
    const mine = (t.steps || []).filter(
      (s) =>
        s && s.botId === botId && !["skipped", "queued"].includes(s.status),
    );
    if (!mine.length) continue;
    const step = mine[mine.length - 1];
    const fromTry =
      step.reused && Number(step.reused.fromTry) > 0
        ? Number(step.reused.fromTry)
        : Number(t.try) || i + 1;
    return { step, fromTry };
  }
  return null;
}

/** Why an earlier step can't be reused, or "" when it can. */
function notReusable(found) {
  if (!found) return "it didn't run in an earlier try";
  const { step, fromTry } = found;
  if (step.status !== "done") {
    return `its last try (try ${fromTry}) didn't pass`;
  }
  if (step.nothing) return `it had nothing to do in try ${fromTry}`;
  if (!isObj(step.handoff)) return `it handed nothing on in try ${fromTry}`;
  if (step.handoff.clipped) {
    return `its handoff from try ${fromTry} was too big to keep`;
  }
  return "";
}

/** A check that only makes sense right after its bot runs. */
function isOnceCheck(step) {
  if (!step || step.kind !== "check") return false;
  const c = step.check || {};
  return step.once === true || c.once === true || c.ifNoWorkspace === "run";
}

/** The steps of a bot's checks flow, by what a rerun does with them. */
function flowParts(flow) {
  const steps = (flow && Array.isArray(flow.steps) && flow.steps) || [];
  const checks = steps.filter((s) => s.kind === "check");
  const reviewers = steps.filter(
    (s) => s.kind === "bot" && s.id !== WORK_STEP && s.judgment,
  );
  const approvals = steps.filter((s) => s.kind === "you");
  const own = steps.filter((s) => s.id !== WORK_STEP && s.id !== HANDOFF_STEP);
  return { checks, reviewers, approvals, own };
}

/**
 * What a rerun does with a bot before it runs.
 * @param {{ job: object, botId: string, flow: object|null, why?: object,
 *           head?: string|null }} p  flow: the bot's checks flow (null:
 *   none); why: how this run was started (a hand-on's), matched against
 *   the earlier step's; head: the workspace's commit now, when known
 * @returns {{ reuse: false, reason: string } |
 *           { reuse: true, step: object, fromTry: number, checks: object[],
 *             reviewers: object[], approvals: object[], noChecks: boolean }}
 */
function reusePlan({ job, botId, flow = null, why = null, head = null } = {}) {
  if (!job || !(Number(job.try) > 1)) {
    return { reuse: false, reason: "it's the job's first try" };
  }
  if (job.startOver) {
    return { reuse: false, reason: "the job was started over" };
  }
  const found = earlierStep(job, botId);
  const no = notReusable(found);
  if (no) return { reuse: false, reason: no };
  const { step, fromTry } = found;
  if (why && step.why && !sameWhy(why, step.why)) {
    return {
      reuse: false,
      reason: `it was started another way in try ${fromTry}`,
    };
  }
  const { checks, reviewers, approvals, own } = flowParts(flow);
  const once = checks.find(isOnceCheck);
  if (once) {
    return {
      reuse: false,
      reason: `its check "${once.name}" only makes sense right after it runs`,
    };
  }
  const noChecks = own.length === 0;
  if (noChecks && job.realFrom) {
    return {
      reuse: false,
      reason: `it has no checks, and ${job.realFrom.botName || "an earlier bot"} ran for real in this try`,
    };
  }
  if (reviewers.length && head && step.head && head !== step.head) {
    return {
      reuse: false,
      reason: `${reviewers[0].name} judged commit ${String(step.head).slice(0, 7)}; the work is at ${String(head).slice(0, 7)} now`,
    };
  }
  return {
    reuse: true,
    step,
    fromTry,
    checks,
    reviewers,
    approvals,
    noChecks,
  };
}

/**
 * The earlier answer to hand on again: its run's whole answer when that's
 * kept (runOutput), else its prose and handoff put back together.
 */
function answerOf(step, runOutput = "") {
  const out = str(runOutput);
  if (out) return out;
  if (!step || !isObj(step.handoff) || step.handoff.clipped) return "";
  const prose = str(step.summary);
  const json = JSON.stringify(step.handoff, null, 2);
  return `${prose ? `${prose}\n\n` : ""}\`\`\`json\n${json}\n\`\`\``;
}

/** What a reused step says: "Reused from try 1 · checks passed again". */
function reusedLine(reused) {
  if (!reused) return "";
  const from = `Reused from try ${reused.fromTry || 1}`;
  return reused.noChecks
    ? `${from} · it has no checks, so its handoff was reused`
    : `${from} · checks passed again`;
}

/** The step's `reused` record: where from, and what was checked again. */
function reusedRecord(plan, results = []) {
  // Where its work is kept, its pictures too: a step reused twice points at
  // the try that made it.
  const from = plan.step || {};
  const goalId = from.goalId || (from.reused && from.reused.goalId) || null;
  return {
    fromTry: plan.fromTry,
    ...(goalId ? { goalId } : {}),
    ...(plan.noChecks ? { noChecks: true } : {}),
    checks: (results || []).map((r) => ({
      name: clip(r.name, 80),
      pass: r.pass === true,
      ...(r.reason ? { reason: clip(r.reason, MAX_REASON) } : {}),
    })),
    ...(plan.approvals.length
      ? { approvals: plan.approvals.map((s) => clip(s.name, 80)) }
      : {}),
    ...(plan.reviewers.length
      ? { reviewers: plan.reviewers.map((s) => clip(s.name, 80)) }
      : {}),
  };
}

/**
 * Why a bot runs for real in a rerun, for its prompt: what failed when
 * Dash checked its earlier work again (or why it couldn't be reused).
 */
function recheckNote({ fromTry, failed = null, reason = "" } = {}) {
  if (failed) {
    return `Dash checked the work you handed on in try ${fromTry} again before running you, and "${clip(failed.name, 80)}" failed now: ${clip(failed.reason || "it failed", MAX_REASON)}. So you run again: do your work for real, from things as they are now.`;
  }
  const why = clip(reason, MAX_REASON);
  return why
    ? `Dash couldn't reuse your earlier work (${why}), so you run again for real.`
    : "";
}

/**
 * What a reviewer said in an earlier try's checks (DASH-206), from that
 * try's records: "pass", "ask-answered" (it asked and you approved), "ask"
 * (it asked, nobody answered), "fail", or null (no record of it).
 */
function earlierVerdict(records, stepId) {
  const list = Array.isArray(records) ? records : [];
  let at = -1;
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    if (r && r.stepId === stepId && r.by !== "you") {
      at = i;
      break;
    }
  }
  if (at < 0) return null;
  const r = list[at];
  if (r.verdict === "ask") {
    const answered = list
      .slice(at + 1)
      .some((x) => x && x.by === "you" && x.status === "done");
    return answered ? "ask-answered" : "ask";
  }
  if (r.status === "passed") return "pass";
  if (r.status === "failed") return "fail";
  return null;
}

/**
 * A check of a bot that ran for real in a rerun, reused when what it
 * judged is unchanged (DASH-185): an approval, or a reviewer's verdict,
 * from the bot's earlier passed step whose handoff is the same as the new
 * one (and, for a reviewer, at the same commit when both are known).
 * A reviewer that said "ask" then (DASH-206) is reused only when you
 * answered it. { summary } or null (it runs as usual).
 * @param {{ job: object, botId: string, step: object, handoff: object|null,
 *           head?: string|null,
 *           recordsOf?: (goalId) => object[]|null }} p  recordsOf: an
 *   earlier try's checks records (its goal's task history), when kept
 */
function reusedVerdict({
  job,
  botId,
  step,
  handoff,
  head = null,
  recordsOf = null,
} = {}) {
  if (!job || !(Number(job.try) > 1) || job.startOver || !step) return null;
  const isYou = step.kind === "you";
  const isReviewer =
    step.kind === "bot" && step.judgment && step.id !== WORK_STEP;
  if (!isYou && !isReviewer) return null;
  const found = earlierStep(job, botId);
  if (notReusable(found)) return null;
  if (!sameHandoff(found.step.handoff, handoff)) return null;
  if (isReviewer && head && found.step.head && head !== found.step.head) {
    return null;
  }
  let said = null;
  if (isReviewer && typeof recordsOf === "function" && found.step.goalId) {
    let records = null;
    try {
      records = recordsOf(found.step.goalId);
    } catch (_e) {
      records = null;
    }
    said = earlierVerdict(records, step.id);
    // It asked and nobody answered, or it didn't pass: it judges again.
    if (said === "ask" || said === "fail") return null;
  }
  const name = step.name || "the reviewer";
  return {
    summary: isYou
      ? `Reused from try ${found.fromTry}: you approved this same handoff then.`
      : said === "ask-answered"
        ? `Reused from try ${found.fromTry}: ${name} asked you about this same work then, and you approved it.`
        : `Reused from try ${found.fromTry}: ${name} passed this same work then.`,
  };
}

module.exports = {
  canonical,
  sameHandoff,
  sameWhy,
  earlierStep,
  notReusable,
  isOnceCheck,
  flowParts,
  reusePlan,
  answerOf,
  reusedLine,
  reusedRecord,
  recheckNote,
  earlierVerdict,
  reusedVerdict,
};
