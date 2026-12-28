/**
 * repoCopies.js — a team's repo copies, kept up to date before each job
 * (DASH-204). No AI: Dash runs git itself.
 *
 * A team turns it on with a yes/no team setting named "repoCopies"
 * ("Keep a copy of each repo"). It needs a table setting named "repo"
 * whose rows have `url` and `baseBranch` columns, and a folder setting
 * "workRoot". Each row's copy is <workRoot>/_repos/<row key>:
 *
 *   missing   git clone --branch <baseBranch> -- <url> <dir>   (a full clone)
 *   there     git -C <dir> remote set-url origin <url>
 *             git -C <dir> fetch origin <baseBranch>
 *             git -C <dir> reset --hard origin/<baseBranch>
 *             git -C <dir> worktree prune
 *
 * then `git rev-parse --short HEAD` for the line on the job's timeline:
 * "Repo copy dash-core up to date (abc1234)". Rows update in parallel, each
 * within a time limit (5 minutes). A failed one is shown on the job and
 * doesn't stop it: its bots read GitHub instead.
 *
 * Nothing outside <workRoot>/_repos is ever touched. Two jobs never update
 * the same folder at once: the second waits for the first (a promise per
 * folder). Commands run with execFile (no shell), signed in with a team
 * bot's GitHub token when there is one (gitSignIn.js); the token never
 * shows in what's kept or logged.
 *
 * Pure apart from the injected exec and fs.
 */
"use strict";

const nodePath = require("path");
const nodeFs = require("fs");
const { redact, signInProblem } = require("../bots/gitSignIn");
const { KEY_RE } = require("../bots/teamValues");

const SETTING = "repoCopies";
const TABLE = "repo";
const WORK_ROOT = "workRoot";
const DIR = "_repos";
const TIMEOUT_MS = 5 * 60 * 1000;
const MAX_ERROR = 300;

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" ? v.trim() : "");

/** A declared setting's value (its default when it has none). */
function valueOf(team, s) {
  const values = (team && isObj(team.values) && team.values) || {};
  return Object.prototype.hasOwnProperty.call(values, s.name)
    ? values[s.name]
    : s.default;
}

const isOn = (v) =>
  v === true ||
  ["yes", "true", "1", "on"].includes(str(String(v ?? "")).toLowerCase());

/** "~/x" from the home folder; anything else as it is. */
function expandHome(p, home) {
  const s = str(p);
  if (!home) return s;
  if (s === "~") return home;
  if (/^~[/\\]/.test(s)) return nodePath.join(home, s.slice(2));
  return s;
}

/**
 * What a team's repo copies are, or null when it keeps none (setting off,
 * no "repo" table with url and baseBranch columns, no rows).
 * @returns {null | { root: string|null, problem: string|null,
 *   rows: { key, url, baseBranch, dir, problem? }[] }}
 */
function repoCopyPlan(team, { home = null } = {}) {
  const declared =
    (team && Array.isArray(team.declared) && team.declared) || [];
  const flag = declared.find(
    (s) => s && s.name === SETTING && s.type === "boolean",
  );
  if (!flag || !isOn(valueOf(team, flag))) return null;
  const table = declared.find(
    (s) => s && s.name === TABLE && s.type === "table",
  );
  if (!table) return null;
  const cols = new Set((table.columns || []).map((c) => c && c.name));
  if (!cols.has("url") || !cols.has("baseBranch")) return null;
  const raw = valueOf(team, table);
  const list = (Array.isArray(raw) ? raw : []).filter(
    (r) => isObj(r) && KEY_RE.test(str(r.key)),
  );
  if (!list.length) return null;

  const rootSetting = declared.find((s) => s && s.name === WORK_ROOT);
  const rootText = rootSetting
    ? expandHome(valueOf(team, rootSetting), home)
    : "";
  let root = null;
  let problem = null;
  if (!rootText) problem = "the team's work folder (workRoot) isn't set";
  else if (!nodePath.isAbsolute(rootText))
    problem = "the team's work folder (workRoot) isn't a whole path";
  else root = nodePath.join(nodePath.resolve(rootText), DIR);

  const rows = list.map((r) => {
    const key = str(r.key);
    const url = str(r.url);
    const baseBranch = str(r.baseBranch);
    const row = {
      key,
      url,
      baseBranch,
      dir: root ? nodePath.join(root, key) : null,
    };
    if (problem) row.problem = problem;
    else if (!url) row.problem = "its row has no url";
    else if (!baseBranch) row.problem = "its row has no base branch";
    else if (/^-/.test(baseBranch) || /\s/.test(baseBranch))
      row.problem = `"${baseBranch}" isn't a branch name`;
    else if (nodePath.dirname(row.dir) !== root)
      row.problem = "its key isn't a plain folder name";
    return row;
  });
  return { root, problem, rows };
}

/** execFile as a promise: { stdout, stderr }, or throws with them on it. */
function defaultExec(cmd, args, opts) {
  const { execFile } = require("child_process");
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { maxBuffer: 16 * 1024 * 1024, windowsHide: true, ...opts },
      (err, stdout, stderr) => {
        if (err) {
          err.stdout = stdout;
          err.stderr = stderr;
          reject(err);
        } else resolve({ stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

// One update per folder at a time: dir → the promise of the one going.
const locks = new Map();

/** Run `fn` once the update of `dir` before it (if any) has ended. */
function inTurn(dir, fn) {
  const before = locks.get(dir) || Promise.resolve();
  const mine = before.catch(() => {}).then(fn);
  const tail = mine.catch(() => {});
  locks.set(dir, tail);
  tail.then(() => {
    if (locks.get(dir) === tail) locks.delete(dir);
  });
  return mine;
}

/** A failed command's output, in a line, without the token. */
function failureText(step, err, token) {
  const out = [err && err.stderr, err && err.stdout, err && err.message]
    .map((x) => String(x || "").trim())
    .find(Boolean);
  const said = signInProblem(out, { hasToken: !!token });
  if (said) return said;
  if (err && (err.killed || err.code === "ETIMEDOUT" || err.timedOut)) {
    return `${step} took too long and was stopped`;
  }
  if (err && err.code === "ENOENT")
    return "git isn't installed on this computer";
  const line = String(redact(out || "it failed", token))
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(-1)[0];
  const t = `${step} failed: ${line || "it failed"}`;
  return t.length > MAX_ERROR ? `${t.slice(0, MAX_ERROR - 1)}…` : t;
}

/**
 * Bring one row's copy up to date. Resolves { key, ok, sha?, cloned?,
 * error? }; never rejects.
 */
function updateRepoCopy(
  row,
  {
    exec = defaultExec,
    fs = nodeFs,
    env = process.env,
    token = null,
    timeoutMs = TIMEOUT_MS,
    now = Date.now,
  } = {},
) {
  if (row.problem) {
    return Promise.resolve({ key: row.key, ok: false, error: row.problem });
  }
  return inTurn(row.dir, async () => {
    const deadline = now() + timeoutMs;
    const run = async (step, args) => {
      const left = deadline - now();
      if (left <= 0) {
        const e = new Error("timed out");
        e.timedOut = true;
        throw Object.assign(e, { step });
      }
      try {
        return await exec("git", args, { env, timeout: left });
      } catch (e) {
        throw Object.assign(e || new Error("failed"), { step });
      }
    };
    try {
      let cloned = false;
      if (!fs.existsSync(row.dir)) {
        fs.mkdirSync(nodePath.dirname(row.dir), { recursive: true });
        await run("git clone", [
          "clone",
          "--branch",
          row.baseBranch,
          "--",
          row.url,
          row.dir,
        ]);
        cloned = true;
      } else {
        if (!fs.existsSync(nodePath.join(row.dir, ".git"))) {
          return {
            key: row.key,
            ok: false,
            error: `${row.dir} is there but isn't a git copy: move it away and it's cloned again`,
          };
        }
        // The row's link may have changed since it was cloned.
        await run("git remote", [
          "-C",
          row.dir,
          "remote",
          "set-url",
          "origin",
          row.url,
        ]);
        await run("git fetch", [
          "-C",
          row.dir,
          "fetch",
          "origin",
          row.baseBranch,
        ]);
        await run("git reset", [
          "-C",
          row.dir,
          "reset",
          "--hard",
          `origin/${row.baseBranch}`,
        ]);
        await run("git worktree prune", ["-C", row.dir, "worktree", "prune"]);
      }
      const head = await run("git rev-parse", [
        "-C",
        row.dir,
        "rev-parse",
        "--short",
        "HEAD",
      ]);
      const sha = String((head && head.stdout) || "")
        .trim()
        .slice(0, 40);
      return { key: row.key, ok: true, sha, cloned };
    } catch (e) {
      return {
        key: row.key,
        ok: false,
        error: failureText((e && e.step) || "git", e, token),
      };
    }
  });
}

/** The timeline's words for a row's result. */
function copyText(result) {
  if (result.ok) {
    return `Repo copy ${result.key} ${result.cloned ? "cloned" : "up to date"}${result.sha ? ` (${result.sha})` : ""}`;
  }
  return `Repo copy ${result.key} couldn't be updated: ${result.error}. Its bots read GitHub instead`;
}

module.exports = {
  SETTING,
  TABLE,
  WORK_ROOT,
  DIR,
  TIMEOUT_MS,
  repoCopyPlan,
  updateRepoCopy,
  copyText,
  expandHome,
  // For tests.
  _locks: locks,
};
