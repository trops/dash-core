/**
 * helperDefaults.js — a dash-check helper's own defaults that name a team
 * setting ("Base branch": "{repo.baseBranch}"), written into the check
 * before the team's settings are filled in. Without this such a default is
 * never filled, and the helper guesses (origin/main).
 *
 * Only a default whose setting has a value for this job is written: a team
 * with no such setting keeps the helper's own guess. What the check says
 * itself always wins.
 */
"use strict";

const { helperInfo } = require("./kinds/helper");

const ONLY_VALUE = /^\{([A-Za-z][\w]*(?:\.[\w]+)?)\}$/;

/** One check step with those defaults in its `with`. */
function stepWithDefaults(step, text) {
  const check = step && step.check;
  if (!check || check.kind !== "helper") return step;
  const info = helperInfo(check.use);
  const add = {};
  for (const [name, p] of Object.entries((info && info.params) || {})) {
    if (check.with && check.with[name] !== undefined) continue;
    const m = ONLY_VALUE.exec(String((p && p.default) ?? ""));
    if (m && Object.prototype.hasOwnProperty.call(text, m[1])) {
      add[name] = p.default;
    }
  }
  if (!Object.keys(add).length) return step;
  return { ...step, check: { ...check, with: { ...check.with, ...add } } };
}

/** A bot's checks, each helper's defaults from `text` ({ "repo.x": … }). */
function withHelperDefaults(checks, text) {
  if (!checks || !Array.isArray(checks.steps)) return checks;
  return {
    ...checks,
    steps: checks.steps.map((s) => stepWithDefaults(s, text)),
  };
}

module.exports = { withHelperDefaults };
