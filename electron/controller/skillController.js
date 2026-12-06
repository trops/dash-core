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
const {
  SKILLS_LIST,
  SKILLS_GET,
  SKILLS_SAVE,
  SKILLS_REMOVE,
  SKILLS_IMPORT,
  SKILLS_SET_TEAM,
  SKILLS_CHANGED,
} = require("../events/skillEvents");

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

    /** A team's skills (every bot on the dashboard gets them). */
    setTeamSkills(workspaceId, names) {
      if (workspaceId == null || workspaceId === "") {
        return { error: "Which team?" };
      }
      const list = Array.isArray(names) ? names : [];
      const bad = list.filter((n) => !isSkillName(n));
      if (bad.length) return { error: `Not skill names: ${bad.join(", ")}` };
      const team = store().setTeamSettings(workspaceId, {
        skills: [...new Set(list)],
      });
      changed();
      return { skills: team.skills };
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
  handle(SKILLS_SET_TEAM, (_e, msg) =>
    ctl.setTeamSkills(msg && msg.workspaceId, msg && msg.names),
  );
  return ctl;
}

module.exports = { createSkillController, registerSkillHandlers };
