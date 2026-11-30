#!/usr/bin/env node
/**
 * DASH-211: keep open PR branches up to date with master.
 *
 * master's protection requires a PR to be up to date before it merges, so each
 * merge leaves every other open PR behind. Run by .github/workflows/
 * update-open-prs.yml on each push to master, this updates every open, non-draft,
 * same-repo PR whose branch is behind (GitHub's "Update branch", merge method).
 * The update is pushed with PR_UPDATE_TOKEN so PR CI runs on it again (pushes
 * made with the built-in GITHUB_TOKEN start no workflow runs).
 *
 * Env: GITHUB_REPOSITORY (owner/name), PR_UPDATE_TOKEN, BASE_BRANCH (default
 * master). With no token it logs a notice and exits 0.
 */
"use strict";

const API = "https://api.github.com";

// The PRs worth updating: open, not drafts, against the base, from this repo.
function candidates(prs, repo, base) {
  return prs.filter(
    (pr) =>
      pr.state === "open" &&
      !pr.draft &&
      pr.base?.ref === base &&
      pr.head?.repo?.full_name === repo,
  );
}

async function updateOpenPrs({
  api,
  repo,
  base = "master",
  log = console.log,
}) {
  const prs = await api(
    "GET",
    `/repos/${repo}/pulls?state=open&base=${base}&per_page=100`,
  );
  const results = [];
  for (const pr of candidates(prs, repo, base)) {
    const cmp = await api(
      "GET",
      `/repos/${repo}/compare/${base}...${pr.head.sha}`,
    );
    if (!cmp.behind_by) {
      results.push({ number: pr.number, result: "up to date" });
      continue;
    }
    try {
      await api("PUT", `/repos/${repo}/pulls/${pr.number}/update-branch`, {
        expected_head_sha: pr.head.sha,
      });
      results.push({
        number: pr.number,
        result: "updated",
        behind: cmp.behind_by,
      });
    } catch (err) {
      // 422: conflicts with master, or the head moved meanwhile. Leave it.
      results.push({
        number: pr.number,
        result: "skipped",
        reason: err.message,
      });
    }
  }
  for (const r of results) {
    log(
      `#${r.number}: ${r.result}${r.behind ? ` (was ${r.behind} behind)` : ""}${r.reason ? ` — ${r.reason}` : ""}`,
    );
  }
  return results;
}

function githubApi(token) {
  return async (method, path, body) => {
    const res = await fetch(API + path, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) {
      let msg = text;
      try {
        msg = JSON.parse(text).message || text;
      } catch {}
      throw new Error(`${res.status} ${msg}`);
    }
    return text ? JSON.parse(text) : {};
  };
}

if (require.main === module) {
  const token = process.env.PR_UPDATE_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!token) {
    console.log(
      "::notice::PR_UPDATE_TOKEN isn't set, so open PRs aren't updated (DASH-211).",
    );
    process.exit(0);
  }
  updateOpenPrs({
    api: githubApi(token),
    repo,
    base: process.env.BASE_BRANCH || "master",
  }).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { candidates, updateOpenPrs };
