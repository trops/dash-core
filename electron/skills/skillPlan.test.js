/**
 * skillPlan.test.js — a skill made in Create (DASH-270): the plan's
 * validation, the build's steps, and the steps run end to end against the
 * real bot-controller deps (a stand-in store, a real SkillLibrary).
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { skillSteps, without } = require("./skillPlan");
const { validatePlan } = require("../bots/teamPlan");
const { createPlanBuild } = require("../bots/planBuild");
const { SkillLibrary } = require("./skillLibrary");
const methods = require("../controller/botSkillMethods");
const { handleRoleTool, roleToolsFor } = require("../bots/roleTools");

const SHARED =
  "HAND-OFFS\n- One hand-off per item. Never bundle several asks into one note.\n- urgency: urgent only for safety or damage.";

const piece = (over = {}) => ({
  kind: "skill",
  source: "new",
  name: "life-hq-handoffs",
  description:
    "How Life HQ bots hand work off. Use before you write a hand-off.",
  instructions: "1. One hand-off per item.\n2. Urgent only for safety.",
  attachTo: ["Home Bot", "Social Bot"],
  replaces: { "Home Bot": SHARED, "Social Bot": SHARED },
  ...over,
});
const plan = (pieces, over = {}) => ({
  summary: "A skill for Life HQ hand-offs",
  pieces,
  estimate: { build: "seconds" },
  ...over,
});

describe("validatePlan — skill pieces", () => {
  it("accepts a skill plan with no dashboard, layout or checks", () => {
    const r = validatePlan(plan([piece()]));
    assert.deepEqual(r.errors, []);
    assert.ok(!r.warnings.some((w) => /no checks/.test(w)));
  });
  it("says what a skill piece is missing", () => {
    const r = validatePlan(
      plan([
        piece({
          name: "Bad Name",
          description: "",
          instructions: "",
          attachTo: "Home Bot",
          replaces: { "Home Bot": 3 },
          source: "yours",
        }),
      ]),
    );
    const text = r.errors.join(" ");
    for (const want of [
      /new skill or a change/,
      /lowercase letters/,
      /needs a description/,
      /needs its instructions/,
      /attachTo must be a list/,
      /replaces maps/,
    ]) {
      assert.match(text, want);
    }
  });
  it("a skill plan has only skills", () => {
    const r = validatePlan(
      plan([piece(), { kind: "widget", name: "W", source: "new" }]),
    );
    assert.match(r.errors.join(" "), /only skill pieces/);
  });
});

describe("skillSteps", () => {
  it("save, then attach, then trim — each waiting on the one before", () => {
    const steps = [];
    skillSteps([piece()], (s) => steps.push(s));
    assert.deepEqual(
      steps.map((s) => [s.id, s.needs || []]),
      [
        ["makeskill:0", []],
        ["attachskill:0", ["makeskill:0"]],
        ["trimskill:0", ["attachskill:0"]],
      ],
    );
    assert.equal(
      steps[1].label,
      "Give life-hq-handoffs to Home Bot, Social Bot",
    );
  });
  it("only a save when nothing is attached or trimmed", () => {
    const steps = [];
    skillSteps([piece({ attachTo: undefined, replaces: undefined })], (s) =>
      steps.push(s),
    );
    assert.deepEqual(
      steps.map((s) => s.id),
      ["makeskill:0"],
    );
  });
});

describe("without", () => {
  it("takes a quote out once and tidies blank lines", () => {
    assert.equal(
      without(`Intro.\n\n${SHARED}\n\nEnd.`, SHARED),
      "Intro.\n\nEnd.",
    );
    assert.equal(without("Intro.", SHARED), null);
    // A cut inside a line leaves one space, not two.
    assert.equal(
      without(
        "You explain topics, clearly and completely, with an example.",
        "clearly and completely,",
      ),
      "You explain topics, with an example.",
    );
  });
});

describe("a skill plan built end to end", () => {
  let root;
  let ctl;
  let bots;
  let teams;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "skillplan-"));
    bots = {
      h: {
        id: "h",
        name: "Home Bot",
        workspaceId: "lifehq",
        instructions: `You look after the house.\n\n${SHARED}\n\nRESULT FORMAT\n- short.`,
      },
      s: {
        id: "s",
        name: "Social Bot",
        workspaceId: "lifehq",
        instructions: `You track friends.\n\n${SHARED.replace("damage", "harm")}`,
      },
      lead: {
        id: "lead",
        name: "Home Bot",
        role: "lead",
        workspaceId: "lifehq",
      },
    };
    teams = {};
    ctl = {
      _skills: new SkillLibrary({ builtinDir: null, userDir: root }),
      _skillLibrary() {
        return this._skills;
      },
      _store: {
        list: () => Object.values(bots),
        update: (id, patch) => Object.assign(bots[id], patch),
        getTeamSettings: (ws) => teams[ws] || {},
        setTeamSettings: (ws, patch) =>
          (teams[ws] = { ...(teams[ws] || {}), ...patch }),
      },
      _dashboardName: () => "Life HQ",
    };
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const build = async (p) => {
    const b = createPlanBuild(p, {
      ...methods.planSkillDeps(ctl),
      emit: () => {},
    });
    return b.run();
  };

  it("saves the skill, gives it to both bots, and trims the one whose text matches", async () => {
    const state = await build(plan([piece()]));
    assert.equal(state.status, "done", JSON.stringify(state.steps, null, 1));
    assert.equal(ctl._skills.get("life-hq-handoffs").version, "1");
    assert.deepEqual(bots.h.skills, ["life-hq-handoffs"]);
    assert.deepEqual(bots.s.skills, ["life-hq-handoffs"]);
    assert.equal(bots.lead.skills, undefined, "never a lead");
    assert.equal(
      bots.h.instructions,
      "You look after the house.\n\nRESULT FORMAT\n- short.",
    );
    // Social Bot's copy had drifted ("harm"): left as it was, and said so.
    assert.match(bots.s.instructions, /harm/);
    const trim = state.steps.find((s) => s.id === "trimskill:0");
    assert.equal(trim.detail, "Trimmed Home Bot");
    assert.match(trim.note, /wasn't found word for word in Social Bot/);
  });

  it("refuses a new skill whose name is taken, and changes nothing", async () => {
    ctl._skills.save({
      name: "life-hq-handoffs",
      description: "old",
      body: "old",
    });
    const state = await build(plan([piece()]));
    assert.equal(state.status, "finished-with-problems");
    assert.match(
      state.steps.find((s) => s.id === "makeskill:0").error,
      /already a skill called/,
    );
    assert.equal(bots.h.skills, undefined);
    assert.match(bots.h.instructions, /HAND-OFFS/);
  });

  it("a skill that fails the skill check isn't saved", async () => {
    const state = await build(
      plan([piece({ instructions: "x".repeat(9000), replaces: undefined })]),
    );
    assert.equal(state.status, "finished-with-problems");
    assert.match(
      state.steps.find((s) => s.id === "makeskill:0").error,
      /under 8 KB/,
    );
    assert.equal(ctl._skills.get("life-hq-handoffs"), null);
  });

  it("gives it to the plan's dashboard team", async () => {
    const state = await build(
      plan([piece({ attachTo: ["team"], replaces: undefined })], {
        dashboard: { id: "lifehq", name: "Life HQ" },
      }),
    );
    assert.equal(state.status, "done", JSON.stringify(state.steps, null, 1));
    assert.deepEqual(teams.lifehq.skills, ["life-hq-handoffs"]);
  });
});

describe("the Planner's skill tools", () => {
  it("the Planner has list_skills and read_bot; read_bot quotes instructions", async () => {
    const names = roleToolsFor("planner").map((t) => t.name);
    assert.ok(names.includes("list_skills") && names.includes("read_bot"));
    const deps = {
      listSkills: () => [
        {
          name: "git-pr-workflow",
          description: "PRs.",
          source: "built-in",
          problems: [],
        },
      ],
      readBot: () => [
        {
          name: "Coder",
          dashboard: "Factory",
          instructions: "Do X.",
          skills: [],
        },
      ],
    };
    const list = await handleRoleTool(
      deps,
      { role: "planner" },
      "list_skills",
      {},
    );
    assert.match(list.text, /git-pr-workflow \(built-in\): PRs\./);
    const read = await handleRoleTool(deps, { role: "planner" }, "read_bot", {
      name: "Coder",
    });
    assert.match(read.text, /Coder \(on Factory\)[\s\S]*Do X\./);
  });
});
