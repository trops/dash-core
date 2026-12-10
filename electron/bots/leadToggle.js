/**
 * leadToggle.js — turning a dashboard's lead off or back on (DASH-320).
 *
 * Off keeps a lead that has your own instructions as an ordinary team bot,
 * marked `formerLead` (it used to be deleted, taking Code Factory's
 * Planner with it). Only a lead with nothing of yours in it is deleted.
 * On gives the former lead its role back, or makes a new lead.
 */
"use strict";

const { leadOf, planTurnOffLead, planTurnOnLead } = require("./teamLeads");

/**
 * `ctrl`: the bot controller (its _store, _scheduler and ensureLead);
 * `grants`: the granted-permissions store (a deleted lead's grants go).
 */
function setLeadEnabledIn(
  ctrl,
  { workspaceId, enabled, dashboardName } = {},
  grants = null,
) {
  const store = ctrl._store;
  store.setTeamSettings(workspaceId, { leadEnabled: !!enabled });
  if (enabled) {
    const back = planTurnOnLead(store.list(), workspaceId);
    if (back && !leadOf(store.list(), workspaceId)) {
      const lead = store.update(back.id, back.patch);
      return { lead, created: false, reason: "turned-on" };
    }
    return ctrl.ensureLead({ workspaceId, dashboardName, force: true });
  }
  const all = store.list();
  const plan = planTurnOffLead(leadOf(all, workspaceId), all);
  if (plan.action === "delete") {
    ctrl._scheduler.unregister(plan.id);
    if (grants) grants.revokeGrant(plan.id);
    store.delete(plan.id);
  } else if (plan.action === "demote") {
    store.update(plan.id, plan.patch);
  }
  return { lead: null, created: false, reason: "turned-off" };
}

module.exports = { setLeadEnabledIn };
