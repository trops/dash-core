/**
 * checkLibrary.test.js — the workflow checks library (DASH-350).
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  cleanYourCheck,
  stepFor,
  listLibrary,
  packageEntries,
  usageOf,
  adoptBotChecks,
  rewriteSteps,
  createCheckLibraryStore,
  runsOf,
  costOf,
} = require("./checkLibrary");

const mine = (o = {}) => ({
  id: "chk_a1",
  name: "Ticket has a size",
  what: "The ticket has a size.",
  kind: "rules",
  check: {
    kind: "rules",
    rules: [{ type: "equals", field: "handoff.size", value: "{size}" }],
  },
  inputs: [{ key: "size", label: "Size", default: "S" }],
  source: "yours",
  ...o,
});

describe("cleanYourCheck", () => {
  it("keeps a check of an engine kind", () => {
    const r = cleanYourCheck(mine());
    assert.equal(r.check.name, "Ticket has a size");
    assert.equal(r.check.check.kind, "rules");
    assert.deepEqual(r.check.inputs, [
      { key: "size", label: "Size", default: "S" },
    ]);
  });
  it("refuses a kind the engine doesn't have, and a nameless check", () => {
    assert.match(cleanYourCheck(mine({ kind: "magic" })).error, /isn't a kind/);
    assert.match(cleanYourCheck(mine({ name: " " })).error, /needs a name/);
  });
  it("a bot's verdict needs what it judges", () => {
    assert.match(
      cleanYourCheck(mine({ kind: "bot", check: { botId: "b1" } })).error,
      /judges/,
    );
    const ok = cleanYourCheck(
      mine({ kind: "bot", check: { botId: "b1", judge: "Polite?" } }),
    );
    assert.deepEqual(ok.check.check, { botId: "b1", judge: "Polite?" });
  });
  it("keeps where it came from", () => {
    const r = cleanYourCheck(
      mine({ came: { workflow: "Release notes", from: "registry" } }),
    );
    assert.equal(r.check.came.workflow, "Release notes");
  });
});

describe("stepFor", () => {
  it("fills the check's own inputs with the step's values, defaults else", () => {
    const s = stepFor(mine(), { size: "M" });
    assert.equal(s.kind, "check");
    assert.equal(s.libraryId, "chk_a1");
    assert.equal(s.check.rules[0].value, "M");
    assert.deepEqual(s.values, { size: "M" });
    assert.equal(stepFor(mine(), {}).check.rules[0].value, "S");
  });
  it("leaves other {placeholders} for the team's settings", () => {
    const e = mine({
      check: { kind: "command", command: "npm test -- {item.id} {size}" },
      kind: "command",
    });
    assert.equal(stepFor(e, {}).check.command, "npm test -- {item.id} S");
  });
  it("a step's own command runs instead of the check's (AC11)", () => {
    const e = mine({
      check: { kind: "command", command: "npm run lint" },
      kind: "command",
    });
    const own = stepFor(e, { command: "npm run lint -- {size}", size: "M" });
    assert.equal(own.check.command, "npm run lint -- M");
    assert.equal(stepFor(e, { command: " " }).check.command, "npm run lint");
    assert.equal(e.check.command, "npm run lint");
  });
  it("a bot's verdict is a reviewer step, the step's bot first", () => {
    const e = mine({
      kind: "bot",
      check: { botId: "rev", judge: "Is it polite?" },
      inputs: [],
    });
    assert.deepEqual(
      [stepFor(e, {}).kind, stepFor(e, {}).botId, stepFor(e, {}).note],
      ["reviewer", "rev", "Is it polite?"],
    );
    assert.equal(stepFor(e, { bot: "other" }).botId, "other");
    assert.equal(stepFor({ ...e, check: { judge: "x" } }, {}), null);
  });
  it("a built-in runs as its kind", () => {
    const [handoff] = packageEntries({}).filter(
      (e) => e.id === "builtin:handoff-has",
    );
    assert.deepEqual(stepFor(handoff, { keys: "plan, files" }).check, {
      kind: "handoff-has",
      keys: ["plan", "files"],
    });
    const [ci] = packageEntries({}).filter((e) => e.id === "builtin:pr-ci");
    assert.equal(stepFor(ci, { wait: "5" }).check.timeoutSec, 300);
  });
  it("a dash-check helper runs as a helper check with only the values set", () => {
    const [h] = packageEntries({
      helpers: [
        {
          id: "git.sourceHasTests",
          label: "Changed source has tests",
          params: { sources: { label: "Source files", default: ["src/**"] } },
        },
      ],
    });
    assert.equal(h.id, "pkg:@trops/dash-check/git.sourceHasTests");
    assert.deepEqual(stepFor(h, {}).check, {
      kind: "helper",
      use: "git.sourceHasTests",
    });
    assert.deepEqual(stepFor(h, { sources: "lib/**" }).check.with, {
      sources: "lib/**",
    });
  });
  it("a package's check runs as a package check", () => {
    const [p] = packageEntries({
      packages: [
        {
          name: "plan-has-sections",
          id: "plan-has-sections",
          source: "dash",
          inputs: [{ name: "key", label: "Key", default: "plan" }],
        },
      ],
    });
    assert.equal(p.pkg.where, "Ships with Dash");
    assert.deepEqual(stepFor(p, {}).check, {
      kind: "package",
      package: "plan-has-sections",
      inputs: { key: "plan" },
    });
  });
});

describe("listLibrary", () => {
  it("lists yours, then packages, then the four built-ins, with where used", () => {
    const bots = [
      {
        id: "b1",
        name: "Triage",
        workspaceId: 7,
        checks: {
          steps: [
            { id: "step_c1", kind: "check", name: "x", libraryId: "chk_a1" },
          ],
        },
      },
    ];
    const list = listLibrary({ yours: [mine()], bots });
    assert.equal(list[0].id, "chk_a1");
    assert.deepEqual(list[0].used, [
      {
        botId: "b1",
        botName: "Triage",
        stepId: "step_c1",
        stepName: "x",
        index: 0,
        workspaceId: 7,
      },
    ]);
    assert.deepEqual(
      list.filter((e) => e.source === "builtin").map((e) => e.builtin),
      ["handoff-has", "git-on-branch", "git-committed", "pr-ci"],
    );
  });
  it("says what a check runs and what a run costs", () => {
    assert.deepEqual(runsOf(mine()), ['Matches: handoff.size equals "{size}"']);
    assert.equal(costOf(mine()), "Free · instant rule");
    assert.equal(costOf(mine({ kind: "bot" })), "AI · ~$0.05 a run");
  });
  it("marks a package that came with a workflow", () => {
    const [p] = packageEntries({
      packages: [{ name: "rel", id: "@registry/rel", source: "registry" }],
      came: { "@registry/rel": { workflow: "Release notes" } },
    });
    assert.equal(p.came.workflow, "Release notes");
    assert.equal(p.pkg.where, "From the registry");
  });
  it("usageOf ignores steps that aren't from the library", () => {
    assert.deepEqual(
      usageOf([{ id: "b", checks: { steps: [{ kind: "check" }] } }]),
      {},
    );
  });
});

describe("adoptBotChecks (first load)", () => {
  const bot = (id, steps) => ({ id, name: id, checks: { steps } });
  it("makes one check of yours per distinct check (name and what it runs) and points each step at it", () => {
    const cmd = { kind: "command", command: "npm run lint" };
    const r = adoptBotChecks({
      bots: [
        bot("a", [{ id: "step_c1", kind: "check", name: "Lint", check: cmd }]),
        bot("b", [
          { id: "step_c1", kind: "check", name: "Lint", check: cmd },
          // Same check, another name: the user's own, kept apart.
          { id: "step_c3", kind: "check", name: "Lint again", check: cmd },
          { id: "step_c2", kind: "you", name: "You approve" },
        ]),
      ],
    });
    assert.equal(r.yours.length, 2);
    assert.equal(r.yours[0].name, "Lint");
    assert.equal(r.yours[1].name, "Lint again");
    assert.equal(r.yours[0].kind, "command");
    assert.equal(r.saves.length, 2);
    const id = r.yours[0].id;
    assert.equal(r.saves[0].checks.steps[0].libraryId, id);
    assert.equal(r.saves[1].checks.steps[0].libraryId, id);
    assert.equal(r.saves[1].checks.steps[2].libraryId, undefined);
  });
  it("points a helper, package or built-in step at its entry, with its values", () => {
    const r = adoptBotChecks({
      helperIds: ["git.changesMatchPlan"],
      bots: [
        bot("a", [
          {
            id: "s1",
            kind: "check",
            check: { kind: "helper", use: "git.changesMatchPlan" },
          },
          {
            id: "s2",
            kind: "check",
            check: { kind: "handoff-has", keys: ["plan", "files"] },
          },
          {
            id: "s3",
            kind: "check",
            check: {
              kind: "package",
              package: "plan-has-sections",
              inputs: { key: "plan" },
            },
          },
        ]),
      ],
    });
    assert.equal(r.yours.length, 0);
    const steps = r.saves[0].checks.steps;
    assert.equal(
      steps[0].libraryId,
      "pkg:@trops/dash-check/git.changesMatchPlan",
    );
    assert.equal(steps[1].libraryId, "builtin:handoff-has");
    assert.deepEqual(steps[1].values, { keys: "plan, files" });
    assert.equal(steps[2].libraryId, "pkg:plan-has-sections");
  });
  it("a reviewer becomes a bot's verdict check", () => {
    const r = adoptBotChecks({
      bots: [
        bot("a", [
          {
            id: "s1",
            kind: "reviewer",
            name: "Review approved",
            botId: "rev",
          },
        ]),
      ],
    });
    assert.equal(r.yours[0].kind, "bot");
    assert.equal(r.yours[0].check.botId, "rev");
  });
});

describe("rewriteSteps", () => {
  const bots = [
    {
      id: "b1",
      checks: {
        onFail: "retry",
        steps: [
          {
            id: "step_c1",
            kind: "check",
            name: "Old",
            libraryId: "chk_a1",
            values: { size: "L" },
            onFail: "stop",
            check: { kind: "rules", rules: [] },
          },
          { id: "step_c2", kind: "you", name: "You approve" },
        ],
      },
    },
  ];
  it("writes a saved change into every step, keeping its values and onFail", () => {
    const [s] = rewriteSteps(bots, mine({ name: "New name" }));
    const step = s.checks.steps[0];
    assert.equal(step.name, "New name");
    assert.equal(step.onFail, "stop");
    assert.equal(step.check.rules[0].value, "L");
  });
  it("takes the steps off when the check is deleted", () => {
    const [s] = rewriteSteps(bots, mine(), { remove: true });
    assert.deepEqual(
      s.checks.steps.map((x) => x.id),
      ["step_c2"],
    );
  });
});

describe("createCheckLibraryStore", () => {
  let dir;
  let store;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "check-lib-"));
    store = createCheckLibraryStore({ file: path.join(dir, "lib.json") });
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("saves a new check with an id, changes it in place, removes it", () => {
    const { check } = store.save(mine({ id: undefined }));
    assert.match(check.id, /^chk_/);
    assert.equal(store.yours().length, 1);
    store.save({ ...check, name: "Renamed" });
    assert.equal(store.yours()[0].name, "Renamed");
    assert.equal(store.yours().length, 1);
    assert.deepEqual(store.remove(check.id), { ok: true });
    assert.equal(store.yours().length, 0);
    assert.match(store.remove(check.id).error, /isn't one of yours/);
  });
  it("a check with the same name as one of yours is kept beside it", () => {
    store.save(mine({ id: undefined }));
    store.save(mine({ id: undefined }));
    assert.equal(store.yours().length, 2);
  });
  it("remembers which packages came with a workflow", () => {
    store.markPackageCame("@r/x", { workflow: "W" });
    assert.deepEqual(store.read().came, { "@r/x": { workflow: "W" } });
    store.forgetPackage("@r/x");
    assert.deepEqual(store.read().came, {});
  });
});

describe("a package's check is named in words", () => {
  const { wordsOf } = require("./checkLibrary");
  it("from its package name", () => {
    assert.equal(wordsOf("plan-has-sections"), "Plan has sections");
    assert.equal(wordsOf("changelog-has-an-entry"), "Changelog has an entry");
  });
});

describe("cleanYourCheck keeps a remix", () => {
  const { cleanYourCheck: clean } = require("./checkLibrary");
  it("keeps a duplicated package check's remixedFrom", () => {
    const r = clean({
      name: "Validate (copy)",
      kind: "helper",
      check: { kind: "helper", use: "validate-clean" },
      remixedFrom: {
        name: "Validate doesn't rewrite files",
        package: "@trops/dash-check",
        version: "1.2.0",
        by: "Ann",
        check: "pkg:@trops/dash-check/validate-clean",
        extra: "dropped",
      },
    });
    const assert = require("node:assert");
    assert.deepEqual(r.check.remixedFrom, {
      kind: "check",
      name: "Validate doesn't rewrite files",
      check: "pkg:@trops/dash-check/validate-clean",
      package: "@trops/dash-check",
      version: "1.2.0",
      by: "Ann",
    });
  });
});

describe("usesOf (CHK-007 AC14)", () => {
  const { listLibrary: all, usesOf } = require("./checkLibrary");
  const helpers = require("@trops/dash-check").listHelpers();
  const by = (id) =>
    all({ helpers }).find((e) => e.id === `pkg:@trops/dash-check/${id}`);

  it("says what each package check uses, from what it reads", () => {
    assert.deepEqual(by("tracker.sinceFiled").uses, {
      by: "provider",
      name: "Jira",
    });
    assert.equal(by("git.validateLeavesTreeClean").uses.by, "command");
    assert.equal(by("git.changesMatchPlan").uses.by, "git");
    assert.equal(by("files.contain").uses.by, "files");
    assert.equal(by("node.testsPass").uses.by, "command");
    assert.equal(by("node.testScriptIsReal").uses.by, "files");
    assert.equal(by("handoff.has").uses.by, "handoff");
    assert.equal(by("github.ciPassed").uses.by, "github");
    for (const e of all({ helpers })) assert.ok(e.uses.by, e.id);
  });
  it("a copy says the same as its original", () => {
    const copy = mine({
      kind: "helper",
      check: { kind: "helper", use: "tracker.sinceFiled" },
      inputs: [{ key: "provider", label: "Connection", default: "jira" }],
    });
    assert.deepEqual(usesOf(copy, { helpers }), {
      by: "provider",
      name: "Jira",
    });
  });
  it("yours: a tool call's provider by name, a bot is AI", () => {
    assert.deepEqual(
      usesOf(
        mine({ kind: "tool", check: { kind: "tool", server: "Atlassian" } }),
      ),
      { by: "provider", name: "Atlassian" },
    );
    assert.equal(usesOf(mine({ kind: "bot" })).by, "ai");
    assert.equal(usesOf(mine()).by, "rules");
  });
  it("one that asks a provider isn't called instant", () => {
    assert.equal(
      by("tracker.sinceFiled").cost,
      "No AI cost · asks your connection",
    );
    assert.equal(by("git.changesMatchPlan").cost, "Free · instant");
  });
});
