/**
 * dashLeadHandoff.js — a dashboard's lead passes build requests to the Dash
 * Lead (DASH-341, screen map 29: you talk only to leads; a lead
 * orchestrates).
 *
 * A team lead's team_ask_dash_team goes to the Dash Lead, in the user's
 * words. The Dash Lead decides which Dash team bot plans (it asks the
 * Planner with ask_role). The Planner's plan comes back inside the Dash
 * Lead's run, so the app keeps it: the plan goes on the lead's dashboard
 * whatever the models wrote, and it reaches the team lead's conversation,
 * where the plan and Yes, build it show as before.
 *
 * Pure (NFR-006): text only; botController runs the bots.
 */
"use strict";

const { withPlanDashboard } = require("./leadAsk");

const PLAN_BLOCK = /<plan>[\s\S]*?<\/plan>/i;

/** What the Planner is told about the dashboard a plan is for. */
function dashboardNote(dashboard) {
  if (!dashboard) return "";
  return `(From the ${JSON.stringify(dashboard.name)} dashboard's team lead. This is for that dashboard — id ${JSON.stringify(dashboard.id)}. A plan for it changes it: set "dashboard": ${JSON.stringify({ id: dashboard.id, name: dashboard.name })} in the plan; new widgets go in its next free cells.)`;
}

/**
 * What the Dash Lead is asked: the user's words as the team lead passed
 * them, which dashboard they're for, and that the plan shows in the team
 * lead's conversation.
 */
function dashLeadRequest({ lead, request, dashboard }) {
  const from = dashboard
    ? `(Passed on by ${(lead && lead.name) || "a dashboard's team lead"}, the team lead of the ${JSON.stringify(dashboard.name)} dashboard, for the user. Decide who on the Dash team does it; the plan shows in that lead's conversation, where the user approves it.)`
    : `(Passed on by ${(lead && lead.name) || "a team lead"}, for the user. Decide who on the Dash team does it; the plan shows in that lead's conversation, where the user approves it.)`;
  const note = dashboardNote(dashboard);
  return [String(request || "").trim(), from, note]
    .filter(Boolean)
    .join("\n\n");
}

/** The Planner's request with the dashboard note, once. */
function plannerRequest(request, note) {
  const text = String(request || "");
  if (!note || text.includes(note)) return text;
  return `${text}\n\n${note}`;
}

/**
 * What the team lead gets back: the Dash Lead's answer, then the plan the
 * Planner made in that run (on the lead's dashboard), so its conversation
 * shows the plan with Yes, build it. A plan the Dash Lead pasted itself is
 * taken out: only the Planner's plan can be built.
 *
 * @param {{ text: string, isError?: boolean }} res  the Dash Lead's answer
 * @param {string|null} plannerAnswer  the Planner's last answer in the run
 * @param {object|null} dashboard  { id, name }
 * @param {{ planLost?: (text: string) => boolean }} [opts]
 */
function leadHandoffResult(
  res,
  plannerAnswer,
  dashboard,
  { planLost = () => false } = {},
) {
  if (!res || res.isError) return res;
  const said = String(res.text || "")
    .replace(new RegExp(PLAN_BLOCK.source, "gi"), "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const planner = plannerAnswer == null ? "" : String(plannerAnswer);
  // A plan that can't be read (DASH-36): an open <plan> marks it for the
  // conversation's card ("ask again"), and the note tells the lead.
  if (planner && planLost(planner)) {
    return {
      ...res,
      text: `${said}\n\n<plan>\n\n(The Planner's plan came through incomplete, so the app can't show it or build from it. Tell the user so plainly: don't say a plan is shown or a build is starting. They can ask again from the card in the conversation.)`,
    };
  }
  const m = PLAN_BLOCK.exec(planner);
  if (m) {
    const plan = withPlanDashboard(m[0], dashboard);
    return { ...res, text: `${said}\n\n${plan}` };
  }
  return { ...res, text: said };
}

module.exports = {
  dashboardNote,
  dashLeadRequest,
  plannerRequest,
  leadHandoffResult,
};
