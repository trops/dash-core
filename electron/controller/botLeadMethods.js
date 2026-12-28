/**
 * botLeadMethods.js — dashboards' team leads for the bot controller
 * (bot-teams TEAM-002, DASH-341, screen map 27–29):
 *
 *   ensureLead        a dashboard has its lead (made, given back or renamed)
 *   ensureEveryLead   every saved dashboard has one (Dash's start, a profile
 *                     switch: the migration)
 *   _onDashboardSaved a new dashboard gets its lead when it's saved
 *   setLeadEnabled    turn a dashboard's lead off (Team page) or on
 *   _leadAskDashTeam  a lead's build request goes to the Dash Lead
 *
 * Spread into botController; `this` is the controller.
 */
"use strict";

const { followSwappedTriggers } = require("../bots/swappedTriggers");
const { planEnsureLead } = require("../bots/teamLeads");
const { setLeadEnabledIn } = require("../bots/leadToggle");
const { helperFor } = require("../bots/leadBuiltIn");
const { dashTeamBot } = require("../bots/dashTeam");
const { planLost } = require("../bots/teamPlan");
const {
  dashLeadRequest,
  leadHandoffResult,
} = require("../bots/dashLeadHandoff");
const profileMembership = require("../profile/profileMembership");
const grantStore = require("../mcp/grantedPermissions");

module.exports = {
  /**
   * Make sure a dashboard has its (idle) lead. Idempotent. Every dashboard
   * has one (DASH-341); the auto-create switch is gone. A lead the user
   * turned off stays off unless `force` (turning it on).
   * @returns {{ lead: object|null, created: boolean, reason?: string }}
   */
  ensureLead({ workspaceId, dashboardName, force = false } = {}) {
    let providers = [];
    try {
      const win = this._getMainWindow();
      providers =
        (this._providers.listProviders(win, this._appId) || {}).providers || [];
    } catch (_e) {
      // No providers → the lead uses Claude Code.
    }
    const plan = planEnsureLead({
      bots: this._store.list(),
      workspaceId,
      dashboardName,
      // A lead renames from the saved name only — never one being typed.
      savedDashboardName: this._dashboardName(workspaceId),
      teamSettings: this._store.getTeamSettings(workspaceId),
      providers,
      force,
    });
    if (plan.action === "restore") {
      const lead = this._store.update(plan.id, plan.patch);
      if (this._appId)
        profileMembership.addToActive(this._appId, "bots", lead.id);
      return { lead, created: false, reason: "restored" };
    }
    if (plan.action !== "create") {
      // A lead from a profile or an older Dash may still hold a copy of its
      // built-in instructions.
      if (plan.lead) this.layerInstructionsOnce();
      // Its dashboard was renamed: a lead with Dash's own name follows it.
      // One from before avatars gets its character (NAV-014).
      const patch = {
        ...plan.rename,
        ...(plan.avatar ? { avatar: plan.avatar } : {}),
      };
      if (plan.lead && Object.keys(patch).length) {
        try {
          plan.lead = this._store.update(plan.lead.id, patch);
        } catch (_e) {
          // Tried again the next time the dashboard opens or is saved.
        }
      }
      // Opening a dashboard in a profile brings its lead along.
      if (plan.lead && this._appId) {
        profileMembership.addToActive(this._appId, "bots", plan.lead.id);
      }
      return { lead: plan.lead || null, created: false, reason: plan.reason };
    }
    const lead = this._store.create(plan.definition);
    if (this._appId)
      profileMembership.addToActive(this._appId, "bots", lead.id);
    return { lead, created: true };
  },

  /**
   * A dashboard was saved: it has its lead (DASH-341), and bots that start
   * on a swapped widget's events start on the new one's (US-013).
   */
  _onDashboardSaved({ id, name, swapped = [] } = {}) {
    if (this._store) followSwappedTriggers(this._store, id, swapped);
    try {
      return this.ensureLead({ workspaceId: id, dashboardName: name });
    } catch (_e) {
      // Made the next time the dashboard opens or Dash starts.
      return null;
    }
  },

  /**
   * Every saved dashboard of the active profile has its lead (DASH-341, the
   * migration): run when Dash starts and after a profile switch.
   * @returns {number} how many leads were made or given back
   */
  ensureEveryLead() {
    let made = 0;
    let dashboards = [];
    try {
      const workspaceController = require("./workspaceController");
      dashboards =
        (
          workspaceController.listWorkspacesForApplication(
            this._getMainWindow ? this._getMainWindow() : null,
            this._appId,
          ) || {}
        ).workspaces || [];
    } catch (_e) {
      dashboards = [];
    }
    for (const ws of dashboards) {
      if (!ws || ws.id == null) continue;
      try {
        const r = this.ensureLead({
          workspaceId: ws.id,
          dashboardName: ws.name || ws.label,
        });
        if (r && (r.created || r.reason === "restored")) made += 1;
        if (r && r.lead)
          this._giveLeadWorkToHelper(r.lead.id, ws.name || ws.label);
      } catch (_e) {
        // One dashboard mustn't stop the rest; it gets its lead on open.
      }
    }
    return made;
  },

  /**
   * A lead from an older Dash with connections or skills: a bot on its
   * dashboard takes them over (TEAM-002 AC12). The lead keeps them when the
   * bot can't be made; a bot whose lead couldn't be changed goes again.
   * @returns {object|null} the bot made
   */
  _giveLeadWorkToHelper(leadId, dashboardName) {
    const lead = this._store.get(leadId);
    const plan = helperFor(lead, {
      dashboardName,
      names: this._store.list().map((b) => b.name),
    });
    if (!plan) return null;
    const helper = this._store.create(plan.helper);
    try {
      this._store.update(lead.id, plan.leadPatch);
    } catch (err) {
      this._store.delete(helper.id);
      throw err;
    }
    if (this._appId)
      profileMembership.addToActive(this._appId, "bots", helper.id);
    return helper;
  },

  /**
   * Turn a dashboard's lead off (the Team page's lead tile, DASH-337 D8c;
   * keeps a lead with your instructions as a team bot, DASH-320) or on.
   * John kept this when leads became mandatory (DASH-341, 2026-12-19).
   */
  setLeadEnabled({ workspaceId, enabled, dashboardName } = {}) {
    return setLeadEnabledIn(
      this,
      { workspaceId, enabled, dashboardName },
      grantStore,
    );
  },

  /**
   * team_ask_dash_team: a dashboard's lead passes a build request to the
   * Dash Lead (DASH-341; before, it asked the Planner or the Scout itself),
   * in the user's words, with its dashboard. The Dash Lead decides who on
   * the Dash team plans it (_askRole: answer only, counted with the lead's
   * other hand-offs). The Planner's plan in that run comes back to the lead,
   * on its dashboard, so the plan and Yes, build it show in the lead's
   * conversation. Stopping the lead stops the Dash Lead.
   */
  async _leadAskDashTeam(lead, _role, request) {
    const target = dashTeamBot(this._store.list(), "dashlead");
    const id = lead && lead.workspaceId != null ? String(lead.workspaceId) : "";
    const dashboard = id
      ? this._dashboardsWithBots().find((d) => d.id === id) || null
      : null;
    // Stopping the lead stops the Dash Lead — only a run it really started
    // (a busy Dash Lead isn't asked; _askRole says so).
    if (!this._leadAsked) this._leadAsked = new Map();
    const asked = this._leadAsked.get(lead.id) || new Set();
    const tracked =
      !!target && !this._runner.isRunning(target.id) && !asked.has(target.id);
    if (tracked) {
      asked.add(target.id);
      this._leadAsked.set(lead.id, asked);
    }
    // What the Dash Lead's Planner gets and gives back in this run.
    if (!this._dashLeadAsks) this._dashLeadAsks = new Map();
    const ask = { dashboard, plannerAnswer: null };
    if (tracked) this._dashLeadAsks.set(target.id, ask);
    try {
      const res = await this._askRole({
        callerId: lead.id,
        role: "dashlead",
        request: dashLeadRequest({ lead, request, dashboard }),
      });
      return leadHandoffResult(res, ask.plannerAnswer, dashboard, {
        planLost,
      });
    } finally {
      if (tracked) {
        asked.delete(target.id);
        if (this._dashLeadAsks.get(target.id) === ask)
          this._dashLeadAsks.delete(target.id);
      }
    }
  },
};
