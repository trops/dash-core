/**
 * dryRun.test.js — the Workflow's Dry run rules (DASH-349, bot-teams
 * TEAM-018 AC14): its options cleaned, the bots in hand-on order, skipped
 * checks left out, run-only values on top, and the setup check scoped to
 * the bots it runs.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  cleanDryRun,
  checkStepId,
  chainOrder,
  withoutSkipped,
  withRunValues,
  settingsForRun,
  inputLabel,
  inputItem,
  dryRunPrompt,
  scopeSetup,
} = require("./dryRun");

describe("cleanDryRun", () => {
  it("keeps skip ids, the input and plain run-only values", () => {
    assert.deepEqual(
      cleanDryRun({
        skip: ["coder", "coder", "triage:step_c1", 5, "has space"],
        input: { kind: "ticket", text: "  DASH-12 " },
        values: {
          repoUrl: " https://github.com/a/b ",
          approvePlans: false,
          n: 3,
          "bad name": "x",
          empty: "  ",
          obj: { a: 1 },
        },
        extra: true,
      }),
      {
        skip: ["coder", "triage:step_c1"],
        input: { kind: "ticket", text: "DASH-12" },
        values: {
          repoUrl: "https://github.com/a/b",
          approvePlans: false,
          n: 3,
        },
      },
    );
  });

  it("an unknown kind is text; nothing given is empty", () => {
    assert.deepEqual(cleanDryRun(null), {
      skip: [],
      input: { kind: "text", text: "" },
      values: {},
    });
    assert.equal(
      cleanDryRun({ input: { kind: "pr", text: "x" } }).input.kind,
      "text",
    );
  });
});

describe("chainOrder", () => {
  const a = { id: "a" };
  const b = { id: "b" };
  const c = { id: "c" };
  it("follows each bot's first hand-on, nobody twice", () => {
    const next = { a: [b], b: [c, a], c: [a] };
    assert.deepEqual(
      chainOrder(a, (x) => next[x.id]).map((x) => x.id),
      ["a", "b", "c"],
    );
  });
});

describe("withoutSkipped", () => {
  const bot = {
    id: "coder",
    checks: {
      steps: [
        { id: "step_c1", kind: "check", name: "Lint passes" },
        { kind: "you", name: "You approve opening the PR" },
      ],
    },
  };
  it("leaves out the skipped checks and stops for the job", () => {
    const out = withoutSkipped(bot, [checkStepId("coder", "step_c2")]);
    assert.deepEqual(
      out.checks.steps.map((s) => s.name),
      ["Lint passes"],
    );
    // The stored bot isn't changed.
    assert.equal(bot.checks.steps.length, 2);
  });
  it("is the same bot when nothing of it is skipped", () => {
    assert.equal(withoutSkipped(bot, ["triage:step_c1"]), bot);
    assert.equal(withoutSkipped(bot, []), bot);
  });
});

describe("withRunValues", () => {
  const team = {
    declared: [{ name: "repoUrl" }, { name: "approvePlans" }],
    values: { approvePlans: true, workRoot: "/w" },
  };
  it("puts the run-only values on top, declared ones only", () => {
    assert.deepEqual(
      withRunValues(team, {
        repoUrl: "https://x",
        approvePlans: false,
        other: "no",
      }).values,
      { approvePlans: false, workRoot: "/w", repoUrl: "https://x" },
    );
    assert.deepEqual(team.values, { approvePlans: true, workRoot: "/w" });
  });
  it("no values: the same settings", () => {
    assert.equal(withRunValues(team, {}), team);
    assert.equal(withRunValues(team, null), team);
  });
});

describe("settingsForRun", () => {
  it("its team's, its own on top, then the run-only values", () => {
    const team = { declared: [{ name: "repoUrl" }], values: {} };
    const bot = { id: "b", settings: [], settingValues: {} };
    assert.deepEqual(
      settingsForRun(team, bot, { repoUrl: "https://x" }).values.repoUrl,
      "https://x",
    );
    assert.equal(
      (settingsForRun(team, bot, null).values || {}).repoUrl,
      undefined,
    );
  });
});

describe("the input", () => {
  it("names the job, the ticket item and the prompt", () => {
    assert.equal(inputLabel({ text: "DASH-12" }), "DASH-12");
    assert.equal(inputLabel({ text: "x".repeat(80) }).length, 60);
    assert.deepEqual(inputItem({ kind: "ticket", text: "DASH-12" }), {
      id: "DASH-12",
    });
    assert.equal(inputItem({ kind: "link", text: "https://x" }), null);
    assert.match(
      dryRunPrompt({ kind: "ticket", text: "DASH-12" }),
      /^Dry run: work on the ticket DASH-12/,
    );
    assert.match(
      dryRunPrompt({ kind: "link", text: "https://x" }),
      /this link: https:\/\/x/,
    );
    assert.match(
      dryRunPrompt({ kind: "text", text: "Do it" }),
      /skipped and logged/,
    );
  });
});

describe("scopeSetup", () => {
  const setup = {
    ok: false,
    problems: [
      { botId: "reviewer", bot: "Reviewer", text: "GitHub isn't working" },
      { kind: "setting", setting: "repoUrl", text: "Repository URL is empty" },
      { bots: ["Reviewer"], text: "A table is empty" },
    ],
  };
  it("leaves out the skipped bots' problems and empty values given here", () => {
    const out = scopeSetup(setup, {
      skipped: [{ id: "reviewer", name: "Reviewer" }],
      values: { repoUrl: "https://x" },
    });
    assert.deepEqual(out.problems, []);
    assert.equal(out.ok, true);
  });
  it("the rest still fail", () => {
    const out = scopeSetup(setup, { skipped: [], values: { repoUrl: "" } });
    assert.equal(out.problems.length, 3);
    assert.equal(out.ok, false);
  });
});
