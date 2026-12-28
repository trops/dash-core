/**
 * skillLibrary.test.js — built-in and your skills on disk (DASH-268).
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { SkillLibrary, defaultBuiltinDir } = require("./skillLibrary");

const write = (dir, name, front, body = "Steps.\n") => {
  fs.mkdirSync(path.join(dir, name), { recursive: true });
  fs.writeFileSync(
    path.join(dir, name, "SKILL.md"),
    `---\n${front}\n---\n\n${body}`,
  );
};

describe("SkillLibrary", () => {
  let root;
  let builtin;
  let user;
  let lib;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "skills-"));
    builtin = path.join(root, "builtin");
    user = path.join(root, "user");
    fs.mkdirSync(builtin);
    write(
      builtin,
      "git-pr-workflow",
      "name: git-pr-workflow\ndescription: PRs.",
    );
    lib = new SkillLibrary({ builtinDir: builtin, userDir: user });
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("lists built-in skills read-only, and none of yours before you make one", () => {
    const list = lib.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].source, "built-in");
    assert.equal(list[0].readOnly, true);
    assert.deepEqual(list[0].problems, []);
  });

  it("saves, gets and removes a skill of yours", () => {
    const saved = lib.save({
      name: "repo-map",
      description: "Which repo holds what.",
      body: "dash-core: the framework.",
    });
    assert.ok(saved.skill);
    assert.equal(saved.skill.source, "yours");
    assert.equal(lib.get("repo-map").body.trim(), "dash-core: the framework.");
    assert.ok(fs.existsSync(path.join(user, "repo-map", "SKILL.md")));
    assert.deepEqual(lib.remove("repo-map"), { removed: true });
    assert.equal(lib.get("repo-map"), null);
  });

  it("won't save or delete a built-in, or take its name", () => {
    const r = lib.save({
      name: "git-pr-workflow",
      description: "d",
      body: "b",
    });
    assert.match(r.problems[0], /built-in/);
    assert.match(lib.remove("git-pr-workflow").error, /can't be deleted/);
    // A folder of yours with a built-in's name, copied in by hand:
    write(user, "git-pr-workflow", "name: git-pr-workflow\ndescription: mine");
    const mine = lib.list().find((s) => s.source === "yours");
    assert.match(mine.problems.join(" "), /name of a built-in/);
    assert.equal(lib.get("git-pr-workflow").source, "built-in");
  });

  it("won't save a skill that can't be used", () => {
    const r = lib.save({ name: "x", description: "", body: "b" });
    assert.match(r.problems.join(" "), /needs a description/);
  });

  it("lists a broken skill with its problems and never loads it", () => {
    write(user, "broken", "name: other\ndescription: d");
    const b = lib.list().find((s) => s.name === "broken");
    assert.match(b.problems.join(" "), /must match its folder/);
    assert.equal(lib.get("broken"), null);
  });

  it("reads a reference file, fenced to the skill's folder", () => {
    fs.mkdirSync(path.join(builtin, "git-pr-workflow", "references"));
    fs.writeFileSync(
      path.join(builtin, "git-pr-workflow", "references", "gh.md"),
      "gh pr create",
    );
    assert.equal(
      lib.readFile("git-pr-workflow", "references/gh.md").text,
      "gh pr create",
    );
    assert.match(
      lib.readFile("git-pr-workflow", "../../user/x").error,
      /isn't in the skill's folder/,
    );
    assert.match(lib.readFile("git-pr-workflow", "nope.md").error, /no file/);
    assert.match(lib.readFile("nope", "a").error, /no skill/);
  });
});

describe("defaultBuiltinDir", () => {
  it("finds dash-core's skills/ folder from source", () => {
    const dir = defaultBuiltinDir();
    assert.ok(dir);
    assert.ok(
      fs.existsSync(path.join(dir, "dash-check-authoring", "SKILL.md")),
    );
  });

  it("every built-in skill dash-core ships can be used", () => {
    const lib = new SkillLibrary({
      builtinDir: defaultBuiltinDir(),
      userDir: path.join(os.tmpdir(), "no-such-skills-dir"),
    });
    const list = lib.list();
    for (const name of [
      "dash-check-authoring",
      "git-pr-workflow",
      "jira-ticket-work",
      "handoff-and-results",
      "dash-skill-planning",
      "dash-change-widget",
      "dash-wire-bot-to-widget",
      "explain-a-job",
      "pick-the-right-bot",
      "find-your-way-in-dash",
    ]) {
      const s = list.find((x) => x.name === name);
      assert.ok(s, `${name} is shipped`);
      assert.deepEqual(s.problems, [], name);
    }
  });
});
