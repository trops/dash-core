/**
 * BotRunner.js
 *
 * Executes a bot in the main process by driving the tool-loop engine (Slice 1)
 * with a fully-built RunContext (PRD FR-002 / US-002). One active run per bot;
 * streams normalized BotEvents to a caller-supplied `emit`; persists engine
 * session state (US-005) and appends a run record after every run; supports
 * abort.
 *
 * Portable (NFR-006): every Electron-coupled collaborator is injected —
 * provider/credential resolution, tool discovery, and MCP tool execution. The
 * only static dependency is the (portable) bot PermissionGate factory. The
 * Electron wiring lives in electron/controller/botController.js.
 *
 * Injected deps:
 *   engines            { getEngine(id) }                       — engine registry
 *   store              BotStore                                — get/saveSession/appendRun
 *   approvals          ApprovalRegistry                        — create(request)
 *   resolveRunProfile  async (bot) => { engineId, adapterId, baseURL, model, credentials, providerId }
 *   resolveTools       async (bot, runOpts) => { tools, resolveServer(toolName) => serverName|null }
 *   callTool           async (serverName, toolName, args, { workspaceId }) => { text, isError }
 *   audit?             (entry) => void
 *   now?               () => string (ISO)
 *   makeRequestPermission? / gate?  — test seams (default: real PermissionGate)
 */
"use strict";
const { changesNote } = require("./setupChanges");
const {
  withTestBlocks,
  TEST_BLOCKED,
  SKIP_PREFIX,
  skipKindOf,
} = require("./selfTest");
const { accountsResolver, briefResolver } = require("./botAccounts");

// Chained commands a strict bot may be told to split before its run fails.
const MAX_CHAINED = 3;
const {
  makeRefusal,
  botMessage,
  keepRefusal,
  refusalAsked,
} = require("./refusals");
const { readHandoff } = require("./botHandoff");
const { isStrict, capabilitiesBlock, handoffLine } = require("./strictMode");
const { createRequestPermission } = require("./PermissionGate");
const { deletesOrSends } = require("./riskyTools");
const { truncateText, truncateAnswer } = require("./botEvents");
const { appendAnswerText } = require("./answerText");
const { finalAnswerFrom } = require("./finalAnswer");
const { answerShape } = require("./answerShape");
const {
  connectorForTool,
  runsOnClaudeLogin,
  connectorNeedsSubscriptionMessage,
} = require("./claudeConnectors");

const {
  MAX_ATTEMPTS,
  classifyError,
  isModelGone,
  nameProvider,
  retryDelay,
} = require("./retryPolicy");
const { redactArgs } = require("../issues/issueStore");
const { missingTool, needsMessage } = require("./runEnv");
const { signInProblem } = require("./gitSignIn");
const { missingMessage } = require("./teamValues");
const { skillOfCall } = require("../skills/skillUsage");
const { withRunTeam, teamOfRun, runTeamField } = require("./runTeam");

const QUIT = Symbol("quit");

// How much of a test's answer comes back (bot-test-run PRD): enough for a
// long JSON answer, and the sample stays small.
const TEST_ANSWER_LIMIT = 32 * 1024;

// How much of an answer the returned run carries whole (DASH-36): the
// stored run keeps its last 8 KB, but a plan for several bots is longer
// and can't be read without its start.
const WHOLE_ANSWER_LIMIT = 256 * 1024;

/** Wait `ms`, or less if the run is stopped meanwhile. */
/** What a run stopped by its time limit says. */
function timeLimitNote(minutes) {
  return `Stopped after ${minutes} minute${minutes === 1 ? "" : "s"} — its time limit. Raise it in Settings › AI › Run limits, or on this bot.`;
}

function abortableSleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal && signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    if (signal) signal.addEventListener("abort", done, { once: true });
  });
}

/**
 * Two attempts' token usage added together (either may be null). Sums every
 * numeric field, so Claude Code's reportedUsd carries through (runCost's
 * addUsage keeps only the token counts).
 */
function sumUsage(a, b) {
  if (!b) return a || null;
  if (!a) return { ...b };
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = typeof v === "number" ? (out[k] || 0) + v : v;
  }
  return out;
}

/**
 * A run of the user's conversation with the bot: one they started (a
 * message, Run now, a reply) or a question they asked a lead directly.
 * These keep their own session, so a scheduled or event run in between
 * doesn't take over the conversation (and a chat doesn't take over the
 * job's). A question asked on someone's behalf (`via` the Dash team, a
 * plan build or an MCP client) isn't the user's; one from Create's Ask is.
 */
function isChatRun(trigger, via) {
  return (
    trigger === "manual" ||
    trigger === "reply" ||
    (trigger === "ask" && (!via || via === "create"))
  );
}

/**
 * The engine's events — until Dash quits mid-run (US-018 AC6). Then stop
 * waiting for the engine to wind down: it can take longer than Dash has
 * left, and the run's record must be written before Dash exits. A run the
 * user stops still waits, so the engine can report what it used.
 */
async function* untilQuit(events, signal) {
  const it = events[Symbol.asyncIterator]();
  let onAbort = null;
  const quit = new Promise((resolve) => {
    if (signal.aborted) {
      if (signal.reason === "quit") resolve(QUIT);
      return;
    }
    onAbort = () => {
      if (signal.reason === "quit") resolve(QUIT);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    for (;;) {
      const next = it.next();
      // Lost the race to a quit: its later failure is nobody's concern.
      next.catch(() => {});
      const result = await Promise.race([next, quit]);
      if (result === QUIT || result.done) return;
      yield result.value;
    }
  } finally {
    if (onAbort) signal.removeEventListener("abort", onAbort);
    if (typeof it.return === "function") {
      Promise.resolve()
        .then(() => it.return())
        .catch(() => {});
    }
  }
}

/**
 * "Today is Saturday, November 7, 2026 (America/New_York)." The date only:
 * it changes once a day, so the cached prompt still holds between runs.
 */
function dateLine(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const when = d.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  return `Today is ${when}${zone ? ` (${zone})` : ""}.`;
}

class BotRunner {
  constructor(deps = {}) {
    for (const req of [
      "engines",
      "store",
      "approvals",
      "resolveRunProfile",
      "resolveTools",
      "callTool",
    ]) {
      if (!deps[req]) throw new Error(`BotRunner: missing dependency "${req}"`);
    }
    this._engines = deps.engines;
    this._store = deps.store;
    this._approvals = deps.approvals;
    this._resolveRunProfile = deps.resolveRunProfile;
    this._resolveTools = deps.resolveTools;
    this._callTool = deps.callTool;
    this._audit = deps.audit || (() => {});
    // (request) → boolean: a built-in tool call covered by a remembered
    // "Always allow" (no approval needed). Optional.
    this._builtinAllowed = deps.builtinAllowed || (() => false);
    this._now = deps.now || (() => new Date().toISOString());
    this._makeRequestPermission =
      deps.makeRequestPermission || createRequestPermission;
    this._gate = deps.gate; // forwarded to PermissionGate ctx (optional)
    // Virtual servers whose tools are auto-allowed (e.g. "bot-memory") — the
    // bot's own sandbox, not external actions. Forwarded to the gate ctx.
    this._internalServers = deps.internalServers || [];
    // Its dashboard's brief (DASH-316) and accounts (DASH-335): botAccounts.js.
    this._briefOf = briefResolver(deps.briefFor);
    this._withAccounts = accountsResolver(deps.accountsFor);
    this._isPaused = deps.isPaused || (() => false);
    // (botId) → reason string | null: a run that may not start at all (a
    // paused bot, CRE-011 AC3). Optional.
    this._startBlocker = deps.startBlocker || (() => null);
    // Called after each run with the run's token usage so budgets (Slice 5)
    // can accrue cost. Optional — default no-op keeps the runner portable.
    this._onUsage = deps.onUsage || null;
    // ({ providerId, model, usage }) → { usd, includedInPlan, estimated,
    // equivalentUsd } — the run's cost on its record (CRE-012).
    this._costOf = deps.costOf || null;
    // Retries (US-023): attempts and jitter source; `sleep(ms, signal)`
    // waits between attempts and ends early when the run is stopped.
    this._retry = {
      maxAttempts: MAX_ATTEMPTS,
      random: Math.random,
      ...(deps.retry || {}),
    };
    this._sleep = deps.sleep || abortableSleep;
    // ({ botId, providerId, model }) → Promise<{ model, known, label? } |
    // model | null>: the model to run on when this one turns out to be gone
    // (the list is checked again first). `known`: it replaces the gone one;
    // otherwise it's the job's default (`label` says which). `takesEffort`
    // false: the model has no effort setting. Optional.
    this._replacementModel = deps.replacementModel || null;
    // (providerId, model) → its name in words ("Haiku 5.5"). Optional.
    this._modelName = deps.modelName || ((_p, id) => id);
    /** @type {Map<string, AbortController>} */
    this._active = new Map();
    /** @type {Map<string, string>} botId → ISO start of its in-flight run */
    this._startedAt = new Map();
  }

  isRunning(botId) {
    return this._active.has(botId);
  }

  listActive() {
    return [...this._active.keys()];
  }

  /** When the bot's in-flight run started (ISO), or null when idle. */
  startedAt(botId) {
    return this._startedAt.get(botId) || null;
  }

  /**
   * Abort an in-flight run. `reason` "quit" (Dash is quitting, US-018 AC6)
   * records it as "interrupted"; otherwise it was stopped by the user.
   * @returns {boolean} whether a run was aborted
   */
  /**
   * Stop a bot's run. `reason` "quit": interrupted (Dash is closing);
   * "fail" with a `message`: the run fails with that error (an approval
   * that wasn't answered in time, DASH-32); otherwise stopped.
   */
  abort(botId, reason, message) {
    const controller = this._active.get(botId);
    if (!controller) return false;
    if (reason === "fail" && message) {
      controller.abort({ fail: String(message) });
    } else {
      controller.abort(reason === "quit" ? "quit" : "stop");
    }
    return true;
  }

  /**
   * Run a bot to completion.
   * @param {string} botId
   * @param {{ prompt?: string, trigger?: string, emit?: (e: object) => void }} opts
   * @returns {Promise<object>} the appended run record (or a skip marker)
   */
  /** Does this bot run strict (DASH-116)? Its own setting, or its team's. */
  _isStrict(bot) {
    let team = null;
    if (
      bot &&
      bot.workspaceId != null &&
      this._store &&
      typeof this._store.getTeamSettings === "function"
    ) {
      try {
        team = this._store.getTeamSettings(bot.workspaceId);
      } catch (_e) {
        team = null;
      }
    }
    return isStrict(bot, team);
  }

  /**
   * A run's provider tools by provider, for a strict bot's "What you can
   * do" block: Dash's own internal tools (memory, results) left out.
   */
  _toolsByProvider(tools, resolveServer, connectors = []) {
    const internal = new Set(this._internalServers || []);
    const out = {};
    for (const t of tools || []) {
      if (!t || !t.name) continue;
      let server = null;
      try {
        server = resolveServer(t.name);
      } catch (_e) {
        server = null;
      }
      if (!server || internal.has(server)) continue;
      (out[server] = out[server] || []).push(t.name);
    }
    for (const c of connectors || []) {
      if (!c || !c.provider || !Array.isArray(c.allowed)) continue;
      out[c.provider] = [...(out[c.provider] || []), ...c.allowed];
    }
    return out;
  }

  /**
   * The bot as it runs for its team (DASH-347), with that team's settings
   * filled in: { bot, missing } (runTeam.js).
   */
  _withTeamValues(bot, opts = {}) {
    return withRunTeam(this._store, bot, opts);
  }

  async run(botId, opts = {}) {
    const sendEvent = typeof opts.emit === "function" ? opts.emit : () => {};
    // What went wrong along the way (a server that couldn't start, a
    // connector that wasn't connected) — kept on the run (issues PRD), not
    // only shown while it runs.
    const warnings = [];
    const emit = (event) => {
      if (event && event.type === "warning" && event.message) {
        if (warnings.length < 20) {
          warnings.push({
            message: String(event.message).slice(0, 500),
            ...(event.provider ? { provider: String(event.provider) } : {}),
            ...(event.detail
              ? { detail: String(event.detail).slice(0, 500) }
              : {}),
          });
        }
      }
      sendEvent(event);
    };

    if (this._active.has(botId)) {
      const skip = {
        botId,
        skipped: true,
        reason: "a run is already in progress",
      };
      emit({ type: "skipped", reason: skip.reason });
      return skip;
    }

    // A test (bot-test-run PRD) runs the definition it's given — the form as
    // it stands, saved or not — and keeps nothing: no session, no record.
    const test = !!opts.test;
    const stored = opts.bot || this._store.get(botId);
    if (!stored) throw new Error(`BotRunner.run: no bot "${botId}"`);
    // Its team's settings filled in (DASH-57): {repoUrl} in its
    // instructions, folders and checks becomes this team's value. One it
    // uses with no value fails the run, saying which. A bot on several
    // teams (DASH-347) runs as it is on its job's team (opts.workspaceId):
    // that team's settings, brief, memory and session — and that team's
    // accounts (DASH-335, Connections).
    const teamed = this._withTeamValues(stored, opts);
    const filled = { ...teamed, bot: this._withAccounts(teamed.bot) };
    const runTeam = teamOfRun(filled.bot);
    // A team's self-test (DASH-109): its outward commands are blocked.
    const bot = opts.selfTest ? withTestBlocks(filled.bot) : filled.bot;

    const blocked = this._startBlocker(botId);
    if (blocked) {
      emit({ type: "skipped", reason: blocked });
      return { botId, skipped: true, reason: blocked };
    }

    const trigger = opts.trigger || "manual";
    const chat = isChatRun(trigger, opts.via);
    // A run may override the bot's approval policy — the Dash team's runs
    // inside an approved plan build (the plan was the consent, CRE-003 AC3).
    const approvalPolicy = opts.approvalPolicy || bot.approvalPolicy;
    // A run its team lead started (DASH-29): the bot's own policy, but tools
    // that delete or send still ask — the lead passes on text from email,
    // Slack and other bots.
    const leadRequest = !!opts.leadRequest;
    const startedAt = this._now();
    // Approval decisions made during this run, for the run record (Bots view
    // › Activity). Names only — never the tool's input.
    const approvalLog = [];
    const createApproval = (request) => {
      // A built-in tool the user chose Always allow for (a web fetch of a
      // site or page) runs without asking — logged like any granted call.
      if (
        request &&
        !request.serverName &&
        this._builtinAllowed({ ...request, botId })
      ) {
        this._audit({
          outcome: "granted",
          botId,
          toolName: request.toolName,
          serverName: null,
          runStartedAt: startedAt,
        });
        return { id: null, promise: Promise.resolve({ allow: true }) };
      }
      // The run it came from goes with it, for the audit log.
      const pending = this._approvals.create({
        ...request,
        runStartedAt: startedAt,
      });
      // Waiting for the user doesn't count toward the time limit.
      waitingOnUser++;
      pauseTimeLimit();
      const done = () => {
        waitingOnUser = Math.max(0, waitingOnUser - 1);
        if (!waitingOnUser) startTimeLimit();
      };
      Promise.resolve(pending && pending.promise)
        .then((decision) => {
          const linked = connectorForTool(
            linkedConnectors,
            request && request.toolName,
          );
          approvalLog.push({
            tool: linked
              ? linked.tool
              : (request && request.toolName) || "tool",
            provider: (request && request.serverName) || null,
            decision:
              decision && decision.allow
                ? decision.remember
                  ? "allowed-always"
                  : "allowed"
                : "denied",
          });
        })
        .catch(() => {})
        .finally(done);
      return pending;
    };
    const controller = new AbortController();
    this._active.set(botId, controller);

    // What its setup refused in this run (DASH-115): the exact command or
    // tool, why, and the fix, kept on the run and the job. The bot is told
    // Dash's reason and carries on; it never asks the user to grant it
    // something (a handoff that does fails the run with the reason). A
    // self-test's own block (DASH-109) is expected: it's listed with what
    // the test skipped, and the bot carries on.
    const refusals = [];
    const ownBlocked =
      stored && stored.commands && Array.isArray(stored.commands.blocked)
        ? stored.commands.blocked
        : [];
    // A strict bot's handoff is checked for them too (DASH-116).
    const failOnRefusal = !!opts.failOnRefusal || this._isStrict(bot);
    let chained = 0;
    const onRefused = (info) => {
      const testBlock =
        !!opts.selfTest &&
        info &&
        info.reason === "blocked-list" &&
        TEST_BLOCKED.includes(info.rule) &&
        !ownBlocked.includes(info.rule);
      const r = makeRefusal({
        ...(info || {}),
        botName: bot.name || null,
        ...(testBlock ? { test: true } : {}),
      });
      keepRefusal(refusals, r);
      if (testBlock) {
        if (typeof opts.onTestSkip === "function") {
          try {
            opts.onTestSkip({ command: r.what, botName: bot.name || botId });
          } catch (_e) {
            // Listing it never stops the run.
          }
        }
        return {
          message: `${SKIP_PREFIX} \`${r.what}\` wasn't run (outward commands are blocked in a self-test, on purpose). Carry on with the rest of your task. In your answer, say it was skipped in this self-test and what you would have done; never say it happened, and never make up a link, number or id for it.`,
        };
      }
      emit({ type: "refused", refusal: r });
      // A chained command (DASH-140) ran nothing and only needs splitting:
      // the bot is told so and goes on, up to MAX_CHAINED times in a run.
      if (info && info.reason === "chained") {
        chained += 1;
        if (chained <= MAX_CHAINED) {
          return {
            message: `Not run: ${r.why}. Nothing ran. Run the same steps again one command per call (cd first if you need to; the shell keeps its folder between calls).`,
          };
        }
      }
      // The bot is told Dash's reason and a way on, and the run goes on
      // (DASH-115): never interrupted — an interrupted tool call comes back
      // from the engine as "STOP … wait for the user", and on an unattended
      // run nobody is there. The refusal stays on the run and the job (the
      // user's fix is there); a handoff that asks about it still fails the
      // run (below).
      return { message: botMessage(r, info && info.reason) };
    };
    this._startedAt.set(botId, startedAt);

    let status = "completed";
    let usage = null;
    let errorMessage = null;
    let runProfile = null;
    // Its model was gone and it ran on another: { from, to, known, label }.
    let modelSwap = null;
    // The run's answer (its text), kept on the run record — what a team lead
    // reads back. Capped to the last 8 KB; the store seals it at rest.
    let answer = "";
    let afterTool = false;
    // Where its final answer starts in `answer`: the text after its last
    // tool call (DASH-249), so a job's step isn't its progress notes.
    let finalFrom = 0;
    // Tool-call summary for the conversation view: tool, provider, ok —
    // never arguments or results (they can hold email content).
    const toolCalls = [];
    const callIndex = new Map();
    // Each call's input, by id — only kept on the run when the call fails.
    const callInputs = new Map();
    const toolErrors = [];
    // Shell commands it found missing (DASH-53), each warned about once.
    const neededTools = new Set();
    // A refused GitHub sign-in, warned about once (DASH-55).
    let signInWarned = false;
    // The bot's GitHub token for git and gh, from its GitHub provider.
    let gitToken = null;
    let providerOf = () => null;
    // This run's granted Claude connectors (set once its tools resolve).
    let linkedConnectors = [];
    let attempts = 0;
    // The time limit (Settings › AI): the time left, counted only while the
    // run isn't waiting on the user to approve something.
    let timeLimit = null;
    let timeLimitMinutes = null;
    let timeLeftMs = null;
    let timerStartedAt = 0;
    let waitingOnUser = 0;
    function startTimeLimit() {
      if (timeLeftMs === null || timeLimit || waitingOnUser) return;
      timerStartedAt = Date.now();
      timeLimit = setTimeout(
        () => controller.abort("time-limit"),
        Math.max(0, timeLeftMs),
      );
      if (timeLimit && typeof timeLimit.unref === "function") timeLimit.unref();
    }
    function pauseTimeLimit() {
      if (!timeLimit) return;
      clearTimeout(timeLimit);
      timeLimit = null;
      timeLeftMs -= Date.now() - timerStartedAt;
    }

    try {
      if (filled.missing.length) {
        throw new Error(missingMessage(filled.missing));
      }
      const profile = await this._resolveRunProfile(bot);
      runProfile = profile;
      const engine = this._engines.getEngine(profile.engineId);
      if (!engine) {
        throw new Error(`no engine registered for "${profile.engineId}"`);
      }

      const {
        tools,
        resolveServer,
        // Virtual servers this run is configured with beyond the bot's
        // providers (the Dash team's build tools, CRE-011) — the gate asks
        // about their tools instead of refusing them as unconfigured.
        servers: extraServers = [],
        // Claude connectors from the user's Claude account (bots only): the
        // granted ones, every one in the account, and their read-only tools.
        connectors = [],
        connectorServers = [],
        readOnlyTools = [],
        // What the bot should know about this run's tools ("Gmail was
        // left out"), added to its instructions.
        notes: toolNotes = [],
        // What its providers offer that this run leaves out (DASH-353).
        leftOut = [],
        // Its GitHub provider's token, for git and gh (DASH-55).
        gitToken: resolvedGitToken = null,
        // Its connections and skills now (setupChanges.js), and the skills
        // already in its instructions.
        setup = null,
        preloaded = [],
      } = await this._resolveTools(bot, { ...opts, emit });
      gitToken = resolvedGitToken;
      providerOf = (name) => {
        try {
          return resolveServer(name) || null;
        } catch (_e) {
          return null;
        }
      };
      // Only a run on the Claude subscription has the account's connectors
      // (with an API key the CLI loads none): say so, never run without them.
      if (connectors.length && !runsOnClaudeLogin(profile)) {
        throw new Error(connectorNeedsSubscriptionMessage(connectors));
      }
      linkedConnectors = connectors;

      // Tools their server declares read-only (MCP readOnlyHint, or the
      // catalog's readOnlyTools) — the gate runs these without a prompt
      // unless the bot asks before every tool.
      const readOnly = new Set(
        (tools || [])
          .filter(
            (t) => t && t.annotations && t.annotations.readOnlyHint === true,
          )
          .map((t) => t.name),
      );
      for (const name of readOnlyTools) readOnly.add(name);
      const toolsByName = new Map(
        (tools || []).filter((t) => t && t.name).map((t) => [t.name, t]),
      );
      const requestPermission = this._makeRequestPermission({
        botId,
        workspaceId: bot.workspaceId,
        allowedTools: bot.allowedTools || [],
        mcpServers: [...(bot.mcpServers || []), ...extraServers],
        internalServers: this._internalServers,
        resolveServer,
        createApproval,
        approvalPolicy,
        leadRequest,
        isReadOnly: (toolName) => readOnly.has(toolName),
        deletesOrSends: (toolName) => deletesOrSends(toolName, toolsByName),
        // Read-only tools that ran without asking show in the run's
        // approvals too, so the user can see what ran.
        audit: (entry) => {
          if (entry && entry.outcome === "read-only") {
            const linked = connectorForTool(linkedConnectors, entry.toolName);
            approvalLog.push({
              tool: linked ? linked.tool : entry.toolName || "tool",
              provider: entry.serverName || null,
              decision: "read-only",
            });
          }
          // A tool on no provider it's set up with (DASH-115).
          if (entry && entry.outcome === "denied-unconfigured") {
            onRefused({
              reason: entry.serverName
                ? "not-its-provider"
                : "provider-missing",
              tool: entry.toolName,
              server: entry.serverName || null,
            });
          }
          this._audit({ ...entry, runStartedAt: startedAt });
        },
        isPaused: () => this._isPaused(botId),
        gate: this._gate,
      });

      // This run's loaded skills (DASH-268), so it keeps their version.
      const skillCache = new Map();
      const executeTool = async (toolName, input) => {
        const serverName = resolveServer(toolName);
        if (!serverName) {
          const told = onRefused({
            reason: "provider-missing",
            tool: toolName,
          });
          return {
            text:
              (told && told.message) || `No MCP server for tool "${toolName}".`,
            isError: true,
          };
        }
        const called = await this._callTool(serverName, toolName, input, {
          workspaceId: bot.workspaceId,
          // Lets the caller apply this bot's per-provider tool limits.
          botId,
          // A Dash team run inside a Create plan: its memory (4e-1).
          ...(opts.planId ? { planId: opts.planId } : {}),
          // The skills this run loaded (DASH-268): it keeps their version.
          skillCache,
          // The goal this run works on (goals ledger): the goal tools set
          // it when the bot creates a goal or claims a task.
          ...(opts.goal ? { goal: opts.goal } : {}),
          ...(opts.conversationId
            ? { conversationId: opts.conversationId }
            : {}),
          botName: bot.name || null,
        });
        // A tool outside its provider tools (DASH-115): refused, recorded.
        if (called && called.refused && typeof called.refused === "object") {
          const { refused, ...rest } = called;
          const told = onRefused({
            ...refused,
            tool: refused.tool || toolName,
            input,
          });
          // What the bot reads: Dash's reason and a way on.
          return told && told.message ? { ...rest, text: told.message } : rest;
        }
        return called;
      };

      // A run does the bot's job against current data → fresh conversation.
      // Resume only when explicitly continuing (reply-to-continue) AND the
      // stored session was produced by this engine. Anything a bot should
      // carry between runs belongs in its memory tools. The user's chat
      // resumes its own session (a bot saved before there was one: the
      // shared one).
      const stored = chat
        ? bot.chatSession === undefined
          ? bot.session
          : bot.chatSession
        : bot.session;
      const session =
        opts.continueSession && stored && stored.engine === engine.id
          ? stored.state
          : null;

      // A continued conversation is told what changed in its connections
      // and skills since its last message; it goes by the old ones if not.
      const setupBefore = session ? stored.setup || null : null;
      const setupNow = setup || setupBefore;
      const changed = changesNote(setupBefore, setup, { preloaded });

      // A strict bot (DASH-116): only what its setup lists, said up front.
      const strict = this._isStrict(bot);
      const canDo = strict
        ? capabilitiesBlock({
            tools: this._toolsByProvider(tools, resolveServer, connectors),
            commands:
              bot.commands && Array.isArray(bot.commands.allowed)
                ? bot.commands.allowed
                : [],
            folders: Array.isArray(bot.projects) ? bot.projects : [],
            builtins:
              bot.role === "lead" || opts.noTools
                ? "none"
                : bot.builtinTools === "none" ||
                    bot.builtinTools === "read-only"
                  ? bot.builtinTools
                  : "all",
          })
        : null;

      const ctx = {
        botId,
        prompt: changed ? `${changed}\n\n${opts.prompt || ""}` : opts.prompt,
        images: opts.images || null, // sent with it (LW-PIC)
        // A bot that runs a program (DASH-221): the program and its settings
        // (team values filled in), and the job it was handed as data.
        ...(bot.step
          ? {
              step: bot.step,
              handedOn: {
                item: (opts.teamContext && opts.teamContext.item) || null,
                workspace:
                  (opts.teamContext && opts.teamContext.workspace) || null,
                picks: opts.teamPicks || {},
                handoff: (opts.handedOn && opts.handedOn.handoff) || null,
                from: (opts.handedOn && opts.handedOn.from) || null,
                job: (opts.handedOn && opts.handedOn.job) || null,
                undone: (opts.handedOn && opts.handedOn.undone) || null,
              },
            }
          : {}),
        model: profile.model,
        credentials: profile.credentials,
        adapterId: profile.adapterId,
        baseURL: profile.baseURL,
        ownServer: profile.ownServer || null,
        // Dash's built-in instructions and the user's own
        // (builtinInstructions.js), then the style's line on answer length,
        // then the date: the instructions replace Claude Code's own prompt,
        // so without it a bot asked about "today" shells out to `date`.
        systemPrompt: [
          profile.instructions != null
            ? profile.instructions
            : bot.instructions,
          this._briefOf(bot),
          profile.styleLine,
          ...(Array.isArray(toolNotes) ? toolNotes : []),
          canDo,
          opts.noTools ? null : handoffLine(this._store, bot),
          dateLine(this._now()),
        ]
          .filter(Boolean)
          .join("\n\n"),
        tools,
        session,
        // Run limits (Settings › AI, or the bot's own): steps and, on an API
        // key, cost. The time limit is kept below.
        // A flow step's own limit wins (flows PRD, phase 5).
        maxTurns:
          opts.limits && opts.limits.steps > 0
            ? opts.limits.steps
            : profile.maxTurns != null
              ? profile.maxTurns
              : bot.maxTurns,
        maxCostUsd: profile.maxCostUsd || null,
        // What the run has cost so far, for engines that check the cost
        // limit themselves (tool-loop).
        costSoFar: (u) => {
          if (!this._costOf || !u) return 0;
          const c = this._costOf({
            providerId: profile.providerId,
            model: profile.model,
            usage: u,
          });
          return (c && c.usd) || 0;
        },
        effort: profile.effort || null,
        longCache: !!profile.longCache,
        signal: controller.signal,
        requestPermission,
        executeTool,
        leftOut,
        workspaceId: bot.workspaceId,
        // For engines with their own agent loop + native tools (claude-agent):
        // a sandbox dir — or a flow task's own copy of the bot's folder —
        // the approval policy, and a direct approval channel.
        workingDir: opts.workingDir || profile.workingDir,
        // Shell commands it may run without asking, and never (phase 5).
        commands: bot.commands || null,
        // Its folders (DASH-47): where its built-in tools may read, change
        // and run commands. None → no fence.
        projects: Array.isArray(bot.projects) ? bot.projects.slice() : [],
        approvalPolicy,
        leadRequest,
        createApproval,
        // What its setup refuses is recorded and ends the run (DASH-115).
        onRefused,
        // Only what its setup lists (DASH-116).
        ...(strict ? { strict: true } : {}),
        // A self-test (DASH-109): its Claude connectors' tools that could
        // change something are skipped too, and listed on the job (DASH-140).
        ...(opts.selfTest
          ? {
              selfTest: true,
              onTestSkip: (n) => {
                if (typeof opts.onTestSkip !== "function") return;
                try {
                  opts.onTestSkip({ ...n, botName: bot.name || botId });
                } catch (_e) {
                  // Listing it never stops the run.
                }
              },
            }
          : {}),
      };
      // Its git and gh commands sign in to GitHub with it (DASH-55).
      if (gitToken) ctx.gitToken = gitToken;
      if (connectors.length) {
        ctx.connectors = connectors;
        ctx.connectorServers = connectorServers;
      }
      // Engine built-ins this bot may use: a team lead gets none (bot-teams
      // TEAM-002 AC4); Dash team roles get what their job needs (CRE-011) —
      // the run profile says which.
      // A run asked only to answer from its prompt (noTools — the Dash
      // Lead routing a task via MCP, TEAM-016) gets none either.
      // Any other bot: its own setting (DASH-27); left out → all of them.
      if (bot.role === "lead" || opts.noTools) ctx.builtinTools = "none";
      else if (profile.builtinTools) ctx.builtinTools = profile.builtinTools;
      else if (bot.builtinTools === "none" || bot.builtinTools === "read-only")
        ctx.builtinTools = bot.builtinTools;

      // The time limit: stop the run (and any retry) when it's up.
      const runMinutes =
        opts.limits && opts.limits.minutes > 0
          ? opts.limits.minutes
          : profile.maxMinutes;
      if (runMinutes > 0) {
        timeLimitMinutes = runMinutes;
        timeLeftMs = runMinutes * 60 * 1000;
        startTimeLimit();
      }

      // Attempts (US-023 AC1): a run that fails on temporary trouble — before
      // it used any tool — is tried again after a growing wait. An attempt's
      // error is held back until we know it's final.
      let swappedModel = false;
      for (;;) {
        attempts++;
        let failure = null;
        let usedTool = false;
        for await (let event of untilQuit(engine.run(ctx), controller.signal)) {
          if (event.type === "error") {
            failure = event;
            // A failed attempt still used tokens.
            if (event.usage) usage = sumUsage(usage, event.usage);
            continue;
          }
          // A self-test's planned skip (DASH-177): the engine reports the
          // denied call as an error; it's marked as skipped, not failed.
          if (
            opts.selfTest &&
            event.type === "tool_result" &&
            skipKindOf(event.output)
          ) {
            event = { ...event, isError: false, skipped: "self-test" };
          }
          emit(event);
          if (event.type === "text" && event.text) {
            answer = appendAnswerText(answer, event.text, { afterTool });
            // A new paragraph after a tool starts the final answer; text
            // that goes on mid-sentence ("Found " … "3 emails.") doesn't.
            if (afterTool && /\n\s*$/.test(answer.slice(0, -event.text.length)))
              finalFrom = answer.length - event.text.length;
            afterTool = false;
          }
          if (event.type === "tool_call") {
            afterTool = true;
            usedTool = true;
          }
          if (event.type === "tool_call" && event.name) {
            // A Claude connector's tool: its own name, under its provider.
            const linked = connectorForTool(connectors, event.name);
            // Bridged tools arrive as "mcp__bot-mcp__<tool>" on the agent engine.
            const tool = linked
              ? linked.tool
              : String(event.name).replace(/^mcp__[^_]+(?:-[^_]+)*__/, "");
            callIndex.set(event.id, toolCalls.length);
            toolCalls.push({
              tool,
              provider: linked ? linked.connector.provider : providerOf(tool),
              ok: null,
              // Which skill it loaded (DASH-269: Settings › Skills counts).
              ...skillOfCall(tool, event.input),
            });
            callInputs.set(event.id, event.input);
          } else if (event.type === "tool_result" && callIndex.has(event.id)) {
            const at = callIndex.get(event.id);
            toolCalls[at].ok = !event.isError;
            if (event.skipped) toolCalls[at].skipped = event.skipped;
            // A failed call: what it was asked with (secrets hidden,
            // clipped) and the error — so the run says why (issues PRD).
            // Kept apart from the plain summary and sealed at rest.
            if (event.isError && toolErrors.length < 20) {
              toolErrors.push({
                call: at,
                args: redactArgs(callInputs.get(event.id)),
                error: String(
                  typeof event.output === "string"
                    ? event.output
                    : JSON.stringify(event.output || ""),
                ).slice(0, 500),
              });
            }
            // A shell command that isn't installed: one plain warning on
            // the run, naming it (DASH-53) — not a confusing failure later.
            if (toolCalls[at].tool === "Bash") {
              const tool = missingTool(
                typeof event.output === "string"
                  ? event.output
                  : JSON.stringify(event.output || ""),
              );
              if (tool && !neededTools.has(tool)) {
                neededTools.add(tool);
                emit({
                  type: "warning",
                  message: needsMessage(tool),
                  provider: "computer",
                });
              }
              // GitHub refused the sign-in: say where to fix it (DASH-55).
              const signIn =
                !signInWarned &&
                signInProblem(
                  typeof event.output === "string"
                    ? event.output
                    : JSON.stringify(event.output || ""),
                  { hasToken: !!gitToken },
                );
              if (signIn) {
                signInWarned = true;
                emit({ type: "warning", message: signIn, provider: "GitHub" });
              }
            }
          }
          if (event.type === "session") {
            if (test) continue;
            this._store.saveSession(
              botId,
              engine.id,
              event.session,
              chat ? "chat" : "job",
              runTeam,
              setupNow,
            );
          } else if (event.type === "done") {
            usage = sumUsage(usage, event.usage);
          }
        }
        if (!failure || controller.signal.aborted) break;

        // A run limit (steps, cost) ended it: say which, never retry.
        if (failure.code === "RUN_LIMIT") {
          status = "failed";
          errorMessage = failure.message;
          emit(failure);
          break;
        }
        // Its model is gone: check the list, and run once more on what
        // replaces it — before any tool ran, so nothing happens twice.
        if (
          !usedTool &&
          !swappedModel &&
          this._replacementModel &&
          isModelGone(failure)
        ) {
          let pick = null;
          try {
            pick = await this._replacementModel({
              botId,
              providerId: profile.providerId,
              model: ctx.model,
            });
          } catch (_e) {
            pick = null;
          }
          if (controller.signal.aborted) break;
          const next =
            pick && typeof pick === "object" ? pick.model : pick || null;
          if (next && next !== ctx.model) {
            swappedModel = true;
            modelSwap = {
              from: ctx.model,
              to: next,
              known: !(
                pick &&
                typeof pick === "object" &&
                pick.known === false
              ),
              label: (pick && typeof pick === "object" && pick.label) || null,
            };
            emit({
              type: "retrying",
              reason: "Model unavailable",
              attempt: attempts + 1,
              of: attempts + 1,
              delayMs: 0,
              message: `${this._modelName(profile.providerId, ctx.model)} isn't available any more. Running on ${this._modelName(profile.providerId, next)} instead.`,
            });
            ctx.model = next;
            if (
              pick &&
              typeof pick === "object" &&
              pick.takesEffort === false
            ) {
              ctx.effort = null;
            }
            // Recorded as the model it ran on.
            profile.model = next;
            answer = "";
            afterTool = false;
            finalFrom = 0;
            continue;
          }
        }
        const { transient, label } = classifyError(failure);
        const blocked = transient ? this._startBlocker(botId) : null;
        const retry =
          transient &&
          !usedTool &&
          !blocked &&
          attempts < this._retry.maxAttempts;
        if (!retry) {
          status = "failed";
          errorMessage = nameProvider(failure, label, profile.providerName);
          if (transient && usedTool) {
            errorMessage += " — not retried: it had already used tools";
          } else if (transient && blocked) {
            errorMessage += ` — not retried: ${blocked}`;
          } else if (transient && attempts > 1) {
            errorMessage += ` (gave up after ${attempts} attempts)`;
          }
          emit({ ...failure, message: errorMessage });
          break;
        }
        const delayMs = retryDelay(
          attempts,
          failure.retryAfterMs,
          this._retry.random,
        );
        // The next attempt starts the answer over.
        answer = "";
        afterTool = false;
        finalFrom = 0;
        emit({
          type: "retrying",
          reason: label,
          attempt: attempts + 1,
          of: this._retry.maxAttempts,
          delayMs,
          message: failure.message || "",
        });
        await this._sleep(delayMs, controller.signal);
        if (controller.signal.aborted) break;
      }
    } catch (err) {
      status = "failed";
      errorMessage = err.message || String(err);
      emit({
        type: "error",
        message: errorMessage,
        code: err.code || "RUNNER_ERROR",
      });
    } finally {
      if (timeLimit) clearTimeout(timeLimit);
      this._active.delete(botId);
      this._startedAt.delete(botId);
    }
    // Stopped by the user (abort): neither completed nor failed — even when
    // the engine threw on its way out. Stopped because Dash quit:
    // "interrupted" (US-018 AC6).
    // Stopped by its time limit: a failure that says which limit it hit.
    // Failed on purpose (an approval nobody answered in time): that error.
    const failNote =
      controller.signal.aborted &&
      controller.signal.reason &&
      typeof controller.signal.reason === "object"
        ? controller.signal.reason.fail || null
        : null;
    if (
      controller.signal.aborted &&
      controller.signal.reason === "time-limit"
    ) {
      status = "failed";
      errorMessage = timeLimitNote(timeLimitMinutes);
      emit({ type: "error", message: errorMessage, code: "RUN_LIMIT" });
    } else if (failNote) {
      status = "failed";
      errorMessage = failNote;
      emit({
        type: "error",
        message: errorMessage,
        code: controller.signal.reason.code || "APPROVAL_TIMEOUT",
      });
    } else if (controller.signal.aborted) {
      status = controller.signal.reason === "quit" ? "interrupted" : "stopped";
      errorMessage = null;
    }

    // Its handoff asks the user about a refusal (DASH-115): never a
    // question for them — the run fails with the refusal's reason. Matched
    // against what was recorded, never guessed from the prose. A self-test's
    // own block isn't (the handoff check sends that back: carry on).
    if (
      failOnRefusal &&
      status === "completed" &&
      refusals.some((r) => !r.test)
    ) {
      const h = readHandoff(answer);
      const asked =
        h && h.status === "ask"
          ? refusalAsked(
              h.question,
              refusals.filter((r) => !r.test),
            )
          : null;
      if (asked) {
        status = "failed";
        errorMessage = asked.message;
        emit({ type: "error", message: errorMessage, code: "REFUSED" });
      }
    }

    const runRecord = {
      trigger,
      status,
      ...runTeamField(runTeam), // its team (DASH-347)
      startedAt,
      endedAt: this._now(),
      usage,
      // Which model ran it and what it cost (CRE-012 AC4/AC5).
      provider: runProfile ? runProfile.providerId : null,
      model: runProfile ? runProfile.model : null,
      // Its style ("thorough"): shown with the model (which model ran it).
      style: runProfile ? runProfile.style || null : null,
      // The user picked that model, rather than it being built in.
      modelChosen: runProfile ? !!runProfile.modelChosen : false,
      // Its model was gone, so it ran on another (models stay current).
      ...(modelSwap ? { modelSwap } : {}),
      cost:
        usage && runProfile && this._costOf
          ? this._costOf({
              providerId: runProfile.providerId,
              model: runProfile.model,
              usage,
            })
          : null,
      error: errorMessage,
      output: truncateAnswer(answer),
      // Its final answer starts here in output (DASH-249), when it said
      // something after its last tool.
      ...(finalAnswerFrom(answer, finalFrom, truncateAnswer(answer))
        ? {
            answerFrom: finalAnswerFrom(
              answer,
              finalFrom,
              truncateAnswer(answer),
            ),
          }
        : {}),
      // The conversation turn (Bots view, TEAM-011). The store seals the
      // prompt at rest like the answer.
      prompt: truncateText(opts.prompt || ""),
      continued: !!opts.continueSession,
      toolCalls,
      approvals: approvalLog,
    };
    // Tried more than once (US-023): how many attempts it took.
    if (attempts > 1) runRecord.attempts = attempts;
    // What its setup refused (DASH-115), for the job's Blocked card.
    // Sealed at rest like its warnings (a command can hold anything).
    if (refusals.length) runRecord.refusals = JSON.stringify(refusals);
    // Sealed at rest like the answer: a server's error can echo anything.
    if (warnings.length) runRecord.warnings = JSON.stringify(warnings);
    if (toolErrors.length) runRecord.toolErrors = JSON.stringify(toolErrors);
    // What triggered an event run (event label, publishing bot, chain).
    if (opts.source) runRecord.source = opts.source;
    // Who asked, when not the user directly (e.g. "assistant" — TEAM-004).
    if (opts.via) runRecord.via = opts.via;
    // The lead-workspace conversation it came from (release 5).
    if (opts.conversationId) runRecord.conversationId = opts.conversationId;
    // The goal and task it worked on (goals ledger), so the goal finds its
    // runs and deleting it removes them.
    if (opts.goal && opts.goal.goalId) {
      runRecord.goalId = opts.goal.goalId;
      if (opts.goal.taskId) runRecord.taskId = opts.goal.taskId;
    }
    if (test) {
      // The whole answer from its start (a JSON answer cut at the front
      // can't be read), not the record's last 8 KB.
      runRecord.test = true;
      // Its shape from the whole answer: JSON cut short no longer parses.
      runRecord.answerShape = answerShape(answer);
      runRecord.answer = answer.slice(0, TEST_ANSWER_LIMIT);
      if (answer.length > TEST_ANSWER_LIMIT) runRecord.answerCut = true;
    } else {
      this._store.appendRun(botId, runRecord);
    }

    // Feed usage to budgets (Slice 5). Optional hook; only when we captured
    // usage and know which provider/model produced it. A test counts toward
    // the saved bot it tests (`chargeTo`); one never saved, toward its
    // dashboard and the totals only (botId null).
    const chargeTo = test ? opts.chargeTo || null : botId;
    if (usage && runProfile && this._onUsage) {
      this._onUsage({
        botId: chargeTo,
        workspaceId: bot.workspaceId,
        providerId: runProfile.providerId,
        model: runProfile.model,
        usage,
      });
    }

    // Only on the run handed back (a copy), never stored: the answer from
    // its start, for whoever reads it next (a plan, a lead's hand-off) —
    // when the stored one was cut.
    if (!test && runRecord.output !== answer) {
      return { ...runRecord, wholeAnswer: answer.slice(0, WHOLE_ANSWER_LIMIT) };
    }
    return runRecord;
  }
}

module.exports = BotRunner;
