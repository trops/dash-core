/**
 * skillFormat.test.js — reading a SKILL.md (DASH-268).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  BODY_LIMIT,
  formatSkillMd,
  parseFrontmatter,
  parseSkill,
} = require("./skillFormat");

const md = (front, body = "Do the thing.\n") => `---\n${front}\n---\n\n${body}`;

describe("parseSkill", () => {
  it("reads name, description, body, version and needs", () => {
    const { skill, problems, ignored } = parseSkill(
      md(
        [
          "name: git-pr-workflow",
          "description: Branch, commit and open a PR with gh. Use when the job ends in a PR.",
          "metadata:",
          '  version: "1.2.0"',
          "  dash-needs: github, jira",
        ].join("\n"),
        "1. Make a branch.\n2. Open the PR.\n",
      ),
      { folder: "git-pr-workflow" },
    );
    assert.deepEqual(problems, []);
    assert.deepEqual(ignored, []);
    assert.equal(skill.name, "git-pr-workflow");
    assert.match(skill.description, /^Branch, commit/);
    assert.equal(skill.body, "1. Make a branch.\n2. Open the PR.\n");
    assert.equal(skill.version, "1.2.0");
    assert.deepEqual(skill.needs, ["github", "jira"]);
    assert.match(skill.hash, /^[0-9a-f]{12}$/);
  });

  it("reads a folded description and a quoted one", () => {
    const folded = parseSkill(
      md("name: a-b\ndescription: >\n  Line one\n  line two."),
    );
    assert.equal(folded.skill.description, "Line one line two.");
    const quoted = parseSkill(
      md('name: a-b\ndescription: "Has: a colon and \\"quotes\\""'),
    );
    assert.equal(quoted.skill.description, 'Has: a colon and "quotes"');
  });

  it("defaults the version to 1", () => {
    const { skill } = parseSkill(md("name: x\ndescription: d"));
    assert.equal(skill.version, "1");
  });

  it("reports what's missing in plain words", () => {
    assert.match(parseSkill("no frontmatter").problems[0], /must start with/);
    assert.match(
      parseSkill(md("description: d")).problems.join(" "),
      /needs a name/,
    );
    assert.match(
      parseSkill(md("name: x")).problems.join(" "),
      /needs a description/,
    );
    assert.match(
      parseSkill(md("name: Bad_Name\ndescription: d")).problems.join(" "),
      /isn't a skill name/,
    );
    assert.match(
      parseSkill(md("name: x\ndescription: d"), { folder: "y" }).problems.join(
        " ",
      ),
      /must match its folder/,
    );
    assert.match(
      parseSkill(md("name: x\ndescription: d", "   \n")).problems.join(" "),
      /are empty/,
    );
  });

  it("refuses a body over the limit, pointing at references/", () => {
    const big = "x".repeat(BODY_LIMIT + 10);
    const { skill, problems } = parseSkill(md("name: x\ndescription: d", big));
    assert.equal(skill, null);
    assert.match(problems[0], /references\//);
  });

  it("never uses fields that grant tools; it says they were ignored", () => {
    const { skill, ignored } = parseSkill(
      md(
        "name: x\ndescription: d\nallowed-tools: Bash Write\nmodel: opus\nhooks:\n  PreToolUse: x",
      ),
    );
    assert.ok(skill);
    assert.deepEqual(ignored.sort(), ["allowed-tools", "hooks", "model"]);
    assert.equal(skill.allowedTools, undefined);
    assert.equal(skill["allowed-tools"], undefined);
  });

  it("the hash changes when the text changes", () => {
    const a = parseSkill(md("name: x\ndescription: d", "one"));
    const b = parseSkill(md("name: x\ndescription: d", "two"));
    assert.notEqual(a.skill.hash, b.skill.hash);
  });
});

describe("parseFrontmatter", () => {
  it("reads lists and flow lists", () => {
    const fm = parseFrontmatter("a:\n  - one\n  - 'two'\nb: [x, \"y\"]");
    assert.deepEqual(fm.a, ["one", "two"]);
    assert.deepEqual(fm.b, ["x", "y"]);
  });
  it("throws a plain message on a line it can't read", () => {
    assert.throws(() => parseFrontmatter("just words"), /Can't read line/);
  });
});

describe("formatSkillMd", () => {
  it("writes a file parseSkill reads back the same", () => {
    const text = formatSkillMd({
      name: "life-hq-handoffs",
      description: 'Hand-offs: one per item; "urgent" only for safety.',
      body: "Write one hand-off per item.",
      version: "2",
      needs: ["notes"],
    });
    const { skill } = parseSkill(text, { folder: "life-hq-handoffs" });
    assert.equal(
      skill.description,
      'Hand-offs: one per item; "urgent" only for safety.',
    );
    assert.equal(skill.body.trim(), "Write one hand-off per item.");
    assert.equal(skill.version, "2");
    assert.deepEqual(skill.needs, ["notes"]);
  });
});
