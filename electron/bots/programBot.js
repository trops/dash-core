/**
 * programBot.js — a bot that runs a program instead of an AI (DASH-221):
 * `step: { use, with }` names one @trops/dash-check program and its
 * settings. Pure helpers for saving, running and showing one.
 */
"use strict";

const {
  listPrograms,
  checkProgramSettings,
} = require("@trops/dash-check/programs");

const { DOES_JOB } = require("./jobProgram");

const PLACEHOLDER = /\{[\w.]+\}/;
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** Does this bot run a program? */
const runsProgram = (bot) =>
  !!(
    bot &&
    isObj(bot.step) &&
    typeof bot.step.use === "string" &&
    bot.step.use.trim()
  );

/**
 * Why a bot's `step` can't be saved, in plain words, or null. Settings that
 * name a team setting ({workRoot}) are filled in when it runs, so only their
 * shape is checked here.
 */
function stepError(step) {
  if (step === null || step === undefined) return null;
  if (!isObj(step))
    return "step must be { use, with }: the program a bot runs and its settings";
  if (typeof step.use !== "string" || !step.use.trim())
    return "Pick the program this bot runs (step.use)";
  if (step.with !== undefined && !isObj(step.with))
    return "A program's settings (step.with) must be an object";
  // A helper's step (botJobs.js): Dash's own, not one to pick.
  if (step.use.trim() === DOES_JOB) return null;
  // A {team setting} is filled in when it runs, so only its name is checked
  // here: its value is left to the program's default for now.
  const given = {};
  for (const [k, v] of Object.entries(step.with || {})) {
    given[k] = typeof v === "string" && /\{[\w.]+\}/.test(v) ? undefined : v;
  }
  const r = checkProgramSettings(step.use.trim(), given);
  if (!r.ok) return r.error;
  return null;
}

/**
 * The step a bot runs with its program's {team setting} defaults written in
 * (DASH-221): a setting left unset whose default names a team setting
 * ("{workRoot}/_repos") is filled in with the team's values like the rest of
 * the bot, not by the program, which never sees the team's settings. Other
 * defaults stay the program's own.
 */
function withProgramDefaults(step) {
  if (!runsProgram({ step })) return step;
  const p = listPrograms().find((m) => m.id === step.use.trim());
  if (!p) return step;
  const given = isObj(step.with) ? step.with : {};
  const added = {};
  for (const [name, param] of Object.entries(p.params || {})) {
    const d = param && param.default;
    if (
      given[name] === undefined &&
      typeof d === "string" &&
      PLACEHOLDER.test(d)
    )
      added[name] = d;
  }
  return Object.keys(added).length
    ? { ...step, with: { ...added, ...given } }
    : step;
}

/**
 * A program's folder settings ("path") with a leading ~ made the home
 * folder: the program reads them as they are.
 */
function expandPaths(step, home) {
  if (!runsProgram({ step }) || !home || !isObj(step.with)) return step;
  const p = listPrograms().find((m) => m.id === step.use.trim());
  if (!p) return step;
  const out = { ...step.with };
  for (const [name, param] of Object.entries(p.params || {})) {
    const v = out[name];
    if (
      param &&
      param.type === "path" &&
      typeof v === "string" &&
      (v === "~" || /^~[/\\]/.test(v))
    )
      out[name] = home.replace(/[/\\]+$/, "") + v.slice(1);
  }
  return { ...step, with: out };
}

/** Every program a bot can run, with its plain-language explanation. */
function programChoices() {
  return listPrograms().map((m) => ({
    id: m.id,
    label: m.label,
    summary: m.summary,
    does: m.does,
    needs: m.needs,
    handsOn: m.handsOn,
    stopsWhen: m.stopsWhen,
    params: m.params,
  }));
}

module.exports = {
  runsProgram,
  stepError,
  programChoices,
  withProgramDefaults,
  expandPaths,
};
