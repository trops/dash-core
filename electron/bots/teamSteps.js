/**
 * teamSteps.js — a bot's program and its setup, teardown and always steps
 * in a team file (DASH-239), so a team that runs them can be exported and
 * installed on another computer.
 *
 * - A program bot's `step: { use, with }` travels as it is.
 * - Step lists travel with each tool step's provider named by its type
 *   ("@github › create_pull_request"), as the file names providers; on
 *   install it becomes the provider picked for that type on the review.
 * - A command step comes in held (off): it came with a file, so it waits
 *   until it's turned on, like a package's check commands (DASH-125).
 *
 * - A helper's jobs (botJobs.js) travel as step lists do. A step that does one
 *   travels as whose job it is, by role: installed, it's written from its
 *   helper again.
 *
 * Pure (NFR-006).
 */
"use strict";

const { LISTS, cleanSteps, stepsError, toolOf } = require("./botSteps");
const { runsProgram, stepError } = require("./programBot");
const { isHelper, isJobStep, jobsError, doesJobError } = require("./botJobs");

const { DOES_JOB } = require("./jobProgram");

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const TYPE_REF_RE = /^@([a-z0-9][a-z0-9._-]{0,63})$/i;

/** A tool step's ref with its provider swapped by `swap(provider)`. */
function swapProvider(step, swap) {
  if (!step || !step.tool) return step;
  const t = toolOf(step.tool);
  if (!t) return step;
  const provider = swap(t.provider);
  return provider ? { ...step, tool: `${provider} › ${t.tool}` } : null;
}

/**
 * For the file: { step?, setup?, teardown?, always? }. A tool step whose
 * provider has no known type stays behind, said in `notIncluded`.
 */
function exportBotSteps(bot, typeOf, notIncluded = [], roleOf = new Map()) {
  const out = {};
  if (bot.says) out.says = bot.says;
  if (bot.icon) out.icon = bot.icon;
  if (isJobStep(bot) && roleOf.has(bot.doesJob.bot)) {
    out.step = { use: DOES_JOB };
    out.doesJob = { ...bot.doesJob, bot: roleOf.get(bot.doesJob.bot) };
    out.providers = []; // its helper's
    return out;
  }
  if (runsProgram(bot)) {
    out.step = {
      use: bot.step.use.trim(),
      ...(isObj(bot.step.with) ? { with: { ...bot.step.with } } : {}),
    };
  }
  const forFile = (list, where) => {
    const kept = [];
    for (const s of list) {
      const { held: _h, ...plain } = s;
      const moved = swapProvider(plain, (name) => {
        const type = typeOf(name);
        return type ? `@${type}` : null;
      });
      if (moved) kept.push(moved);
      else {
        notIncluded.push(
          `${bot.name}: the ${where} step "${s.name}" (its connection has no known type)`,
        );
      }
    }
    return kept;
  };
  for (const which of LISTS) {
    const kept = forFile(cleanSteps(bot && bot[which]) || [], which);
    if (kept.length) out[which] = kept;
  }
  if (isHelper(bot)) {
    out.jobs = bot.jobs
      .map((j) => ({ ...j, steps: forFile(cleanSteps(j.steps) || [], j.name) }))
      .filter((j) => j.steps.length);
  }
  return out;
}

/** The file's step fields read and checked: { fields, errors }. */
function importBotSteps(e, where, roles = null) {
  const errors = [];
  const fields = {};
  for (const k of ["says", "icon"]) {
    if (typeof e[k] === "string" && e[k].trim()) fields[k] = e[k].slice(0, 300);
  }
  if (e.doesJob != null) {
    const err = doesJobError(e.doesJob);
    if (err) errors.push(`${where}: ${err}`);
    else if (roles && !roles.has(e.doesJob.bot))
      errors.push(`${where}: does a job of a bot that isn't on the team`);
    else fields.doesJob = { ...e.doesJob };
  }
  const badRef = (list) =>
    (list || []).find(
      (s) => s.tool && !TYPE_REF_RE.test(toolOf(s.tool).provider),
    );
  if (e.jobs != null) {
    const err = jobsError(e.jobs);
    const bad = err ? null : e.jobs.find((j) => badRef(j.steps));
    if (err) errors.push(`${where}: ${err}`);
    else if (bad)
      errors.push(
        `${where}: the job "${bad.name}" must name its connection by type ("@github › …")`,
      );
    else
      fields.jobs = e.jobs.map((j) => ({ ...j, steps: cleanSteps(j.steps) }));
  }
  if (e.step != null) {
    const err = stepError(e.step);
    if (err) errors.push(`${where}: ${err}`);
    else {
      fields.step = {
        use: String(e.step.use).trim(),
        ...(isObj(e.step.with) ? { with: { ...e.step.with } } : {}),
      };
    }
  }
  for (const which of LISTS) {
    if (e[which] == null) continue;
    const err = stepsError(e[which], which);
    if (err) {
      errors.push(`${where}: ${err}`);
      continue;
    }
    const list = cleanSteps(e[which]);
    const bad = badRef(list);
    if (bad) {
      errors.push(
        `${where}: ${which} step "${bad.name}" must name its connection by type ("@github › …")`,
      );
      continue;
    }
    if (list) fields[which] = list;
  }
  return { fields, errors };
}

/**
 * The installed bot's fields: its program, and its lists with each tool
 * step's provider the one picked for its type (`nameOfType`), and each
 * command held (off). A step whose type has no provider picked keeps
 * "@type": its run fails saying which provider to pick.
 */
function installBotSteps(e, nameOfType) {
  const out = {};
  if (e.step) out.step = { ...e.step };
  if (e.says) out.says = e.says;
  if (e.icon) out.icon = e.icon;
  // Its helper stands in by role until the bots exist (helperPatch).
  if (e.doesJob) out.doesJob = { ...e.doesJob, bot: `role:${e.doesJob.bot}` };
  const installed = (list) =>
    list.map((s) => {
      const named = swapProvider(s, (ref) => {
        const m = TYPE_REF_RE.exec(ref);
        return (m && nameOfType(m[1])) || ref;
      });
      return named.run ? { ...named, held: true } : named;
    });
  for (const which of LISTS) {
    if (!Array.isArray(e[which]) || !e[which].length) continue;
    out[which] = installed(e[which]);
  }
  if (e.jobs)
    out.jobs = e.jobs.map((j) => ({ ...j, steps: installed(j.steps) }));
  return out;
}

/** An installed step's helper, now that it's a bot: what to save on it. */
function helperPatch(bot, created) {
  const m = /^role:(.+)$/.exec(String((bot.doesJob || {}).bot || ""));
  const helper = m && created[m[1]];
  return helper ? { doesJob: { ...bot.doesJob, bot: helper.id } } : {};
}

module.exports = {
  exportBotSteps,
  importBotSteps,
  installBotSteps,
  helperPatch,
};
