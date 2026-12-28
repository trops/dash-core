/**
 * leadsMandatory.test.js — DASH-341 (screen map 27–29), on the real
 * botController with Electron stubbed (like chainLimit.test.js):
 *
 *   - every dashboard has its lead: made when a dashboard is saved, and on
 *     load for any dashboard without one (the migration ignores an older
 *     Dash's "auto-create off"); a lead the user turned off stays off until
 *     it's turned on (John kept Turn off lead, 2026-12-19);
 *   - a lead can't be deleted through any API, except when its dashboard
 *     is deleted;
 *   - a lead's build request reaches the Dash Lead in the user's words, and
 *     the Planner's plan comes back to the lead on its dashboard (the
 *     models are mocked: no real model is called).
 */
"use strict";

const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { tempDir } = require("../testUtils/tempDir");

const Module = require("node:module");
const stubDir = tempDir("zz-electron-leadsmandatory-");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return "__stub_electron_leadsmandatory__";
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache["__stub_electron_leadsmandatory__"] = {
  id: "__stub_electron_leadsmandatory__",
  filename: "__stub_electron_leadsmandatory__",
  loaded: true,
  exports: {
    app: {
      getPath: () => stubDir,
      getAppPath: () => stubDir,
      isPackaged: false,
      getVersion: () => "0.0.0",
    },
    ipcMain: { handle() {}, on() {} },
    BrowserWindow: { getAllWindows: () => [] },
    Notification: function () {},
    shell: {},
    dialog: {},
  },
};

const botController = require("../controller/botController");
const workspaceController = require("../controller/workspaceController");
const { onWorkspaceSaved } = require("../utils/workspaceEvents");
const { getAppFilePath } = require("../utils/appPaths");
const { unassignTeam } = require("./teams");
const { handleTeamTool } = require("./teamTools");
const { extractPlan } = require("./teamPlan");

const APP = "leads-mandatory-test";

/** An in-memory BotStore: the parts the lead code uses. */
function memoryStore(bots = [], { teams = {}, settings = {} } = {}) {
  const data = new Map(bots.map((b) => [b.id, { ...b }]));
  const teamSettings = { ...teams };
  let n = 0;
  return {
    data,
    teamSettings,
    list: () => [...data.values()],
    get: (id) => data.get(id) || null,
    create: (def) => {
      n += 1;
      const bot = { ...def, id: def.id || `bot_new_${n}` };
      data.set(bot.id, bot);
      return bot;
    },
    update: (id, patch) => {
      const merged = { ...data.get(id), ...patch };
      for (const k of Object.keys(merged))
        if (merged[k] === undefined) delete merged[k];
      data.set(id, merged);
      return merged;
    },
    delete: (id) => data.delete(id),
    getTeamSettings: (ws) => ({
      leadEnabled: true,
      ...(teamSettings[String(ws)] || {}),
    }),
    setTeamSettings: (ws, patch) => {
      teamSettings[String(ws)] = {
        ...(teamSettings[String(ws)] || {}),
        ...patch,
      };
      return teamSettings[String(ws)];
    },
    getSettings: () => ({ ...settings, autoLeads: true }),
  };
}

function fake(store) {
  const c = Object.create(botController);
  c._ready = true;
  c._appId = null;
  c._store = store;
  c._getMainWindow = () => null;
  c._providers = { listProviders: () => ({ providers: [] }) };
  c._scheduler = { unregister() {}, register() {} };
  c._pause = { pauseBot() {}, isPaused: () => false };
  c._memory = { forgetBot() {} };
  c._pausedQueue = { clear() {} };
  c._jobs = null;
  c._busyQueue = null;
  c._logAudit = () => {};
  c.layerInstructionsOnce = () => {};
  c._loadWorkspace = () => null;
  return c;
}

function writeDashboards(list) {
  const file = getAppFilePath(APP, "workspaces.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(list, null, 2));
}

const leadsOf = (store, ws) =>
  store.list().filter((b) => b.role === "lead" && String(b.workspaceId) === ws);

describe("every dashboard has its lead (DASH-341, screen map 27–28)", () => {
  beforeEach(() => writeDashboards([]));

  it("a new dashboard gets its lead when it's saved", () => {
    const store = memoryStore();
    const c = fake(store);
    const off = onWorkspaceSaved((info) => c._onDashboardSaved(info));
    try {
      const r = workspaceController.saveWorkspaceForApplication(null, APP, {
        id: 501,
        name: "Garden",
        layout: [],
      });
      assert.equal(r.success, true);
    } finally {
      off();
    }
    const leads = leadsOf(store, "501");
    assert.equal(leads.length, 1);
    assert.equal(leads[0].name, "Garden Lead");
    // Saving it again doesn't make a second one.
    c._onDashboardSaved({ id: 501, name: "Garden" });
    assert.equal(leadsOf(store, "501").length, 1);
  });

  it("saving a dashboard with a swapped widget moves its bots' triggers (US-013)", () => {
    const store = memoryStore([
      {
        id: "bot_1",
        name: "Triage",
        workspaceId: "502",
        subscriptions: [{ eventType: "a.b.Old[3].saved" }],
      },
    ]);
    const c = fake(store);
    const off = onWorkspaceSaved((info) => c._onDashboardSaved(info));
    const save = (component) =>
      workspaceController.saveWorkspaceForApplication(null, APP, {
        id: 502,
        name: "Shed",
        layout: [{ id: 3, component }],
      });
    const trigger = () => store.get("bot_1").subscriptions[0].eventType;
    try {
      save("a.b.Old");
      assert.equal(trigger(), "a.b.Old[3].saved");
      save("c.d.New");
      assert.equal(trigger(), "c.d.New[3].saved");
    } finally {
      off();
    }
  });

  it("on load, a dashboard without a lead gets one — even if an older Dash's auto-create was off", () => {
    writeDashboards([
      { id: 1, name: "Home" },
      { id: 2, name: "Sales" },
      { id: 3, name: "Factory" },
    ]);
    const store = memoryStore(
      [
        { id: "lead_1", role: "lead", workspaceId: "1", name: "Home Lead" },
        // DASH-320 kept a lead with your instructions as a team bot when
        // the user turned it off.
        {
          id: "bot_planner",
          name: "Planner",
          workspaceId: "3",
          formerLead: true,
          instructions: "Plan the ticket.",
        },
      ],
      {
        teams: { 3: { leadEnabled: false } },
        settings: { autoLeads: false },
      },
    );
    const c = fake(store);
    c._appId = APP;
    const made = c.ensureEveryLead();
    assert.equal(made, 1);
    // Home keeps its lead; no second one.
    assert.deepEqual(
      leadsOf(store, "1").map((b) => b.id),
      ["lead_1"],
    );
    // Sales had none (auto-create was off): it has one now.
    assert.equal(leadsOf(store, "2").length, 1);
    assert.equal(leadsOf(store, "2")[0].name, "Sales Lead");
    // Factory's lead was turned off by the user: it stays off (D8c).
    assert.equal(leadsOf(store, "3").length, 0);
    assert.equal(store.get("bot_planner").formerLead, true);
    // Run again: nothing more to do.
    assert.equal(c.ensureEveryLead(), 0);
  });

  const withWork = () =>
    memoryStore([
      {
        id: "lead_1",
        role: "lead",
        workspaceId: "1",
        name: "Home Lead",
        provider: "p1",
        mcpServers: ["Slack"],
        toolSelections: { Slack: ["send"] },
        skills: ["slack-approval"],
      },
    ]);

  it("a lead's connections and skills go to one new bot, once (TEAM-002 AC12)", () => {
    writeDashboards([{ id: "1", name: "Home" }]);
    const store = withWork();
    const c = fake(store);
    c._appId = APP;
    c.ensureEveryLead();
    const helpers = store.list().filter((b) => b.name === "Home Helper");
    assert.equal(helpers.length, 1);
    assert.deepEqual(helpers[0].mcpServers, ["Slack"]);
    assert.deepEqual(helpers[0].toolSelections, { Slack: ["send"] });
    assert.deepEqual(helpers[0].skills, ["slack-approval"]);
    assert.equal(helpers[0].workspaceId, "1");
    assert.equal(helpers[0].role, undefined);
    assert.deepEqual(store.get("lead_1").mcpServers, []);
    assert.deepEqual(store.get("lead_1").skills, []);
    const n = store.list().length;
    c.ensureEveryLead();
    assert.equal(store.list().length, n);
  });

  it("the helper can't be made, or the lead can't be changed: the lead keeps everything", () => {
    writeDashboards([{ id: "1", name: "Home" }]);
    for (const broken of ["create", "update"]) {
      const store = withWork();
      const real = store[broken].bind(store);
      store[broken] = (...a) => {
        const patch = a[a.length - 1];
        if (patch && (patch.mcpServers || patch.skills)) throw new Error("no");
        return real(...a);
      };
      const c = fake(store);
      c._appId = APP;
      c.ensureEveryLead();
      assert.deepEqual(store.get("lead_1").mcpServers, ["Slack"], broken);
      assert.deepEqual(
        store.list().filter((b) => /Helper/.test(b.name)),
        [],
        broken,
      );
    }
  });

  it("a lead the user turned off stays off until it's turned on", () => {
    const store = memoryStore(
      [
        {
          id: "bot_planner",
          name: "Planner",
          workspaceId: "7",
          formerLead: true,
          instructions: "Plan the ticket.",
        },
      ],
      { teams: { 7: { leadEnabled: false } } },
    );
    const c = fake(store);
    const r = c.ensureLead({ workspaceId: 7, dashboardName: "Kitchen" });
    assert.equal(r.created, false);
    assert.equal(r.reason, "turned-off");
    assert.equal(leadsOf(store, "7").length, 0);
    // Turning it on gives the former lead its role back.
    c.setLeadEnabled({ workspaceId: "7", enabled: true });
    assert.deepEqual(
      leadsOf(store, "7").map((b) => b.id),
      ["bot_planner"],
    );
    assert.equal(store.get("bot_planner").instructions, "Plan the ticket.");
    assert.equal(store.getTeamSettings("7").leadEnabled, true);
  });
});

describe("a lead can't be deleted through any API; turning it off still works (DASH-341)", () => {
  const lead = {
    id: "lead_7",
    role: "lead",
    workspaceId: "7",
    name: "Kitchen Lead",
    instructions: "",
  };

  it("turning it off still works (the Team page's lead tile, D8c)", () => {
    const store = memoryStore([lead]);
    const c = fake(store);
    c.setLeadEnabled({ workspaceId: "7", enabled: false });
    assert.equal(leadsOf(store, "7").length, 0);
    assert.equal(store.getTeamSettings("7").leadEnabled, false);
    // And on again: the dashboard has its lead.
    c.setLeadEnabled({
      workspaceId: "7",
      enabled: true,
      dashboardName: "Kitchen",
    });
    assert.equal(leadsOf(store, "7").length, 1);
  });

  it("deleting it is refused", () => {
    const store = memoryStore([lead]);
    const c = fake(store);
    assert.throws(() => c.delete("lead_7"), /can't be deleted/);
    assert.ok(store.get("lead_7"));
    assert.equal(store.getTeamSettings("7").leadEnabled, true);
  });

  it("it goes with its dashboard (the dashboard-deleted path)", () => {
    const member = { id: "b1", workspaceId: "7", name: "Inbox Watch" };
    const store = memoryStore([lead, member]);
    const c = fake(store);
    const paused = [];
    unassignTeam(
      {
        store,
        pause: { pauseBot: (id) => paused.push(id) },
        deleteLead: (id) => c.delete(id, { withDashboard: true }),
      },
      "7",
    );
    assert.equal(store.get("lead_7"), null);
    assert.equal(store.get("b1").workspaceId, null);
    assert.deepEqual(paused, ["b1"]);
  });

  it("another bot can still be deleted", () => {
    const store = memoryStore([
      lead,
      { id: "b1", workspaceId: "7", name: "Inbox Watch" },
    ]);
    const c = fake(store);
    c.delete("b1");
    assert.equal(store.get("b1"), null);
  });

  it("a save can't take its role or move it off its team", () => {
    const store = memoryStore([lead]);
    const c = fake(store);
    const { definition } = c._prepareSave({
      id: "lead_7",
      role: undefined,
      workspaceId: null,
      formerLead: true,
      name: "Chief of staff",
    });
    assert.equal(definition.role, "lead");
    assert.equal(definition.workspaceId, "7");
    assert.equal("formerLead" in definition, false);
    assert.equal(definition.name, "Chief of staff");
  });

  it("a copy of a lead is an ordinary bot, never a second lead", () => {
    const store = memoryStore([lead]);
    const c = fake(store);
    const { definition } = c._prepareSave({
      role: "lead",
      workspaceId: "7",
      name: "Kitchen Lead (copy)",
    });
    assert.equal(definition.role, undefined);
  });
});

describe("a lead passes build requests to the Dash Lead (DASH-341, screen map 29)", () => {
  const PLAN = {
    summary: "A widget with your AWS bill",
    pieces: [{ kind: "widget", name: "AWS Bill", source: "new" }],
    questions: [],
  };

  /**
   * The Dash team with mocked models: the Dash Lead asks the Planner with
   * ask_role (through the real _askRole), the Planner answers with a plan.
   */
  function withDashTeam({ plannerAnswer, dashLeadPastes = false } = {}) {
    const lead = {
      id: "lead_7",
      role: "lead",
      workspaceId: "7",
      name: "Kitchen Lead",
    };
    const team = ["dashlead", "planner", "scout", "builder", "checker"].map(
      (role) => ({
        id: `dash_${role}`,
        role,
        system: "dash-team",
        workspaceId: null,
        name: role === "dashlead" ? "Dash Lead" : role,
      }),
    );
    const store = memoryStore([lead, ...team]);
    const c = fake(store);
    c._handoffs = { take: () => true };
    c._runner = { startedAt: () => null, isRunning: () => false };
    c._reviewedRun = (_bot, _req, run) => run();
    c._inUserRun = () => false;
    c._dashboardsWithBots = () => [{ id: "7", name: "Kitchen", bots: [] }];
    const prompts = {};
    c._run = async (botId, opts) => {
      prompts[botId] = opts.prompt;
      if (botId === "dash_dashlead") {
        // The Dash Lead's model decides the Planner plans it.
        const asked = await c._askRole({
          callerId: "dash_dashlead",
          role: "planner",
          request: "Plan: a widget with my AWS bill",
        });
        assert.equal(asked.isError, false);
        return {
          status: "completed",
          output:
            "I asked the Planner: it plans a new AWS Bill widget." +
            (dashLeadPastes ? ' <plan>{"summary":"made up"}</plan>' : ""),
        };
      }
      if (botId === "dash_planner") {
        return {
          status: "completed",
          output:
            plannerAnswer ||
            `Here's the plan. <plan>${JSON.stringify(PLAN)}</plan>`,
        };
      }
      throw new Error(`unexpected run of ${botId}`);
    };
    const deps = {
      store,
      askDashTeam: (_ctx, role, request) =>
        c._leadAskDashTeam(lead, role, request),
    };
    return { c, lead, prompts, deps };
  }

  it("the request reaches the Dash Lead with the user's words, and the plan comes back on the lead's dashboard", async () => {
    const { lead, prompts, deps } = withDashTeam();
    const words =
      "Show my AWS bill for this month in the top right, refreshed hourly";
    const r = await handleTeamTool(deps, lead, "team_ask_dash_team", {
      request: words,
    });
    assert.equal(r.isError, false);
    // The Dash Lead heard the user's words in full, from this dashboard.
    assert.ok(prompts.dash_dashlead.includes(words));
    assert.match(prompts.dash_dashlead, /Kitchen Lead/);
    assert.match(prompts.dash_dashlead, /"Kitchen" dashboard/);
    // The Planner was told which dashboard the plan is for.
    assert.match(prompts.dash_planner, /id "7"/);
    // The lead gets the Dash Lead's words and the Planner's plan, which
    // goes on its dashboard — the plan and Yes, build it show as before.
    assert.match(r.text, /Dash Lead: I asked the Planner/);
    const plan = extractPlan(r.text);
    assert.equal(plan.summary, PLAN.summary);
    assert.deepEqual(plan.dashboard, { id: "7", name: "Kitchen" });
    // Nobody else ran: the lead never asked the Planner itself.
    assert.deepEqual(Object.keys(prompts).sort(), [
      "dash_dashlead",
      "dash_planner",
    ]);
  });

  it("only the Planner's plan can be built: one the Dash Lead pasted is taken out", async () => {
    const { lead, deps } = withDashTeam({ dashLeadPastes: true });
    const r = await handleTeamTool(deps, lead, "team_ask_dash_team", {
      request: "A widget with my AWS bill",
    });
    assert.doesNotMatch(r.text, /made up/);
    assert.equal(extractPlan(r.text).summary, PLAN.summary);
  });

  it("a plan that came through incomplete is said plainly, never shown", async () => {
    const { lead, deps } = withDashTeam({
      plannerAnswer: 'Plan: <plan>{"summary": "cut',
    });
    const r = await handleTeamTool(deps, lead, "team_ask_dash_team", {
      request: "A widget with my AWS bill",
    });
    assert.equal(extractPlan(r.text), null);
    assert.match(r.text, /plan came through incomplete/);
  });

  it("an answer with no plan (questions, or a question) comes back as words only", async () => {
    const { lead, deps } = withDashTeam({
      plannerAnswer: "Which AWS account should it read?",
    });
    const r = await handleTeamTool(deps, lead, "team_ask_dash_team", {
      request: "A widget with my AWS bill",
    });
    assert.equal(r.isError, false);
    assert.doesNotMatch(r.text, /<plan>/);
  });

  it("a busy Dash Lead says so", async () => {
    const { c, lead, deps } = withDashTeam();
    c._runner.isRunning = (id) => id === "dash_dashlead";
    const r = await handleTeamTool(deps, lead, "team_ask_dash_team", {
      request: "A bot",
    });
    assert.equal(r.isError, true);
    assert.match(r.text, /Dash Lead is busy/);
  });
});
