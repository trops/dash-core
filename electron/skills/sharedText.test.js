/**
 * sharedText.test.js — the duplicate finder and Save as skill (DASH-272).
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { findShared } = require("./sharedText");
const { SkillLibrary } = require("./skillLibrary");
const { createSkillController } = require("../controller/skillController");

const HANDOFF =
  "HAND-OFFS\n- One hand-off per item. Never bundle several asks into one note.\n- urgency: urgent only for safety or damage; low for nice-to-haves.";
const HANDOFF2 =
  "- Need something from another area: create one hand-off addressed to that module, after checking that no open hand-off already asks for it.";
const LONG =
  "Before you change anything, read the ticket in full, including every comment and its acceptance criteria, then read the files the ticket names and the tests next to them, and only then decide what to change and how you will prove it works.";

const bot = (id, name, instructions, extra = {}) => ({
  id,
  name,
  workspaceId: "ws",
  instructions,
  ...extra,
});

describe("findShared", () => {
  it("finds a section several bots share exactly, as one group across paragraphs", () => {
    const groups = findShared([
      bot(
        "a",
        "Home Bot",
        `You look after the house.\n\n${HANDOFF}\n\n${HANDOFF2}\n\nRESULT FORMAT: short.`,
      ),
      bot("b", "Social Bot", `You track friends.\n\n${HANDOFF}\n\n${HANDOFF2}`),
      bot("c", "Shopping Bot", `Lists.\n\n${HANDOFF}\n\n${HANDOFF2}`),
    ]);
    assert.equal(groups.length, 1);
    assert.deepEqual(
      groups[0].bots.map((b) => b.name),
      ["Home Bot", "Social Bot", "Shopping Bot"],
    );
    assert.equal(groups[0].text, `${HANDOFF}\n\n${HANDOFF2}`);
    assert.equal(groups[0].near, false);
  });

  it("matches a copy edited a little, and keeps each bot's own words", () => {
    const edited = LONG.replace("every comment", "all the comments");
    const groups = findShared([
      bot("a", "Coder", `Intro.\n\n${LONG}`),
      bot("b", "PR Bot", `Other intro.\n\n${edited}`),
    ]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].near, true);
    assert.equal(groups[0].bots[1].text, edited);
  });

  it("ignores short common lines, leads and Dash team bots, and one bot alone", () => {
    const groups = findShared([
      bot("a", "A", "Answer briefly.\n\nUse plain text."),
      bot("b", "B", "Answer briefly.\n\nUse plain text."),
      bot("l", "Lead", LONG, { role: "lead" }),
      bot("p", "Planner", LONG, { system: "dash-team" }),
      bot("c", "C", LONG),
    ]);
    assert.deepEqual(groups, []);
  });

  it("puts the biggest saving first", () => {
    const groups = findShared([
      bot(
        "a",
        "A",
        `${LONG}\n\n${"x ".repeat(60)}big shared block that is long`,
      ),
      bot(
        "b",
        "B",
        `${LONG}\n\n${"x ".repeat(60)}big shared block that is long`,
      ),
      bot("c", "C", LONG),
    ]);
    assert.equal(groups[0].bots.length, 3);
  });
});

describe("skillController.extract (Save as skill)", () => {
  let root;
  let bots;
  let ctl;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "extract-"));
    bots = {
      a: bot(
        "a",
        "Home Bot",
        `You look after the house.\n\n${HANDOFF}\n\nRESULT FORMAT: short.`,
      ),
      b: bot("b", "Social Bot", `You track friends.\n\n${HANDOFF}`),
      l: bot("l", "Life HQ Lead", HANDOFF, { role: "lead" }),
    };
    const lib = new SkillLibrary({ builtinDir: null, userDir: root });
    ctl = createSkillController({
      _skillLibrary: () => lib,
      _store: {
        list: () => Object.values(bots),
        getRuns: () => [],
        listTeamSettings: () => ({}),
        update: (id, patch) => Object.assign(bots[id], patch),
      },
    });
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("saves it, gives it to each bot and takes each bot's copy out", () => {
    const groups = ctl.findShared();
    assert.equal(groups.length, 1);
    const r = ctl.extract({
      name: "life-hq-handoffs",
      description: "How Life HQ bots hand work off.",
      body: HANDOFF,
      bots: groups[0].bots.map((b) => ({ id: b.id, remove: b.text })),
    });
    assert.equal(r.skill.name, "life-hq-handoffs");
    assert.deepEqual(
      r.bots.map((b) => [b.name, b.trimmed]),
      [
        ["Home Bot", true],
        ["Social Bot", true],
      ],
    );
    assert.equal(
      bots.a.instructions,
      "You look after the house.\n\nRESULT FORMAT: short.",
    );
    assert.deepEqual(bots.a.skills, ["life-hq-handoffs"]);
    assert.equal(
      bots.l.skills,
      undefined,
      "the lead is never offered or changed",
    );
  });

  it("changes nothing when the skill can't be saved", () => {
    const r = ctl.extract({
      name: "Bad Name",
      description: "d",
      body: "b",
      bots: [{ id: "a", remove: HANDOFF }],
    });
    assert.ok(r.problems.length);
    assert.match(bots.a.instructions, /HAND-OFFS/);
    assert.equal(bots.a.skills, undefined);
  });

  it("refuses a name already taken", () => {
    ctl.save({ name: "life-hq-handoffs", description: "d", body: "b" });
    const r = ctl.extract({
      name: "life-hq-handoffs",
      description: "d",
      body: "b",
      bots: [{ id: "a" }],
    });
    assert.match(r.problems[0], /already a skill/);
    assert.equal(bots.a.skills, undefined);
  });

  it("takes out several paragraphs of one bot, wherever they are", () => {
    bots.a.instructions = "One.\n\nTwo two.\n\nThree.\n\nFour four.";
    const r = ctl.extract({
      name: "two-and-four",
      description: "d",
      body: "Two two.\n\nFour four.",
      bots: [{ id: "a", remove: ["Two two.", "Four four."] }],
    });
    assert.equal(r.bots[0].trimmed, true);
    assert.equal(bots.a.instructions, "One.\n\nThree.");
  });

  it("a bot whose whole instructions become the skill keeps a line pointing there", () => {
    bots.b.instructions = HANDOFF;
    const r = ctl.extract({
      name: "life-hq-handoffs",
      description: "d",
      body: HANDOFF,
      bots: [{ id: "b", remove: HANDOFF }],
    });
    assert.equal(r.bots[0].trimmed, true);
    assert.equal(
      bots.b.instructions,
      "Load the life-hq-handoffs skill with use_skill and follow it.",
    );
  });

  it("text that isn't there is left alone; the skill is still given", () => {
    const r = ctl.extract({
      name: "x-skill",
      description: "d",
      body: "b",
      bots: [{ id: "b", remove: "not in its instructions" }],
    });
    assert.deepEqual(r.bots[0], {
      id: "b",
      name: "Social Bot",
      attached: true,
      trimmed: false,
    });
    assert.match(bots.b.instructions, /HAND-OFFS/);
  });
});
