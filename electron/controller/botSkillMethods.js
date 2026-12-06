/**
 * botSkillMethods.js — bot skills for the bot controller (bot-skills PRD,
 * DASH-268), spread into botController like botLedgerMethods.
 *
 *   _resolveTools   a run's tools (_resolveToolsBase) plus its skills:
 *                   use_skill / read_skill_file and a short list of the
 *                   skills in its prompt notes. A bot with no skills gets
 *                   exactly what it got before.
 *   _skillTool      runs use_skill / read_skill_file for a bot: only the
 *                   skills its last run listed
 *   _skillLibrary   built-in skills (dash-core's skills/) and the user's
 *                   own (<userData>/skills), made on first use
 *
 * The skills themselves are electron/skills/; this is only the wiring.
 */
"use strict";

const os = require("os");
const path = require("path");
const {
  SKILLS_SERVER,
  handleSkillTool,
  skillsForRun,
} = require("../skills/skillTools");
const { SkillLibrary, defaultBuiltinDir } = require("../skills/skillLibrary");

/** The user's skills folder: <userData>/skills. */
function userSkillsDir() {
  try {
    const { app } = require("electron");
    return path.join(app.getPath("userData"), "skills");
  } catch (_e) {
    return null;
  }
}

/** A bot's dashboard team settings, or null. */
function teamOf(ctl, bot) {
  if (!bot || bot.workspaceId == null || bot.workspaceId === "") return null;
  try {
    return ctl._store.getTeamSettings(bot.workspaceId);
  } catch (_e) {
    return null;
  }
}

const methods = {
  _skillLibrary() {
    if (!this._skills) {
      this._skills = new SkillLibrary({
        builtinDir: defaultBuiltinDir(),
        userDir: userSkillsDir(),
      });
    }
    return this._skills;
  },

  async _resolveTools(bot, runOpts = {}) {
    const base = await this._resolveToolsBase(bot, runOpts);
    if (!this._skillsByBot) this._skillsByBot = new Map();
    if (!bot || (runOpts && runOpts.noTools)) return base;
    const run = skillsForRun(this._skillLibrary(), bot, teamOf(this, bot));
    for (const name of run.missing) {
      this._runWarning(bot, runOpts, {
        type: "warning",
        message: `The skill "${name}" isn't in your skills (or has a problem), so this run goes without it. Check Settings › Skills.`,
      });
    }
    if (!run.tools.length) {
      this._skillsByBot.delete(bot.id);
      return base;
    }
    this._skillsByBot.set(bot.id, run.names);
    const resolveServer = base.resolveServer || (() => null);
    return {
      ...base,
      tools: [...(base.tools || []), ...run.tools],
      resolveServer: (toolName) =>
        run.tools.some((t) => t.name === toolName)
          ? SKILLS_SERVER
          : resolveServer(toolName),
      notes: [...(base.notes || []), run.note],
    };
  },

  _skillTool(toolName, args, opts = {}) {
    const bot = (this._store && this._store.get(opts.botId)) || null;
    return handleSkillTool(
      this._skillLibrary(),
      {
        allowed: (this._skillsByBot && this._skillsByBot.get(opts.botId)) || [],
        team: teamOf(this, bot),
        home: os.homedir(),
        cache: opts.skillCache || null,
      },
      toolName,
      args,
    );
  },
};

/**
 * Settings › Skills IPC (DASH-269), once, from botController.init: the
 * handlers live in dash-core (like waitingBotChanges), so the host app
 * needs no change. Without Electron (tests) it does nothing.
 */
let ipcSet = false;
function setupSkillIpc(ctl) {
  if (ipcSet) return;
  let ipcMain = null;
  try {
    ({ ipcMain } = require("electron"));
  } catch (_e) {
    return;
  }
  if (!ipcMain || typeof ipcMain.handle !== "function") return;
  ipcSet = true;
  require("./skillController").registerSkillHandlers(
    (channel, fn) => ipcMain.handle(channel, fn),
    ctl,
  );
}

// Read by botController (internal servers, _callTool, init), never spread in.
Object.defineProperty(methods, "SKILLS_SERVER", {
  value: SKILLS_SERVER,
  enumerable: false,
});
Object.defineProperty(methods, "setupSkillIpc", {
  value: setupSkillIpc,
  enumerable: false,
});

module.exports = methods;
