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

module.exports = { runsProgram, stepError, programChoices };
