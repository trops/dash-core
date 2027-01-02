/**
 * skillController.js — Settings › Skills (bot-skills PRD, DASH-269): list
 * the skills with who uses them, make and change your own, import a skill
 * folder, delete one, and give a team its skills.
 *
 * Built on botController's SkillLibrary and BotStore. `registerSkillHandlers`
 * wires the IPC channels (events/skillEvents.js); botController's init calls
 * it with ipcMain.handle (botSkillMethods.setupSkillIpc), like
 * waitingBotChanges, so dash-electron needs no change.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { parseSkill, isSkillName } = require("../skills/skillFormat");
const { SKILL_FILE } = require("../skills/skillLibrary");
const { skillUsage } = require("../skills/skillUsage");
const { sharedFolder } = require("../utils/dataFolders");
const {
  SKILLS_LIST,
  SKILLS_GET,
  SKILLS_SAVE,
  SKILLS_REMOVE,
  SKILLS_IMPORT,
  SKILLS_PREVIEW,
  SKILLS_SET_TEAM,
  SKILLS_FIND_SHARED,
  SKILLS_EXTRACT,
  SKILLS_SUGGESTIONS,
  SKILLS_SUGGESTION_ACT,
  SKILLS_CHANGED,
} = require("../events/skillEvents");
const { suggestionsFor, actOn } = require("../skills/skillSuggestions");

/** Suggestions come from this profile's runs: kept in its own folder, even
 * when its skills are another profile's. */
const ownSuggestions = (userDir) =>
  sharedFolder("skills")
    ? path.join(require("electron").app.getPath("userData"), "skills")
    : userDir;
const { findShared } = require("../skills/sharedText");
const { without } = require("../skills/skillPlan");
const { isDashTeam } = require("../bots/dashTeam");

/** What a bot keeps when all its instructions became a skill. */
const pointerTo = (name) =>
  `Load the ${name} skill with use_skill and follow it.`;

/** A skill as the UI sees it: no folder paths. */
function shown(s, usage) {
  const u = (usage && usage[s.name]) || { bots: [], teams: [], loads: 0 };
  return {
    name: s.name,
    description: s.description || "",
    body: s.body || "",
    version: s.version || null,
    needs: s.needs || [],
    hash: s.hash || null,
    source: s.source,
    readOnly: !!s.readOnly,
    problems: s.problems || [],
    ignored: s.ignored || [],
    usedBy: u.bots,
    teams: u.teams,
    loads30d: u.loads,
  };
}

function createSkillController(bots) {
  const lib = () => bots._skillLibrary();
  const store = () => bots._store;
  const changed = () => {
    if (typeof bots._broadcast === "function") {
      bots._broadcast(SKILLS_CHANGED, {});
    }
    if (typeof bots._notifyListChanged === "function") {
      bots._notifyListChanged();
    }
  };
  const usage = () => {
    const s = store();
    if (!s) return {};
    return skillUsage({
      bots: s.list(),
      teams: s.listTeamSettings(),
      runsOf: (id) => s.getRuns(id),
      dashboardName: (ws) =>
        typeof bots._dashboardName === "function"
          ? bots._dashboardName(ws)
          : null,
    });
  };

  /** Take a deleted skill off every bot and team that has it. */
  const detach = (name) => {
    const s = store();
    let n = 0;
    for (const bot of s.list()) {
      if (Array.isArray(bot.skills) && bot.skills.includes(name)) {
        s.update(bot.id, { skills: bot.skills.filter((x) => x !== name) });
        n++;
      }
    }
    for (const [ws, team] of Object.entries(s.listTeamSettings())) {
      if (Array.isArray(team.skills) && team.skills.includes(name)) {
        s.setTeamSettings(ws, {
          skills: team.skills.filter((x) => x !== name),
          ...(Array.isArray(team.skillsAlways)
            ? { skillsAlways: team.skillsAlways.filter((x) => x !== name) }
            : {}),
        });
        n++;
      }
    }
    return n;
  };

  return {
    /** Every skill, built-in first, with who uses it. */
    list() {
      const u = usage();
      return lib()
        .list()
        .map((s) => shown(s, u));
    },

    get(name) {
      const s = lib()
        .list()
        .find((x) => x.name === name);
      return s ? shown(s, usage()) : null;
    },

    /**
     * Make or change a skill of yours.
     * @returns {{ skill }|{ problems: string[] }}
     */
    save(def) {
      const r = lib().save(def || {});
      if (r.problems) return { problems: r.problems };
      changed();
      return { skill: this.get(r.skill.name) };
    },

    /**
     * Delete a skill of yours. One that bots or teams use is only deleted
     * with `detach` (it's taken off them too).
     * @returns {{ removed: boolean, detached?: number, usedBy?, error? }}
     */
    remove(name, { detach: doDetach = false } = {}) {
      const u = usage()[name];
      const using = u ? u.bots.length + u.teams.length : 0;
      if (using && !doDetach) {
        return {
          removed: false,
          usedBy: u.bots,
          teams: u.teams,
          error: `${name} is used by ${using === 1 ? "1 bot or team" : `${using} bots and teams`}.`,
        };
      }
      const r = lib().remove(name);
      if (!r.removed) return r;
      const detached = doDetach ? detach(name) : 0;
      changed();
      return { removed: true, detached };
    },

    /**
     * What a skill folder holds, read only (the Create window's file way):
     * its SKILL.md's name and when to use it, its files (at most 50, links
     * left out), and why it can't be imported, if it can't.
     * @returns {{ skill: { name, description }|null, files: string[],
     *   problems: string[], folder: string }}
     */
    previewFolder(dir) {
      const folder = path.basename(String(dir || ""));
      const files = [];
      const walk = (d, rel) => {
        let entries = [];
        try {
          entries = fs.readdirSync(d, { withFileTypes: true });
        } catch (_e) {
          return;
        }
        for (const e of entries) {
          if (files.length >= 50) return;
          if (e.isSymbolicLink() || e.name.startsWith(".")) continue;
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) walk(path.join(d, e.name), r);
          else if (e.isFile()) files.push(r);
        }
      };
      walk(String(dir || ""), "");
      let md;
      try {
        md = fs.readFileSync(path.join(dir, SKILL_FILE), "utf8");
      } catch (_e) {
        return {
          skill: null,
          files,
          folder,
          problems: [`There's no ${SKILL_FILE} in that folder.`],
        };
      }
      const { skill, problems } = parseSkill(md, { folder });
      const taken =
        skill &&
        lib()
          .list()
          .some((s) => s.name === skill.name);
      return {
        skill: skill
          ? { name: skill.name, description: skill.description || "" }
          : null,
        files,
        folder,
        problems: [
          ...(problems || []),
          ...(taken
            ? [
                `You already have a skill called "${skill.name}". Delete or rename it first.`,
              ]
            : []),
        ],
      };
    },

    /**
     * Copy a skill folder (with a SKILL.md) into your skills. Nothing is
     * copied if it can't be used or its name is taken.
     * @returns {{ skill }|{ problems: string[] }}
     */
    importFolder(dir) {
      const folder = path.basename(String(dir || ""));
      let md;
      try {
        md = fs.readFileSync(path.join(dir, SKILL_FILE), "utf8");
      } catch (_e) {
        return { problems: [`There's no ${SKILL_FILE} in that folder.`] };
      }
      const { skill, problems } = parseSkill(md, { folder });
      if (!skill) return { problems };
      if (
        lib()
          .list()
          .some((s) => s.name === skill.name)
      ) {
        return {
          problems: [
            `You already have a skill called "${skill.name}". Delete or rename it first.`,
          ],
        };
      }
      const dest = path.join(lib().userDir, skill.name);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.cpSync(dir, dest, {
        recursive: true,
        // Never follow links out of the folder.
        filter: (src) => !fs.lstatSync(src).isSymbolicLink(),
      });
      changed();
      return { skill: this.get(skill.name) };
    },

    /**
     * Text two or more of the user's bots share (Save as skill, DASH-272):
     * each group with every bot's own copy, biggest saving first.
     */
    findShared() {
      const bots = store()
        .list()
        .filter((b) => b && b.role !== "lead" && !isDashTeam(b));
      return findShared(bots);
    },

    /**
     * Save as skill (DASH-272): save the skill, give it to each bot, and
     * take that bot's copy (`remove`, its exact words) out of its
     * instructions. Nothing changes when the skill can't be saved.
     * @param {{ name, description, body, bots: Array<{ id, remove? }> }} def
     * @returns {{ skill, bots: Array<{ id, name, attached, trimmed }> }|
     *   { problems: string[] }}
     */
    extract(def) {
      const d = def || {};
      const has = lib()
        .list()
        .some((s) => s.name === d.name);
      if (has) {
        return {
          problems: [
            `There's already a skill called "${d.name}": pick another name.`,
          ],
        };
      }
      const saved = lib().save({
        name: d.name,
        description: d.description,
        body: d.body,
      });
      if (saved.problems) return { problems: saved.problems };
      const out = [];
      for (const want of Array.isArray(d.bots) ? d.bots : []) {
        const bot = store()
          .list()
          .find((b) => b.id === (want && want.id));
        if (!bot || bot.role === "lead" || isDashTeam(bot)) continue;
        const own = Array.isArray(bot.skills) ? bot.skills : [];
        const patch = own.includes(d.name) ? {} : { skills: [...own, d.name] };
        // Its copy, or its paragraphs one by one: each must be there.
        const quotes = Array.isArray(want.remove)
          ? want.remove
          : want.remove
            ? [want.remove]
            : [];
        let next = quotes.length ? String(bot.instructions || "") : null;
        for (const q of quotes) {
          next = next === null ? null : without(next, q);
        }
        // All of it was the skill's: it keeps one line that points there
        // (a bot needs instructions).
        if (next !== null) {
          patch.instructions = next.trim() || pointerTo(d.name);
        }
        if (Object.keys(patch).length) {
          try {
            store().update(bot.id, patch);
          } catch (e) {
            out.push({
              id: bot.id,
              name: bot.name,
              attached: false,
              trimmed: false,
              error: (e && e.message) || String(e),
            });
            continue;
          }
        }
        out.push({
          id: bot.id,
          name: bot.name,
          attached: true,
          trimmed: next !== null,
        });
      }
      changed();
      return { skill: this.get(d.name), bots: out };
    },

    /** Suggested skills (DASH-273): open ones and ones you acted on. */
    suggestions() {
      return suggestionsFor({
        dir: ownSuggestions(lib().userDir),
        bots: store().list(),
        runsOf: (id) => store().getRuns(id),
      });
    },

    /** Start (making a skill for it) or dismiss a suggestion. */
    actOnSuggestion(key, action) {
      const r = actOn({
        dir: ownSuggestions(lib().userDir),
        key,
        action,
        bots: store().list(),
      });
      changed();
      return r;
    },

    /**
     * A team's skills (every bot on the dashboard gets them), and which of
     * them every run loads up front (DASH-334, Dashboard settings › Team's
     * Always load: `skillsAlways`, like a bot's own `alwaysSkills`).
     * `always` left out keeps the ones already set that are still on the
     * team.
     */
    setTeamSkills(workspaceId, names, always) {
      if (workspaceId == null || workspaceId === "") {
        return { error: "Which team?" };
      }
      const list = Array.isArray(names) ? names : [];
      const bad = list.filter((n) => !isSkillName(n));
      if (bad.length) return { error: `Not skill names: ${bad.join(", ")}` };
      const skills = [...new Set(list)];
      const before = store().getTeamSettings(workspaceId) || {};
      const want = Array.isArray(always)
        ? always
        : Array.isArray(before.skillsAlways)
          ? before.skillsAlways
          : [];
      const skillsAlways = [...new Set(want)].filter((n) => skills.includes(n));
      const team = store().setTeamSettings(workspaceId, {
        skills,
        skillsAlways,
      });
      changed();
      return { skills: team.skills, always: team.skillsAlways };
    },
  };
}

/**
 * Wire the skills IPC channels.
 * @param {(channel: string, fn: Function) => void} handle  ipcMain.handle
 * @param {object} bots  botController
 */
function registerSkillHandlers(handle, bots) {
  const ctl = createSkillController(bots);
  handle(SKILLS_LIST, () => ctl.list());
  handle(SKILLS_GET, (_e, msg) => ctl.get(msg && msg.name));
  handle(SKILLS_SAVE, (_e, msg) => ctl.save(msg && msg.skill));
  handle(SKILLS_REMOVE, (_e, msg) =>
    ctl.remove(msg && msg.name, { detach: !!(msg && msg.detach) }),
  );
  handle(SKILLS_IMPORT, (_e, msg) => ctl.importFolder(msg && msg.dir));
  handle(SKILLS_PREVIEW, (_e, msg) => ctl.previewFolder(msg && msg.dir));
  handle(SKILLS_FIND_SHARED, () => ctl.findShared());
  handle(SKILLS_EXTRACT, (_e, msg) => ctl.extract(msg && msg.skill));
  handle(SKILLS_SUGGESTIONS, () => ctl.suggestions());
  handle(SKILLS_SUGGESTION_ACT, (_e, msg) =>
    ctl.actOnSuggestion(msg && msg.key, msg && msg.action),
  );
  handle(SKILLS_SET_TEAM, (_e, msg) =>
    ctl.setTeamSkills(
      msg && msg.workspaceId,
      msg && msg.names,
      msg ? msg.always : undefined,
    ),
  );
  return ctl;
}

module.exports = { createSkillController, registerSkillHandlers };
