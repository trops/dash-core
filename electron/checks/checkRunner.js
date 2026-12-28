/**
 * checkRunner.js — runs one check of any kind on a step's standard input
 * and answers { pass, reason, details } (flows PRD, phase 2; G2). The check
 * never takes a bot's word for anything: it works from the record and from
 * facts outside the bots (a command's exit code, a provider's answer, the
 * links themselves), so "Builder said: passed" can sit next to "Dash
 * checked: failed" (frame 3).
 *
 * Every kind only looks: rules compare fields, a command runs in the flow's
 * folder with the always-blocked commands refused, a script runs sealed
 * off, and a tool call only uses tools that can't change anything.
 */
"use strict";

const { redact } = require("../bots/gitSignIn");
const { runRules } = require("./kinds/rules");
const { runCommand } = require("./kinds/command");
const { runScript } = require("./kinds/script");
const { runToolCall } = require("./kinds/toolCall");
const { runRepoCheck } = require("./kinds/repo");
const { runPackageCheck } = require("./kinds/package");
const { FACTORY_KINDS, runFactoryCheck } = require("./kinds/factory");
const { runRecipeCheck } = require("./kinds/recipe");
const { runHelperCheck } = require("./kinds/helper");
const { handoffCheck } = require("../bots/botHandoff");
const { folderProblem } = require("./workspaceGuard");
const { pictureProblems } = require("../goals/pictures");
const { readHandoff } = require("../bots/botHandoff");

// Kinds that work in the job's folder (DASH-165): each fails when it isn't
// there. The built-in git kinds say so themselves (factory.js gitDir).
const FOLDER_KINDS = ["command", "repo", "package", "recipe", "helper"];
const FOLDER_HELPER = /^(git|node|files)\./;

/** The dash-check helpers a recipe or helper check uses. */
function helpersUsed(check) {
  if (!check) return [];
  if (check.kind === "helper") return [String(check.use || "")];
  const steps =
    check.recipe && Array.isArray(check.recipe.steps) ? check.recipe.steps : [];
  return steps.map((s) => String((s && s.use) || "")).filter(Boolean);
}

/**
 * Why this check can't run where it would (DASH-165), or null. A recipe or
 * helper needs the folder only for its git, node and files helpers, and
 * then a git repo: they judge what the work changed. A check with
 * ifNoWorkspace: "run" never needs it.
 */
function workFolderProblem(check, input, cwd) {
  const kind = check && check.kind;
  if (!FOLDER_KINDS.includes(kind)) return null;
  // A check that doesn't need the workspace says so (ifNoWorkspace: "run"),
  // e.g. one that proves the workspace was removed: it runs in the bot's
  // own folder instead.
  if (check.ifNoWorkspace === "run") return null;
  if (kind === "recipe" || kind === "helper") {
    const used = helpersUsed(check);
    if (!used.some((u) => FOLDER_HELPER.test(u))) return null;
    return folderProblem(input, cwd, { git: true });
  }
  return folderProblem(input, cwd);
}

const KIND_LABELS = {
  rules: "Rules",
  command: "Command",
  script: "Script",
  tool: "Tool call",
  repo: "Repo check",
  package: "Check package",
  recipe: "Recipe",
  helper: "Helper",
  "git-on-branch": "On its branch",
  "git-committed": "Work is committed",
  "pr-ci": "The PR's CI passes",
  "handoff-has": "The handoff has",
  "merged-prs-done": "Merged PRs are Done",
  handoff: "Handoff",
};

/**
 * @param {object} check   the step's check settings ({ kind, … })
 * @param {object} input   the standard input (stepInput.buildInput)
 * @param {{ fetchStatus?, callTool?, isReadOnly?, cwd?: string,
 *           tmpDir?: string, readScript?: (ref) => string|null,
 *           now?: () => number }} deps
 * @returns {Promise<{ pass: boolean, reason: string, details: any,
 *                     output?: string, kind: string, ms: number,
 *                     stop?: true, setup?: true }>}
 */
async function runCheck(check, input, deps = {}) {
  const now = deps.now || Date.now;
  const started = now();
  const kind = check && check.kind;
  // A provider it couldn't reach (DASH-202): what the tool call said.
  let unreached = null;
  if (typeof deps.callTool === "function" && !deps.callTool.watched) {
    const call = deps.callTool;
    const watched = async (...a) => {
      const r = await call(...a);
      if (r && r.unreachable && !unreached) unreached = String(r.text || "");
      return r;
    };
    watched.watched = true;
    deps = { ...deps, callTool: watched };
  }
  let res;
  try {
    const gone = workFolderProblem(check, input, deps.cwd);
    if (gone) {
      res = { pass: false, reason: gone, details: { workspaceMissing: true } };
    } else if (kind === "rules") {
      res = await runRules(check, input, { fetchStatus: deps.fetchStatus });
    } else if (kind === "command") {
      res = await runCommand(check, input, {
        cwd: deps.cwd,
        tmpDir: deps.tmpDir,
        // What it prints, as it prints it (DASH-168: the job's log).
        ...(deps.spawn ? { spawn: deps.spawn } : {}),
        // The bot's sign-in (DASH-66): git and gh, for this check only.
        ...(deps.env ? { env: deps.env } : {}),
      });
    } else if (kind === "script") {
      // A script kept in the flow's folder (phase 6) is read fresh each run.
      let source;
      if (check.scriptFile && deps.readScript) {
        source = deps.readScript(check.scriptFile);
        if (source == null) {
          res = { pass: false, reason: `${check.scriptFile} isn't there` };
        }
      }
      if (!res)
        res = await runScript(check, input, {
          tmpDir: deps.tmpDir,
          source,
          ...(deps.spawn ? { spawn: deps.spawn } : {}),
        });
    } else if (kind === "tool") {
      res = await runToolCall(check, input, {
        callTool: deps.callTool,
        isReadOnly: deps.isReadOnly,
      });
    } else if (kind === "repo") {
      // Kept in the repo like CI (DASH-102): .dash/checks/<name>.
      res = await runRepoCheck(check, input, {
        // The team's copy, while its PR isn't merged (DASH-110).
        ...(deps.teamCheck ? { teamCheck: deps.teamCheck } : {}),
        cwd: deps.cwd,
        tmpDir: deps.tmpDir,
        ...(deps.env ? { env: deps.env } : {}),
        ...(deps.spawn ? { spawn: deps.spawn } : {}),
        // A dash-check file's ctx.tool (DASH-133): read-only tools only.
        ...(deps.callTool ? { callTool: deps.callTool } : {}),
        ...(deps.isReadOnly ? { isReadOnly: deps.isReadOnly } : {}),
        // When the repo has none: its fallback, run as any check is.
        runFallback: async (fb, inp) => {
          const r = await runCheck(fb, inp, { ...deps, secret: null });
          return r;
        },
      });
    } else if (kind === "pr-ci" && deps.selfTest) {
      // A self-test (DASH-109) opens no PR, so there's no CI to wait for.
      res = {
        pass: true,
        reason:
          "Skipped in a test: no PR was opened, so there's no CI to wait for",
      };
    } else if (FACTORY_KINDS.includes(kind)) {
      // Built in (DASH-103): git, the PR's CI and the handoff's keys.
      res = await runFactoryCheck(check, input, {
        cwd: deps.cwd,
        ...(deps.env ? { env: deps.env } : {}),
        ...(deps.fetch ? { fetch: deps.fetch } : {}),
        ...(deps.sleep ? { sleep: deps.sleep } : {}),
        ...(deps.exec ? { exec: deps.exec } : {}),
        // merged-prs-done reads the tracker (DASH-187): read-only tools.
        ...(deps.callTool ? { callTool: deps.callTool } : {}),
        ...(deps.isReadOnly ? { isReadOnly: deps.isReadOnly } : {}),
      });
    } else if (kind === "recipe") {
      // dash-check building blocks, kept on the step (DASH-133).
      res = await runRecipeCheck(check, input, {
        cwd: deps.cwd,
        ...(deps.env ? { env: deps.env } : {}),
        callTool: deps.callTool,
        isReadOnly: deps.isReadOnly,
        selfTest: !!deps.selfTest,
        ...(deps.fetch ? { fetch: deps.fetch } : {}),
        ...(deps.sleep ? { sleep: deps.sleep } : {}),
      });
    } else if (kind === "helper") {
      // One dash-check helper, set with no code (DASH-160).
      res = await runHelperCheck(check, input, {
        cwd: deps.cwd,
        ...(deps.env ? { env: deps.env } : {}),
        callTool: deps.callTool,
        isReadOnly: deps.isReadOnly,
        selfTest: !!deps.selfTest,
        ...(deps.fetch ? { fetch: deps.fetch } : {}),
        ...(deps.sleep ? { sleep: deps.sleep } : {}),
      });
    } else if (kind === "package") {
      // A check package (DASH-106): Dash's, or installed from the registry.
      res = await runPackageCheck(check, input, {
        getPackage: deps.getPackage,
        serverForType: deps.serverForType,
        callTool: deps.callTool,
        isReadOnly: deps.isReadOnly,
        cwd: deps.cwd,
        tmpDir: deps.tmpDir,
        ...(deps.env ? { env: deps.env } : {}),
        ...(deps.spawn ? { spawn: deps.spawn } : {}),
      });
    } else if (kind === "handoff") {
      // Dash's own (DASH-101): the answer's handoff, against its job.
      const work = input && input.input;
      const answer =
        work && typeof work === "object" && typeof work.answer === "string"
          ? work.answer
          : typeof work === "string"
            ? work
            : "";
      res = handoffCheck(answer, {
        item: (input && input.item) || null,
        folders: check.folders || [],
        tables: check.tables || [],
        // What Dash refused in the run (DASH-115).
        refusals:
          work && typeof work === "object" && Array.isArray(work.refusals)
            ? work.refusals
            : [],
        home: deps.home || require("os").homedir(),
      });
      // The pictures it names (CHK-009) are there to keep, or it's told.
      if (res.pass && res.handOn !== false) {
        const wrong = pictureProblems(readHandoff(answer).data.pictures, [
          ...(deps.cwd ? [deps.cwd] : []),
          ...(check.folders || []),
        ]);
        if (wrong.length)
          res = {
            pass: false,
            reason: wrong.join(" "),
            details: { problems: wrong },
          };
      }
    } else {
      res = { pass: false, reason: "This check has no kind set" };
    }
  } catch (e) {
    res = {
      pass: false,
      reason: `The check failed to run: ${(e && e.message) || e}`,
    };
  }
  // It failed because its provider can't be reached (DASH-202): setup,
  // which no retry of the bot can fix. Said plainly, for the user.
  if (res && res.pass !== true && unreached) {
    res = { ...res, reason: unreached, setup: true };
  }
  // A check that took pictures (CHK-009) passes only when they're there.
  if (res && res.pass === true && Array.isArray(res.pictures)) {
    const wrong = pictureProblems(res.pictures, [deps.cwd]);
    if (wrong.length) res = { ...res, pass: false, reason: wrong.join(" ") };
  }
  // Its token never stays in what the check keeps (DASH-66).
  if (deps.secret) res = redact(res, deps.secret);
  return {
    pass: res.pass === true,
    reason: String(res.reason || (res.pass ? "Passed" : "Failed")).slice(
      0,
      2000,
    ),
    details: res.details === undefined ? null : res.details,
    // Passed, with nothing to hand on (DASH-65): the work ends here.
    ...(res.pass === true && res.handOn === false ? { handOn: false } : {}),
    // How a handoff ended the work (DASH-101): "none" or "split".
    ...(res.pass === true && res.handOn === false && res.ended
      ? { ended: res.ended }
      : {}),
    // A failure no retry can fix (DASH-140): the job stops.
    ...(res.pass !== true && res.stop === true ? { stop: true } : {}),
    // Its provider can't be reached (DASH-202): the user fixes the setup.
    ...(res.pass !== true && res.setup === true ? { setup: true } : {}),
    // A handoff that asks a person (DASH-101): the job waits for them.
    ...(res.pass !== true && typeof res.ask === "string" && res.ask
      ? { ask: res.ask }
      : {}),
    ...(res.output ? { output: String(res.output).slice(-4000) } : {}),
    ...(Array.isArray(res.pictures) ? { pictures: res.pictures } : {}),
    ...(res.exitCode !== undefined ? { exitCode: res.exitCode } : {}),
    kind: kind || null,
    ms: Math.max(0, now() - started),
  };
}

module.exports = { runCheck, KIND_LABELS, workFolderProblem };
