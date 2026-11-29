#!/usr/bin/env node
/**
 * ESLint with a baseline that only goes down (DASH-157, DASH-189).
 *
 * The baseline is ESLint's own: errors per file and rule in
 * eslint-suppressions.json, and the no-console warnings as a count,
 * `config.eslintMaxWarnings` in package.json. Only new problems fail.
 *
 *   npm run lint                            check (ci.sh runs this)
 *   npm run lint -- --update                lower the baseline after you FIX problems
 *   npm run lint -- --check-base origin/master
 *                                           fail if the committed baseline rose
 *                                           vs that ref (ci.sh runs this)
 *
 * `--update` prunes fixed suppressions and lowers the warning count. It
 * refuses to write a count that rose (or a new file/rule) and lists them.
 * `--allow-raise` writes them anyway: it's for a person who has decided to,
 * never for a bot or the Code Factory. ci.sh fails if the committed baseline
 * has a count above the base branch's, so a raised baseline can't merge
 * unseen. Don't run `eslint --suppress-all` by hand.
 *
 * Some rules can never be baselined (NEVER_BASELINE): a suppression for one
 * fails whatever the rest of the baseline says, except the ones listed in
 * GRANDFATHERED, which may only go down. When you fix one, remove it there.
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const SUPPRESSIONS = "eslint-suppressions.json";
const TARGETS = ["src", "electron"];
const FORMATTER = "./scripts/eslint-rules/formatter.cjs";
const ESLINT = path.join(ROOT, "node_modules", ".bin", "eslint");

/** Rules that are bugs, not style: never baselined (DASH-189). */
const NEVER_BASELINE = ["react-hooks/rules-of-hooks"];

/**
 * Suppressions of NEVER_BASELINE rules that were there when the rule was
 * added: allowed, but only at or below these counts. Empty: none left.
 * Shape: { rule: { "src/x.js": n } }.
 */
const GRANDFATHERED = {};

/** eslint-suppressions.json -> { file: { rule: n } }, sorted. */
function countsOf(suppressions) {
  const out = {};
  for (const file of Object.keys(suppressions || {}).sort()) {
    const rules = suppressions[file] || {};
    out[file] = {};
    for (const rule of Object.keys(rules).sort()) {
      out[file][rule] = (rules[rule] && rules[rule].count) || 0;
    }
  }
  return out;
}

/** -> { added: [{file, rule, baseline, now}], fixed: [...] } */
function compare(baseline, current) {
  const added = [];
  const fixed = [];
  const files = new Set([...Object.keys(baseline), ...Object.keys(current)]);
  for (const file of [...files].sort()) {
    const b = baseline[file] || {};
    const c = current[file] || {};
    for (const rule of [
      ...new Set([...Object.keys(b), ...Object.keys(c)]),
    ].sort()) {
      const was = b[rule] || 0;
      const now = c[rule] || 0;
      if (now > was) added.push({ file, rule, baseline: was, now });
      else if (now < was) fixed.push({ file, rule, baseline: was, now });
    }
  }
  return { added, fixed };
}

/** NEVER_BASELINE suppressions above GRANDFATHERED. -> [{file, rule, allowed, now}] */
function neverBaselineProblems(
  counts,
  never = NEVER_BASELINE,
  grandfathered = GRANDFATHERED,
) {
  const out = [];
  for (const file of Object.keys(counts)) {
    for (const rule of never) {
      const now = counts[file][rule] || 0;
      const allowed = (grandfathered[rule] || {})[file] || 0;
      if (now > allowed) out.push({ file, rule, allowed, now });
    }
  }
  return out;
}

/**
 * What `--update` may write. Counts are { file: { rule: n } } plus the
 * warning counts. A rise is refused unless allowRaise; a NEVER_BASELINE
 * suppression beyond GRANDFATHERED is refused even then.
 * -> { refuse, rises, never, warningsRose }
 */
function planUpdate(
  { counts: baseline, maxWarnings: baseWarnings },
  { counts: current, warnings },
  { allowRaise = false, never, grandfathered } = {},
) {
  const rises = compare(baseline, current).added;
  const neverHits = neverBaselineProblems(current, never, grandfathered);
  const warningsRose = warnings > baseWarnings;
  return {
    refuse:
      neverHits.length > 0 ||
      ((rises.length > 0 || warningsRose) && !allowRaise),
    rises,
    never: neverHits,
    warningsRose,
  };
}

/** The warnings baseline in a package.json (also reads the old --max-warnings in "lint"). */
function maxWarningsOf(pkg) {
  if (pkg.config && Number.isInteger(pkg.config.eslintMaxWarnings)) {
    return pkg.config.eslintMaxWarnings;
  }
  const m = /--max-warnings[ =](\d+)/.exec((pkg.scripts || {}).lint || "");
  return m ? Number(m[1]) : null;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/** { counts, maxWarnings } at a git ref. Throws if the ref doesn't exist. */
function baselineAt(ref, { cwd = ROOT } = {}) {
  execFileSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], {
    cwd,
    stdio: "ignore",
  });
  const show = (file) => {
    try {
      return JSON.parse(
        execFileSync("git", ["show", `${ref}:${file}`], {
          cwd,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        }),
      );
    } catch {
      return null;
    }
  };
  const supp = show(SUPPRESSIONS);
  const pkg = show("package.json");
  return {
    counts: supp ? countsOf(supp) : null,
    maxWarnings: pkg ? maxWarningsOf(pkg) : null,
  };
}

/** What rose in `committed` vs the ref. -> { rises, warnings: {base, now} | null } */
function risesSinceBase(ref, committed, opts) {
  const base = baselineAt(ref, opts);
  const rises = base.counts ? compare(base.counts, committed.counts).added : [];
  const warnings =
    base.maxWarnings !== null && committed.maxWarnings > base.maxWarnings
      ? { base: base.maxWarnings, now: committed.maxWarnings }
      : null;
  return { rises, warnings };
}

function committedBaseline(root = ROOT) {
  const file = path.join(root, SUPPRESSIONS);
  return {
    counts: fs.existsSync(file) ? countsOf(readJson(file)) : {},
    maxWarnings: maxWarningsOf(readJson(path.join(root, "package.json"))),
  };
}

function listRises(rises, against) {
  for (const r of rises) {
    console.error(
      `  ${r.file}  ${r.rule}: ${r.now} (${against} ${r.baseline})`,
    );
  }
}

function listNever(never) {
  console.error(
    `Rules that can never be baselined (${NEVER_BASELINE.join(", ")}):`,
  );
  for (const n of never) {
    console.error(
      `  ${n.file}  ${n.rule}: ${n.now} suppressed (allowed ${n.allowed})`,
    );
  }
  console.error(
    "Fix the code and remove the suppression: these fail whatever the baseline says (scripts/lint.js NEVER_BASELINE).",
  );
}

function eslint(args, opts = {}) {
  return spawnSync(ESLINT, [...TARGETS, ...args], { cwd: ROOT, ...opts });
}

function check() {
  const { maxWarnings } = committedBaseline();
  const r = eslint(
    [
      "--max-warnings",
      String(maxWarnings),
      "--pass-on-unpruned-suppressions",
      "-f",
      FORMATTER,
    ],
    { stdio: "inherit" },
  );
  const never = neverBaselineProblems(committedBaseline().counts);
  if (never.length) {
    console.error("");
    listNever(never);
  }
  return r.status !== 0 || never.length ? 1 : 0;
}

function checkBase(ref) {
  let result;
  try {
    result = risesSinceBase(ref, committedBaseline());
  } catch {
    console.error(
      `Can't read ${ref}: fetch it first (git fetch origin ${ref.replace(/^origin\//, "")}).`,
    );
    return 1;
  }
  const { rises, warnings } = result;
  if (rises.length || warnings) {
    console.error(`The ESLint baseline rose since ${ref}:`);
    listRises(rises, `${ref} has`);
    if (warnings) {
      console.error(
        `  package.json config.eslintMaxWarnings: ${warnings.now} (${ref} has ${warnings.base})`,
      );
    }
    console.error(
      "\nThe baseline only goes down. Fix the problems and run `npm run lint -- --update`.",
    );
    return 1;
  }
  console.log(`ESLint baseline: no count above ${ref}'s.`);
  return 0;
}

function update(allowRaise) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-lint-"));
  try {
    const tmp = path.join(dir, SUPPRESSIONS);
    const committedFile = path.join(ROOT, SUPPRESSIONS);
    if (fs.existsSync(committedFile)) fs.copyFileSync(committedFile, tmp);
    const loc = ["--suppressions-location", tmp];
    // Drop what's fixed, then record everything that's left: a rise shows up
    // as a count above the committed one.
    eslint([...loc, "--prune-suppressions"], { stdio: "ignore" });
    eslint([...loc, "--suppress-all"], { stdio: "ignore" });
    const json = eslint([...loc, "-f", "json"], {
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
    });
    const results = JSON.parse(json.stdout || "[]");
    const warnings = results.reduce((s, r) => s + r.warningCount, 0);
    const current = { counts: countsOf(readJson(tmp)), warnings };
    const baseline = committedBaseline();
    const plan = planUpdate(baseline, current, { allowRaise });

    if (plan.refuse) {
      if (plan.never.length) listNever(plan.never);
      if (!allowRaise && (plan.rises.length || plan.warningsRose)) {
        console.error(
          "These counts would rise, so the baseline wasn't written:",
        );
        listRises(plan.rises, "baseline");
        if (plan.warningsRose) {
          console.error(
            `  warnings: ${warnings} (baseline ${baseline.maxWarnings})`,
          );
        }
      }
      console.error(
        "\nFix them first. The baseline only goes down (a person may pass --allow-raise; bots never do).",
      );
      return 1;
    }

    fs.copyFileSync(tmp, committedFile);
    const pkgFile = path.join(ROOT, "package.json");
    const pkgText = fs.readFileSync(pkgFile, "utf8");
    fs.writeFileSync(
      pkgFile,
      pkgText.replace(/("eslintMaxWarnings":\s*)\d+/, `$1${warnings}`),
    );
    const total = Object.values(current.counts).reduce(
      (s, r) => s + Object.values(r).reduce((a, b) => a + b, 0),
      0,
    );
    console.log(
      `Wrote ${SUPPRESSIONS} (${total} errors) and eslintMaxWarnings ${warnings}` +
        (plan.rises.length || plan.warningsRose
          ? " (raised with --allow-raise)."
          : "."),
    );
    return 0;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function main(argv) {
  const baseIdx = argv.indexOf("--check-base");
  if (baseIdx !== -1) return checkBase(argv[baseIdx + 1] || "origin/master");
  if (argv.includes("--update")) return update(argv.includes("--allow-raise"));
  return check();
}

module.exports = {
  countsOf,
  compare,
  neverBaselineProblems,
  planUpdate,
  maxWarningsOf,
  baselineAt,
  risesSinceBase,
  NEVER_BASELINE,
  GRANDFATHERED,
};

if (require.main === module) {
  process.exit(main(process.argv.slice(2)));
}
