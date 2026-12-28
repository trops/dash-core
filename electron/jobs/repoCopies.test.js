/**
 * repoCopies.test.js — a team's repo copies, kept up to date before each
 * job (DASH-204): clone when missing, fetch + reset when there, nothing
 * when the setting is off or the team has no repo table, a failure shown
 * while the job goes on, never two updates of one folder at once — and
 * once against a real git repo.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { tempDir } = require("../testUtils/tempDir");

// Electron stubbed, as in jobWiring.test.js.
const Module = require("node:module");
const stubDir = tempDir("zz-electron-repocopies-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_repocopies__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_repocopies__"] = {
  id: "__stub_electron_repocopies__",
  filename: "__stub_electron_repocopies__",
  loaded: true,
  exports: {
    app: {
      getPath: () => stubDir,
      getAppPath: () => stubDir,
      isPackaged: false,
      getVersion: () => "0.0.0",
    },
    ipcMain: { handle() {}, on() {} },
    BrowserWindow: { getAllWindows: () => [] },
    Notification: function () {},
    shell: {},
    dialog: {},
  },
};

const botController = require("../controller/botController");
const goalController = require("../controller/goalController");
const { createJobStore } = require("./jobStore");
const { createJobTracker } = require("./jobTracker");
const {
  repoCopyPlan,
  updateRepoCopy,
  copyText,
  expandHome,
} = require("./repoCopies");

goalController.release = () => {};

let dir;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-repocopies-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const TOKEN = "ghp_abcdefghijklmnop1234";

function team({
  on = true,
  declare = true,
  workRoot,
  rows,
  table = true,
  columns,
} = {}) {
  const declared = [
    {
      name: "workRoot",
      label: "Work folder",
      type: "folder",
      default: "~/DashFactoryReal",
    },
  ];
  if (declare) {
    declared.push({
      name: "repoCopies",
      label: "Keep a copy of each repo",
      type: "boolean",
      default: false,
    });
  }
  if (table) {
    declared.push({
      name: "repo",
      label: "Repos",
      type: "table",
      columns: columns || [
        { name: "url", type: "url" },
        { name: "baseBranch", type: "text" },
      ],
    });
  }
  return {
    declared,
    values: {
      ...(declare ? { repoCopies: on } : {}),
      ...(workRoot ? { workRoot } : {}),
      repo: rows || [
        {
          key: "dash-core",
          url: "https://github.com/trops/dash-core",
          baseBranch: "master",
        },
        {
          key: "dash-react",
          url: "https://github.com/trops/dash-react",
          baseBranch: "master",
        },
      ],
    },
  };
}

/** A fake git: records each call, says what `answer` says. */
function fakeGit(answer = () => ({ stdout: "abc1234\n" })) {
  const calls = [];
  const exec = async (cmd, args, opts) => {
    calls.push({ cmd, args, env: opts && opts.env });
    return answer(args);
  };
  return { exec, calls };
}

describe("repoCopyPlan", () => {
  it("has a row per repo at <workRoot>/_repos/<key>, ~ expanded", () => {
    const plan = repoCopyPlan(team(), { home: "/Users/me" });
    assert.equal(plan.root, "/Users/me/DashFactoryReal/_repos");
    assert.deepEqual(
      plan.rows.map((r) => [r.key, r.dir, r.baseBranch]),
      [
        ["dash-core", "/Users/me/DashFactoryReal/_repos/dash-core", "master"],
        ["dash-react", "/Users/me/DashFactoryReal/_repos/dash-react", "master"],
      ],
    );
    assert.equal(expandHome("~/x", "/h"), path.join("/h", "x"));
  });

  it("is null when the setting is off, or not declared", () => {
    assert.equal(repoCopyPlan(team({ on: false }), { home: "/h" }), null);
    assert.equal(repoCopyPlan(team({ declare: false }), { home: "/h" }), null);
  });

  it("is null for a team without a repo table (or without url/baseBranch)", () => {
    assert.equal(repoCopyPlan(team({ table: false }), { home: "/h" }), null);
    assert.equal(
      repoCopyPlan(team({ columns: [{ name: "url", type: "url" }] }), {
        home: "/h",
      }),
      null,
    );
    assert.equal(repoCopyPlan(team({ rows: [] }), { home: "/h" }), null);
  });

  it("says what's wrong with a row instead of guessing", () => {
    const plan = repoCopyPlan(
      team({
        rows: [
          { key: "a", url: "https://github.com/o/a" },
          {
            key: "b",
            url: "https://github.com/o/b",
            baseBranch: "--upload-pack=x",
          },
        ],
      }),
      { home: "/h" },
    );
    assert.equal(plan.rows[0].problem, "its row has no base branch");
    assert.match(plan.rows[1].problem, /isn't a branch name/);
    const rel = repoCopyPlan(team({ workRoot: "relative/path" }), {
      home: "/h",
    });
    assert.match(rel.rows[0].problem, /isn't a whole path/);
  });
});

describe("updateRepoCopy", () => {
  const row = () => ({
    key: "dash-core",
    url: "https://github.com/trops/dash-core",
    baseBranch: "master",
    dir: path.join(dir, "_repos", "dash-core"),
  });

  it("clones (a full clone of the base branch) when the copy is missing", async () => {
    const git = fakeGit();
    const r = await updateRepoCopy(row(), { exec: git.exec });
    assert.deepEqual(r, {
      key: "dash-core",
      ok: true,
      sha: "abc1234",
      cloned: true,
    });
    assert.deepEqual(git.calls[0].args, [
      "clone",
      "--branch",
      "master",
      "--",
      "https://github.com/trops/dash-core",
      row().dir,
    ]);
    assert.ok(!git.calls[0].args.includes("--depth"));
    assert.equal(git.calls[0].cmd, "git");
    assert.ok(fs.existsSync(path.join(dir, "_repos")));
  });

  it("fetches and resets to origin/<base> when it's there, then prunes worktrees", async () => {
    fs.mkdirSync(path.join(row().dir, ".git"), { recursive: true });
    const git = fakeGit();
    const r = await updateRepoCopy(row(), { exec: git.exec });
    assert.equal(r.ok, true);
    assert.equal(r.cloned, false);
    const d = row().dir;
    assert.deepEqual(
      git.calls.map((c) => c.args),
      [
        // Its link may have changed since.
        ["-C", d, "remote", "set-url", "origin", row().url],
        ["-C", d, "fetch", "origin", "master"],
        ["-C", d, "reset", "--hard", "origin/master"],
        ["-C", d, "worktree", "prune"],
        ["-C", d, "rev-parse", "--short", "HEAD"],
      ],
    );
    assert.equal(copyText(r), "Repo copy dash-core up to date (abc1234)");
  });

  it("a folder that isn't a git copy is left alone and said", async () => {
    fs.mkdirSync(row().dir, { recursive: true });
    const git = fakeGit();
    const r = await updateRepoCopy(row(), { exec: git.exec });
    assert.equal(r.ok, false);
    assert.match(r.error, /isn't a git copy/);
    assert.equal(git.calls.length, 0);
  });

  it("a failure says which git step, in a line, without the token", async () => {
    fs.mkdirSync(path.join(row().dir, ".git"), { recursive: true });
    const git = fakeGit((args) => {
      if (args.includes("fetch")) {
        const e = new Error("Command failed");
        e.stderr = `fatal: unable to access 'https://x:${TOKEN}@github.com/': Could not resolve host`;
        throw e;
      }
      return { stdout: "" };
    });
    const r = await updateRepoCopy(row(), { exec: git.exec, token: TOKEN });
    assert.equal(r.ok, false);
    assert.match(r.error, /^git fetch failed: /);
    assert.ok(!r.error.includes(TOKEN));
    assert.match(copyText(r), /couldn't be updated: git fetch failed/);
  });

  it("a refused sign-in says to check the token", async () => {
    const git = fakeGit(() => {
      const e = new Error("x");
      e.stderr = "remote: Repository not found.\nfatal: repository not found";
      throw e;
    });
    const r = await updateRepoCopy(row(), { exec: git.exec, token: TOKEN });
    assert.match(r.error, /GitHub refused the sign-in/);
  });

  it("a git that takes too long is stopped (the time limit goes to execFile)", async () => {
    let t = 0;
    const git = fakeGit((args) => {
      t += 1000;
      return { stdout: "" };
    });
    fs.mkdirSync(path.join(row().dir, ".git"), { recursive: true });
    const seen = [];
    const exec = async (cmd, args, opts) => {
      seen.push(opts.timeout);
      return git.exec(cmd, args, opts);
    };
    const r = await updateRepoCopy(row(), {
      exec,
      timeoutMs: 1500,
      now: () => t,
    });
    assert.equal(seen[0], 1500);
    assert.equal(r.ok, false);
    assert.match(r.error, /took too long/);
  });

  it("never runs two updates of one folder at once", async () => {
    fs.mkdirSync(path.join(row().dir, ".git"), { recursive: true });
    let going = 0;
    let most = 0;
    const exec = async () => {
      going++;
      most = Math.max(most, going);
      await new Promise((r) => setTimeout(r, 5));
      going--;
      return { stdout: "abc1234\n" };
    };
    const [a, b] = await Promise.all([
      updateRepoCopy(row(), { exec }),
      updateRepoCopy(row(), { exec }),
    ]);
    assert.equal(a.ok && b.ok, true);
    assert.equal(most, 1);
  });

  it("with a real git: clones a bare repo, then follows its new commit", async () => {
    const git = (cwd, ...args) =>
      execFileSync("git", args, {
        cwd,
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: "t",
          GIT_AUTHOR_EMAIL: "t@t",
          GIT_COMMITTER_NAME: "t",
          GIT_COMMITTER_EMAIL: "t@t",
        },
      })
        .toString()
        .trim();
    const bare = path.join(dir, "origin.git");
    const work = path.join(dir, "work");
    git(dir, "init", "--bare", "-b", "main", bare);
    git(dir, "clone", bare, work);
    fs.writeFileSync(path.join(work, "a.txt"), "one");
    git(work, "add", "a.txt");
    git(work, "commit", "-m", "one");
    git(work, "push", "origin", "HEAD:main");
    const r = {
      key: "real",
      url: bare,
      baseBranch: "main",
      dir: path.join(dir, "root", "_repos", "real"),
    };
    const first = await updateRepoCopy(r);
    assert.equal(first.ok, true, first.error);
    assert.equal(first.cloned, true);
    assert.equal(fs.readFileSync(path.join(r.dir, "a.txt"), "utf8"), "one");
    // A new commit upstream, and a stray change in the copy.
    fs.writeFileSync(path.join(work, "a.txt"), "two");
    git(work, "commit", "-am", "two");
    git(work, "push", "origin", "HEAD:main");
    fs.writeFileSync(path.join(r.dir, "a.txt"), "changed by someone");
    const second = await updateRepoCopy(r);
    assert.equal(second.ok, true, second.error);
    assert.equal(second.cloned, false);
    assert.equal(fs.readFileSync(path.join(r.dir, "a.txt"), "utf8"), "two");
    assert.equal(second.sha, git(work, "rev-parse", "--short", "HEAD"));
  });
});

// ---- Before a job's first bot, in the real _run -------------------------

const BOTS = {
  lead: { id: "lead", role: "lead", name: "Factory Lead", workspaceId: "ws1" },
  other: {
    id: "other",
    name: "Coder",
    workspaceId: "ws1",
    mcpServers: ["GitHub"],
  },
};

function fakeCtl(settings, exec) {
  const active = new Map();
  const ctl = {
    _store: {
      get: (id) => BOTS[id] || null,
      list: () => Object.values(BOTS),
      getTeamSettings: () => settings,
    },
    _jobs: createJobTracker({
      store: createJobStore({ root: path.join(dir, "jobs") }),
      setTimer: () => ({}),
      clearTimer: () => {},
    }),
    _runner: {
      listActive: () => [...active.keys()],
      startedAt: () => null,
      run: (botId) =>
        new Promise((resolve) => {
          active.set(botId, (output) => {
            active.delete(botId);
            resolve({ status: "completed", output, startedAt: "t" });
          });
        }),
    },
    _events: { startRun() {}, onRunEvent() {}, endRun() {} },
    _checkJobs: { holdsRun: () => false, afterRun: () => false },
    _broadcast() {},
    _broadcastRunActive() {},
    _sendNotice() {},
    _recordRunIssues() {},
    _gitTokenFor: async (b) => (b.id === "other" ? TOKEN : null),
    _repoCopyExec: exec,
    finish: (botId, output) => active.get(botId)(output),
    isRunning: (botId) => active.has(botId),
  };
  ctl._run = botController._run.bind(ctl);
  ctl._handOnJob = botController._handOnJob.bind(ctl);
  ctl._gateTeamJob = botController._gateTeamJob.bind(ctl);
  ctl._teamBusy = () => false;
  ctl._repoCopiesBefore = botController._repoCopiesBefore.bind(ctl);
  return ctl;
}
const until = async (fn) => {
  for (let i = 0; i < 200 && !fn(); i++) {
    await new Promise((r) => setTimeout(r, 2));
  }
};

describe("repo copies before a job's first bot", () => {
  it("are updated before the lead runs, one timeline row each, signed in with a team bot's token", async () => {
    const root = path.join(dir, "factory");
    fs.mkdirSync(path.join(root, "_repos", "dash-core", ".git"), {
      recursive: true,
    });
    const git = fakeGit();
    const ctl = fakeCtl(team({ workRoot: root }), git.exec);
    const run = ctl._run("lead", { prompt: "Do DASH-1", trigger: "ask" });
    const [job] = ctl._jobs.list();
    // Not started yet: its copies come first.
    assert.equal(ctl.isRunning("lead"), false);
    assert.deepEqual(
      ctl._jobs.get(job.id).repoCopies.map((r) => r.state),
      ["running", "running"],
    );
    await until(() => ctl.isRunning("lead"));
    const after = ctl._jobs.get(job.id);
    assert.deepEqual(
      after.repoCopies.map((r) => [r.key, r.state, r.text]),
      [
        ["dash-core", "done", "Repo copy dash-core up to date (abc1234)"],
        ["dash-react", "done", "Repo copy dash-react cloned (abc1234)"],
      ],
    );
    assert.equal(after.steps.length, 1);
    // dash-core was there (fetch), dash-react wasn't (clone).
    assert.ok(git.calls.some((c) => c.args.includes("fetch")));
    assert.ok(git.calls.some((c) => c.args[0] === "clone"));
    assert.ok(git.calls.every((c) => c.env.GH_TOKEN === TOKEN));
    ctl.finish("lead", "Done.");
    await run;
  });

  it("a failed update is shown, and the job goes on", async () => {
    const git = fakeGit((args) => {
      if (args[0] === "clone") {
        const e = new Error("x");
        e.stderr = "fatal: could not create work tree dir";
        throw e;
      }
      return { stdout: "abc1234\n" };
    });
    const ctl = fakeCtl(team({ workRoot: path.join(dir, "f2") }), git.exec);
    const run = ctl._run("lead", { prompt: "Do DASH-2", trigger: "ask" });
    const [job] = ctl._jobs.list();
    await until(() => ctl.isRunning("lead"));
    const after = ctl._jobs.get(job.id);
    assert.ok(after.repoCopies.every((r) => r.state === "failed"));
    assert.match(
      after.repoCopies[0].text,
      /^Repo copy dash-core couldn't be updated: git clone failed: fatal: could not create work tree dir/,
    );
    assert.equal(after.steps[0].status, "running");
    ctl.finish("lead", "Done.");
    await run;
  });

  it("a team with the setting off, or no repo table, runs at once with no git", async () => {
    for (const settings of [team({ on: false }), team({ table: false }), {}]) {
      const git = fakeGit();
      const ctl = fakeCtl(settings, git.exec);
      const run = ctl._run("lead", { prompt: "Go", trigger: "ask" });
      assert.equal(ctl.isRunning("lead"), true);
      const [job] = ctl._jobs.list();
      assert.equal(ctl._jobs.get(job.id).repoCopies, undefined);
      assert.equal(git.calls.length, 0);
      ctl.finish("lead", "Done.");
      await run;
    }
  });

  it("only before the first bot: a later bot in the job doesn't update them again", async () => {
    const git = fakeGit();
    const ctl = fakeCtl(team({ workRoot: path.join(dir, "f3") }), git.exec);
    const run = ctl._run("lead", { prompt: "Go", trigger: "ask" });
    const [job] = ctl._jobs.list();
    await until(() => ctl.isRunning("lead"));
    const n = git.calls.length;
    const asked = ctl._run("other", {
      prompt: "Code it",
      trigger: "ask",
      via: "lead:lead",
      leadRequest: true,
      jobId: job.id,
    });
    assert.equal(ctl.isRunning("other"), true);
    assert.equal(git.calls.length, n);
    ctl.finish("other", "ok");
    ctl.finish("lead", "Done.");
    await Promise.all([run, asked]);
  });
});
