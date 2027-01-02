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

const { setupOf } = require("../bots/setupChanges");
const os = require("os");
const path = require("path");
const {
  SKILLS_SERVER,
  handleSkillTool,
  skillsForRun,
} = require("../skills/skillTools");
const { SkillLibrary, defaultBuiltinDir } = require("../skills/skillLibrary");
const { without } = require("../skills/skillPlan");
const { isDashTeam, roleSpec } = require("../bots/dashTeam");
const { isOnTeam, asTeamMember } = require("../bots/teams");
const { LEAD_SKILLS } = require("../bots/leadBuiltIn");
const { copyTeamSettings } = require("../bots/teamCopy");

/** The user's skills folder: <userData>/skills. */
function userSkillsDir() {
  try {
    const { app } = require("electron");
    return path.join(app.getPath("userData"), "skills");
  } catch (_e) {
    return null;
  }
}

/**
 * A Dash team bot with its role's built-in skills (dashTeam.js `skills`),
 * or a team lead with every lead's (leadBuiltIn.js),
 * like its role's built-in instructions: Dash's, added at run time.
 */
function withRoleSkills(bot) {
  const own = Array.isArray(bot && bot.skills) ? bot.skills : [];
  if (bot && bot.role === "lead")
    return { ...bot, skills: [...LEAD_SKILLS, ...own] };
  if (!isDashTeam(bot)) return bot;
  const spec = roleSpec(bot.role);
  const role = (spec && Array.isArray(spec.skills) && spec.skills) || [];
  return role.length ? { ...bot, skills: [...role, ...own] } : bot;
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
  // ---- The checks library (DASH-350): checkLibraryController.js -------

  /** A team's manifest, its steps' library checks with it. */
  _teamManifest(opts) {
    const { buildTeamManifest } = require("../bots/teamManifest");
    const {
      withCarried,
      problemsOf,
    } = require("../registry/carriedConnections");
    return {
      ...buildTeamManifest({
        ...opts,
        providers: withCarried(opts.providers),
        library: this._libraryEntries(),
      }),
      connectionProblems: problemsOf(opts.bots, opts.providers),
    };
  },

  /** The library's entries once its IPC is set up; [] before (tests). */
  _libraryEntries() {
    const lib = this._checkLibraryController;
    if (!lib) return [];
    try {
      return lib.list();
    } catch (_e) {
      return [];
    }
  },

  /**
   * An installed team's library checks into the library, "came with" it,
   * its missing registry check packages installed, and its bots' steps
   * pointed at the new ids (AC14).
   */
  _installLibraryChecks(plan, created) {
    const lib = this._checkLibraryController;
    const has =
      (plan.checks && plan.checks.length) ||
      (plan.checkPackages && plan.checkPackages.length);
    if (!has || !lib) return;
    if (!this._checkLibrary) lib.list(); // its store opens with its first list
    const {
      installManifestChecks,
      relinkSteps,
    } = require("../checks/manifestChecks");
    const r = installManifestChecks({
      checks: plan.checks || [],
      checkPackages: plan.checkPackages || [],
      workflow: plan.name,
      store: this._checkLibrary,
      hasPackage: (ref) => !!this.getCheckPackage(ref),
    });
    for (const p of r.missing) {
      Promise.resolve(
        this.installCheckPackage(p.package, { version: p.version }),
      ).catch(() => {});
    }
    for (const role of Object.keys(created || {})) {
      const checks = relinkSteps(created[role].checks, r.ids);
      if (checks !== created[role].checks) {
        created[role] = this.save({ id: created[role].id, checks });
      }
    }
  },

  ...require("./botDryRunMethods"), // the Workflow's Dry run (DASH-349)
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
    const run = skillsForRun(
      this._skillLibrary(),
      withRoleSkills(bot),
      teamOf(this, bot),
      { home: os.homedir() },
    );
    for (const name of run.missing) {
      this._runWarning(bot, runOpts, {
        type: "warning",
        message: `The skill "${name}" isn't in your skills (or has a problem), so this run goes without it. Check Settings › Skills.`,
      });
    }
    // What this run has, so a conversation can be told what changed.
    const setup = setupOf({
      tools: base.tools || [],
      resolveServer: base.resolveServer,
      connectors: base.connectors || [],
      names: bot.mcpServers || [],
      providers: this._providerList ? this._providerList() : [],
      skills: run.skills,
    });
    const preloaded = run.preloaded.map((s) => s.name);
    if (!run.tools.length) {
      this._skillsByBot.delete(bot.id);
      return { ...base, setup, preloaded };
    }
    this._skillsByBot.set(bot.id, run.names);
    const resolveServer = base.resolveServer || (() => null);
    return {
      ...base,
      setup,
      preloaded,
      tools: [...(base.tools || []), ...run.tools],
      resolveServer: (toolName) =>
        run.tools.some((t) => t.name === toolName)
          ? SKILLS_SERVER
          : resolveServer(toolName),
      notes: [...(base.notes || []), run.note],
    };
  },

  /** Every tool call: a bot's own skills here, the rest as before. */
  _callTool(serverName, toolName, args, opts = {}) {
    if (serverName === SKILLS_SERVER) {
      return this._skillTool(toolName, args, opts);
    }
    return this._callToolBase(serverName, toolName, args, opts);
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
  /**
   * Name a team's workflow (kept in its team settings, read as
   * `workflowName`); "" or nothing clears it. Create's dashboard copy
   * brings the original's name (lead-workspace release 8).
   */
  setWorkflowName(workspaceId, name) {
    if (workspaceId === null || workspaceId === undefined) {
      return { error: "A workflow belongs to a dashboard's team." };
    }
    const clean = typeof name === "string" ? name.trim().slice(0, 120) : "";
    return this._store.setTeamSettings(workspaceId, {
      workflowName: clean || undefined,
    });
  },
  /** A copied dashboard's team gets the original's settings (teamCopy.js). */
  copyTeamSettings(fromId, toId, bots = []) {
    return copyTeamSettings(this, { fromId, toId, bots });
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
  // The team's workflow name: registered here too, so dash-electron needs
  // no change for it.
  const { BOTS_SET_WORKFLOW_NAME } = require("../events/botEvents");
  ipcMain.handle(BOTS_SET_WORKFLOW_NAME, (_e, msg) =>
    ctl.setWorkflowName(msg && msg.workspaceId, msg && msg.name),
  );
  const { BOTS_COPY_TEAM_SETTINGS } = require("../events/botEvents");
  ipcMain.handle(BOTS_COPY_TEAM_SETTINGS, (_e, msg) =>
    ctl.copyTeamSettings(msg && msg.fromId, msg && msg.toId, msg && msg.bots),
  );
  // What each bot of a team spent per period (DASH-334): here too.
  const { BOTS_SPENDING_FOR_PERIOD } = require("../events/botEvents");
  ipcMain.handle(BOTS_SPENDING_FOR_PERIOD, (_e, msg) =>
    ctl.spendingForPeriod(msg && msg.teamId, msg && msg.period),
  );
  // When each dashboard was last opened (the home screen): here too.
  require("./sessionController").registerRecentHandlers((channel, fn) =>
    ipcMain.handle(channel, fn),
  );
  // The workflow checks library (DASH-350): here too.
  require("./checkLibraryController").registerCheckLibraryHandlers(
    (channel, fn) => ipcMain.handle(channel, fn),
    ctl,
  );
  // Making a No AI bot (TEAM-018 AC38): here too.
  require("./stepBuilderController").registerStepBuilderHandlers(
    (channel, fn) => ipcMain.handle(channel, fn),
    ctl,
  );
  // The pictures a job keeps (CHK-009): here too.
  require("./pictureMethods").registerPictureHandlers(
    (channel, fn) => ipcMain.handle(channel, fn),
    ctl,
  );
  // A job waiting for a folder: Wait for it / Start anyway (DASH-330).
  require("./folderWaitMethods").registerFolderWaitHandlers(
    (channel, fn) => ipcMain.handle(channel, fn),
    ctl,
  );
  // Messages to the user (TEAM-018 AC31, AC33): here too.
  require("./messageMethods").registerMessageHandlers(
    (channel, fn) => ipcMain.handle(channel, fn),
    ctl,
  );
  // The Workflow's Dry run (DASH-349): here too.
  const { BOTS_DRY_RUN } = require("../events/botEvents");
  ipcMain.handle(BOTS_DRY_RUN, (_e, msg) =>
    ctl.dryRun(msg && msg.workspaceId, (msg && msg.opts) || {}),
  );
}

const sameName = (a, b) =>
  String(a || "")
    .trim()
    .toLowerCase() ===
  String(b || "")
    .trim()
    .toLowerCase();

/**
 * The user's bots called `name`: on `dashboardId` when it has one there,
 * else every one with that name (never a lead or a Dash team role).
 */
function botsNamed(ctl, name, dashboardId) {
  const all = ctl._store
    .list()
    .filter((b) => b && b.role !== "lead" && !isDashTeam(b))
    .filter((b) => sameName(b.name, name));
  if (dashboardId != null) {
    // On that dashboard's team, as it runs there (DASH-347).
    const here = all
      .filter((b) => isOnTeam(b, dashboardId))
      .map((b) => asTeamMember(b, dashboardId));
    if (here.length) return here;
  }
  return all;
}

/**
 * Skills in Create (DASH-270): what a plan build's skill steps call
 * (skills/skillPlan.js runSkillStep).
 */
function planSkillDeps(ctl) {
  const changed = () => {
    if (typeof ctl._notifyListChanged === "function") ctl._notifyListChanged();
  };
  return {
    makeSkill({ name, description, body, update }) {
      const lib = ctl._skillLibrary();
      const has = lib.list().some((s) => s.name === name);
      if (has && !update) {
        return {
          problems: [
            `There's already a skill called "${name}": change it instead, or give the new one another name.`,
          ],
        };
      }
      if (!has && update) {
        return { problems: [`There's no skill called "${name}" to change.`] };
      }
      const r = lib.save({ name, description, body });
      return r.problems ? { problems: r.problems } : { skill: r.skill };
    },
    attachSkill({ name, bots = [], team = false, dashboardId = null }) {
      const attached = [];
      const missing = [];
      for (const botName of bots) {
        const found = botsNamed(ctl, botName, dashboardId);
        if (!found.length) {
          missing.push(botName);
          continue;
        }
        for (const b of found) {
          const own = Array.isArray(b.skills) ? b.skills : [];
          if (!own.includes(name)) {
            ctl._store.update(b.id, { skills: [...own, name] });
          }
          attached.push(b.name);
        }
      }
      let teamDone = false;
      if (team) {
        if (dashboardId == null)
          missing.push("the team (the plan names no dashboard)");
        else {
          const now =
            (teamOf(ctl, { workspaceId: dashboardId }) || {}).skills || [];
          ctl._store.setTeamSettings(dashboardId, {
            skills: now.includes(name) ? now : [...now, name],
          });
          teamDone = true;
        }
      }
      changed();
      return { attached, missing, team: teamDone };
    },
    trimInstructions({ name, replaces = {}, dashboardId = null }) {
      const trimmed = [];
      const notFound = [];
      for (const [botName, quote] of Object.entries(replaces || {})) {
        const found = botsNamed(ctl, botName, dashboardId);
        let any = false;
        for (const b of found) {
          const next = without(b.instructions, quote);
          if (next === null) continue;
          ctl._store.update(b.id, {
            // All of it was the skill's: one line points there.
            instructions:
              next.trim() ||
              `Load the ${name} skill with use_skill and follow it.`,
          });
          any = true;
        }
        (any ? trimmed : notFound).push(botName);
      }
      changed();
      return { trimmed, notFound };
    },
  };
}

/** The Planner's view of skills and bots (role tools list_skills, read_bot). */
function roleSkillDeps(ctl) {
  return {
    listSkills: () =>
      ctl
        ._skillLibrary()
        .list()
        .map((s) => ({
          name: s.name,
          description: s.description || "",
          source: s.source,
          problems: s.problems || [],
        })),
    readBot: (name, dashboardId = null) => {
      const found = botsNamed(ctl, name, dashboardId);
      return found.map((b) => ({
        name: b.name,
        dashboard:
          b.workspaceId != null && typeof ctl._dashboardName === "function"
            ? ctl._dashboardName(b.workspaceId)
            : null,
        instructions: b.instructions || "",
        skills: Array.isArray(b.skills) ? b.skills : [],
      }));
    },
  };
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
Object.defineProperty(methods, "planSkillDeps", {
  value: planSkillDeps,
  enumerable: false,
});
Object.defineProperty(methods, "roleSkillDeps", {
  value: roleSkillDeps,
  enumerable: false,
});

module.exports = methods;
// For its test: not a controller method.
Object.defineProperty(module.exports, "withRoleSkills", {
  value: withRoleSkills,
  enumerable: false,
});
