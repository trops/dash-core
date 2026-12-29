/**
 * flowBotHooks.js
 *
 * What a bot's checks need from the bots (flowController.useBots), built
 * from the bot controller: run a job's bot or reviewer, find a bot, call a
 * read-only tool for a check, and have the lead write a script check.
 */
"use strict";

const { answersInJob } = require("../jobs/answersInJob");
const { isHelper } = require("../bots/botJobs");
const { isLead } = require("../bots/teamLeads");
const { isOnTeam, teamOf } = require("../bots/teams");
const { normalizeMcpResult } = require("../bots/mcpResult");
const { ensureBotServers } = require("../bots/toolSources");
const { READ_NAME } = require("../checks/kinds/toolCall");
const {
  CONNECTOR_CLASS,
  connectorCheckText,
  notConnectedText,
  missingText,
  unreachable,
  isNotConnected,
} = require("../checks/providerReach");

// A tool whose name says it reaches outside: sends, posts, changes. (Wider
// than permissionGate's write pattern, which is about paths.)
const ACTS =
  /send|post|reply|create|update|edit|delete|remove|merge|publish|write|comment|push|pay|transfer|invite|share|upload|append|move|rename|mkdir|chmod/i;
const isWriteTool = (name) => ACTS.test(String(name || ""));

// A run for a bot's checks job: its flow is `checks_<botId>`
// (botChecks.checksFlow), named in the run's `via`.
const finishesJob = (opts) =>
  /^flow:checks_/.test(String((opts && opts.via) || ""));

function flowBotHooks(ctl) {
  const win = () => ctl._getMainWindow();
  const providerList = () => {
    try {
      const { providers = [] } =
        ctl._providers.listProviders(win(), ctl._appId) || {};
      return providers.filter(Boolean);
    } catch (_e) {
      return [];
    }
  };
  const toolDefs = (server) => {
    const live = ctl._connectedServers().find((c) => c.serverName === server);
    return live && Array.isArray(live.tools) ? live.tools : null;
  };
  const isReadOnlyTool = (server, tool) => {
    const defs = toolDefs(server);
    const def = defs ? defs.find((t) => t && t.name === tool) : null;
    const a = (def && def.annotations) || {};
    if (a.readOnlyHint === true) return true;
    if (a.readOnlyHint === false || a.destructiveHint === true) return false;
    return (
      READ_NAME.test(String(tool)) &&
      !isWriteTool(tool) &&
      !ACTS.test(String(tool))
    );
  };
  const startServer = async (server, workspaceId) => {
    if (!ctl._mcp || !ctl._mcp.startServer || !ctl._providers) return null;
    return ensureBotServers({
      bot: { id: "flow-check", mcpServers: [server], workspaceId },
      connected: ctl._connectedServers(),
      getProvider: async (name) =>
        ctl._providers.getProvider(win(), ctl._appId, name),
      startServer: (name, mcpConfig, credentials, ws) =>
        ctl._mcp.startServer(
          win(),
          name,
          mcpConfig,
          credentials,
          ws,
          null,
          ctl._appId,
        ),
    });
  };

  /**
   * Why a check can't reach this provider (DASH-202), or null: it isn't on
   * the Providers page, or it's a Claude connector (only a bot's AI run
   * reaches one).
   */
  const reachProblem = async (server) => {
    if (!ctl._providers || !ctl._providers.getProvider) return null;
    let got;
    try {
      got = await ctl._providers.getProvider(win(), ctl._appId, server);
    } catch (_e) {
      return null; // Couldn't ask: the call says what's wrong.
    }
    if (!got || got.error) return missingText(server);
    const provider = got.provider || got;
    if (provider && provider.providerClass === CONNECTOR_CLASS) {
      return connectorCheckText(server);
    }
    return null;
  };

  return {
    runBot: (botId, opts = {}) => {
      const run = () =>
        ctl._run(botId, {
          prompt: opts.prompt,
          trigger: opts.trigger || "flow",
          via: opts.via || null,
          goal: opts.goal || null,
          ...(opts.workingDir ? { workingDir: opts.workingDir } : {}),
          ...(opts.limits ? { limits: opts.limits } : {}),
          ...(opts.ownWork ? { ownWork: true } : {}),
          // A bot's checks job is its run's team's (DASH-347).
          ...(opts.workspaceId != null
            ? { workspaceId: opts.workspaceId }
            : {}),
        });
      // A bot's checks job (its own retries, a reviewer's verdict) finishes
      // work already started, so a paused bot still does it — like a run
      // the user starts (only its own pause, not the bots it asks). Pause
      // all still stops it (DASH-12).
      return finishesJob(opts) && ctl._asJobRun
        ? ctl._asJobRun(botId, run)
        : run();
    },
    isBusy: (botId) => ctl._runner.listActive().includes(botId),
    // A rerun's approval or reviewer verdict, reused when unchanged
    // (DASH-185).
    reuseVerdict: (goal, task, step) =>
      typeof ctl.reuseVerdict === "function"
        ? ctl.reuseVerdict(goal, task, step)
        : null,
    // As it runs: its team's settings filled in (DASH-57).
    // `ctx.goalId`: a check's goal — filled from that goal's job (DASH-100),
    // so a {repo.*} or {workspace.*} folder is the job's.
    getBot: (botId, ctx = null) => {
      const jobId =
        ctx && ctx.goalId && ctl._jobs && ctl._jobs.jobForGoal
          ? ctl._jobs.jobForGoal(ctx.goalId)
          : null;
      return (
        (ctl.resolvedBot
          ? ctl.resolvedBot(botId, jobId ? { jobId } : null)
          : ctl._store.get(botId)) || null
      );
    },
    // A check's start, output and end on its job step's log (DASH-168).
    checkLog: (goalId, check) =>
      typeof ctl.checkLog === "function" ? ctl.checkLog(goalId, check) : null,
    // The work item and workspace of a check's job (DASH-100), or null.
    jobContext: (goalId) => {
      if (!ctl._jobs || !ctl._jobs.jobForGoal || !ctl._jobs.contextOf) {
        return null;
      }
      const jobId = ctl._jobs.jobForGoal(goalId);
      if (!jobId) return null;
      let ctx = ctl._jobs.contextOf(jobId);
      // The handoff its bot was handed (DASH-160): a helper check with
      // handoffFrom "handed" reads the Planner's plan, not the Coder's.
      const handed = ctl._jobs.handedTo ? ctl._jobs.handedTo(goalId) : null;
      // The files it asked you for and you answered, too (plannedFiles.js).
      if (handed) {
        const job = ctl._jobs.get ? ctl._jobs.get(jobId) : null;
        const me = ((job && job.steps) || []).find((s) => s.goalId === goalId);
        const answered = me ? answersInJob(job, me.botId) : [];
        const handedOn = { ...handed, answered };
        ctx = { ...(ctx || {}), handedOn };
      }
      // A self-test's checks are told so (DASH-140): what a test skipped
      // (a comment, a push) isn't there to check.
      const test = !!(ctl._jobs.isTest && ctl._jobs.isTest(jobId));
      return test ? { ...(ctx || {}), test: true } : ctx;
    },
    // The pictures kept on a goal's job (CHK-009).
    picturesOf: (goalId) =>
      ctl._picturesOfJob
        ? ctl._picturesOfJob(ctl._jobs && ctl._jobs.jobForGoal(goalId), goalId)
        : [],
    // The bot's GitHub sign-in for its command checks (DASH-66), or null.
    // Never logged.
    gitToken: async (botId) => {
      const bot = ctl._store.get(botId);
      if (!bot || !ctl._gitTokenFor) return null;
      return ctl._gitTokenFor(bot);
    },
    // The sign-in of the team's helper that has one (Version control), for
    // a check that only reads the pull request's tests (TEAM-018 AC35).
    helperGitToken: async (botId) => {
      const bot = ctl._store.get(botId);
      if (!bot || bot.workspaceId == null || !ctl._gitTokenFor) return null;
      for (const b of teamOf(ctl._store.list(), bot.workspaceId)) {
        const token = isHelper(b) ? await ctl._gitTokenFor(b) : null;
        if (token) return token;
      }
      return null;
    },
    listBots: (workspaceId) => teamOf(ctl._store.list(), workspaceId),

    /** A check's tool call: the provider started if needed, never a write. */
    // A provider it can't reach answers plainly, marked unreachable: a
    // setup problem for the user, not the bot (DASH-202).
    callTool: async (server, tool, args, workspaceId = null) => {
      const problem = await reachProblem(server);
      if (problem) return unreachable(problem);
      if (!isReadOnlyTool(server, tool)) {
        return { isError: true, text: `${tool} could change something.` };
      }
      const started = await startServer(server, workspaceId);
      const failed = ((started && started.failed) || []).find(
        (f) => f && f.serverName === server,
      );
      if (failed) {
        return unreachable(failed.message || notConnectedText(server));
      }
      let result;
      try {
        result = await ctl._mcp.callTool(
          win(),
          server,
          tool,
          args,
          null,
          null,
          workspaceId || null,
          null,
        );
      } catch (e) {
        if (isNotConnected(e && e.message))
          return unreachable(notConnectedText(server));
        throw e;
      }
      const out = normalizeMcpResult(result);
      if (out.isError && isNotConnected(out.text)) {
        return unreachable(notConnectedText(server));
      }
      return out;
    },
    isReadOnlyTool,
    // Check packages (DASH-106): one by ref, and a provider of a type.
    // A check's job is a team's self-test (DASH-109)?
    isTestJob: (goalId) => {
      if (!ctl._jobs || !ctl._jobs.jobForGoal || !ctl._jobs.isTest)
        return false;
      const jobId = ctl._jobs.jobForGoal(goalId);
      return !!(jobId && ctl._jobs.isTest(jobId));
    },
    teamCheck: (workspaceId, name) =>
      ctl.teamCheck ? ctl.teamCheck(workspaceId, name) : null,
    getCheckPackage: (ref) =>
      ctl.getCheckPackage ? ctl.getCheckPackage(ref) : null,
    serverForType: (botId, type) =>
      ctl.serverForType ? ctl.serverForType(botId, type) : null,

    /** Per provider, the tools a tool call check may use. */
    readOnlyTools: async (workspaceId) => {
      const out = [];
      for (const p of providerList()) {
        if (!p.mcpConfig) continue;
        try {
          await startServer(p.name, workspaceId);
        } catch (_e) {
          // Listed as not connected below.
        }
        const defs = toolDefs(p.name);
        out.push({
          server: p.name,
          type: p.type || null,
          connected: !!defs,
          tools: (defs || [])
            .filter((t) => t && isReadOnlyTool(p.name, t.name))
            .map((t) => ({
              name: t.name,
              description: String(t.description || "").slice(0, 200),
              params: Object.keys(
                (t.inputSchema && t.inputSchema.properties) || {},
              ),
            })),
        });
      }
      return out;
    },

    /** A script check's function, written by the dashboard's lead. */
    writeScript: async (workspaceId, ask, fields) => {
      const lead = ctl._store
        .list()
        .find((b) => isLead(b) && isOnTeam(b, workspaceId));
      if (!lead) return { error: "This dashboard has no lead to ask." };
      const list = (Array.isArray(fields) ? fields : [])
        .slice(0, 60)
        .map((f) => `- ${f.path} (${f.kind}): ${f.sample}`)
        .join("\n");
      const prompt = [
        `Write a JavaScript check: ${String(ask).slice(0, 1000)}`,
        "",
        "It's one function, `function check({ goal, input, from, files }) { … }`, that returns { pass: true|false, reason: one short sentence, details: anything that helps (a list of what's missing) }.",
        "It runs sealed off: no require, no fetch, no files, no process — only plain JavaScript on the fields it gets:",
        list || "- (no fields yet)",
        "",
        "Answer with the code only, inside <script></script>, with no code fence.",
      ].join("\n");
      const record = await ctl._run(lead.id, {
        prompt,
        trigger: "ask",
        via: "flow-script",
      });
      if (!record || record.skipped) {
        return {
          error: (record && record.reason) || "The lead didn't answer.",
        };
      }
      const m = /<script>([\s\S]*?)<\/script>/i.exec(
        String(record.output || ""),
      );
      return m
        ? {
            script: m[1]
              .trim()
              .replace(/^```(?:js|javascript)?\s*|\s*```$/g, ""),
          }
        : { error: "The lead answered without a script." };
    },
  };
}

module.exports = { flowBotHooks, finishesJob };
