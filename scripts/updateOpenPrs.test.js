/**
 * scripts/updateOpenPrs.js (DASH-211): open PRs that are behind master get updated.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { candidates, updateOpenPrs } = require("./updateOpenPrs");

const REPO = "trops/dash-core";
const pr = (number, extra = {}) => ({
  number,
  state: "open",
  draft: false,
  base: { ref: "master" },
  head: { sha: `sha${number}`, repo: { full_name: REPO } },
  ...extra,
});

function fakeApi({ prs, behind, failUpdate = {} }) {
  const calls = [];
  const api = async (method, path, body) => {
    calls.push({ method, path, body });
    if (path.includes("/pulls?")) return prs;
    const cmp = path.match(/compare\/master\.\.\.sha(\d+)$/);
    if (cmp) return { behind_by: behind[cmp[1]] || 0 };
    const upd = path.match(/pulls\/(\d+)\/update-branch$/);
    if (upd) {
      if (failUpdate[upd[1]]) throw new Error(failUpdate[upd[1]]);
      return { message: "Updating pull request branch." };
    }
    throw new Error(`unexpected ${method} ${path}`);
  };
  return { api, calls };
}

describe("update open PRs (DASH-211)", () => {
  it("only open, non-draft, same-repo PRs against master are candidates", () => {
    const list = [
      pr(1),
      pr(2, { draft: true }),
      pr(3, { base: { ref: "other" } }),
      pr(4, { head: { sha: "sha4", repo: { full_name: "someone/fork" } } }),
      pr(5, { head: { sha: "sha5", repo: null } }),
      pr(6, { state: "closed" }),
    ];
    assert.deepEqual(
      candidates(list, REPO, "master").map((p) => p.number),
      [1],
    );
  });

  it("updates PRs that are behind and leaves up-to-date ones alone", async () => {
    const { api, calls } = fakeApi({
      prs: [pr(10), pr(11)],
      behind: { 10: 2 },
    });
    const results = await updateOpenPrs({ api, repo: REPO, log: () => {} });
    assert.deepEqual(results, [
      { number: 10, result: "updated", behind: 2 },
      { number: 11, result: "up to date" },
    ]);
    const updates = calls.filter((c) => c.method === "PUT");
    assert.equal(updates.length, 1);
    assert.equal(updates[0].path, `/repos/${REPO}/pulls/10/update-branch`);
    assert.deepEqual(updates[0].body, { expected_head_sha: "sha10" });
  });

  it("a PR that can't be updated (conflicts) is skipped, the rest still go", async () => {
    const { api } = fakeApi({
      prs: [pr(20), pr(21)],
      behind: { 20: 1, 21: 3 },
      failUpdate: { 20: "422 merge conflict between base and head" },
    });
    const results = await updateOpenPrs({ api, repo: REPO, log: () => {} });
    assert.equal(results[0].result, "skipped");
    assert.match(results[0].reason, /422/);
    assert.deepEqual(results[1], { number: 21, result: "updated", behind: 3 });
  });

  it("no open PRs means no updates", async () => {
    const { api, calls } = fakeApi({ prs: [], behind: {} });
    assert.deepEqual(
      await updateOpenPrs({ api, repo: REPO, log: () => {} }),
      [],
    );
    assert.equal(calls.length, 1);
  });

  it("with no token the script exits 0 and changes nothing", () => {
    const { spawnSync } = require("node:child_process");
    const env = { ...process.env, GITHUB_REPOSITORY: REPO };
    delete env.PR_UPDATE_TOKEN;
    const r = spawnSync(
      process.execPath,
      [require.resolve("./updateOpenPrs")],
      {
        env,
        encoding: "utf8",
      },
    );
    assert.equal(r.status, 0);
    assert.match(r.stdout, /PR_UPDATE_TOKEN isn't set/);
  });
});
