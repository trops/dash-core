/**
 * botShareMethods.js — a team or bot going out of Dash: the team file and
 * what the registry gets, spread into botController like botSkillMethods.
 * A connection only this Mac can run stops both.
 */
"use strict";

const { teamOf } = require("../bots/teams");
const { isLead } = require("../bots/teamLeads");
const { buildBotPackage } = require("../bots/botPackage");
const { problemsOf, withCarried } = require("../registry/carriedConnections");
const { saveTeamFile } = require("./teamFiles");

const stopped = (connectionProblems) => ({
  error: connectionProblems.map((p) => p.text).join(" "),
  connectionProblems,
});

module.exports = {
  /**
   * Export a dashboard's team to a `.team.json` the user saves (bot-teams
   * TEAM-006, slice 1). The lead is left out; `notIncluded` lists anything
   * that couldn't travel (widget triggers, providers of unknown type).
   */
  async exportTeam(workspaceId, { name, description } = {}) {
    const bots = teamOf(this._store.list(), workspaceId);
    const { manifest, notIncluded, connectionProblems } = this._teamManifest({
      name,
      description,
      bots,
      providers: this._providerList(),
      // Its widget triggers and result listeners go along (5a).
      dashboardId: workspaceId,
      workspace: this._loadWorkspace(workspaceId),
      // Its settings travel, never their values (DASH-57).
      settings: this.teamValues(workspaceId).declared,
      usesHandoffs: this.usesHandoffs(workspaceId),
    });
    if (!manifest.members.length) {
      return { saved: false, error: "This dashboard has no bots to export." };
    }
    if (connectionProblems.length) return { saved: false, connectionProblems };
    const result = await saveTeamFile(this._getMainWindow(), manifest, name);
    return { ...result, notIncluded, members: manifest.members.length };
  },

  /**
   * What would be published (TEAM-006 slice 3a): a dashboard's team
   * (`kind: "team"`) or one bot (`kind: "bot"`). Built here from the
   * stored bots — the renderer only shows it.
   */
  _publishable({ kind, workspaceId, botId, name }) {
    if (kind === "team") {
      const bots = teamOf(this._store.list(), workspaceId);
      const { manifest, notIncluded, connectionProblems } = this._teamManifest({
        name,
        bots,
        providers: this._providerList(),
        settings: this.teamValues(workspaceId).declared,
        usesHandoffs: this.usesHandoffs(workspaceId),
      });
      if (!manifest.members.length) {
        return { error: "This dashboard has no bots to publish." };
      }
      if (connectionProblems.length) return stopped(connectionProblems);
      const last = this._store.getTeamSettings(workspaceId).published || null;
      return { pkg: manifest, notIncluded, last, defaultName: name };
    }
    const bot = this._store.get(botId);
    if (!bot) return { error: "That bot no longer exists." };
    if (isLead(bot)) return { error: "A team lead can't be published." };
    const providers = this._providerList();
    const problems = problemsOf([bot], providers);
    if (problems.length) return stopped(problems);
    const { pkg, notIncluded } = buildBotPackage({
      bot,
      providers: withCarried(providers),
    });
    return {
      pkg,
      notIncluded,
      last: bot.published || null,
      defaultName: bot.name,
    };
  },
};
