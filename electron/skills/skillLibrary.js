/**
 * skillLibrary.js — where bot skills live (bot-skills PRD, DASH-268).
 *
 *   built-in  dash-core's own skills/ folder (ships in the npm package),
 *             read-only, updated with the app
 *   yours     <userData>/skills/<name>/SKILL.md, made in Dash or copied in;
 *             real files, so they can be edited outside Dash and kept in git
 *
 * A name is one skill: a skill of yours can't take a built-in's name (it's
 * listed with that problem and never loaded). A folder whose SKILL.md can't
 * be read is listed with its problems, so the user sees why it isn't used.
 *
 * The file system is injected (`fs`, `path`) for tests; nothing here knows
 * about Electron.
 */
"use strict";

const nodeFs = require("fs");
const nodePath = require("path");
const {
  BUILTIN_BODY_LIMIT,
  formatSkillMd,
  isSkillName,
  parseSkill,
} = require("./skillFormat");

const SKILL_FILE = "SKILL.md";
/** The most read_skill_file returns from one file (bytes). */
const FILE_LIMIT = 64 * 1024;

/**
 * The built-in skills folder: dash-core's skills/, found from this file
 * whether it runs from source (electron/skills) or the bundle
 * (dist/electron).
 */
function defaultBuiltinDir({ fs = nodeFs, path = nodePath } = {}) {
  const candidates = [
    path.join(__dirname, "..", "..", "skills"),
    path.join(__dirname, "..", "skills"),
  ];
  for (const c of candidates) {
    try {
      if (fs.statSync(c).isDirectory()) return c;
    } catch (_e) {
      // try the next
    }
  }
  return null;
}

class SkillLibrary {
  /**
   * @param {{ builtinDir?: string|null, userDir: string, fs?, path? }} opts
   */
  constructor({ builtinDir = null, userDir, fs = nodeFs, path = nodePath }) {
    this._builtinDir = builtinDir;
    this._userDir = userDir;
    this._fs = fs;
    this._path = path;
  }

  /** The folder skills of yours are saved in. */
  get userDir() {
    return this._userDir;
  }

  _folders(dir) {
    if (!dir) return [];
    let names;
    try {
      names = this._fs.readdirSync(dir);
    } catch (_e) {
      return [];
    }
    return names
      .filter((n) => !n.startsWith("."))
      .filter((n) => {
        try {
          return this._fs
            .statSync(this._path.join(dir, n, SKILL_FILE))
            .isFile();
        } catch (_e) {
          return false;
        }
      })
      .sort();
  }

  _read(dir, folder, source) {
    const file = this._path.join(dir, folder, SKILL_FILE);
    let md;
    try {
      md = this._fs.readFileSync(file, "utf8");
    } catch (e) {
      return {
        name: folder,
        source,
        problems: [`Its SKILL.md can't be read: ${e.message}`],
      };
    }
    const { skill, problems, ignored } = parseSkill(md, {
      folder,
      ...(source === "built-in" ? { limit: BUILTIN_BODY_LIMIT } : {}),
    });
    if (!skill) return { name: folder, source, problems, ignored };
    return {
      ...skill,
      source,
      readOnly: source === "built-in",
      dir: this._path.join(dir, folder),
      ignored,
      problems: [],
    };
  }

  /**
   * Every skill, built-in first, each with its problems (empty when usable).
   * @returns {object[]}
   */
  list() {
    const out = [];
    const builtinNames = new Set();
    for (const f of this._folders(this._builtinDir)) {
      const s = this._read(this._builtinDir, f, "built-in");
      builtinNames.add(s.name);
      out.push(s);
    }
    for (const f of this._folders(this._userDir)) {
      const s = this._read(this._userDir, f, "yours");
      if (builtinNames.has(s.name)) {
        out.push({
          ...s,
          problems: [
            ...(s.problems || []),
            `"${s.name}" is the name of a built-in skill; rename this one.`,
          ],
        });
        continue;
      }
      out.push(s);
    }
    return out;
  }

  /**
   * One usable skill (with its body), or null.
   * @param {string} name
   */
  get(name) {
    if (!isSkillName(name)) return null;
    const s = this.list().find((x) => x.name === name);
    return s && !(s.problems && s.problems.length) ? s : null;
  }

  /**
   * One file in a skill's folder (references/…), fenced to that folder.
   * @returns {{ text: string, truncated: boolean }|{ error: string }}
   */
  readFile(name, rel) {
    const skill = this.get(name);
    if (!skill) return { error: `There's no skill "${name}".` };
    const clean = String(rel || "").replace(/^[/\\]+/, "");
    if (!clean) return { error: "Say which file, e.g. references/setup.md." };
    const full = this._path.resolve(skill.dir, clean);
    const root = this._path.resolve(skill.dir) + this._path.sep;
    if (!full.startsWith(root)) {
      return { error: `"${rel}" isn't in the skill's folder.` };
    }
    let buf;
    try {
      buf = this._fs.readFileSync(full);
    } catch (_e) {
      return { error: `The skill "${name}" has no file "${clean}".` };
    }
    const truncated = buf.length > FILE_LIMIT;
    return {
      text: buf.slice(0, FILE_LIMIT).toString("utf8"),
      truncated,
    };
  }

  /**
   * Save a skill of yours (new or changed). Refuses a built-in's name and a
   * skill that wouldn't be usable.
   * @param {{ name, description, body, version?, needs? }} def
   * @returns {{ skill: object }|{ problems: string[] }}
   */
  save(def) {
    const md = formatSkillMd(def || {});
    const { skill, problems } = parseSkill(md, {
      folder: def && def.name,
    });
    if (!skill) return { problems };
    const builtin = this._folders(this._builtinDir);
    if (builtin.includes(skill.name)) {
      return {
        problems: [
          `"${skill.name}" is a built-in skill; built-in skills can't be changed. Save yours under another name.`,
        ],
      };
    }
    const dir = this._path.join(this._userDir, skill.name);
    this._fs.mkdirSync(dir, { recursive: true });
    this._fs.writeFileSync(this._path.join(dir, SKILL_FILE), md, "utf8");
    return { skill: this.get(skill.name) };
  }

  /**
   * Delete a skill of yours (its whole folder). Built-in skills can't be.
   * @returns {{ removed: boolean, error?: string }}
   */
  remove(name) {
    if (!isSkillName(name)) return { removed: false, error: "No such skill." };
    if (this._folders(this._builtinDir).includes(name)) {
      return { removed: false, error: "Built-in skills can't be deleted." };
    }
    const dir = this._path.join(this._userDir, name);
    if (!this._folders(this._userDir).includes(name)) {
      return { removed: false, error: `There's no skill "${name}".` };
    }
    this._fs.rmSync(dir, { recursive: true, force: true });
    return { removed: true };
  }
}

module.exports = {
  FILE_LIMIT,
  SKILL_FILE,
  SkillLibrary,
  defaultBuiltinDir,
};
