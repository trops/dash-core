/**
 * preflightRepos.test.js — each repo copy's local state in a team's setup
 * check (DASH-337, screen map mark 58: "dash-core: clean, on master"):
 * factory.js gitState against a real git repo, then preflight's `repos`
 * with the git check given.
 */
"use strict";

const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { tempDir } = require("../testUtils/tempDir");
const { gitState } = require("../checks/kinds/factory");
const { preflight, repoStates, workFolderState } = require("./preflight");

const root = tempDir("dash-preflight-repos-");
after(() => fs.rmSync(root, { recursive: true, force: true }));

const git = (cwd, ...args) =>
  execFileSync("git", args, {
    cwd,
    stdio: "pipe",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@t",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@t",
    },
  });

/** A repo at <root>/_repos/<key>, one commit on `branch`. */
function repo(key, branch = "master") {
  const dir = path.join(root, "_repos", key);
  fs.mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q", "-b", branch);
  fs.writeFileSync(path.join(dir, "a.txt"), "a\n");
  git(dir, "add", "a.txt");
  git(dir, "commit", "-q", "-m", "one");
  return dir;
}

function team(rows, on = true) {
  return {
    declared: [
      { name: "workRoot", label: "Work folder", type: "folder" },
      { name: "repoCopies", label: "Keep a copy", type: "boolean" },
      {
        name: "repo",
        label: "Repos",
        type: "table",
        columns: [
          { name: "url", type: "url" },
          { name: "baseBranch", type: "text" },
        ],
      },
    ],
    values: { workRoot: root, repoCopies: on, repo: rows },
  };
}
const row = (key, baseBranch = "master") => ({
  key,
  url: `https://github.com/trops/${key}`,
  baseBranch,
});

describe("factory.js gitState", () => {
  it("reads a repo's branch and uncommitted files", async () => {
    const dir = repo("state-a");
    let st = await gitState(dir);
    assert.equal(st.branch, "master");
    assert.deepEqual(st.uncommitted, []);
    fs.writeFileSync(path.join(dir, "b.txt"), "b\n");
    st = await gitState(dir);
    assert.deepEqual(st.uncommitted, ["b.txt"]);
  });

  it("says a folder that isn't there is missing, and one that isn't a repo", async () => {
    const st = await gitState(path.join(root, "nope"));
    assert.equal(st.missing, true);
    const plain = path.join(root, "plain");
    fs.mkdirSync(plain);
    const st2 = await gitState(plain);
    assert.match(st2.error, /isn't a git repo/);
  });
});

describe("preflight repos (DASH-337)", () => {
  it("each copy: clean on its base branch, dirty, another branch, not made yet", async () => {
    repo("clean");
    const dirty = repo("dirty");
    fs.writeFileSync(path.join(dirty, "x.txt"), "x\n");
    fs.writeFileSync(path.join(dirty, "y.txt"), "y\n");
    repo("away", "fix-1");
    const out = await repoStates(
      team([row("clean"), row("dirty"), row("away"), row("later")]),
      null,
      (dir) => gitState(dir),
    );
    assert.deepEqual(
      out.map((r) => [r.key, r.ok, r.text]),
      [
        ["clean", true, "clean: clean, on master"],
        ["dirty", false, "dirty: 2 uncommitted files, on master"],
        ["away", false, "away: clean, on fix-1 (not master)"],
        [
          "later",
          true,
          "later: no copy yet (Dash makes it before the first job)",
        ],
      ],
    );
  });

  it("a team that keeps no copies has no repo rows; nothing is read", async () => {
    let calls = 0;
    const out = await repoStates(team([row("clean")], false), null, () => {
      calls += 1;
      return {};
    });
    assert.deepEqual(out, []);
    assert.equal(calls, 0);
  });

  it("preflight returns them without changing ok or problems", async () => {
    const res = await preflight(
      { bots: [], team: team([row("clean")]) },
      {
        gitState: (dir) => gitState(dir),
        // The repo is readable on GitHub (no network in tests).
        fetch: async () => ({ status: 200, json: async () => ({}) }),
      },
    );
    assert.equal(res.ok, true);
    assert.deepEqual(res.problems, []);
    assert.deepEqual(res.repos, [
      { key: "clean", ok: true, text: "clean: clean, on master" },
    ]);
  });

  it("a git check that throws shows on its row", async () => {
    const out = await repoStates(team([row("clean")]), null, () => {
      throw new Error("boom");
    });
    assert.deepEqual(out, [{ key: "clean", ok: false, text: "clean: boom" }]);
  });
});

describe("preflight workFolder (DASH-337)", () => {
  const team = (value, extra = {}) => ({
    declared: [
      { name: "workRoot", label: "Work folder", type: "folder", ...extra },
    ],
    values: value === undefined ? {} : { workRoot: value },
  });

  it("the team's work folder: where it is (~ for home) and whether it's there", () => {
    const there = (p) => p === "/h/Code/dash";
    assert.deepEqual(workFolderState(team("~/Code/dash"), "/h", there), {
      name: "workRoot",
      label: "Work folder",
      path: "/h/Code/dash",
      shown: "~/Code/dash",
      exists: true,
    });
    assert.equal(workFolderState(team("/h/Gone"), "/h", there).exists, false);
  });

  it("none declared, or no value: null (a setting problem says the rest)", () => {
    assert.equal(
      workFolderState({ declared: [], values: {} }, "/h", () => true),
      null,
    );
    assert.equal(
      workFolderState(team(""), "/h", () => true),
      null,
    );
    assert.equal(
      workFolderState(team(undefined, { default: "/d" }), null, () => true)
        .path,
      "/d",
    );
  });

  it("preflight returns it, read with the given exists", async () => {
    const res = await preflight(
      { bots: [], team: team(root), home: null },
      { gitState: () => ({}), exists: (p) => p === root },
    );
    assert.equal(res.workFolder.path, root);
    assert.equal(res.workFolder.exists, true);
    assert.equal(res.ok, true);
  });
});
