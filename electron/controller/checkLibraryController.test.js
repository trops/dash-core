/**
 * checkLibraryController.test.js — Settings › Workflow checks' main side
 * (DASH-350), on a fake bot controller. No model calls: the Dash Lead's
 * run is a stub.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  createCheckLibraryController,
  registerCheckLibraryHandlers,
  parseDraft,
  draftPrompt,
} = require("./checkLibraryController");

function fakeBots(list) {
  const byId = new Map(list.map((b) => [b.id, b]));
  const saved = [];
  const events = [];
  return {
    saved,
    events,
    _store: {
      list: () => [...byId.values()],
      get: (id) => byId.get(id) || null,
    },
    save(def) {
      saved.push(def);
      byId.set(def.id, { ...byId.get(def.id), ...def });
      return byId.get(def.id);
    },
    _broadcast: (ch) => events.push(ch),
    listCheckPackages: () => ({ packages: [], builtIns: [] }),
    removeCheckPackage: () => ({ ok: true }),
  };
}

describe("checkLibraryController", () => {
  let dir;
  let file;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "check-lib-ctl-"));
    file = path.join(dir, "check-library.json");
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const cmdStep = {
    id: "step_c1",
    kind: "check",
    name: "Lint passes",
    check: { kind: "command", command: "npm run lint" },
  };

  it("adopts a bot's own checks the first time it lists, once", () => {
    const bots = fakeBots([
      { id: "coder", name: "Coder", checks: { steps: [cmdStep] } },
    ]);
    const lib = createCheckLibraryController(bots, { file });
    const list = lib.list();
    const lint = list.find((e) => e.name === "Lint passes");
    assert.equal(lint.source, "yours");
    assert.equal(lint.used.length, 1);
    assert.equal(lint.used[0].botName, "Coder");
    assert.equal(bots.saved.length, 1);
    lib.list();
    assert.equal(bots.saved.length, 1, "adopted only once");
  });

  it("a check saved without a workflow stays in the library", () => {
    const bots = fakeBots([]);
    const lib = createCheckLibraryController(bots, { file });
    const r = lib.save({
      name: "Tests pass",
      kind: "command",
      check: { kind: "command", command: "npm test" },
    });
    assert.equal(r.check.name, "Tests pass");
    assert.deepEqual(r.check.used, []);
    assert.ok(lib.list().some((e) => e.id === r.check.id));
    assert.ok(bots.events.includes("check-library-changed"));
  });

  it("refuses a check the engine can't run", () => {
    const lib = createCheckLibraryController(fakeBots([]), { file });
    assert.ok(
      lib.save({ name: "x", kind: "rules", check: { kind: "nope" } }).error,
    );
  });

  it("puts a check on a step, then a change reaches that step", () => {
    const bots = fakeBots([{ id: "planner", name: "Planner", checks: null }]);
    const lib = createCheckLibraryController(bots, { file });
    const { check } = lib.save({
      name: "Plan has files",
      kind: "rules",
      check: {
        kind: "rules",
        rules: [{ type: "required", field: "{key}", on: true }],
      },
      inputs: [{ key: "key", label: "Key", default: "handoff.files" }],
    });
    const put = lib.putOnStep({
      botId: "planner",
      index: 0,
      insert: true,
      libraryId: check.id,
      values: { key: "handoff.plan" },
    });
    assert.equal(put.ok, true);
    const planner = bots._store.get("planner");
    assert.equal(planner.checks.steps[0].libraryId, check.id);
    assert.equal(planner.checks.steps[0].check.rules[0].field, "handoff.plan");
    lib.save({ ...check, name: "Plan lists files" });
    assert.equal(
      bots._store.get("planner").checks.steps[0].name,
      "Plan lists files",
    );
    assert.equal(lib.get(check.id).used.length, 1);
  });

  it("says which required field is empty, and answers a refused save", () => {
    const bots = fakeBots([{ id: "triage", name: "Triage", checks: null }]);
    const lib = createCheckLibraryController(bots, { file });
    const files = lib
      .list()
      .find((e) => e.name === "These files didn't change");
    assert.ok(files.inputs.some((i) => i.required));
    const at = { botId: "triage", insert: true, libraryId: files.id };
    assert.match(lib.putOnStep(at).error, /^Fill in Globs/);
    const values = { globs: "package.json" };
    bots.save = () => {
      throw new Error("Triage wasn't saved");
    };
    assert.match(lib.putOnStep({ ...at, values }).error, /wasn't saved/);
  });

  it("a bot's own command is kept whole, survives edits, and stays off", () => {
    const bots = fakeBots([
      {
        id: "coder",
        name: "Coder",
        checks: { steps: [{ ...cmdStep, held: true }] },
      },
      { id: "other", name: "Other", checks: { steps: [cmdStep] } },
    ]);
    const lib = createCheckLibraryController(bots, { file });
    const check = lib.list().find((c) => c.name === "Lint passes");
    const command = `npm run lint -- ${"src/a.js ".repeat(80)}x`;
    const at = { botId: "coder", libraryId: check.id };
    assert.equal(lib.putOnStep({ ...at, values: { command } }).ok, true);
    const step = () => bots._store.get("coder").checks.steps[0];
    assert.equal(step().check.command, command);
    assert.equal(step().held, true);
    lib.save({ ...check, check: { ...check.check, command: "npm run l2" } });
    assert.equal(step().check.command, command);
    assert.equal(
      bots._store.get("other").checks.steps[0].check.command,
      "npm run l2",
    );
  });
  it("a bot can't judge its own work", () => {
    const bots = fakeBots([{ id: "rev", name: "Reviewer", checks: null }]);
    const lib = createCheckLibraryController(bots, { file });
    const { check } = lib.save({
      name: "Review approved",
      kind: "bot",
      check: { botId: "rev", judge: "Is it right?" },
    });
    assert.match(
      lib.putOnStep({ botId: "rev", libraryId: check.id, insert: true }).error,
      /own work/,
    );
  });

  it("delete names the steps and takes the check off them", () => {
    const bots = fakeBots([
      { id: "coder", name: "Coder", checks: { steps: [cmdStep] } },
    ]);
    const lib = createCheckLibraryController(bots, { file });
    const lint = lib.list().find((e) => e.name === "Lint passes");
    const r = lib.remove(lint.id);
    assert.equal(r.removed, true);
    assert.equal(r.steps[0].botName, "Coder");
    assert.equal(bots._store.get("coder").checks, null);
    assert.ok(!lib.list().some((e) => e.id === lint.id));
  });

  it("built-ins and ships-with-Dash packages can't be deleted or uninstalled", () => {
    const lib = createCheckLibraryController(fakeBots([]), { file });
    assert.ok(lib.remove("builtin:pr-ci").error);
    assert.match(lib.uninstallPackage("plan-has-sections").error, /Ships/);
  });

  it("Describe it: the Dash Lead writes it once (stubbed run)", async () => {
    const bots = fakeBots([
      { id: "dl", name: "Dash Lead", role: "dashlead", system: "dash-team" },
    ]);
    let prompt = null;
    bots._run = async (_id, o) => {
      prompt = o.prompt;
      return {
        status: "completed",
        output:
          '<check>{"name":"Tests pass","what":"npm test passes","kind":"command","check":{"kind":"command","command":"npm test"},"inputs":[],"fails":"3 tests failed","says":"A command."}</check>',
      };
    };
    const lib = createCheckLibraryController(bots, { file });
    const r = await lib.draft({ ask: "the tests pass" });
    assert.equal(r.draft.kind, "command");
    assert.equal(r.draft.fails, "3 tests failed");
    assert.match(prompt, /the tests pass/);
    assert.match((await lib.draft({ ask: " " })).error, /Say what/);
  });

  it("registers its IPC channels", () => {
    const seen = [];
    registerCheckLibraryHandlers((ch) => seen.push(ch), fakeBots([]));
    assert.deepEqual(seen.sort(), [
      "check-library-draft",
      "check-library-list",
      "check-library-put-on-step",
      "check-library-remove",
      "check-library-save",
      "check-library-uninstall-package",
    ]);
  });
});

describe("parseDraft", () => {
  it("never makes a kind the engine doesn't have", () => {
    assert.match(
      parseDraft('<check>{"name":"x","kind":"magic","check":{}}</check>').error,
      /isn't a kind/,
    );
    assert.match(parseDraft("no check").error, /no check/);
  });
  it("a bot's verdict, when asked for", () => {
    const r = parseDraft(
      '<check>{"name":"Polite","kind":"bot","check":{"judge":"Is it polite?"}}</check>',
    );
    assert.equal(r.draft.kind, "bot");
  });
  it("the prompt carries the changes asked for", () => {
    assert.match(draftPrompt("x", { changes: ["skip docs"] }), /skip docs/);
  });
});

describe("installing a team's checks (botSkillMethods, AC14)", () => {
  const methods = require("./botSkillMethods");
  it("puts them in the library, came with the workflow, and relinks the steps", () => {
    const saved = [];
    const store = {
      save: (c) => ({ check: { ...c, id: "chk_new1" } }),
      markPackageCame: () => {},
    };
    const ctl = {
      _checkLibraryController: { list: () => [] },
      _checkLibrary: store,
      getCheckPackage: () => ({}),
      installCheckPackage: async () => ({}),
      save: (d) => {
        saved.push(d);
        return d;
      },
    };
    const created = {
      writer: {
        id: "w1",
        checks: {
          steps: [{ id: "s1", kind: "check", libraryId: "chk_old1" }],
        },
      },
    };
    methods._installLibraryChecks.call(
      ctl,
      {
        name: "Release notes",
        checks: [
          {
            ref: "chk_old1",
            name: "Notes mention every PR",
            kind: "command",
            check: { kind: "command", command: "npm run notes" },
            inputs: [],
          },
        ],
        checkPackages: [],
      },
      created,
    );
    assert.equal(saved[0].checks.steps[0].libraryId, "chk_new1");
    assert.equal(created.writer.checks.steps[0].libraryId, "chk_new1");
  });
  it("does nothing without the library or checks", () => {
    assert.equal(
      methods._installLibraryChecks.call({}, { checks: [] }, {}),
      undefined,
    );
  });
});
