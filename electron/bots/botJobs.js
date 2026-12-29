/**
 * botJobs.js — helper bots (TEAM-018 AC35, AC36): a bot with named jobs, each a
 * list of fixed steps run with no AI ("Tickets": Move the ticket to a
 * status). Only the helper holds the connection.
 *
 * On the bot (the helper):
 *   jobs: [{ id, name, says, params?: [{ key, label, options?, value? }],
 *            steps: [botSteps steps], gives?: { prUrl: "{setup.pr.0.url}" } }]
 *     says    one plain sentence; {with.<key>} is the picked choice
 *     gives   what it adds to the handoff it passes on
 *
 * On the line, each use of it is a bot record of its own, so the same helper
 * can be on the line more than once:
 *   doesJob: { bot, job, with: { status: "In Progress" }, ifFails?, says? }
 *     ifFails "continue": if it fails, that's noted and the workflow goes on
 *
 * The record's name, connections and steps are written from the helper
 * whenever either is saved (botStore), so running, logging, checking and
 * messaging treat it like any bot with a setup. Pure.
 */
"use strict";

const {
  cleanStep,
  stepsError,
  fillValues,
  runSteps,
  carriedOn,
} = require("./botSteps");
const { DOES_JOB } = require("./jobProgram");

const MAX_JOBS = 20;
const ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const WITH_RE = /\{with\.([A-Za-z0-9_-]+)\}/g;
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v) => (typeof v === "string" ? v.trim() : "");

/** Is this a helper (it has jobs a workflow can give it)? */
const isHelper = (bot) => !!(bot && Array.isArray(bot.jobs));

/** Is this one use of a helper on a line? */
const isJobStep = (bot) => !!(bot && isObj(bot.doesJob));

/** Why a helper's jobs can't be saved, in plain words, or null. */
function jobsError(jobs) {
  if (jobs === null || jobs === undefined) return null;
  if (!Array.isArray(jobs)) return "jobs must be a list";
  if (jobs.length > MAX_JOBS) return `A bot has at most ${MAX_JOBS} jobs`;
  const ids = new Set();
  for (const j of jobs) {
    if (!isObj(j) || !ID_RE.test(text(j.id)))
      return "Each job needs an id (letters, digits, - and _)";
    const name = text(j.name);
    if (!name) return `The job "${j.id}" needs a name`;
    if (ids.has(j.id)) return `Two jobs have the id "${j.id}"`;
    ids.add(j.id);
    if (!Array.isArray(j.steps) || !j.steps.length)
      return `"${name}" has no steps`;
    const err = stepsError(j.steps, "setup");
    if (err) return `"${name}": ${err}`;
    if (j.params !== undefined && !Array.isArray(j.params))
      return `"${name}": its choices must be a list`;
    for (const p of j.params || []) {
      if (!isObj(p) || !ID_RE.test(text(p.key)))
        return `"${name}": each choice needs a key`;
    }
    if (j.gives !== undefined && !isObj(j.gives))
      return `"${name}": what it gives must be an object`;
  }
  return null;
}

/** Why a step's `doesJob` can't be saved, or null. */
function doesJobError(d) {
  if (d === null || d === undefined) return null;
  if (!isObj(d) || !text(d.bot) || !text(d.job))
    return "doesJob must be { bot, job, with }: whose job this step does";
  if (d.with !== undefined && !isObj(d.with))
    return "A job's choices (doesJob.with) must be an object";
  return null;
}

/** The choices a step runs with: its own, else the job's first. */
function choicesOf(job, given = {}) {
  const out = {};
  for (const p of (job && job.params) || []) {
    const own = given && given[p.key];
    const first = p.value ?? (Array.isArray(p.options) ? p.options[0] : "");
    out[p.key] = own === undefined || own === "" ? (first ?? "") : own;
  }
  return out;
}

/** {with.<key>} written in, everywhere in `value`. */
function withChoices(value, choices) {
  if (typeof value === "string") {
    const whole = value.match(/^\{with\.([A-Za-z0-9_-]+)\}$/);
    if (whole && whole[1] in choices) return choices[whole[1]];
    return value.replace(WITH_RE, (all, key) =>
      key in choices ? String(choices[key]) : all,
    );
  }
  if (Array.isArray(value)) return value.map((v) => withChoices(v, choices));
  if (isObj(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, withChoices(v, choices)]),
    );
  }
  return value;
}

/** What a step does, in one plain sentence. */
function jobSays(job, given) {
  const says = text(job && job.says) || text(job && job.name);
  return withChoices(says, choicesOf(job, given));
}

/**
 * A step's record as its helper makes it. A helper or job that's gone
 * leaves the record as it was: it still runs what it ran.
 * @param {object} step    the record (has doesJob)
 * @param {object|null} helper
 */
function filledStep(step, helper) {
  if (!isJobStep(step) || !isHelper(helper)) return step;
  const d = step.doesJob;
  const job = helper.jobs.find((j) => j.id === d.job);
  if (!job) return step;
  const choices = choicesOf(job, d.with);
  // Your own sentence, else its job's.
  const says = text(d.says) || jobSays(job, d.with);
  const steps = withChoices(job.steps, choices).map((s) => cleanStep(s) || s);
  return {
    ...step,
    name: helper.name,
    avatar: helper.avatar ?? null,
    icon: helper.icon ?? null,
    instructions: "",
    says,
    step: { use: DOES_JOB, with: { says } },
    setup: steps,
    teardown: null,
    always: null,
    gives: isObj(job.gives) ? withChoices(job.gives, choices) : null,
    mcpServers: [...(helper.mcpServers || [])],
    toolSelections: { ...(helper.toolSelections || {}) },
    projects: [...(helper.projects || [])],
  };
}

/**
 * A bot's steps run; a helper's step with On failure › Carry on that fails
 * is noted, its other steps are left out, and the workflow goes on. A
 * helper's step that didn't do its job says so in `undone`.
 */
async function runStepsOf(bot, steps, deps) {
  if (!isJobStep(bot)) return runSteps(steps, deps);
  const goOn = bot.doesJob.ifFails === "continue";
  const send = typeof deps.log === "function" ? deps.log : () => {};
  let ran = false;
  const log = (e) => {
    if (e.type === "start") ran = true;
    send(goOn ? carriedOn(e) : e);
  };
  const r = await runSteps(steps, { ...deps, log });
  if (r.status === "failed" && goOn)
    return {
      status: "ok",
      values: r.values,
      undone: "Didn't work, so the job went on without it",
    };
  return r.status === "ok" && !ran
    ? { ...r, undone: "Not done, it's turned off" }
    : r;
}

/**
 * The handoff a job's step passes on: the one it was handed, with what the
 * job adds. A value its steps didn't make (one was off) is left out.
 */
function passedOn(before, gives, setup) {
  const out = { ...(isObj(before) ? before : {}) };
  for (const [key, from] of Object.entries(isObj(gives) ? gives : {})) {
    const r = fillValues(from, { setup: setup || {} });
    if (!r.missing.length && r.value !== null && r.value !== "")
      out[key] = r.value;
  }
  return out;
}

/**
 * Why a helper can't be deleted, or null: a workflow has steps that do its
 * jobs. One taken off its line is linked to nothing, so it doesn't count.
 */
function helperDeleteRefusal(bot, bots) {
  if (!isHelper(bot)) return null;
  const from = (b) => (b.subscriptions || []).map((s) => String(s.eventType));
  const heard = bots.flatMap(from).join("\n");
  const used = bots.some(
    (b) =>
      isJobStep(b) &&
      b.doesJob.bot === bot.id &&
      (from(b).length || heard.includes(b.id)),
  );
  return used
    ? `${bot.name} does steps in a workflow. Take them out of it first.`
    : null;
}

module.exports = {
  withChoices,
  helperDeleteRefusal,
  isHelper,
  isJobStep,
  jobsError,
  doesJobError,
  choicesOf,
  jobSays,
  filledStep,
  runStepsOf,
  passedOn,
};
