/**
 * botBudgetMethods.js — a team's spending by period for the bot controller
 * (DASH-334, Dashboard settings › Team › Each bot this period; bot-teams
 * TEAM-008 AC5), spread into botController like botSkillMethods.
 *
 *   spendingForPeriod  what each bot of a team (and the team) spent today,
 *                      this week or this month, from the same buckets the
 *                      caps count (BudgetController.spentInPeriod)
 */
"use strict";

const { isOnTeam } = require("../bots/teams");

module.exports = {
  /**
   * What a team's bots spent in the period now is in: the lead first, then
   * the others in the team's order, and the team's own total.
   * @param {string|number} teamId  the dashboard
   * @param {"day"|"week"|"month"} period
   * @returns {{ period, periodKey, team: { usd }, bots: { id, name, usd }[] }}
   */
  spendingForPeriod(teamId, period) {
    if (teamId === null || teamId === undefined || teamId === "") {
      return { period: "month", periodKey: "", team: { usd: 0 }, bots: [] };
    }
    const bots = this.list()
      .filter((b) => b && b.id && isOnTeam(b, teamId))
      .sort((a, b) => (b.role === "lead") - (a.role === "lead"));
    const teamKey = `workspace:${teamId}`;
    const r = this._budgets.spentInPeriod(
      [teamKey, ...bots.map((b) => `bot:${b.id}`)],
      period,
    );
    return {
      period: r.period,
      periodKey: r.periodKey,
      team: { usd: r.usd[teamKey] || 0 },
      bots: bots.map((b) => ({
        id: b.id,
        name: b.name || b.id,
        usd: r.usd[`bot:${b.id}`] || 0,
      })),
    };
  },
};
