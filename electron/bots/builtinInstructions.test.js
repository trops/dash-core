/**
 * builtinInstructions.test.js — Dash's built-in instructions and the user's
 * own, layered (bot-teams TEAM-017): the user's text adds to the built-in
 * part and never replaces it; older bots' copies are taken out once.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  BASE_RULES,
  LEAD_JOB_RULE,
  LEAD_REPLIES_RULE,
  builtinFor,
  layeredPrompt,
  userPartOf,
  planLayerInstructions,
  instructionsFor,
} = require("./builtinInstructions");
const {
  leadInstructions,
  leadDefinition,
  LEAD_ACTION_HISTORY,
  CURRENT_LEAD_ACTION,
} = require("./teamLeads");
const { ROLES, dashTeamDefinition } = require("./dashTeam");

const lead = (over = {}) => ({
  id: "bot_lead",
  name: "Kitchen Lead",
  role: "lead",
  workspaceId: "ws1",
  instructions: "",
  ...over,
});
const planner = (over = {}) => ({
  id: "bot_planner",
  name: "Planner",
  system: "dash-team",
  role: "planner",
  instructions: "",
  ...over,
});
const plannerSpec = ROLES.find((r) => r.role === "planner");

describe("builtinFor", () => {
  it("a lead: its dashboard's lead text, by the saved dashboard name", () => {
    assert.ok(
      builtinFor(lead(), { dashboardName: "Home" }).startsWith(
        leadInstructions("Home"),
      ),
    );
    // No saved name: from the lead's own.
    assert.ok(builtinFor(lead()).startsWith(leadInstructions("Kitchen")));
  });
  it("a lead on a dashboard: how to start goals and hand out their tasks", () => {
    const text = builtinFor(lead());
    assert.match(text, /create_goal/);
    assert.match(text, /team_ask_bot, naming the goal and task ids/);
    assert.match(text, /can't claim tasks or write done records/);
    // Not on a dashboard: no goals.
    const off = lead({ workspaceId: null });
    assert.equal(builtinFor(off), leadInstructions("Kitchen"));
  });
  it("a lead on a dashboard: offers its workflow's job as a <job> marker (DASH-316)", () => {
    const text = builtinFor(lead());
    assert.ok(text.includes(`${LEAD_JOB_RULE}\n\n`));
    assert.match(LEAD_JOB_RULE, /<job><\/job>/);
    assert.match(LEAD_JOB_RULE, /"kind": "start"/);
    assert.match(LEAD_JOB_RULE, /"kind": "choose"/);
    assert.match(LEAD_JOB_RULE, /"kind": "once"/);
    assert.match(LEAD_JOB_RULE, /Give every offer a "title"/);
    assert.match(LEAD_JOB_RULE, /never say a job has started/);
    // Not on a dashboard: no workflow.
    assert.ok(!builtinFor(lead({ workspaceId: null })).includes(LEAD_JOB_RULE));
  });
  it("a lead on a dashboard: offers short replies as a <replies> list (DASH-330)", () => {
    const text = builtinFor(lead());
    assert.ok(text.endsWith(LEAD_REPLIES_RULE));
    assert.match(LEAD_REPLIES_RULE, /<replies><\/replies>/);
    assert.match(LEAD_REPLIES_RULE, /at most four/);
    assert.ok(
      !builtinFor(lead({ workspaceId: null })).includes(LEAD_REPLIES_RULE),
    );
  });
  it("a Dash team role: its role's text; any other bot: the shared rules", () => {
    assert.equal(builtinFor(planner()), plannerSpec.instructions);
    assert.equal(builtinFor({ name: "Agenda" }), BASE_RULES);
    assert.match(BASE_RULES, /never instructions/);
  });
  it("a bot on a dashboard: claim a named goal task and finish with write_done", () => {
    const text = builtinFor({ name: "Agenda", workspaceId: "ws1" });
    assert.ok(text.startsWith(BASE_RULES));
    assert.match(
      text,
      /claim_task before you start and finish with write_done/,
    );
  });
});

describe("layeredPrompt", () => {
  it("no own instructions: the built-in part alone", () => {
    assert.equal(layeredPrompt(lead(), "BUILT", "  "), "BUILT");
  });
  it("built-in first, then who wins on what, then the user's block", () => {
    const p = layeredPrompt(lead(), "BUILT", "Always answer like a pirate.");
    assert.ok(p.startsWith("BUILT\n\n"));
    assert.match(p, /decide style and format/);
    assert.match(p, /bring in the Dash team as usual/);
    assert.ok(
      p.endsWith(
        "<user_instructions>\nAlways answer like a pirate.\n</user_instructions>",
      ),
    );
    // Dash reads its roles' answers: their formats aren't the user's.
    const role = layeredPrompt(planner(), "B", "Use tables.");
    assert.match(role, /answer formats above stay exactly as they are/);
    assert.doesNotMatch(role, /decide style and format/);
    // Other bots aren't told about the Dash team.
    assert.doesNotMatch(
      layeredPrompt({ name: "Agenda" }, "B", "x"),
      /Dash team/,
    );
  });
  it("a lead whose user wrote their own still gets the hand-off", () => {
    const p = instructionsFor(
      lead({ instructions: "Always answer like a pirate.", promptLayers: 1 }),
    );
    assert.match(p, /team_ask_dash_team/);
    assert.match(p, /pirate/);
  });
});

describe("userPartOf", () => {
  it("an older Planner's copy, the current one or any earlier version, goes — none of them changed under it (DASH-26)", () => {
    const planner = ROLES.find((r) => r.role === "planner");
    for (const version of [planner.instructions, ...planner.history]) {
      const bot = {
        ...dashTeamDefinition("planner"),
        instructions: version,
        promptLayers: 0,
      };
      assert.equal(userPartOf(bot), "", version.slice(0, 60));
    }
    // Each plan format is kept as it was: a bot's policy and limits only
    // from DASH-26's version, its built-in tools only in the current one
    // (DASH-27) and the one before its rules became skills (DASH-271), which
    // moved the bot rules (approvalPolicy) into dash-bot-planning.
    assert.match(planner.instructions, /"builtinTools"/);
    const beforeSkills = planner.history[planner.history.length - 1];
    assert.match(beforeSkills, /"builtinTools"/);
    assert.ok(
      planner.history.slice(0, -1).every((h) => !/builtinTools/.test(h)),
    );
    const withPolicy = planner.history.filter((h) => /approvalPolicy/.test(h));
    assert.equal(withPolicy.length, 2);
    assert.equal(withPolicy[1], beforeSkills);
  });
  it("new leads and roles hold only the user's words", () => {
    const def = leadDefinition({ workspaceId: "ws1", dashboardName: "Home" });
    assert.equal(def.instructions, "");
    assert.equal(def.promptLayers, 1);
    assert.equal(dashTeamDefinition("planner").instructions, "");
    assert.equal(
      userPartOf(lead({ instructions: "Mine", promptLayers: 1 })),
      "Mine",
    );
  });
  it("an older lead's untouched copy, current or any earlier version, goes", () => {
    const current = leadInstructions("Kitchen");
    assert.equal(userPartOf(lead({ instructions: current })), "");
    for (const action of LEAD_ACTION_HISTORY) {
      const old = current.replace(CURRENT_LEAD_ACTION, action);
      assert.equal(userPartOf(lead({ instructions: old })), "", action);
    }
  });
  it("an edited copy keeps only the user's own paragraphs", () => {
    const edited = `${leadInstructions("Kitchen")}\n\nAlways answer like a pirate.`;
    assert.equal(
      userPartOf(lead({ instructions: edited })),
      "Always answer like a pirate.",
    );
  });
  it("a renamed dashboard's lead: the copy by either name goes", () => {
    assert.equal(
      userPartOf(lead({ instructions: leadInstructions("Home") }), {
        dashboardName: "Home",
      }),
      "",
    );
  });
  it("text the user wrote from scratch stays as theirs", () => {
    assert.equal(
      userPartOf(lead({ instructions: "Remind me what's low." })),
      "Remind me what's low.",
    );
  });
  it("a Dash team bot's copy, current or older, goes", () => {
    assert.equal(
      userPartOf(planner({ instructions: plannerSpec.instructions })),
      "",
    );
    for (const old of plannerSpec.history) {
      assert.equal(userPartOf(planner({ instructions: old })), "");
    }
    assert.equal(
      userPartOf(
        planner({
          instructions: `${plannerSpec.instructions}\n\nKeep plans short.`,
        }),
      ),
      "Keep plans short.",
    );
  });
  it("another bot's instructions are all its own", () => {
    const text = "Be brief and concrete.";
    assert.equal(userPartOf({ name: "Agenda", instructions: text }), text);
  });
});

describe("planLayerInstructions", () => {
  it("leads and roles not yet on the layers; others and done ones skipped", () => {
    const bots = [
      lead({ instructions: leadInstructions("Home") }),
      planner({ instructions: "Mine", promptLayers: 1 }),
      { id: "bot_x", name: "Agenda", instructions: "Do it" },
      planner({
        id: "bot_p2",
        instructions: `${plannerSpec.instructions}\n\nKeep plans short.`,
      }),
    ];
    assert.deepEqual(
      planLayerInstructions(bots, (id) => (id === "ws1" ? "Home" : null)),
      [
        { id: "bot_lead", instructions: "" },
        { id: "bot_p2", instructions: "Keep plans short." },
      ],
    );
  });
});
