/**
 * teamStepValues.js — a team's settings in a bot's fixed steps (setup,
 * teardown and always, botSteps.js), and what a repo's link gives them.
 * Pure; teamValues.js calls it.
 */
"use strict";

const { whenTrue } = require("./botSteps");
const { withHelperDefaults } = require("../checks/helperDefaults");

const REPO_URL_RE =
  /^(?:https:\/\/github\.com\/|git@github\.com:)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;

/** A GitHub address → { owner, name }, or null. */
function githubRepoOf(url) {
  const m = (typeof url === "string" ? url.trim() : "").match(REPO_URL_RE);
  return m ? { owner: m[1], name: m[2] } : null;
}

/**
 * What a table's row gives besides its cells: {repo.owner} and {repo.name}
 * from its GitHub link, for a step that opens a pull request. A column of that name
 * wins. {} when it has no GitHub link.
 */
function repoParts(table, row) {
  const cols = table.columns || [];
  const repo = cols
    .filter((c) => c && c.type === "url")
    .map((c) => githubRepoOf(row && row[c.name]))
    .find(Boolean);
  if (!repo) return {};
  return Object.fromEntries(
    Object.entries(repo)
      .filter(([k]) => !cols.some((c) => c && c.name === k))
      .map(([k, v]) => [`${table.name}.${k}`, v]),
  );
}

/**
 * A list of steps with the team's settings filled in. A step a setting
 * switches off (`when: "{repo.pullRequests}"` reading no) is never run, so
 * what it uses isn't asked for: a project with no GitHub still starts.
 * @param {(value: any, used: Set<string>) => any} fillIn
 */
function fillSteps(list, used, fillIn) {
  return list.map((step) => {
    const when = fillIn(step && step.when, used);
    const off =
      when !== undefined &&
      when !== null &&
      !/\{[^}]*\}/.test(String(when)) &&
      !whenTrue(when);
    return fillIn(step, off ? new Set() : used);
  });
}

module.exports = { githubRepoOf, repoParts, fillSteps, withHelperDefaults };
