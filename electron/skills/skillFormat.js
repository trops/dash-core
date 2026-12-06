/**
 * skillFormat.js — a bot skill's SKILL.md (bot-skills PRD, DASH-268).
 *
 * A skill is a folder holding a SKILL.md in the open Agent Skills format
 * (agentskills.io): YAML frontmatter, then Markdown instructions. Dash reads:
 *
 *   name          required; lowercase letters, digits and hyphens, ≤ 64,
 *                 the same as its folder's name
 *   description   required, ≤ 1024: what it's for and when to use it — the
 *                 only part a bot sees until it loads the skill
 *   metadata      optional map. Dash's own fields, kept flat so other tools
 *                 read the file too:
 *                   version      "1.2.0" (default "1")
 *                   dash-needs   provider types it uses, comma-separated
 *                                ("github, jira"); Dash warns when a bot
 *                                using it has none of a type
 *
 * A skill never grants anything (the reason the SDK's Skill tool stays off
 * in claudeAgentEngine.js): `allowed-tools` and every other field that
 * would widen what a bot may do are read, reported as ignored and never
 * used. A skill's {name}s are team values, filled in when it loads.
 *
 * Pure (NFR-006): text in, a skill or problems out. The frontmatter parser
 * reads the small YAML subset SKILL.md files use (scalars, quoted strings,
 * folded/literal blocks, one level of map, simple lists); it isn't a YAML
 * library and doesn't try to be.
 */
"use strict";

const crypto = require("crypto");

const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const NAME_MAX = 64;
const DESCRIPTION_MAX = 1024;
/** The most a SKILL.md body of yours may hold (bytes); detail goes in
 * references/. */
const BODY_LIMIT = 8 * 1024;
/** Built-in skills are Dash's own and reviewed with its code: they may be
 * longer (dash-check-authoring is the checks guide, kept the same as
 * checksGuide.js). Still loaded only on demand. */
const BUILTIN_BODY_LIMIT = 32 * 1024;

/**
 * Fields other tools use to grant tools, run commands or change the model:
 * Dash never applies them. Unknown fields are kept but ignored too.
 */
const GRANTING_FIELDS = [
  "allowed-tools",
  "disallowed-tools",
  "hooks",
  "shell",
  "model",
  "effort",
  "context",
  "agent",
];

const unquote = (s) => {
  const t = s.trim();
  if (
    t.length >= 2 &&
    ((t[0] === '"' && t[t.length - 1] === '"') ||
      (t[0] === "'" && t[t.length - 1] === "'"))
  ) {
    const inner = t.slice(1, -1);
    return t[0] === '"'
      ? inner.replace(/\\"/g, '"').replace(/\\n/g, "\n").replace(/\\\\/g, "\\")
      : inner.replace(/''/g, "'");
  }
  return t;
};

const indentOf = (line) => line.length - line.trimStart().length;

/** A `[a, b]` flow list, or null. */
function flowList(v) {
  const t = v.trim();
  if (!(t.startsWith("[") && t.endsWith("]"))) return null;
  const inner = t.slice(1, -1).trim();
  if (!inner) return [];
  return inner.split(",").map((x) => unquote(x));
}

/**
 * The frontmatter's fields. Throws an Error with a plain message on
 * something it can't read.
 * @param {string} text the lines between the two `---`
 * @returns {object}
 */
function parseFrontmatter(text) {
  const lines = String(text).split(/\r?\n/);
  const out = {};
  let i = 0;
  const readBlock = (start, minIndent, folded) => {
    const parts = [];
    let j = start;
    for (; j < lines.length; j++) {
      const l = lines[j];
      if (l.trim() === "") {
        parts.push("");
        continue;
      }
      if (indentOf(l) < minIndent) break;
      parts.push(l.slice(minIndent));
    }
    while (parts.length && parts[parts.length - 1] === "") parts.pop();
    const value = folded
      ? parts
          .join("\n")
          .split(/\n{2,}/)
          .map((p) => p.replace(/\n/g, " "))
          .join("\n")
      : parts.join("\n");
    return { value, next: j };
  };
  const readValue = (raw, nextLine, parentIndent) => {
    const v = raw.trim();
    if (v === "|" || v === "|-" || v === ">" || v === ">-") {
      const childIndent =
        nextLine < lines.length ? indentOf(lines[nextLine]) : parentIndent + 2;
      return readBlock(
        nextLine,
        Math.max(childIndent, parentIndent + 1),
        v[0] === ">",
      );
    }
    if (v === "") {
      // A nested map or a list on the lines below.
      const items = [];
      const map = {};
      let j = nextLine;
      let isList = null;
      for (; j < lines.length; j++) {
        const l = lines[j];
        if (l.trim() === "" || l.trim().startsWith("#")) continue;
        if (indentOf(l) <= parentIndent) break;
        const t = l.trim();
        if (t.startsWith("- ")) {
          isList = true;
          items.push(unquote(t.slice(2)));
          continue;
        }
        const m = /^([A-Za-z0-9_.-]+):(.*)$/.exec(t);
        if (!m) throw new Error(`Can't read line ${j + 2}: "${t}"`);
        isList = false;
        map[m[1]] = flowList(m[2]) || unquote(m[2]);
      }
      return { value: isList ? items : isList === false ? map : "", next: j };
    }
    return { value: flowList(v) || unquote(v), next: nextLine };
  };
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "" || line.trim().startsWith("#")) {
      i++;
      continue;
    }
    if (indentOf(line) !== 0) {
      throw new Error(`Can't read line ${i + 2}: "${line.trim()}"`);
    }
    const m = /^([A-Za-z0-9_.-]+):(.*)$/.exec(line);
    if (!m) throw new Error(`Can't read line ${i + 2}: "${line.trim()}"`);
    const { value, next } = readValue(m[2], i + 1, 0);
    out[m[1]] = value;
    i = next;
  }
  return out;
}

/**
 * A SKILL.md split into its frontmatter text and body, or null when it has
 * no frontmatter.
 */
function splitSkillMd(md) {
  const text = String(md || "").replace(/^﻿/, "");
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return null;
  return { front: m[1], body: text.slice(m[0].length) };
}

const listOf = (v) =>
  (Array.isArray(v) ? v : String(v || "").split(","))
    .map((x) => String(x).trim())
    .filter(Boolean);

/** sha256 of the SKILL.md, first 12 hex digits: which text a run loaded. */
function hashOf(md) {
  return crypto
    .createHash("sha256")
    .update(String(md || ""))
    .digest("hex")
    .slice(0, 12);
}

/**
 * Read a SKILL.md.
 * @param {string} md the file's text
 * @param {{ folder?: string, limit?: number }} [opts] the folder it's in
 *   (its name must match) and the body's size limit (BODY_LIMIT)
 * @returns {{ skill: object|null, problems: string[], ignored: string[] }}
 *   skill: { name, description, body, version, needs, hash, metadata };
 *   problems: why it can't be used (skill is null when there are any);
 *   ignored: fields it has that Dash never applies.
 */
function parseSkill(md, { folder = null, limit = BODY_LIMIT } = {}) {
  const problems = [];
  const parts = splitSkillMd(md);
  if (!parts) {
    return {
      skill: null,
      problems: [
        "SKILL.md must start with frontmatter: a --- line, name: and description:, then ---.",
      ],
      ignored: [],
    };
  }
  let fm;
  try {
    fm = parseFrontmatter(parts.front);
  } catch (e) {
    return {
      skill: null,
      problems: [`Its frontmatter can't be read. ${e.message}`],
      ignored: [],
    };
  }
  const name = typeof fm.name === "string" ? fm.name.trim() : "";
  if (!name) problems.push("It needs a name: (e.g. name: git-pr-workflow).");
  else if (name.length > NAME_MAX || !NAME_RE.test(name)) {
    problems.push(
      `"${name}" isn't a skill name: use lowercase letters, digits and hyphens (at most ${NAME_MAX}).`,
    );
  } else if (folder && folder !== name) {
    problems.push(
      `Its name "${name}" must match its folder's name "${folder}".`,
    );
  }
  const description =
    typeof fm.description === "string" ? fm.description.trim() : "";
  if (!description) {
    problems.push(
      "It needs a description: what it's for and when to use it — that's all a bot sees until it loads the skill.",
    );
  } else if (description.length > DESCRIPTION_MAX) {
    problems.push(
      `Its description is ${description.length} characters; keep it under ${DESCRIPTION_MAX}.`,
    );
  }
  const body = parts.body.replace(/^\s*\n/, "");
  const bytes = Buffer.byteLength(body, "utf8");
  if (!body.trim())
    problems.push("Its instructions (below the ---) are empty.");
  else if (bytes > limit) {
    problems.push(
      `Its instructions are ${Math.ceil(bytes / 1024)} KB; keep SKILL.md under ${limit / 1024} KB and move detail to files in references/.`,
    );
  }
  const metadata =
    fm.metadata &&
    typeof fm.metadata === "object" &&
    !Array.isArray(fm.metadata)
      ? fm.metadata
      : {};
  const ignored = GRANTING_FIELDS.filter((f) => fm[f] !== undefined);
  if (problems.length) return { skill: null, problems, ignored };
  return {
    skill: {
      name,
      description,
      body,
      version: String(metadata.version || fm.version || "1"),
      needs: listOf(metadata["dash-needs"]),
      hash: hashOf(md),
      metadata,
    },
    problems: [],
    ignored,
  };
}

/** Is `name` a valid skill name? */
function isSkillName(name) {
  return (
    typeof name === "string" && name.length <= NAME_MAX && NAME_RE.test(name)
  );
}

/**
 * A SKILL.md's text for a skill made in Dash.
 * @param {{ name, description, body, version?, needs? }} s
 */
function formatSkillMd(s) {
  const q = (v) => JSON.stringify(String(v));
  const lines = ["---", `name: ${s.name}`, `description: ${q(s.description)}`];
  const meta = [];
  if (s.version) meta.push(`  version: ${q(s.version)}`);
  if (Array.isArray(s.needs) && s.needs.length) {
    meta.push(`  dash-needs: ${q(s.needs.join(", "))}`);
  }
  if (meta.length) lines.push("metadata:", ...meta);
  lines.push("---", "", String(s.body || "").trim(), "");
  return lines.join("\n");
}

module.exports = {
  BODY_LIMIT,
  BUILTIN_BODY_LIMIT,
  DESCRIPTION_MAX,
  GRANTING_FIELDS,
  NAME_MAX,
  formatSkillMd,
  hashOf,
  isSkillName,
  parseFrontmatter,
  parseSkill,
  splitSkillMd,
};
