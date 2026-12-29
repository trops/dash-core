/**
 * teamCarry.js — what of a bot travels in a team file under another name
 * (TEAM-006/007): the bot a check sends work back to, by its role; and
 * which of its folders go along. Pure (NFR-006).
 */
"use strict";

const { usesSetting } = require("./teamValues");

/** The job's own folder: filled in for each job, never a path. */
const JOB_FOLDER = /^\{workspace\.dir\}(\/|$)/;

/** A folder that means the same on any computer. */
const folderTravels = (folder, settingNames) =>
  usesSetting(folder, settingNames) || JOB_FOLDER.test(String(folder || ""));

const ROLE = /^role:(.+)$/;
const roleIn = (s) => (ROLE.exec(String((s && s.backTo) || "")) || [])[1];

/** A step with the bot it sends work back to swapped by `to(backTo)`;
 * with none, the work goes back to the step's own bot. */
function sendBackTo(step, to) {
  if (!step || !step.backTo) return step;
  const { backTo, ...rest } = step;
  const next = to(backTo);
  return next ? { ...rest, backTo: next } : rest;
}

/** For the file: by role, a bot outside the team left out. */
const sendBackOut = (step, roleOf) =>
  sendBackTo(step, (id) => (roleOf.has(id) ? `role:${roleOf.get(id)}` : null));

/** From the file: only a role that's there (`roles.has`). */
const sendBackIn = (step, roles) =>
  sendBackTo(step, (b) => (roles.has(roleIn(step)) ? b : null));

/** Installed: the bot made for that role. */
const sendBackInstalled = (step, created) =>
  roleIn(step)
    ? sendBackTo(step, () => (created[roleIn(step)] || {}).id)
    : step;

/** Installed bots' checks with each role they name turned into its bot. */
function resolveReviewers(checks, created) {
  if (!checks || !Array.isArray(checks.steps)) return checks;
  const steps = checks.steps
    .map((s) => sendBackInstalled(s, created))
    .map((s) => {
      if (!s || s.kind !== "reviewer") return s;
      const m = /^role:(.+)$/.exec(String(s.botId || ""));
      if (!m) return s;
      const bot = created[m[1]];
      return bot ? { ...s, botId: bot.id } : null;
    })
    .filter(Boolean);
  return steps.length ? { ...checks, steps } : null;
}

/** Whether an installed step still names a bot by its role. */
const namesRole = (step) =>
  ROLE.test(String((step && step.botId) || "")) || !!roleIn(step);

module.exports = {
  folderTravels,
  sendBackOut,
  sendBackIn,
  resolveReviewers,
  namesRole,
};
