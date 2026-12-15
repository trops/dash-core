/**
 * skillController.test.js — Settings › Skills (DASH-269) on a stand-in bot
 * controller and a real SkillLibrary in a temp folder.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { SkillLibrary } = require("../skills/skillLibrary");
const {
  createSkillController,
  registerSkillHandlers,
} = require("./skillController");
const { skillOfCall, skillUsage } = require("../skills/skillUsage");

function fakeStore(bots, teams = {}, runs = {}) {
  return {
    list: () => Object.values(bots),
    getRuns: (id) => runs[id] || [],
    listTeamSettings: () => teams,
    getTeamSettings: (ws) => teams[ws] || {},
    update: (id, patch) => {
      bots[id] = { ...bots[id], ...patch };
      return bots[id];
    },
    setTeamSettings: (ws, patch) => {
      teams[ws] = { ...(teams[ws] || {}), ...patch };
      return teams[ws];
    },
  };
}

describe("skillController", () => {
  let root;
  let lib;
  let bots;
  let teams;
  let runs;
  let broadcasts;
  let ctl;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "skillctl-"));
    const builtin = path.join(root, "builtin");
    fs.mkdirSync(path.join(builtin, "git-pr-workflow"), { recursive: true });
    fs.writeFileSync(
      path.join(builtin, "git-pr-workflow", "SKILL.md"),
      "---\nname: git-pr-workflow\ndescription: PRs.\n---\n\nSteps.\n",
    );
    lib = new SkillLibrary({
      builtinDir: builtin,
      userDir: path.join(root, "user"),
    });
    bots = {
      b1: {
        id: "b1",
        name: "Coder",
        workspaceId: "ws1",
        skills: ["git-pr-workflow"],
      },
      b2: { id: "b2", name: "Reviewer", workspaceId: "ws1" },
      b3: { id: "b3", name: "Loner", workspaceId: null },
    };
    teams = { ws1: { skills: [] } };
    const now = Date.now();
    runs = {
      b1: [
        {
          startedAt: new Date(now - 2 * 86400000).toISOString(),
          toolCalls: [
            { tool: "use_skill", skill: "git-pr-workflow", ok: true },
          ],
        },
        {
          startedAt: new Date(now - 40 * 86400000).toISOString(),
          toolCalls: [
            { tool: "use_skill", skill: "git-pr-workflow", ok: true },
          ],
        },
      ],
    };
    broadcasts = [];
    ctl = createSkillController({
      _skillLibrary: () => lib,
      _store: fakeStore(bots, teams, runs),
      _broadcast: (ch) => broadcasts.push(ch),
      _dashboardName: (ws) => (ws === "ws1" ? "Code Factory" : null),
    });
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("lists skills with who uses them and loads in the last 30 days", () => {
    const [s] = ctl.list();
    assert.equal(s.name, "git-pr-workflow");
    assert.equal(s.source, "built-in");
    assert.equal(s.readOnly, true);
    assert.deepEqual(
      s.usedBy.map((b) => b.name),
      ["Coder"],
    );
    assert.equal(s.loads30d, 1);
    assert.equal(s.dir, undefined, "no folder paths go to the UI");
  });

  it("Always load hint: a bot that loaded a skill in most recent runs (DASH-274)", () => {
    const now = Date.now();
    const load = { tool: "use_skill", skill: "git-pr-workflow", ok: true };
    runs.b1 = Array.from({ length: 8 }, (_, i) => ({
      startedAt: new Date(now - i * 60000).toISOString(),
      toolCalls: i < 6 ? [load] : [],
    }));
    let row = ctl.get("git-pr-workflow").usedBy.find((b) => b.id === "b1");
    assert.deepEqual(row.recent, { runs: 8, loads: 6 });
    // A retry after a failed check isn't a run of its own.
    runs.b1.push({
      startedAt: new Date(now).toISOString(),
      prompt:
        '"Short answer" failed: too long\nFix that, then answer again in full.',
      toolCalls: [],
    });
    row = ctl.get("git-pr-workflow").usedBy.find((b) => b.id === "b1");
    assert.deepEqual(row.recent, { runs: 8, loads: 6 });
    assert.equal(row.suggestAlways, true);
    // Only now and then: no hint.
    runs.b1 = runs.b1.map((r, i) => ({ ...r, toolCalls: i < 2 ? [load] : [] }));
    row = ctl.get("git-pr-workflow").usedBy.find((b) => b.id === "b1");
    assert.equal(row.suggestAlways, false);
  });

  it("a team's skill counts every bot on the team", () => {
    ctl.save({
      name: "handoffs",
      description: "Hand-offs.",
      body: "One per item.",
    });
    ctl.setTeamSkills("ws1", ["handoffs"]);
    const s = ctl.get("handoffs");
    assert.deepEqual(s.usedBy.map((b) => `${b.name}:${b.via}`).sort(), [
      "Coder:team",
      "Reviewer:team",
    ]);
    assert.deepEqual(s.teams, [{ workspaceId: "ws1", name: "Code Factory" }]);
    assert.ok(broadcasts.includes("skills-changed"));
  });

  it("a team skill can be Always load for every bot on the team (DASH-334)", () => {
    for (const name of ["handoffs", "repo-map"]) {
      ctl.save({ name, description: "d", body: "b" });
    }
    const r = ctl.setTeamSkills("ws1", ["handoffs", "repo-map"], ["repo-map"]);
    assert.deepEqual(r, {
      skills: ["handoffs", "repo-map"],
      always: ["repo-map"],
    });
    assert.deepEqual(teams.ws1.skillsAlways, ["repo-map"]);
    assert.deepEqual(ctl.get("repo-map").teams, [
      { workspaceId: "ws1", name: "Code Factory", always: true },
    ]);
    // Still given to every bot on the team.
    assert.equal(ctl.get("repo-map").usedBy.length, 2);
    // Left out, `always` keeps what's set; a skill off the team leaves it.
    ctl.setTeamSkills("ws1", ["handoffs", "repo-map"]);
    assert.deepEqual(teams.ws1.skillsAlways, ["repo-map"]);
    ctl.setTeamSkills("ws1", ["handoffs"]);
    assert.deepEqual(teams.ws1.skillsAlways, []);
    // Always load only names the team's own skills.
    ctl.setTeamSkills("ws1", ["handoffs"], ["handoffs", "repo-map"]);
    assert.deepEqual(teams.ws1.skillsAlways, ["handoffs"]);
  });

  it("saves yours, refuses a built-in name and bad skills", () => {
    assert.ok(
      ctl.save({ name: "repo-map", description: "d", body: "b" }).skill,
    );
    assert.match(
      ctl.save({ name: "git-pr-workflow", description: "d", body: "b" })
        .problems[0],
      /built-in/,
    );
    assert.match(
      ctl.save({ name: "x", description: "", body: "b" }).problems.join(" "),
      /description/,
    );
  });

  it("won't delete a skill in use unless asked to take it off its bots too", () => {
    ctl.save({ name: "repo-map", description: "d", body: "b" });
    bots.b2.skills = ["repo-map"];
    const refused = ctl.remove("repo-map");
    assert.equal(refused.removed, false);
    assert.match(refused.error, /used by 1 bot/);
    const done = ctl.remove("repo-map", { detach: true });
    assert.deepEqual(done, { removed: true, detached: 1 });
    assert.deepEqual(bots.b2.skills, []);
  });

  it("imports a skill folder, never one with a taken name or broken file", () => {
    const src = path.join(root, "incoming", "triage-notes");
    fs.mkdirSync(path.join(src, "references"), { recursive: true });
    fs.writeFileSync(
      path.join(src, "SKILL.md"),
      "---\nname: triage-notes\ndescription: Triage.\n---\n\nRead it all.\n",
    );
    fs.writeFileSync(path.join(src, "references", "a.md"), "ref");
    const r = ctl.importFolder(src);
    assert.equal(r.skill.name, "triage-notes");
    assert.equal(lib.readFile("triage-notes", "references/a.md").text, "ref");
    assert.match(ctl.importFolder(src).problems[0], /already have/);
    const bad = path.join(root, "incoming", "bad");
    fs.mkdirSync(bad);
    assert.match(ctl.importFolder(bad).problems[0], /no SKILL\.md/);
  });

  it("previews a skill folder before Import (Create, release 8): its name, when to use it, its files; nothing copied", () => {
    const src = path.join(root, "incoming", "pr-notes");
    fs.mkdirSync(path.join(src, "references"), { recursive: true });
    fs.writeFileSync(
      path.join(src, "SKILL.md"),
      "---\nname: pr-notes\ndescription: Opening a pull request.\n---\n\nSteps.\n",
    );
    fs.writeFileSync(path.join(src, "references", "a.md"), "ref");
    const p = ctl.previewFolder(src);
    assert.deepEqual(p.skill, {
      name: "pr-notes",
      description: "Opening a pull request.",
    });
    assert.deepEqual(p.files.sort(), ["SKILL.md", "references/a.md"]);
    assert.deepEqual(p.problems, []);
    assert.equal(p.folder, "pr-notes");
    // Nothing was copied.
    assert.ok(!lib.list().some((x) => x.name === "pr-notes"));
    // A taken name, and a folder with no SKILL.md, say why.
    ctl.importFolder(src);
    assert.match(ctl.previewFolder(src).problems[0], /already have/);
    const bad = path.join(root, "incoming", "bad2");
    fs.mkdirSync(bad);
    const b = ctl.previewFolder(bad);
    assert.equal(b.skill, null);
    assert.match(b.problems[0], /no SKILL\.md/);
  });

  it("registerSkillHandlers wires every channel", () => {
    const channels = [];
    registerSkillHandlers((ch) => channels.push(ch), {
      _skillLibrary: () => lib,
      _store: fakeStore(bots, teams),
    });
    assert.deepEqual(channels.sort(), [
      "skills-extract",
      "skills-find-shared",
      "skills-get",
      "skills-import",
      "skills-list",
      "skills-preview-folder",
      "skills-remove",
      "skills-save",
      "skills-set-team",
      "skills-suggestion-act",
      "skills-suggestions",
    ]);
  });
});

describe("skillUsage helpers", () => {
  it("skillOfCall names the skill of a use_skill call only", () => {
    assert.deepEqual(skillOfCall("use_skill", { name: "repo-map" }), {
      skill: "repo-map",
    });
    assert.deepEqual(skillOfCall("use_skill", { name: "Bad!" }), {});
    assert.deepEqual(skillOfCall("Bash", { name: "repo-map" }), {});
  });
  it("skillUsage tolerates runs it can't read", () => {
    const u = skillUsage({
      bots: [{ id: "a", skills: ["x"] }],
      runsOf: () => {
        throw new Error("sealed");
      },
    });
    assert.equal(u.x.loads, 0);
  });
});
