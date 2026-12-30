/**
 * providerReach.test.js — a check can't reach a Claude connector (DASH-202):
 *
 *   - saving a bot whose check names a connector is refused (checkBot, and
 *     the controller's save that create_bot, update_bot and the Bots tab
 *     all go through), with the plain message;
 *   - at run time, a check's tool call to a connector answers that same
 *     message, not "Server not connected: <key>"; one not connected or not
 *     on the Providers page says so plainly;
 *   - a check that fails because its provider can't be reached isn't sent
 *     back to the bot: the job waits for the user with the message,
 *     whatever onFail is (end to end, through the real ledger, flow runner
 *     and checks).
 */
"use strict";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  connectorCheckText,
  connectorCheckErrors,
  connectorStepErrors,
  unreachable,
  isNotConnected,
} = require("./providerReach");
const { checkBot } = require("../bots/checkBot");
const { runCheck } = require("./checkRunner");
const { flowBotHooks } = require("../flows/flowBotHooks");
const { createGoalStore } = require("../goals/goalStore");
const { createFlowRunner } = require("../flows/flowRunner");
const BotEventPublisher = require("../bots/BotEventPublisher");
const { createCheckJobs } = require("../bots/checkJobs");

const MESSAGE =
  "This check reads \"Atlassian MCP\", which is a Claude connector. Only a bot's AI can use a Claude connector; a check can't. Use one of your MCP connections instead.";
// A save's error names the check and the connector (DASH-223).
const refusesConnector = (errors) =>
  errors.some((e) =>
    e.includes('reads "Atlassian MCP", which is a Claude connector'),
  );

const mergedPrsStep = (server = "Atlassian MCP") => ({
  kind: "check",
  name: "Merged PRs are Done",
  check: {
    kind: "merged-prs-done",
    server,
    jql: 'project = DASH AND status = "In Progress"',
  },
});
const toolStep = (server = "Atlassian MCP") => ({
  kind: "check",
  name: "Ticket is there",
  check: {
    kind: "tool",
    server,
    tool: "searchJiraIssuesUsingJql",
    answerRules: [{ op: "notEmpty" }],
  },
});
const ticketBot = (steps, onFail = "retry") => ({
  name: "Ticket Bot",
  workspaceId: "ws1",
  checks: { steps, onFail },
});

describe("the message (DASH-202)", () => {
  it("is the ticket's words", () => {
    assert.equal(connectorCheckText("Atlassian MCP"), MESSAGE);
  });
  it("knows mcpController's not-connected error", () => {
    assert.equal(isNotConnected("Server not connected: 1795::Atlassian"), true);
    assert.equal(isNotConnected("Tool failed"), false);
  });
});

describe("saving a bot whose check names a connector (DASH-202)", () => {
  const ctx = {
    connectors: ["Atlassian MCP"],
    connections: ["Atlassian MCP", "GitHub"],
  };

  it("a merged-prs-done check on a connector is refused with the message", () => {
    const r = checkBot(ticketBot([mergedPrsStep()]), ctx);
    assert.ok(refusesConnector(r.errors), r.errors.join("; "));
  });

  it("so is a tool check, and any other kind with an explicit server", () => {
    assert.ok(refusesConnector(checkBot(ticketBot([toolStep()]), ctx).errors));
    const helper = {
      kind: "check",
      name: "Helper",
      check: { kind: "helper", helper: "x", server: "Atlassian MCP" },
    };
    assert.ok(
      refusesConnector(
        connectorCheckErrors({ steps: [helper] }, ctx.connectors),
      ),
    );
  });

  it("an MCP provider is fine, and a bot that already has one is still refused", () => {
    assert.equal(
      connectorCheckErrors(
        ticketBot([mergedPrsStep("GitHub")]).checks,
        ctx.connectors,
      ).length,
      0,
    );
    const had = ticketBot([mergedPrsStep()]);
    const r = checkBot(had, { ...ctx, existing: { ...had, id: "bot_t" } });
    assert.ok(refusesConnector(r.errors));
  });

  it("with no provider list, nothing is checked", () => {
    assert.ok(
      !refusesConnector(checkBot(ticketBot([mergedPrsStep()]), {}).errors),
    );
  });

  // The controller's save: create_bot, update_bot and the Bots tab all
  // call botController.save, which refuses on _prepareSave's errors.
  it("the controller's save check lists the user's connectors", () => {
    const Module = require("node:module");
    const stub = "__stub_electron_reach__";
    const originalResolve = Module._resolveFilename;
    Module._resolveFilename = function (request, parent, ...rest) {
      if (request === "electron") return stub;
      return originalResolve.call(this, request, parent, ...rest);
    };
    require.cache[stub] = {
      id: stub,
      filename: stub,
      loaded: true,
      exports: {
        app: {
          getPath: () => os.tmpdir(),
          getAppPath: () => os.tmpdir(),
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
    let botController;
    try {
      botController = require("../controller/botController");
    } finally {
      Module._resolveFilename = originalResolve;
    }
    const me = {
      ...require("../controller/botAiMethods"),
      _store: { get: () => null, getSettings: () => ({}) },
      _providers: {
        listProviders: () => ({
          providers: [
            { name: "Atlassian MCP", providerClass: "connector" },
            { name: "GitHub", providerClass: "mcp" },
          ],
        }),
      },
      _getMainWindow: () => null,
      _appId: "test",
      _connectedServers: () => [],
      _loadWorkspace: () => null,
    };
    me._botCheckContext = botController._botCheckContext.bind(me);
    const { errors } = botController._prepareSave.call(
      me,
      ticketBot([mergedPrsStep()]),
    );
    assert.ok(refusesConnector(errors), errors.join("; "));
    const ok = botController._prepareSave.call(
      me,
      ticketBot([mergedPrsStep("GitHub")]),
    );
    assert.ok(!refusesConnector(ok.errors));
  });
});

describe("a check's tool call at run time (DASH-202)", () => {
  const hooks = (providers, { mcpAnswer, startFails } = {}) => {
    const calls = [];
    const ctl = {
      _getMainWindow: () => null,
      _appId: "test",
      _connectedServers: () => [],
      _providers: {
        listProviders: () => ({ providers: Object.values(providers) }),
        getProvider: (_w, _a, name) =>
          providers[name]
            ? { provider: providers[name] }
            : { error: true, message: "not found" },
      },
      _mcp: {
        startServer: async () =>
          startFails ? { error: true, message: "GitHub failed to start" } : {},
        callTool: async (...a) => {
          calls.push(a);
          return (
            mcpAnswer || {
              success: true,
              result: { content: [{ type: "text", text: "[]" }] },
            }
          );
        },
      },
    };
    return { h: flowBotHooks(ctl), calls };
  };

  it("a connector answers the plain message, and is never called", async () => {
    const { h, calls } = hooks({
      "Atlassian MCP": { name: "Atlassian MCP", providerClass: "connector" },
    });
    const r = await h.callTool("Atlassian MCP", "searchJiraIssuesUsingJql", {});
    assert.deepEqual(r, unreachable(MESSAGE));
    assert.equal(calls.length, 0);
  });

  it("not connected says so plainly, not the server's key", async () => {
    const { h } = hooks(
      { GitHub: { name: "GitHub", providerClass: "mcp", mcpConfig: {} } },
      {
        mcpAnswer: {
          error: true,
          message: "Server not connected: 1795815256417::GitHub",
        },
      },
    );
    const r = await h.callTool("GitHub", "get_pull_request", {});
    assert.equal(r.unreachable, true);
    assert.doesNotMatch(r.text, /1795815256417/);
    assert.match(r.text, /^GitHub isn't connected/);
  });

  it("a provider that fails to start, or isn't there, can't be reached", async () => {
    const { h } = hooks(
      { GitHub: { name: "GitHub", providerClass: "mcp", mcpConfig: {} } },
      { startFails: true },
    );
    const r = await h.callTool("GitHub", "get_pull_request", {});
    assert.equal(r.unreachable, true);
    assert.equal(r.text, "GitHub failed to start");
    const gone = await h.callTool("Jira", "get_issue", {});
    assert.equal(gone.unreachable, true);
    assert.match(gone.text, /^Jira isn't on the Connections page/);
  });

  it("a provider it reaches answers as before", async () => {
    const { h, calls } = hooks({
      GitHub: { name: "GitHub", providerClass: "mcp", mcpConfig: {} },
    });
    const r = await h.callTool("GitHub", "get_pull_request", {});
    assert.equal(r.isError, false);
    assert.equal(r.unreachable, undefined);
    assert.equal(calls.length, 1);
  });
});

describe("a check that can't reach its provider (DASH-202)", () => {
  const deps = {
    callTool: async () => unreachable(MESSAGE),
    isReadOnly: () => true,
  };

  it("a tool check fails with the plain message, as a setup problem", async () => {
    const r = await runCheck(toolStep().check, {}, deps);
    assert.equal(r.pass, false);
    assert.equal(r.reason, MESSAGE);
    assert.equal(r.setup, true);
  });

  it("so does merged-prs-done", async () => {
    const r = await runCheck(mergedPrsStep().check, {}, deps);
    assert.equal(r.pass, false);
    assert.equal(r.reason, MESSAGE);
    assert.equal(r.setup, true);
  });

  it("a tool that answers with an ordinary error is an ordinary fail", async () => {
    const r = await runCheck(
      toolStep("GitHub").check,
      {},
      {
        callTool: async () => ({ isError: true, text: "Bad JQL" }),
        isReadOnly: () => true,
      },
    );
    assert.equal(r.pass, false);
    assert.equal(r.setup, undefined);
  });
});

describe("end to end: not retried, the job waits for the user (DASH-202)", () => {
  let dir;
  let goals;
  let jobs;
  let runner;
  let publisher;
  let bots;
  let runs;
  let sent;
  let started;
  let clock;

  const endRun = (botId, opts, record) => {
    const full = {
      trigger: opts.trigger || "manual",
      startedAt: `t${++clock}`,
      ...(opts.goal && opts.goal.goalId
        ? { goalId: opts.goal.goalId, taskId: opts.goal.taskId || null }
        : {}),
      ...record,
    };
    (runs[botId] = runs[botId] || []).push({ ...full });
    const held = jobs.afterRun({ botId, opts, record: full });
    if (!held) publisher.endRun(bots[botId], full);
    return full;
  };
  const userRun = (botId) => {
    publisher.startRun(botId, undefined, {
      hold: jobs.holdsRun(bots[botId], {}),
    });
    return endRun(
      botId,
      { prompt: "Sweep the tickets" },
      { status: "completed", output: "Swept." },
    );
  };
  const settle = () => new Promise((r) => setImmediate(r));
  const until = async (fn) => {
    for (let i = 0; i < 300; i++) {
      if (fn()) return true;
      await settle();
    }
    return false;
  };
  const onlyJob = () => goals.listGoals({ workspaceId: "ws1" })[0] || null;
  const task = () => onlyJob() && onlyJob().tasks[0];

  const setUp = (onFail) => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-reach-"));
    bots = {
      tb: {
        id: "tb",
        ...ticketBot([{ ...mergedPrsStep(), id: "step_m" }], onFail),
      },
    };
    runs = {};
    sent = [];
    started = [];
    clock = 0;
    publisher = new BotEventPublisher({
      publish: (msg) => sent.push(msg),
      providerType: () => null,
    });
    goals = createGoalStore({
      root: path.join(dir, "goals"),
      onChange: (change) => {
        jobs.onChange(change);
        runner.schedule();
      },
    });
    jobs = createCheckJobs({
      goals: () => goals,
      getBot: (id) => bots[id] || null,
      publisher,
      patchRun: (id, startedAt, patch) => {
        const run = (runs[id] || []).find((r) => r.startedAt === startedAt);
        if (run) Object.assign(run, patch);
      },
      getRuns: (id) => runs[id] || [],
      notify: () => {},
      handoffFor: () => null,
    });
    runner = createFlowRunner({
      store: goals,
      runCheck: (check, input, ctx) => runCheck(check, input, ctx),
      checkContext: async () => ({
        callTool: async () => unreachable(MESSAGE),
        isReadOnly: () => true,
      }),
      runBot: async (botId, opts) => {
        started.push({ botId, opts });
        return endRun(botId, opts, { status: "completed", output: "Again." });
      },
    });
    runner.start();
  };

  afterEach(() => {
    runner.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  for (const onFail of ["retry", "stop", "you"]) {
    it(`onFail ${onFail}: no retry; it waits for the user with the message`, async () => {
      setUp(onFail);
      userRun("tb");
      assert.ok(await until(() => task() && task().status === "needs-you"));
      for (let i = 0; i < 20; i++) await settle();
      assert.equal(task().status, "needs-you", "not closed as out of tries");
      assert.equal(started.length, 0, "not sent back to the bot");
      const state = jobs.stateOf(onlyJob().id);
      assert.equal(state.setup, true);
      assert.equal(state.reason, MESSAGE);
    });
  }
});

describe("saving any check that names a provider (DASH-223)", () => {
  const ctx = {
    connectors: ["Atlassian MCP"],
    connections: ["Atlassian MCP", "Atlassian Official MCP V2", "GitHub"],
  };
  const helperStep = (withArgs) => ({
    kind: "check",
    name: "It accounted for work finished since the ticket was filed",
    check: { kind: "helper", use: "tracker.sinceFiled", with: withArgs },
  });

  it("refuses DASH-149's setting: a helper whose provider is a Claude connector, naming what to use", () => {
    const r = checkBot(
      ticketBot([helperStep({ provider: "Atlassian MCP", cloudId: "c" })]),
      ctx,
    );
    const e = r.errors.find((x) => x.includes("Claude connector"));
    assert.ok(e, r.errors.join("; "));
    assert.match(
      e,
      /^"It accounted for work finished since the ticket was filed": /,
    );
    assert.match(e, /"Atlassian Official MCP V2", "GitHub"/);
  });

  it("accepts the same helper on an MCP provider", () => {
    const r = checkBot(
      ticketBot([helperStep({ provider: "Atlassian Official MCP V2" })]),
      ctx,
    );
    assert.deepEqual(
      r.errors.filter((x) => /connection|connector/i.test(x)),
      [],
    );
  });

  it("refuses a provider the user doesn't have, and a tracker helper with none", () => {
    const missing = checkBot(
      ticketBot([helperStep({ provider: "Jira" })]),
      ctx,
    );
    assert.ok(
      missing.errors.some((x) =>
        x.includes(`reads "Jira", which isn't on your Connections page`),
      ),
      missing.errors.join("; "),
    );
    const none = checkBot(ticketBot([helperStep({})]), ctx);
    assert.ok(
      none.errors.some((x) =>
        x.includes("needs a connection to read the tracker"),
      ),
      none.errors.join("; "),
    );
  });

  it("reads providers from a package's inputs and a recipe's steps too", () => {
    const pkg = {
      kind: "check",
      name: "Pkg",
      check: {
        kind: "package",
        package: "x",
        inputs: { provider: "Atlassian MCP" },
      },
    };
    const recipe = {
      kind: "check",
      name: "Recipe",
      check: {
        kind: "recipe",
        steps: [
          { use: "tracker.ticketExists", with: { provider: "Atlassian MCP" } },
        ],
      },
    };
    assert.equal(
      connectorCheckErrors(
        { steps: [pkg, recipe] },
        ctx.connectors,
        ctx.connections,
      ).length,
      2,
    );
  });
});

// DASH-244: a setup, teardown or always tool step runs with no AI, so a
// Claude connector is refused at save, like a check's.
describe("a bot's fixed steps and Claude connectors", () => {
  const connectors = ["Atlassian MCP"];
  const connections = ["Atlassian MCP", "Atlassian Official MCP V2", "GitHub"];
  it("refuses a step on a Claude connector, naming the ones it can use", () => {
    const errs = connectorStepErrors(
      {
        setup: [
          { name: "found", tool: "Atlassian MCP › searchJiraIssuesUsingJql" },
        ],
        teardown: [{ name: "pr", tool: "GitHub › create_pull_request" }],
      },
      connectors,
      connections,
    );
    assert.deepEqual(errs, [
      'Setup step "found" calls "Atlassian MCP", which is a Claude connector. Only a bot\'s AI can use a Claude connector; a fixed step can\'t. Use one of your MCP connections instead: "Atlassian Official MCP V2", "GitHub".',
    ]);
  });
  it("says when a step's provider isn't on the Providers page", () => {
    const errs = connectorStepErrors(
      {
        always: [{ name: "report", tool: "Jira › addOrEditJiraIssueComment" }],
      },
      connectors,
      connections,
    );
    assert.match(
      errs[0],
      /^Always step "report" calls "Jira", which isn't on your Connections page/,
    );
  });
  it("leaves commands and a team file's @type refs alone", () => {
    assert.deepEqual(
      connectorStepErrors(
        {
          teardown: [
            { name: "push", run: "git push" },
            { name: "pr", tool: "@github › create_pull_request" },
          ],
        },
        connectors,
        connections,
      ),
      [],
    );
  });
});
