/**
 * Static wiring pins for team leads (bot-teams TEAM-002 / TEAM-003). The
 * controller and host need Electron, so — like other controller pins — these
 * check the source for the load-bearing guarantees.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ctrl = fs.readFileSync(
  path.join(__dirname, "..", "controller", "botController.js"),
  "utf8",
);
const host = fs.readFileSync(path.join(__dirname, "host.js"), "utf8");
const api = fs.readFileSync(
  path.join(__dirname, "..", "api", "botApi.js"),
  "utf8",
);

describe("botController — team lead wiring", () => {
  it("a lead given no connections has ONLY its team tools and goal tools (no memory)", () => {
    assert.match(
      ctrl,
      /if \(isLead\(bot\)\) \{[\s\S]{0,2200}tools: \[\.\.\.TEAM_TOOLS, \.\.\.goalTools\]/,
    );
    // On a dashboard only, and only the four that start and follow goals.
    assert.match(
      ctrl,
      /const goalTools =\s*bot\.workspaceId != null && bot\.workspaceId !== ""\s*\? LEAD_GOAL_TOOLS\s*: \[\];/,
    );
  });

  it("serves team tools only to leads, scoped to the lead's dashboard", () => {
    assert.match(
      ctrl,
      /serverName === TEAM_SERVER[\s\S]{0,200}if \(!isLead\(caller\)\)/,
    );
    assert.match(ctrl, /workspaceId: caller\.workspaceId/);
  });

  it("find_providers is served to the lead (CAP-003; no drafts to remember it for since 2c-2)", () => {
    assert.match(
      ctrl,
      /findProviders: \(teamCtx, capability\) =>\s*this\._findProviders\(teamCtx, capability\)/,
    );
    assert.doesNotMatch(ctrl, /_knownProvidersFor|_foundProviders/);
  });

  it("auto-allows team tools at the gate (internal server)", () => {
    assert.match(ctrl, /internalServers: \[\s*MEMORY_SERVER,\s*TEAM_SERVER\b/);
  });

  // DASH-341: a lead goes only with its dashboard.
  it("a lead is deleted only with its dashboard; deleting never turns it off", () => {
    assert.match(
      ctrl,
      /const refusal =\s*leadDeleteRefusal\(bot, \{ withDashboard: !!opts\?\.withDashboard \}\) \|\|\s*this\._store\.deleteRefusal\?\.\(bot\);\s*if \(refusal\) throw new Error\(refusal\);/,
    );
    assert.match(
      ctrl,
      /deleteLead: \(id\) => this\.delete\(id, \{ withDashboard: true \}\)/,
    );
    assert.doesNotMatch(ctrl, /leadEnabled: false/);
  });

  it("a new dashboard gets its lead when saved, and Dash's start checks every dashboard", () => {
    assert.match(
      ctrl,
      /onWorkspaceSaved\(\(info\) =>\s*this\._onDashboardSaved\(info\),?\s*\)/,
    );
    assert.match(
      ctrl,
      /this\.ensureDashTeam\(\);[\s\S]{0,400}this\.ensureEveryLead\(\);/,
    );
    const ws = fs.readFileSync(
      path.join(__dirname, "..", "controller", "workspaceController.js"),
      "utf8",
    );
    assert.match(ws, /emitWorkspaceSaved\(\{/);
  });

  it("a save keeps a lead's role and dashboard", () => {
    assert.match(
      ctrl,
      /if \(isLead\(existing\) \|\| isLead\(definition\)\) \{\s*definition = keepLeadIdentity\(\{\s*existing,\s*definition,\s*bots: this\._store\.list\(\),\s*\}\);/,
    );
  });

  it("leads' answers never go on the event bus (but a step in its line, DASH-312)", () => {
    assert.match(ctrl, /!leadTalks\(this\._store, botId, opts\)/);
  });

  it("Ask the lead continues the session only for follow-ups", () => {
    assert.match(
      ctrl,
      /trigger: "ask",\s*continueSession: !!continueConversation/,
    );
    assert.match(ctrl, /continueSession: !!opts\.continueSession/);
  });
});

describe("host — run answers sealed with the OS keychain", () => {
  it("passes a safeStorage-backed secretBox to the store", () => {
    assert.match(host, /secretBox: createSecretBox\(safeStorage\)/);
    assert.match(ctrl, /secretBox: host\.secretBox/);
  });
});

describe("botApi — lead IPC", () => {
  it("exposes the lead calls to the renderer", () => {
    for (const fn of [
      "ensureLead",
      "setLeadEnabled",
      "getTeamSettings",
      "dismissLeadIntro",
      "getSettings",
      "setSettings",
      "askLead",
    ]) {
      assert.match(api, new RegExp(`\\b${fn}: `), fn);
    }
  });
});

describe("AI Assistant recipient picker wiring (TEAM-013)", () => {
  it("listLeads builds the directory from saved dashboards via summarizeLeads", () => {
    assert.match(
      ctrl,
      /listLeads\(\) \{[\s\S]{0,600}listWorkspacesForApplication[\s\S]{0,400}summarizeLeads\(/,
    );
    assert.match(ctrl, /availability: \(id\) => this\.leadAvailability\(id\)/);
  });

  it("exposes bots.listLeads and passes via through askLead", () => {
    assert.match(
      api,
      /listLeads: \(\) => ipcRenderer\.invoke\(BOTS_LIST_LEADS\)/,
    );
    assert.match(
      api,
      /askLead: \(\s*botId,\s*question,\s*continueConversation = false,\s*via = null,\s*conversationId = null,\s*shown = null,\s*\)/,
    );
    // And the asking conversation (lead-workspace release 5).
    assert.match(api, /continueConversation,\s*via,\s*conversationId,/);
  });
});

// Lead-workspace release 1: the controller side of team_ask_bot (its
// behaviour is tested in leadAsk.test.js).
describe("botController — a lead asks its bots (team_ask_bot)", () => {
  it("the team tools get a runner that asks through leadAsk.js", () => {
    assert.match(
      ctrl,
      /askBot: \(_teamCtx, member, request\) =>\s*this\._leadAskBot\(caller, member, request\)/,
    );
    assert.match(ctrl, /const result = await askTeamBot\(\{/);
    assert.match(
      ctrl,
      /takeHandoff: \(\) => this\._handoffs\.take\(lead\.id, runKey\)/,
    );
    // For the user's own request, the bot's run is theirs too (a paused
    // bot still answers — userRunPaused.test.js).
    assert.match(
      ctrl,
      /run: \(opts\) => \{[\s\S]{0,600}return this\._inUserRun\(lead\.id\)\s*\? this\._asUserRun\(member\.id, \(\) => this\._run\(member\.id, withJob\)\)\s*: this\._run\(member\.id, withJob\);/,
    );
    // Who started the lead's own run (an outside caller can't run its
    // bots) and its conversation — read from the run entry by leadRunInfo
    // (leadAsk.test.js), never the entry object itself.
    assert.match(
      ctrl,
      /const info = leadRunInfo\(this\._runVia \? this\._runVia\.get\(lead\.id\) : null\);\s*const leadGoal = [^\n]*\n[\s\S]{0,300}const result = await askTeamBot\(\{\s*lead,\s*member,\s*request,[\s\S]{0,200}\.\.\.info,/,
    );
    // The lead's goal goes with the request (goals ledger).
    assert.match(
      ctrl,
      /goal: leadGoal && leadGoal\.goalId \? leadGoal : null,/,
    );
    assert.doesNotMatch(ctrl, /leadVia: this\._runVia/);
  });

  it("stopping the lead stops the bots it's waiting on", () => {
    assert.match(
      ctrl,
      /const asked = this\._leadAsked \? this\._leadAsked\.get\(botId\) : null;\s*for \(const id of asked \? \[\.\.\.asked\] : \[\]\) this\.stop\(id\);/,
    );
  });
});

describe("botController — tasks via MCP for the screens (TEAM-016)", () => {
  it("a bot that didn't run during a task via MCP is noted for the task (taskNoteFor, mcpTasks.test.js)", () => {
    assert.match(
      ctrl,
      /\/\^mcp-task\(:\|\$\)\/\.test\(info\.leadVia \|\| ""\) && result && result\.skipped\s*\? taskNoteFor\(member\.name, result\.reason\)/,
    );
    assert.match(
      ctrl,
      /takeTaskNotes\(leadId\) \{[\s\S]{0,200}delete\(leadId\)/,
    );
  });

  it("every pick goes in the routing log, kept to MAX_ROUTES, and windows are told", () => {
    assert.match(
      ctrl,
      /async routeMcpTask\(task, teams, \{ from = null \} = \{\}\) \{\s*const route = await this\._pickTeam\(task, teams\);[\s\S]{0,900}\.slice\(-MAX_ROUTES\);\s*this\._store\.setMcpRoutes\(log\);\s*this\._notifyTasksChanged\(\);/,
    );
  });

  it("task, lock, switch and passphrase changes broadcast BOT_MCP_TASKS_CHANGED", () => {
    assert.match(
      ctrl,
      /this\._notifyTasksChanged = coalesce\(\(\) =>\s*this\._broadcast\(BOT_MCP_TASKS_CHANGED, \{\}\),/,
    );
    assert.match(
      ctrl,
      /saveTasks: \(list\) => \{\s*this\._store\.setMcpTasks\(list\);\s*this\._notifyTasksChanged\(\);/,
    );
    assert.match(
      ctrl,
      /saveLock: \(lock\) => \{\s*this\._store\.setTaskLock\(lock\);\s*this\._notifyTasksChanged\(\);/,
    );
    assert.match(
      ctrl,
      /setTeamTakes\(\s*this\._store,\s*"tasks",\s*workspaceId,\s*on,\s*\);\s*this\._notifyTasksChanged\(\);/,
    );
  });

  it("botApi exposes the task calls and the change event", () => {
    for (const fn of [
      "listMcpTasks",
      "listMcpRoutes",
      "listMcpTaskTeams",
      "setTakesMcpTasks",
      "setAsksTaskPassphrase",
      "getTaskPassphraseState",
      "revealTaskPassphrase",
      "setTaskPassphrase",
      "removeTaskPassphrase",
      "unlockMcpTasks",
      "onMcpTasksChanged",
    ]) {
      assert.match(api, new RegExp(`\\b${fn}:`), fn);
    }
  });
});
