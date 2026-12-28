"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  LEAD_SKILLS,
  leadWorkRefusal,
  changePreferences,
} = require("./leadBuiltIn");
const { withRoleSkills } = require("../controller/botSkillMethods");

const lead = { id: "l", name: "Kitchen Lead", role: "lead", mcpServers: [] };

describe("a lead's built-in skills (TEAM-002 AC13)", () => {
  it("each is shipped, and their screen names are Dash's own", () => {
    for (const n of LEAD_SKILLS) {
      assert.ok(
        fs.existsSync(path.join(__dirname, "../../skills", n, "SKILL.md")),
        n,
      );
    }
    const way = fs.readFileSync(
      path.join(__dirname, "../../skills/find-your-way-in-dash/SKILL.md"),
      "utf8",
    );
    const src = (p) =>
      fs.readFileSync(path.join(__dirname, "../../src/Components", p), "utf8");
    const named = src("Dashboard/SettingsPages/pages.js");
    for (const [, label] of named.matchAll(/label: "([^"]+)"/g)) {
      if (label !== "Dependencies") assert.ok(way.includes(label), label);
    }
  });
  it("every lead gets them, before any it still has; other bots don't", () => {
    assert.deepEqual(withRoleSkills({ ...lead, skills: ["mine"] }).skills, [
      ...LEAD_SKILLS,
      "mine",
    ]);
    const bot = { id: "b", skills: ["mine"] };
    assert.equal(withRoleSkills(bot), bot);
  });
});

describe("a lead takes no work of its own (AC12)", () => {
  const refuse = (had, add) =>
    leadWorkRefusal({ ...lead, ...had }, { ...lead, ...had, ...add });
  it("refuses what it doesn't have yet, and says where it goes", () => {
    const why = refuse({}, { mcpServers: ["Slack"], skills: ["x"] });
    assert.match(why, /connections, skills/);
    assert.match(why, /the bot that does the work/);
    assert.match(refuse({}, { commands: { allowed: ["ls"] } }), /commands/);
    assert.match(refuse({}, { projects: ["~/x"] }), /folders/);
    assert.match(refuse({}, { publishes: [{ name: "r" }] }), /results/);
    assert.match(refuse({}, { setup: [{ use: "x" }] }), /setup/);
  });
  it("what it has already stays, and can go; its name and model change", () => {
    const had = { mcpServers: ["Slack"], skills: ["x"] };
    assert.equal(refuse(had, { name: "New", model: "m" }), null);
    assert.equal(refuse(had, { mcpServers: [], skills: [] }), null);
  });
  it("other bots and a new lead aren't checked", () => {
    assert.equal(
      leadWorkRefusal({ id: "b" }, { id: "b", skills: ["x"] }),
      null,
    );
    assert.equal(leadWorkRefusal(null, { ...lead, skills: ["x"] }), null);
  });
});

describe("what the user likes (AC14)", () => {
  it("adds, lists, doesn't repeat, and forgets", () => {
    const one = changePreferences("", {
      action: "add",
      text: "Keep answers short",
    });
    assert.equal(one.instructions, "- Keep answers short");
    const again = changePreferences(one.instructions, {
      action: "add",
      text: "keep answers short.",
    });
    assert.equal(again.instructions, undefined);
    assert.match(
      changePreferences(one.instructions, { action: "list" }).text,
      /Keep answers short/,
    );
    assert.equal(
      changePreferences(one.instructions, {
        action: "remove",
        text: "Keep answers short",
      }).instructions,
      "",
    );
  });
  it("refuses nothing, too much, and one it doesn't have", () => {
    for (const a of [
      { action: "add", text: " " },
      { action: "add", text: "x".repeat(201) },
      { action: "remove", text: "nope" },
      { action: "shout" },
    ]) {
      const r = changePreferences("- a", a);
      assert.ok(r.isError, JSON.stringify(a));
      assert.equal(r.instructions, undefined);
    }
    const full = Array.from({ length: 20 }, (_, i) => `- p${i}`).join("\n");
    assert.ok(changePreferences(full, { action: "add", text: "z" }).isError);
  });
});
