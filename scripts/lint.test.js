// Tests for scripts/lint.js: the ESLint baseline only goes down (DASH-189).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { tempDir } = require("../electron/testUtils/tempDir");
const {
  countsOf,
  compare,
  neverBaselineProblems,
  planUpdate,
  maxWarningsOf,
  risesSinceBase,
  NEVER_BASELINE,
  GRANDFATHERED,
} = require("./lint.js");

const HOOKS = "react-hooks/rules-of-hooks";

test("countsOf reads ESLint's suppressions file", () => {
  assert.deepStrictEqual(
    countsOf({
      "src/B.js": { r: { count: 2 } },
      "src/A.js": { s: { count: 1 } },
    }),
    { "src/A.js": { s: 1 }, "src/B.js": { r: 2 } },
  );
});

test("maxWarningsOf reads config.eslintMaxWarnings, or the old --max-warnings", () => {
  assert.strictEqual(maxWarningsOf({ config: { eslintMaxWarnings: 12 } }), 12);
  assert.strictEqual(
    maxWarningsOf({ scripts: { lint: "eslint src --max-warnings 329 -f x" } }),
    329,
  );
  assert.strictEqual(maxWarningsOf({}), null);
});

test("compare: a rise, new rule or new file is added; fewer is fixed", () => {
  const { added, fixed } = compare(
    { "src/A.js": { r: 2 }, "src/C.js": { r: 1 } },
    { "src/A.js": { r: 3, s: 1 }, "src/B.js": { r: 1 } },
  );
  assert.deepStrictEqual(
    added.map((a) => `${a.file} ${a.rule}`),
    ["src/A.js r", "src/A.js s", "src/B.js r"],
  );
  assert.deepStrictEqual(fixed, [
    { file: "src/C.js", rule: "r", baseline: 1, now: 0 },
  ]);
});

const base = { counts: { "src/A.js": { r: 3 } }, maxWarnings: 10 };

test("update: lower counts and fewer warnings are written", () => {
  const plan = planUpdate(base, {
    counts: { "src/A.js": { r: 1 } },
    warnings: 8,
  });
  assert.strictEqual(plan.refuse, false);
});

test("update: a rise is refused and listed", () => {
  const plan = planUpdate(base, {
    counts: { "src/A.js": { r: 4 }, "src/B.js": { r: 1 } },
    warnings: 10,
  });
  assert.strictEqual(plan.refuse, true);
  assert.strictEqual(plan.rises.length, 2);
});

test("update: more warnings are refused", () => {
  const plan = planUpdate(base, { counts: base.counts, warnings: 11 });
  assert.strictEqual(plan.refuse, true);
  assert.strictEqual(plan.warningsRose, true);
});

test("update: --allow-raise writes a rise", () => {
  const plan = planUpdate(
    base,
    { counts: { "src/A.js": { r: 4 } }, warnings: 11 },
    { allowRaise: true },
  );
  assert.strictEqual(plan.refuse, false);
});

test("update: --allow-raise can't baseline a never-baseline rule", () => {
  const plan = planUpdate(
    base,
    { counts: { "src/A.js": { r: 3, [HOOKS]: 1 } }, warnings: 10 },
    { allowRaise: true, grandfathered: {} },
  );
  assert.strictEqual(plan.refuse, true);
  assert.strictEqual(plan.never.length, 1);
});

test("rules-of-hooks is never baselined, and none are grandfathered", () => {
  assert.ok(NEVER_BASELINE.includes(HOOKS));
  assert.deepStrictEqual(GRANDFATHERED, {});
});

test("never-baseline: a suppression fails even though the baseline lists it", () => {
  const counts = { "src/A.js": { [HOOKS]: 1 } };
  assert.deepStrictEqual(compare(counts, counts).added, []);
  assert.deepStrictEqual(neverBaselineProblems(counts), [
    { file: "src/A.js", rule: HOOKS, allowed: 0, now: 1 },
  ]);
});

test("never-baseline: grandfathered ones pass but can't grow or spread", () => {
  const g = { [HOOKS]: { "src/Old.js": 1 } };
  const hits = (counts) => neverBaselineProblems(counts, undefined, g).length;
  assert.strictEqual(hits({ "src/Old.js": { [HOOKS]: 1 } }), 0);
  assert.strictEqual(hits({ "src/Old.js": { [HOOKS]: 2 } }), 1);
  assert.strictEqual(hits({ "src/New.js": { [HOOKS]: 1 } }), 1);
});

test("the committed baseline has no never-baseline suppressions", () => {
  const counts = countsOf(
    JSON.parse(
      fs.readFileSync(
        path.join(__dirname, "..", "eslint-suppressions.json"),
        "utf8",
      ),
    ),
  );
  assert.deepStrictEqual(neverBaselineProblems(counts), []);
});

test("CI comparison: counts or warnings above the base branch's fail", () => {
  const dir = tempDir("dash-lint-test-");
  const git = (...args) =>
    execFileSync("git", args, { cwd: dir, stdio: "pipe" });
  git("init", "-q", "-b", "master");
  git("config", "user.email", "t@example.com");
  git("config", "user.name", "t");
  git("config", "commit.gpgsign", "false");
  fs.writeFileSync(
    path.join(dir, "eslint-suppressions.json"),
    JSON.stringify({ "src/A.js": { r: { count: 2 } } }),
  );
  // The base still has the old form: the count in the lint script.
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ scripts: { lint: "eslint src --max-warnings 5" } }),
  );
  git("add", ".");
  git("commit", "-q", "-m", "base");

  const opts = { cwd: dir };
  assert.deepStrictEqual(
    risesSinceBase(
      "master",
      { counts: { "src/A.js": { r: 1 } }, maxWarnings: 5 },
      opts,
    ),
    { rises: [], warnings: null },
  );
  assert.deepStrictEqual(
    risesSinceBase(
      "master",
      {
        counts: { "src/A.js": { r: 3 }, "src/B.js": { r: 1 } },
        maxWarnings: 6,
      },
      opts,
    ),
    {
      rises: [
        { file: "src/A.js", rule: "r", baseline: 2, now: 3 },
        { file: "src/B.js", rule: "r", baseline: 0, now: 1 },
      ],
      warnings: { base: 5, now: 6 },
    },
  );
  assert.throws(() => risesSinceBase("no-such-ref", { counts: {} }, opts));
});
