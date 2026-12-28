/**
 * claudeAgentEngine.js
 *
 * A BotEngine backed by the Claude Agent SDK (`@anthropic-ai/claude-agent-sdk`),
 * giving bots native file/shell/code tools and SDK-managed sessions (PRD FR-007).
 * The provider-neutral tool-loop engine stays the default; a bot opts into this
 * engine via its `engine` field.
 *
 * Design (P1 MVP — built-in tools first):
 *  - The SDK is ESM-only, so it's loaded via dynamic import() at run time (a test
 *    seam lets tests inject a fake `query`). The module itself loads clean under
 *    plain Node (NFR-006) — nothing vendor-specific is required at load.
 *  - Tool permission routes through `canUseTool`, gated by the bot's
 *    approvalPolicy: "allow" runs tools without prompting; "ask" creates a
 *    pending approval via the same registry the Activity panel reads, and awaits.
 *  - The SDK's working directory is confined to the bot's sandbox (ctx.workingDir)
 *    so file ops default there. Bridging the bot's *configured MCP servers* into
 *    the SDK is deferred; this MVP uses the SDK's built-in tools.
 */
"use strict";

// Claude Code's API error kinds as HTTP statuses, for when its result
// doesn't carry one (retries, US-023).
const API_ERROR_STATUS = {
  overloaded: 529,
  rate_limit: 429,
  server_error: 500,
  authentication_failed: 401,
  oauth_org_not_allowed: 403,
  billing_error: 402,
  invalid_request: 400,
  model_not_found: 404,
};

const { createEventStream } = require("./eventStream");
const { BOT_MCP_SERVER, buildBotMcpServer } = require("./agentToolBridge");
const { anthropicPrompt, imagePlaceholder } = require("../toolImages");
const { commandDecision } = require("../../checks/commandRules");
const { skippedAnswer, skipsInTest } = require("../selfTest");
const { runEnv } = require("../runEnv");
const {
  createCapture,
  longOutputNote,
  logOutput,
  readOutput,
  wrapCommand,
} = require("./commandOutput");
const { gitSignInEnv, redact } = require("../gitSignIn");
const {
  FILE_TOOL_FIELDS,
  makeFence,
  fileToolOutside,
  bashOutside,
  bashSends,
  rmInside,
} = require("./folderFence");
const {
  connectorForTool,
  connectorDisallowList,
  connectorNeedsSubscriptionMessage,
  waitForConnectors,
} = require("../claudeConnectors");
const { claudeConfigDir, isSpilledResult } = require("./spilledResults");

// The SDK names bridged tools "mcp__<server>__<tool>".
const BRIDGED_PREFIX = `mcp__${BOT_MCP_SERVER}__`;

// Test seam: injected fake `query` implementation (see __setQueryForTest).
let _queryImpl = null;

/** @param {Function|null} fn */
function __setQueryForTest(fn) {
  _queryImpl = fn;
}

// Test seam: injected CLI lookup (see __setCliResolverForTest).
let _cliResolver = null;

/** @param {Function|null} fn */
function __setCliResolverForTest(fn) {
  _cliResolver = fn;
}

function _resolveInstalledCli() {
  if (_cliResolver) return _cliResolver();
  // Same lookup the Assistant's CLI backend uses (login-shell PATH + `which`).
  // Lazy require: keeps this module loadable under plain Node.
  return require("../../controller/cliController").resolveCliBinary();
}

/**
 * The user's installed `claude`, if the SDK can spawn it. The SDK spawns the
 * path directly (no shell), so a Windows .cmd/.ps1 shim won't start — use the
 * SDK's bundled CLI instead.
 */
function usableCliPath(cliPath, platform = process.platform) {
  if (!cliPath) return null;
  if (platform === "win32" && !/\.exe$/i.test(cliPath)) return null;
  return cliPath;
}

async function _loadQuery() {
  if (_queryImpl) return _queryImpl;
  const mod = await import("@anthropic-ai/claude-agent-sdk");
  return mod.query;
}

/** Extract normalized events from one SDK assistant message's content blocks. */
function* _fromAssistant(message) {
  const blocks = (message && message.content) || [];
  for (const b of blocks) {
    if (!b) continue;
    if (b.type === "text" && b.text) {
      yield { type: "text", text: b.text };
    } else if (b.type === "tool_use") {
      yield { type: "tool_call", id: b.id, name: b.name, input: b.input };
    }
  }
}

/** Extract tool_result events from one SDK user message's content blocks. */
function* _fromUser(message) {
  const blocks = (message && message.content) || [];
  for (const b of blocks) {
    if (!b || b.type !== "tool_result") continue;
    let text = "";
    if (typeof b.content === "string") text = b.content;
    else if (Array.isArray(b.content)) {
      // Images show as placeholders in Activity, never as data (CAP-001).
      text = b.content
        .map((c) =>
          c && c.type === "text"
            ? c.text
            : c && c.type === "image"
              ? // API shape { source: { data, media_type } } or MCP { data, mimeType }
                imagePlaceholder({
                  data: (c.source && c.source.data) || c.data || "",
                  mimeType:
                    (c.source && c.source.media_type) || c.mimeType || "image",
                })
              : null,
        )
        .filter((t) => t)
        .join("\n");
    }
    yield {
      type: "tool_result",
      id: b.tool_use_id,
      output: text,
      isError: !!b.is_error,
    };
  }
}

// Built-ins a "read-only" bot keeps (the Dash team's Builder, CRE-011):
// look at files, never change them or run anything.
const READ_ONLY_BUILTINS = ["Read", "Glob", "Grep"];

// Built-ins every other bot gets, named explicitly so the CLI's other
// built-ins (Skill, RemoteTrigger, Cron*, ToolSearch, Agent, …) — and any a
// newer CLI adds — never reach a bot. Skills could pre-approve tools and
// RemoteTrigger made real cloud routines without asking.
const DEFAULT_BUILTINS = [
  "Read",
  "Write",
  "Edit",
  "Glob",
  "Grep",
  "Bash",
  "WebFetch",
  "WebSearch",
  "TodoWrite",
  "NotebookEdit",
];

// Built-ins an "allow" bot still runs without asking on a run its team lead
// started (DASH-29): the ones that change nothing and send nothing. Writing
// files, shell commands and web fetches ask, as tools that delete or send do.
const LEAD_RUN_FREE_BUILTINS = [...READ_ONLY_BUILTINS, "TodoWrite"];

// Built-ins that change files. Inside a bot's folders (DASH-47) an "allow"
// bot runs these without asking on a run its lead started too.
const FILE_CHANGE_BUILTINS = ["Write", "Edit", "NotebookEdit"];

function _allowedBuiltins(ctx) {
  if (ctx.builtinTools === "none") return [];
  if (ctx.builtinTools === "read-only") return READ_ONLY_BUILTINS;
  return DEFAULT_BUILTINS;
}

/**
 * The built-ins the CLI offers a run: its own, plus Read always (DASH-203) —
 * so any bot can read a tool result the CLI saved to a file because it was
 * too big. canUseTool allows Read beyond the bot's setting only for those.
 */
function _toolList(ctx) {
  const tools = _allowedBuiltins(ctx).slice();
  return tools.includes("Read") ? tools : ["Read", ...tools];
}

/**
 * Build the SDK canUseTool hook from the run context. `capture` (DASH-183):
 * a Bash command that's allowed runs with its output also copied to a file
 * of the run's (commandOutput.js), so its end reaches the bot. `run`
 * (DASH-203): { sessionIds, configDir } — this run's sessions, filled in as
 * the CLI names them, whose saved tool results any bot may Read.
 */
function _makeCanUseTool(runCtx, capture = null, run = null) {
  // "unattended" (DASH-54): nobody is there to ask, on any run — its lead's
  // included. It decides as "allow" does on a run of its own: inside its
  // folders everything runs, outside them is refused (the fence below), and
  // nothing ever waits for an approval.
  const unattended = runCtx.approvalPolicy === "unattended";
  const ctx = unattended
    ? { ...runCtx, approvalPolicy: "allow", leadRequest: false }
    : runCtx;
  // A bot's folders (DASH-47): null when it has none — no fence, as before.
  const fence = makeFence(ctx);
  const outsideMessage = (what) =>
    `Not allowed: ${what} is outside this bot's folders (${fence.label}). ` +
    "Work only in those folders. Carry on without it, or say in your answer what you couldn't do.";
  // A refusal its setup made (DASH-115): the runner records it, and says
  // what the bot is told (it ends the run failed, or in a self-test, lets
  // it carry on).
  const refuse = (info, message) => {
    let said = denyText(message);
    if (typeof ctx.onRefused === "function") {
      try {
        const r = ctx.onRefused(info);
        if (r && typeof r.message === "string" && r.message) said = r.message;
      } catch (_e) {
        // Recording it never changes the refusal.
      }
    }
    return { behavior: "deny", message: said };
  };
  const bashOf = (toolName, input) =>
    toolName === "Bash" && input && typeof input.command === "string"
      ? input.command
      : null;
  const decide = async function decideTool(toolName, input) {
    if (ctx.signal && ctx.signal.aborted) {
      return { behavior: "deny", message: "run aborted" };
    }
    // A tool result too big for the CLI, saved to a file of this run's
    // (DASH-203): every bot may Read it in parts, whatever its built-ins or
    // folders. Any other path goes on to the checks below.
    if (
      toolName === "Read" &&
      run &&
      input &&
      isSpilledResult(input.file_path, run)
    ) {
      return { behavior: "allow", updatedInput: input };
    }
    // No built-ins for this run (team leads): `tools: []` removes them; this
    // is the backstop if one slips through — denied, never asked, even under
    // an "allow" policy. Bridged Dash tools fall through to the gate below.
    const bridged =
      typeof toolName === "string" && toolName.startsWith(BRIDGED_PREFIX);
    // A Claude connector this bot was granted isn't a built-in, so the
    // built-ins setting doesn't touch it (DASH-38); its own check is below.
    const linked = !bridged && connectorForTool(ctx.connectors, toolName);
    if (ctx.builtinTools === "none" && !bridged && !linked) {
      return refuse(
        {
          reason: "no-builtins",
          tool: toolName,
          command: bashOf(toolName, input),
        },
        "This bot has no built-in tools; use its team tools.",
      );
    }
    if (
      ctx.builtinTools === "read-only" &&
      !bridged &&
      !linked &&
      !READ_ONLY_BUILTINS.includes(toolName)
    ) {
      return refuse(
        {
          reason: "read-only",
          tool: toolName,
          command: bashOf(toolName, input),
        },
        "This bot can only read files; make changes with its Dash tools.",
      );
    }
    // A Claude connector's tool: only on a connector this bot was granted,
    // and only a tool it may use; then the same Dash gate as its providers
    // (keyed by the CLI's full tool name, which the gate maps to the
    // provider).
    if (linked) {
      const allowed = linked.connector.allowed;
      if (Array.isArray(allowed) && !allowed.includes(linked.tool)) {
        return refuse(
          {
            reason: "not-its-tool",
            tool: linked.tool,
            server: linked.connector.provider,
          },
          `${linked.tool} isn't allowed for this bot on ${linked.connector.provider}.`,
        );
      }
      // A self-test (DASH-140): a connector tool that could change
      // something isn't called, like a provider's (DASH-109).
      if (ctx.selfTest && skipsInTest(linked.tool)) {
        const { result, note } = skippedAnswer(
          linked.connector.provider,
          linked.tool,
          input,
        );
        if (typeof ctx.onTestSkip === "function") ctx.onTestSkip(note);
        return { behavior: "deny", message: result.text };
      }
      // On a run its lead started, the gate decides (it still asks before
      // tools that delete or send, DASH-29).
      if (ctx.approvalPolicy === "allow" && !ctx.leadRequest) {
        return { behavior: "allow", updatedInput: input };
      }
      if (typeof ctx.requestPermission !== "function") {
        return { behavior: "deny", message: "no approval channel available" };
      }
      const decision = await ctx.requestPermission(toolName, input);
      return decision && decision.allow
        ? { behavior: "allow", updatedInput: input }
        : {
            behavior: "deny",
            message: (decision && decision.reason) || "not permitted",
          };
    }
    // An unattended bot without folders (saving refuses it; a backstop):
    // built-ins that change things or run commands are refused, not run.
    if (
      unattended &&
      !fence &&
      !bridged &&
      !READ_ONLY_BUILTINS.includes(toolName)
    ) {
      return refuse(
        {
          reason: "no-folders",
          tool: toolName,
          command: bashOf(toolName, input),
        },
        "This unattended bot has no folders to work in, so it can't change files or run commands. Give it folders in Dash.",
      );
    }
    // Anything else outside this bot's built-ins — denied, never asked, even
    // under "allow".
    if (!bridged && !_allowedBuiltins(ctx).includes(toolName)) {
      return refuse(
        { reason: "not-available", tool: toolName },
        `${toolName} isn't available to bots.`,
      );
    }
    // A strict bot (DASH-116) with no folders: its file tools have nowhere
    // to work, so they're refused.
    if (ctx.strict && !fence && !bridged && FILE_TOOL_FIELDS[toolName]) {
      return refuse(
        { reason: "no-folders", tool: toolName, strict: true },
        "This strict bot has no folders, so its file tools can't be used. Give it folders in Dash.",
      );
    }
    // A bot's folders (DASH-47): a file tool outside them is refused, never
    // asked, whatever the policy. Reading inside them never asks (unless the
    // bot asks before every tool).
    if (fence && !bridged && FILE_TOOL_FIELDS[toolName]) {
      const outside = fileToolOutside(fence, toolName, input);
      if (outside) {
        return refuse(
          {
            reason: "outside-folders",
            tool: toolName,
            input: { path: outside },
            detail: outside,
            folders: fence.label,
          },
          outsideMessage(outside),
        );
      }
      if (
        READ_ONLY_BUILTINS.includes(toolName) &&
        ctx.approvalPolicy !== "ask-every"
      ) {
        return { behavior: "allow", updatedInput: input };
      }
    }
    // Shell commands (flows PRD, phase 5; G6): the always-blocked ones and
    // the bot's own blocked list are refused at once — even under "allow" —
    // so an unattended run gets an answer instead of waiting; its allowed
    // list runs without asking; anything else asks as before.
    let commandOutside = null;
    if (
      !bridged &&
      toolName === "Bash" &&
      input &&
      typeof input.command === "string"
    ) {
      // An unattended bot deletes its own work (DASH-54): rm -rf of
      // folders strictly inside its folders, and nothing else, runs — not
      // for a strict bot (DASH-116): only its allowed commands run.
      if (!ctx.strict && unattended && rmInside(fence, input.command)) {
        return { behavior: "allow", updatedInput: input };
      }
      // A strict bot's basics (DASH-140): cd, ls, head… and quiet redirects.
      const d = commandDecision(input.command, ctx.commands || {}, {
        basics: !!ctx.strict,
      });
      if (d.decision === "blocked") {
        return refuse(
          {
            reason: d.always ? "always-blocked" : "blocked-list",
            command: input.command,
            ...(d.always ? { label: d.always } : {}),
            ...(d.rule ? { rule: d.rule } : {}),
          },
          `Not run: ${d.reason}. Carry on without it, or say in your answer what you couldn't do.`,
        );
      }
      // A command that reaches outside the bot's folders: refused under
      // "allow" (nobody is there to ask), asked otherwise — even when it's
      // on the allowed list ("cat" is; "cat ~/.ssh/config" isn't).
      // A strict bot (DASH-116): only its allowed commands, whatever the
      // policy — even unattended, inside its folders.
      if (ctx.strict && d.chained) {
        return refuse(
          { reason: "chained", command: input.command, strict: true },
          "Not run: a strict bot runs one command per call, with no &&, ;, || or |. Run each step on its own; the shell keeps its folder between calls.",
        );
      }
      if (ctx.strict && d.decision !== "allowed") {
        // A new line, $(…), backticks or < > (DASH-115): said, not "not
        // allowed" — the same command on one plain line may well run.
        if (d.opaque) {
          return refuse(
            {
              reason: "opaque",
              command: input.command,
              detail: d.opaque,
              strict: true,
            },
            `Not run: it has ${d.opaque}, which a strict bot never runs. Nothing ran. Run it as plain one-line commands, one per call.`,
          );
        }
        return refuse(
          { reason: "not-allowed", command: input.command, strict: true },
          "Not run: this strict bot may only run its allowed commands.",
        );
      }
      commandOutside = bashOutside(fence, input.command);
      if (commandOutside && (ctx.approvalPolicy === "allow" || ctx.strict)) {
        return refuse(
          {
            reason: "outside-folders",
            command: input.command,
            detail: commandOutside,
            folders: fence.label,
          },
          outsideMessage(commandOutside),
        );
      }
      if (d.decision === "allowed" && !commandOutside) {
        return { behavior: "allow", updatedInput: input };
      }
    }
    // Trusted bot → run tools without prompting. On a run its lead started
    // (DASH-29), provider tools go to the gate, and only built-ins that
    // change and send nothing skip asking — or, for a bot with folders
    // (DASH-47), file changes and commands inside them that send nothing.
    if (ctx.approvalPolicy === "allow") {
      if (!ctx.leadRequest) return { behavior: "allow", updatedInput: input };
      if (!bridged && LEAD_RUN_FREE_BUILTINS.includes(toolName)) {
        return { behavior: "allow", updatedInput: input };
      }
      if (fence && !bridged && FILE_CHANGE_BUILTINS.includes(toolName)) {
        return { behavior: "allow", updatedInput: input };
      }
      if (
        fence &&
        !bridged &&
        toolName === "Bash" &&
        input &&
        typeof input.command === "string" &&
        !commandOutside &&
        !bashSends(input.command)
      ) {
        return { behavior: "allow", updatedInput: input };
      }
    }
    // Bridged Dash provider tools go through the SAME Dash permission gate as
    // the tool-loop engine — grants, remembered approvals ("Always allow"),
    // and the approval queue all apply, keyed by the real provider.
    if (
      typeof toolName === "string" &&
      toolName.startsWith(BRIDGED_PREFIX) &&
      typeof ctx.requestPermission === "function"
    ) {
      const decision = await ctx.requestPermission(
        toolName.slice(BRIDGED_PREFIX.length),
        input,
      );
      return decision && decision.allow
        ? { behavior: "allow", updatedInput: input }
        : {
            behavior: "deny",
            message: (decision && decision.reason) || "not permitted",
          };
    }
    // Built-in tools (Bash, Write, …) ask every time via the approval queue
    // (shown in the Activity panel) — they're never remembered.
    if (typeof ctx.createApproval !== "function") {
      return { behavior: "deny", message: "no approval channel available" };
    }
    const { promise } = ctx.createApproval({
      botId: ctx.botId,
      workspaceId: ctx.workspaceId,
      toolName,
      input,
      engine: "claude-agent",
    });
    const decision = await promise;
    return decision && decision.allow
      ? { behavior: "allow", updatedInput: input }
      : {
          behavior: "deny",
          message: (decision && decision.reason) || "approval denied",
        };
  };
  // Every refusal reaches the bot as Dash's own words and never interrupts
  // the run (DASH-115): a deny with an empty message, or one that
  // interrupts, comes back from Claude Code as its generic "The user
  // doesn't want to proceed … STOP … wait for the user" — on an unattended
  // run nobody is there, and the bot stops.
  return async function canUseTool(toolName, input, opts) {
    const out = await decide(toolName, input);
    if (out && out.behavior === "allow")
      return _captured(capture, toolName, out, opts);
    if (!out || out.behavior !== "deny") return out;
    const m = typeof out.message === "string" ? out.message.trim() : "";
    return {
      behavior: "deny",
      message: m || denyText(""),
      interrupt: false,
    };
  };
}

/**
 * An allowed Bash call, run with its output copied to its file (DASH-183);
 * anything else as it was.
 */
function _captured(capture, toolName, out, opts) {
  if (!capture || toolName !== "Bash") return out;
  const input = out.updatedInput || {};
  const id = opts && opts.toolUseID;
  const file = id ? capture.fileFor(id) : null;
  const command = file
    ? wrapCommand(input.command, file, {
        background: !!input.run_in_background,
      })
    : null;
  return command ? { ...out, updatedInput: { ...input, command } } : out;
}

/**
 * After a Bash call (DASH-183): its full output from its file, kept for the
 * job log; and when it was too long for the bot to see whole, the bot is
 * told its end and the lines that mark a failure.
 */
function _afterBash(capture) {
  return async function afterBash(input) {
    const id = input && input.tool_use_id;
    const resp = (input && input.tool_response) || {};
    // A command that went on in the background is still printing.
    if (!id || resp.backgroundTaskId) return {};
    const file = capture.fileFor(id);
    const full = file ? await readOutput(file) : "";
    if (!full) return {};
    capture.keep(id, full);
    const event = input.hook_event_name;
    const note = longOutputNote(full, {
      failed: event === "PostToolUseFailure",
    });
    return note
      ? {
          hookSpecificOutput: { hookEventName: event, additionalContext: note },
        }
      : {};
  };
}

/**
 * A refusal's words for the bot (DASH-115): Dash's reason and a way on,
 * never empty. The runner's own words (onRefused) replace these.
 */
function denyText(message) {
  const m = typeof message === "string" ? message.trim() : "";
  const said = m || "Dash refused it";
  return /^(Refused by Dash|Skipped in a test)/.test(said)
    ? said
    : `Refused by Dash: ${said}${/[.!?)]$/.test(said) ? "" : "."}${
        /carry on/i.test(said)
          ? ""
          : " Carry on without it, or say in your answer what you couldn't do."
      }`;
}

async function _runAgent(ctx, stream) {
  const query = await _loadQuery();

  // Per-run environment for the agent process. Auth: the Claude Code login by
  // default; a bot's Anthropic API key, when set, goes in THIS run's env only —
  // never process.env, which would leak it to the rest of the main process and
  // to other bots.
  // Its shell commands find what the user's Terminal finds (DASH-53): the
  // login shell's PATH, not the Mac app's bare one.
  const env = runEnv(process.env);
  if (ctx.credentials && ctx.credentials.apiKey) {
    env.ANTHROPIC_API_KEY = ctx.credentials.apiKey;
  }
  // The user's Claude account connectors only for a bot granted one (Claude
  // connector providers), on the Claude login; otherwise none.
  const linked = Array.isArray(ctx.connectors) && ctx.connectors.length > 0;
  if (linked && ctx.credentials && ctx.credentials.apiKey) {
    throw Object.assign(
      new Error(connectorNeedsSubscriptionMessage(ctx.connectors)),
      { code: "CONNECTOR_NEEDS_SUBSCRIPTION" },
    );
  }
  env.ENABLE_CLAUDEAI_MCP_SERVERS = linked ? "true" : "false";
  // A key in Dash's own environment would replace the Claude login (and
  // with it the connectors).
  if (linked) delete env.ANTHROPIC_API_KEY;
  // A bot that runs again within the hour keeps its prompt cached that long
  // (reads cost a tenth; Settings › AI).
  if (ctx.longCache) env.ENABLE_PROMPT_CACHING_1H = "1";
  // Its GitHub provider signs its git and gh commands in (DASH-55): this
  // run's env only, kept out of what the run shows.
  const gitToken = typeof ctx.gitToken === "string" ? ctx.gitToken : null;
  if (gitToken) Object.assign(env, gitSignInEnv(gitToken, env));
  const shown = (ev) => (gitToken ? redact(ev, gitToken) : ev);

  // Each Bash command's full output (DASH-183), in a folder of this run's.
  const capture = createCapture(ctx.captureRoot || require("os").tmpdir());
  const afterBash = _afterBash(capture);
  // This run's sessions (DASH-203): the one it resumes, and each the CLI
  // names (its first message, before any tool runs).
  const run = {
    sessionIds: new Set(ctx.session && ctx.session.id ? [ctx.session.id] : []),
    configDir: claudeConfigDir(env),
  };
  const options = {
    model: ctx.model,
    systemPrompt: ctx.systemPrompt || { type: "preset", preset: "claude_code" },
    permissionMode: "default",
    canUseTool: _makeCanUseTool(ctx, capture, run),
    hooks: {
      PostToolUse: [{ matcher: "Bash", hooks: [afterBash] }],
      PostToolUseFailure: [{ matcher: "Bash", hooks: [afterBash] }],
    },
    // Isolation: a bot sees only the SDK's built-in tools + the Dash providers
    // it was granted (bridged below as "bot-mcp"). Don't load the user's
    // ~/.claude settings/plugins/skills/hooks, and ignore every MCP config
    // other than the servers passed in `mcpServers`.
    settingSources: [],
    // Strict mode also drops the account's connectors, so a run with one
    // goes without it: no settings are loaded either way, the connectors it
    // isn't granted are hidden below, and canUseTool still refuses any tool
    // that isn't its own.
    strictMcpConfig: !linked,
    env,
  };
  if (linked) {
    options.disallowedTools = connectorDisallowList(
      ctx.connectorServers,
      ctx.connectors.map((c) => c.server),
    );
  }
  // Run the user's installed Claude Code CLI — the one they chose and logged
  // into. The SDK's bundled CLI is per-platform and the packaged app only
  // carries the build machine's (arm64), so it's missing on Intel Macs.
  let cliPath = null;
  try {
    cliPath = usableCliPath(_resolveInstalledCli());
  } catch (_e) {
    cliPath = null;
  }
  if (cliPath) options.pathToClaudeCodeExecutable = cliPath;
  // Team leads get no built-ins, read-only bots only reads, every other bot
  // the default list — never the CLI's full set. Read is always there, for
  // the run's own saved tool results only (DASH-203).
  options.tools = _toolList(ctx);
  // Run limits and style (Settings › AI): steps, cost on an API key, effort.
  if (ctx.maxTurns) options.maxTurns = ctx.maxTurns;
  if (ctx.maxCostUsd) options.maxBudgetUsd = ctx.maxCostUsd;
  if (ctx.effort) options.effort = ctx.effort;
  if (ctx.workingDir) options.cwd = ctx.workingDir;
  // A bot's folders (DASH-47) are where it works: Claude Code treats them as
  // its own, beside the run's working folder. canUseTool fences the rest.
  const fenceDirs = (makeFence(ctx) || { projects: [] }).projects;
  if (fenceDirs.length) options.additionalDirectories = fenceDirs.slice();
  if (ctx.session && ctx.session.id) options.resume = ctx.session.id;

  // Bridge the bot's configured MCP tools into the SDK as an in-process MCP
  // server (proxying to ctx.executeTool). Best-effort — on failure the bot
  // still gets the SDK's built-in tools. canUseTool gates these too.
  if (ctx.tools && ctx.tools.length) {
    try {
      const [sdkMod, zodMod] = await Promise.all([
        import("@anthropic-ai/claude-agent-sdk"),
        import("zod"),
      ]);
      const z = zodMod.z || zodMod.default || zodMod;
      const server = buildBotMcpServer(
        ctx,
        { createSdkMcpServer: sdkMod.createSdkMcpServer, tool: sdkMod.tool },
        z,
      );
      if (server) options.mcpServers = { [BOT_MCP_SERVER]: server };
    } catch (_e) {
      // Fall back to built-in tools only.
    }
  }

  // A run with Claude connectors sends its task once they've connected:
  // Claude Code loads them a second or so after it starts, and a task sent
  // sooner meets a model without their tools.
  let prompt = ctx.prompt || "";
  // Pictures sent with it (LW-PIC) can only go as a message too.
  let sendTask = null;
  if (linked || (ctx.images && ctx.images.length)) {
    const text = anthropicPrompt(prompt, ctx.images);
    const ready = linked
      ? new Promise((resolve) => {
          sendTask = resolve;
        })
      : null;
    prompt = (async function* () {
      await ready;
      yield {
        type: "user",
        message: { role: "user", content: text },
        parent_tool_use_id: null,
        session_id: "",
      };
    })();
  }
  const q = query({ prompt, options });
  if (sendTask) {
    await waitForConnectors(
      q,
      ctx.connectors.map((c) => c.server),
    );
    sendTask();
  }

  // Cooperative cancellation → SDK interrupt.
  if (ctx.signal) {
    ctx.signal.addEventListener("abort", () => {
      try {
        // interrupt() is async: it rejects ("Query closed before response
        // received") when the loop below stops first and the query closes.
        if (typeof q.interrupt === "function") {
          Promise.resolve(q.interrupt()).catch(() => {});
        }
      } catch (_e) {
        /* best effort */
      }
    });
  }

  let sessionId = null;
  let usage = null;
  let stopReason = "end";
  // The turn ended on an API error (US-023): Claude Code sends it as a
  // synthetic assistant message (`error` set) and an `is_error` result.
  let apiErrorKind = null;
  let failure = null;
  try {
    for await (const msg of q) {
      if (msg && msg.session_id) {
        sessionId = msg.session_id;
        run.sessionIds.add(msg.session_id);
      }
      if (!msg) continue;
      if (msg.type === "assistant" && msg.error) {
        // Its text is the error, not the bot's answer.
        apiErrorKind = msg.error;
      } else if (msg.type === "assistant") {
        for (const ev of _fromAssistant(msg.message)) stream.push(shown(ev));
      } else if (msg.type === "user") {
        for (const ev of _fromUser(msg.message)) {
          // A command's whole output for the job log (DASH-183): what the
          // bot was shown is only its start.
          const full = capture.take(ev.id);
          if (full && typeof ev.output === "string")
            ev.output = logOutput(ev.output, full);
          stream.push(shown(ev));
        }
      } else if (msg.type === "result") {
        stopReason = msg.subtype || "end";
        const u = msg.usage || {};
        usage = {
          inputTokens: u.input_tokens || 0,
          outputTokens: u.output_tokens || 0,
          cacheReadTokens: u.cache_read_input_tokens || 0,
          cacheWriteTokens: u.cache_creation_input_tokens || 0,
          // What the SDK says the run cost at API prices (a Claude plan
          // covers it; kept as the API equivalent).
          ...(typeof msg.total_cost_usd === "number"
            ? { reportedUsd: msg.total_cost_usd }
            : {}),
        };
        const limitNote = _limitNote(stopReason, ctx);
        if (limitNote) {
          failure = { message: limitNote, code: "RUN_LIMIT" };
        } else if (msg.is_error) {
          failure = {
            message: msg.result || `Claude Code stopped (${stopReason})`,
            status:
              typeof msg.api_error_status === "number"
                ? msg.api_error_status
                : API_ERROR_STATUS[apiErrorKind],
          };
        }
      }
      if (ctx.signal && ctx.signal.aborted) break;
    }
  } catch (err) {
    // After an error result, Claude Code exits non-zero and the SDK throws
    // "Claude Code returned an error result: …" — the result already said
    // what happened (a run limit keeps its note). Without one, a limit is
    // still told by its text.
    if (!failure) {
      const text = (err && err.message) || "";
      const subtype = /maximum number of turns/i.test(text)
        ? "error_max_turns"
        : /maximum budget|max_budget/i.test(text)
          ? "error_max_budget_usd"
          : null;
      const note = subtype ? _limitNote(subtype, ctx) : null;
      if (!note) throw err;
      failure = { message: note, code: "RUN_LIMIT" };
    }
  } finally {
    capture.cleanup();
    if (typeof q.close === "function") {
      try {
        q.close();
      } catch (_e) {
        /* best effort */
      }
    }
  }

  if (sessionId) stream.push({ type: "session", session: { id: sessionId } });
  if (failure) {
    stream.push(
      shown({
        type: "error",
        message: failure.message,
        code: failure.code || "CLAUDE_API_ERROR",
        ...(typeof failure.status === "number"
          ? { status: failure.status }
          : {}),
        usage,
      }),
    );
    return;
  }
  stream.push({ type: "done", stopReason, usage });
}

/** What a run stopped by one of its limits says, or null. */
function _limitNote(subtype, ctx) {
  if (subtype === "error_max_turns") {
    return `Stopped after ${ctx.maxTurns} step${ctx.maxTurns === 1 ? "" : "s"} — its step limit. Raise it in Settings › AI › Run limits, or on this bot.`;
  }
  if (subtype === "error_max_budget_usd") {
    return `Stopped at $${Number(ctx.maxCostUsd).toFixed(2)} — its cost limit for one run. Raise it in Settings › AI › Run limits, or on this bot.`;
  }
  return null;
}

/** @type {import("./BotEngine").BotEngine} */
const claudeAgentEngine = {
  id: "claude-agent",
  capabilities: { builtInTools: true, skills: true, nativeSessions: true },

  run(ctx) {
    const stream = createEventStream();
    (async () => {
      try {
        await _runAgent(ctx, stream);
      } catch (err) {
        const message = (err && err.message) || "";
        // No installed CLI and no bundled one for this platform.
        if (/Native CLI binary for .* not found/.test(message)) {
          stream.push({
            type: "error",
            message:
              "Claude Code CLI not found. Install Claude Code, or choose another AI provider for this bot.",
            code: "CLAUDE_CLI_NOT_FOUND",
          });
          return;
        }
        stream.push({
          type: "error",
          message: message || "Claude Agent engine error",
          code: (err && err.code) || "CLAUDE_AGENT_ERROR",
        });
      } finally {
        stream.end();
      }
    })();
    return stream;
  },
};

module.exports = claudeAgentEngine;
module.exports.__setQueryForTest = __setQueryForTest;
module.exports.__setCliResolverForTest = __setCliResolverForTest;
module.exports.usableCliPath = usableCliPath;
module.exports.READ_ONLY_BUILTINS = READ_ONLY_BUILTINS;
module.exports.denyText = denyText;
module.exports._makeCanUseTool = _makeCanUseTool;
module.exports._afterBash = _afterBash;
