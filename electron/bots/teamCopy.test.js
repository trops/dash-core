"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { copiedSettings, copyTeamSettings } = require("./teamCopy");
const BudgetController = require("./BudgetController");

const TEAM = {
  leadEnabled: true,
  workflowName: "Fix bugs",
  values: { workRoot: "~/work" },
  skills: ["open-pr"],
  strictBots: true,
  teamChecks: { look: { reviewer: "bot_10" } },
  endActions: { pass: [{ do: "lead", bot: "bot_1" }] },
  lastTest: { ok: true },
  untested: { at: 1 },
  introDismissed: true,
  takesMcpTasks: true,
  takesMcpBots: true,
  asksTaskPassphrase: true,
};

describe("a copied dashboard's team settings", () => {
  it("bring the setup, pointing at the copied bots; history and outside doors stay", () => {
    assert.deepEqual(
      copiedSettings(TEAM, [
        { from: "bot_1", to: "new_a" },
        { from: "bot_10", to: "new_b" },
      ]),
      {
        leadEnabled: true,
        workflowName: "Fix bugs",
        values: { workRoot: "~/work" },
        skills: ["open-pr"],
        strictBots: true,
        teamChecks: { look: { reviewer: "new_b" } },
        endActions: { pass: [{ do: "lead", bot: "new_a" }] },
      },
    );
  });

  it("a team turned off while All teams is on: its copy starts off too (DASH-373)", () => {
    assert.deepEqual(
      copiedSettings({ mcpTasksOff: true, mcpBotsOff: true }, []),
      { mcpTasksOff: true, mcpBotsOff: true },
    );
  });

  it("are saved on the copy with the spending limits, the original unchanged", () => {
    const teams = { 1: TEAM };
    let disk = {};
    const budgets = new BudgetController({
      persistence: { read: () => disk, write: (d) => (disk = d) },
      getPricing: () => null,
    });
    budgets.setBudget("workflow", "1", { amount: 20, period: "month" });
    budgets.setBudget("bot", "bot_1", { amount: 3, period: "day" });
    const ctl = {
      _budgets: budgets,
      _store: {
        getTeamSettings: (id) => teams[id] || {},
        setTeamSettings: (id, s) => (teams[id] = s),
      },
    };
    const bots = [{ from: "bot_1", to: "new_a" }];
    assert.deepEqual(copyTeamSettings(ctl, { fromId: 1, toId: 2, bots }), {
      ok: true,
    });
    assert.equal(teams[2].workflowName, "Fix bugs");
    assert.equal(teams[2].takesMcpTasks, undefined);
    assert.equal(teams[1], TEAM);
    const caps = budgets.getCaps();
    assert.deepEqual(caps["workflow:2/main"], { amount: 20, period: "month" });
    assert.deepEqual(caps["bot:new_a"], { amount: 3, period: "day" });
    assert.ok(copyTeamSettings(ctl, { fromId: 1, toId: 1 }).error);
  });
});
