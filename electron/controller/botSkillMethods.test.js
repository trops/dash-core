/**
 * botSkillMethods.test.js — the bot controller's skills wiring (DASH-268),
 * on a stand-in controller: no Electron.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const methods = require("./botSkillMethods");
const { SkillLibrary } = require("../skills/skillLibrary");

function makeCtl(lib, bots, teams = {}) {
  const warnings = [];
  const base = {
    tools: [{ name: "list_issues" }],
    resolveServer: (n) => (n === "list_issues" ? "github" : null),
    notes: ["git and gh are signed in"],
  };
  const ctl = {
    ...methods,
    _skills: lib,
    _store: {
      get: (id) => bots[id] || null,
      getTeamSettings: (ws) => teams[ws] || {},
    },
    _resolveToolsBase: async () => base,
    _runWarning: (_bot, _opts, w) => warnings.push(w),
  };
  return { ctl, base, warnings };
}

describe("botSkillMethods", () => {
  let root;
  let lib;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "botskills-"));
    lib = new SkillLibrary({ builtinDir: null, userDir: root });
    lib.save({
      name: "repo-map",
      description: "Which repo holds what.",
      body: "Map.",
    });
    lib.save({
      name: "handoffs",
      description: "How to hand off.",
      body: "One per item.",
    });
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("a bot with no skills gets its tools exactly as before", async () => {
    const bots = { b1: { id: "b1", workspaceId: "ws1" } };
    const { ctl, base } = makeCtl(lib, bots);
    const { setup, preloaded, ...rest } = await ctl._resolveTools(bots.b1, {});
    assert.deepEqual(rest, base);
    // Only what a conversation compares later (setupChanges.js).
    assert.deepEqual(setup, { connections: {}, skills: {} });
    assert.deepEqual(preloaded, []);
  });

  it("adds the skill tools, routes them to bot-skills and lists the skills in the notes", async () => {
    const bots = { b1: { id: "b1", workspaceId: "ws1", skills: ["repo-map"] } };
    const { ctl } = makeCtl(lib, bots, { ws1: { skills: ["handoffs"] } });
    const r = await ctl._resolveTools(bots.b1, {});
    assert.deepEqual(
      r.tools.map((t) => t.name),
      ["list_issues", "use_skill", "read_skill_file"],
    );
    assert.equal(r.resolveServer("use_skill"), methods.SKILLS_SERVER);
    assert.equal(r.resolveServer("list_issues"), "github");
    assert.equal(r.notes[0], "git and gh are signed in");
    assert.match(r.notes[1], /- repo-map: Which repo holds what\./);
    assert.match(r.notes[1], /- handoffs: How to hand off\./);
  });

  it("warns about an attached skill that doesn't exist", async () => {
    const bots = { b1: { id: "b1", skills: ["gone", "repo-map"] } };
    const { ctl, warnings } = makeCtl(lib, bots);
    await ctl._resolveTools(bots.b1, {});
    assert.equal(warnings.length, 1);
    assert.match(warnings[0].message, /"gone" isn't in your skills/);
  });

  it("a run with no tools gets no skills", async () => {
    const bots = { b1: { id: "b1", skills: ["repo-map"] } };
    const { ctl, base } = makeCtl(lib, bots);
    assert.equal(await ctl._resolveTools(bots.b1, { noTools: true }), base);
  });

  it("use_skill loads only a skill the bot's last run listed", async () => {
    const bots = {
      b1: { id: "b1", skills: ["repo-map"] },
      b2: { id: "b2" },
    };
    const { ctl } = makeCtl(lib, bots);
    await ctl._resolveTools(bots.b1, {});
    await ctl._resolveTools(bots.b2, {});
    const ok = ctl._skillTool(
      "use_skill",
      { name: "repo-map" },
      { botId: "b1" },
    );
    assert.equal(ok.isError, false);
    assert.match(ok.text, /Map\./);
    const no = ctl._skillTool(
      "use_skill",
      { name: "repo-map" },
      { botId: "b2" },
    );
    assert.equal(no.isError, true);
    // Its skills taken away: the next run can't load it either.
    bots.b1.skills = [];
    await ctl._resolveTools(bots.b1, {});
    assert.equal(
      ctl._skillTool("use_skill", { name: "repo-map" }, { botId: "b1" })
        .isError,
      true,
    );
  });

  it("SKILLS_SERVER is readable but never spread into the controller", () => {
    assert.equal(methods.SKILLS_SERVER, "bot-skills");
    assert.equal({ ...methods }.SKILLS_SERVER, undefined);
  });
});

describe("setWorkflowName (Create's dashboard copy, release 8)", () => {
  it("keeps the team's workflow name in its settings; empty clears it; no team, no name", () => {
    const teams = {};
    const ctl = {
      ...methods,
      _store: {
        getTeamSettings: (ws) => ({ leadEnabled: true, ...(teams[ws] || {}) }),
        setTeamSettings: (ws, patch) => {
          teams[ws] = JSON.parse(
            JSON.stringify({ ...(teams[ws] || {}), ...patch }),
          );
          return teams[ws];
        },
      },
    };
    assert.equal(
      ctl.setWorkflowName("7", "  Fix DASH bugs ").workflowName,
      "Fix DASH bugs",
    );
    assert.equal(
      ctl.setWorkflowName("7", "x".repeat(200)).workflowName.length,
      120,
    );
    assert.equal("workflowName" in ctl.setWorkflowName("7", ""), false);
    assert.match(ctl.setWorkflowName(null, "A").error, /dashboard/);
  });
});
