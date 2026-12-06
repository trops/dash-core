/**
 * failurePatterns.test.js — suggested skills (DASH-273): spotting a bot
 * that keeps failing the same check and fixing it, the suggestion store,
 * and whether a skill added for it helped.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  episodesOf,
  findPatterns,
  fixOf,
  outcomeSince,
  reasonKey,
} = require("./failurePatterns");
const { suggestionsFor, actOn } = require("./skillSuggestions");

const fixPrompt = (check, reason, answer = "long answer") =>
  `Your work goes through your checks before it's handed on. It came back: try 2 of 3.\n\nWhat you were asked:\nX\n\nYour last answer:\n${answer}\n\n"${check}" failed: ${reason}\nDetails: []\nFix that, then answer again in full.`;

let clock = Date.parse("2026-12-01T00:00:00Z");
const at = () => new Date((clock += 60000)).toISOString();
const run = (over) => ({
  status: "completed",
  trigger: "ask",
  startedAt: at(),
  endedAt: at(),
  usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 1000 },
  ...over,
});

/** One piece of work: first try, then fix runs; passed unless said. */
function episode(goal, fixes = [], { passed = true } = {}) {
  const runs = [
    run({
      prompt: "Explain DNS.",
      checks: {
        goalId: goal,
        state: fixes.length ? "replaced" : passed ? "passed" : "failed",
      },
    }),
  ];
  fixes.forEach((f, i) => {
    const last = i === fixes.length - 1;
    runs.push(
      run({
        trigger: "flow",
        prompt: fixPrompt(f.check, f.reason),
        checks: {
          goalId: goal,
          state: last ? (passed ? "passed" : "failed") : "replaced",
        },
      }),
    );
  });
  return runs;
}

const SHORT = (n) => ({
  check: "Short answer",
  reason: `0 of 1 passed. ${n} words: needs 0–60.`,
});

describe("fixOf and reasonKey", () => {
  it("reads the check and its reason from the end of a fix run's prompt", () => {
    assert.deepEqual(
      fixOf({ prompt: fixPrompt("Short answer", "544 words") }),
      {
        check: "Short answer",
        reason: "544 words",
      },
    );
  });
  it("only the last match counts, not one quoted in the answer above", () => {
    const p = fixPrompt("Real", "why", 'it said "Fake" failed: nope');
    assert.equal(fixOf({ prompt: p }).check, "Real");
  });
  it("a user send-back, and a run that isn't a fix", () => {
    const p =
      "x\n\nThe user sent it back: too formal\nFix that, then answer again in full.";
    assert.deepEqual(fixOf({ prompt: p }), {
      check: "You sent it back",
      reason: "too formal",
    });
    assert.equal(fixOf({ prompt: "Explain DNS." }), null);
  });
  it("reasons alike match whatever the numbers", () => {
    assert.equal(reasonKey(SHORT(544).reason), reasonKey(SHORT(836).reason));
  });
});

describe("findPatterns", () => {
  const bot = { id: "b1", name: "Brief Bot" };
  it("3 of the last 10 jobs failed the same check, then passed: a pattern with its cost", () => {
    const runs = [
      ...episode("g1", [SHORT(544)]),
      ...episode("g2"),
      ...episode("g3", [SHORT(836)]),
      ...episode("g4", [SHORT(790)]),
    ];
    const [p] = findPatterns([bot], () => runs);
    assert.equal(p.check, "Short answer");
    assert.equal(p.hit, 3);
    assert.equal(p.episodes, 4);
    assert.equal(p.extraRuns, 3);
    assert.equal(p.extraTokens, 3 * 1150);
    assert.equal(p.reasons.length, 3);
  });
  it("twice isn't a pattern; nor are jobs that never passed", () => {
    const twice = [...episode("g1", [SHORT(1)]), ...episode("g2", [SHORT(2)])];
    assert.deepEqual(
      findPatterns([bot], () => twice),
      [],
    );
    const failing = [
      ...episode("g1", [SHORT(1)], { passed: false }),
      ...episode("g2", [SHORT(2)], { passed: false }),
      ...episode("g3", [SHORT(3)], { passed: false }),
    ];
    assert.deepEqual(
      findPatterns([bot], () => failing),
      [],
    );
  });
  it("leaves out test runs, leads and Dash team bots", () => {
    const runs = [
      ...episode("g1", [SHORT(1)]),
      ...episode("g2", [SHORT(2)]),
      ...episode("g3", [SHORT(3)]),
    ].map((r) => ({ ...r, trigger: "test" }));
    assert.deepEqual(
      findPatterns([bot], () => runs),
      [],
    );
    const real = [
      ...episode("a", [SHORT(1)]),
      ...episode("b", [SHORT(2)]),
      ...episode("c", [SHORT(3)]),
    ];
    assert.deepEqual(
      findPatterns([{ ...bot, role: "lead" }], () => real),
      [],
    );
    assert.deepEqual(
      findPatterns([{ ...bot, system: "dash-team" }], () => real),
      [],
    );
  });
  it("only the last 10 jobs count", () => {
    const runs = [
      ...episode("o1", [SHORT(1)]),
      ...episode("o2", [SHORT(2)]),
      ...episode("o3", [SHORT(3)]),
      ...Array.from({ length: 10 }, (_, i) => episode(`n${i}`)).flat(),
    ];
    assert.deepEqual(
      findPatterns([bot], () => runs),
      [],
    );
  });
});

describe("outcomeSince", () => {
  it("compares first-try fails and tokens per job before and after", () => {
    const before = [
      ...episode("g1", [SHORT(1)]),
      ...episode("g2", [SHORT(2)]),
      ...episode("g3", [SHORT(3)]),
    ];
    const since = at();
    const after = [...episode("g4"), ...episode("g5")];
    const o = outcomeSince([...before, ...after], "Short answer", since);
    assert.deepEqual(o.before, {
      episodes: 3,
      firstTryFails: 3,
      tokensPerEpisode: 2300,
    });
    assert.deepEqual(o.after, {
      episodes: 2,
      firstTryFails: 0,
      tokensPerEpisode: 1150,
    });
    assert.equal(episodesOf(after).length, 2);
  });
});

describe("skillSuggestions", () => {
  let dir;
  const bots = [{ id: "b1", name: "Brief Bot", skills: [] }];
  const runs = [
    ...episode("g1", [SHORT(1)]),
    ...episode("g2", [SHORT(2)]),
    ...episode("g3", [SHORT(3)]),
  ];
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "sugg-"));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("an open suggestion; dismissed, it's gone for 30 days", () => {
    const s = suggestionsFor({ dir, bots, runsOf: () => runs });
    assert.equal(s.open.length, 1);
    assert.deepEqual(
      actOn({ dir, key: s.open[0].key, action: "dismiss", bots }),
      { dismissed: true },
    );
    assert.equal(
      suggestionsFor({ dir, bots, runsOf: () => runs }).open.length,
      0,
    );
    const later = Date.now() + 31 * 86400000;
    assert.equal(
      suggestionsFor({ dir, bots, runsOf: () => runs, now: later }).open.length,
      1,
    );
  });

  it("started, then the bot gets a skill: it's added, with its outcome", () => {
    const s = suggestionsFor({ dir, bots, runsOf: () => runs });
    actOn({
      dir,
      key: s.open[0].key,
      action: "start",
      bots,
      now: Date.parse(at()),
    });
    assert.equal(
      suggestionsFor({ dir, bots, runsOf: () => runs }).open[0].started,
      true,
    );
    const withSkill = [{ ...bots[0], skills: ["brief-answers"] }];
    const after = [...runs, ...episode("g4"), ...episode("g5")];
    const r = suggestionsFor({ dir, bots: withSkill, runsOf: () => after });
    assert.equal(r.open.length, 0);
    assert.equal(r.added.length, 1);
    assert.deepEqual(r.added[0].skills, ["brief-answers"]);
    assert.equal(r.added[0].outcome.after.firstTryFails, 0);
    assert.equal(r.added[0].outcome.after.episodes, 2);
  });
});
