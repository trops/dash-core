/**
 * claudeAgentEngine.test.js — Claude Agent SDK engine wrapper (P1: FR-007).
 * The ESM SDK is replaced with a fake `query` via the test seam.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const claudeAgentEngine = require("./claudeAgentEngine");

function makeQuery(messages) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const m of messages) yield m;
    },
    interrupt() {},
    close() {},
  };
}

let captured = null;
function stubQuery(messages) {
  claudeAgentEngine.__setQueryForTest((args) => {
    captured = args;
    return makeQuery(messages);
  });
}

async function collect(stream) {
  const out = [];
  for await (const ev of stream) out.push(ev);
  return out;
}

function ctx(over = {}) {
  return {
    botId: "bot_1",
    prompt: "do the thing",
    model: "claude-opus-4-8",
    systemPrompt: "You are a helpful bot.",
    workingDir: "/tmp/bot_1/files",
    approvalPolicy: "allow",
    signal: null,
    ...over,
  };
}

// No real `which claude` in tests: default to "not installed".
beforeEach(() => {
  claudeAgentEngine.__setCliResolverForTest(() => null);
});

afterEach(() => {
  claudeAgentEngine.__setQueryForTest(null);
  claudeAgentEngine.__setCliResolverForTest(null);
  captured = null;
});

describe("claudeAgentEngine", () => {
  it("is registered as claude-agent with native-tool capabilities", () => {
    assert.equal(claudeAgentEngine.id, "claude-agent");
    assert.equal(claudeAgentEngine.capabilities.builtInTools, true);
    assert.equal(claudeAgentEngine.capabilities.nativeSessions, true);
  });

  it("maps SDK messages to normalized BotEvents", async () => {
    stubQuery([
      {
        type: "assistant",
        session_id: "sess_1",
        message: {
          content: [
            { type: "text", text: "working on it" },
            { type: "tool_use", id: "t1", name: "Read", input: { path: "x" } },
          ],
        },
      },
      {
        type: "user",
        message: {
          content: [
            {
              type: "tool_result",
              tool_use_id: "t1",
              content: "the file",
              is_error: false,
            },
          ],
        },
      },
      {
        type: "result",
        subtype: "success",
        usage: { input_tokens: 10, output_tokens: 5 },
      },
    ]);

    const events = await collect(claudeAgentEngine.run(ctx()));
    const types = events.map((e) => e.type);
    assert.deepEqual(types, [
      "text",
      "tool_call",
      "tool_result",
      "session",
      "done",
    ]);
    assert.deepEqual(events[1], {
      type: "tool_call",
      id: "t1",
      name: "Read",
      input: { path: "x" },
    });
    assert.deepEqual(events[2], {
      type: "tool_result",
      id: "t1",
      output: "the file",
      isError: false,
    });
    assert.deepEqual(events[3], { type: "session", session: { id: "sess_1" } });
    assert.deepEqual(events[4].usage, {
      inputTokens: 10,
      outputTokens: 5,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
    assert.equal(events[4].stopReason, "success");
  });

  it("shows a placeholder for image parts of a tool result (CAP-001)", async () => {
    stubQuery([
      {
        type: "user",
        message: {
          content: [
            {
              type: "tool_result",
              tool_use_id: "t1",
              content: [
                { type: "text", text: "shoe.jpg" },
                {
                  type: "image",
                  source: {
                    type: "base64",
                    media_type: "image/jpeg",
                    data: Buffer.alloc(1024).toString("base64"),
                  },
                },
              ],
            },
          ],
        },
      },
      { type: "result", subtype: "success", usage: {} },
    ]);
    const events = await collect(claudeAgentEngine.run(ctx()));
    const result = events.find((e) => e.type === "tool_result");
    assert.equal(result.output, "shoe.jpg\n[image: image/jpeg, 1 KB]");
  });

  it("passes model, systemPrompt, cwd and resume through to the SDK", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(ctx({ session: { id: "sess_9" } })));
    assert.equal(captured.options.model, "claude-opus-4-8");
    assert.equal(captured.options.systemPrompt, "You are a helpful bot.");
    assert.equal(captured.options.cwd, "/tmp/bot_1/files");
    assert.equal(captured.options.resume, "sess_9");
    assert.equal(typeof captured.options.canUseTool, "function");
  });

  // Isolation: a bot must only see its built-in tools + the Dash providers it
  // was granted — never the user's personal Claude Code settings, plugins,
  // skills, MCP servers, or claude.ai connectors (seen live: a bot told the
  // user to "authorize the Gmail connector in your claude.ai settings").
  it("isolates the run from the user's Claude Code settings + MCP config", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(ctx()));
    assert.deepEqual(captured.options.settingSources, []);
    assert.equal(captured.options.strictMcpConfig, true);
    assert.equal(
      captured.options.env && captured.options.env.ENABLE_CLAUDEAI_MCP_SERVERS,
      "false",
    );
  });

  // Claude connector providers: the user's own Claude account connectors,
  // only the granted ones, only on the Claude login.
  const calendar = {
    provider: "Google Calendar",
    server: "claude.ai Google Calendar",
    allowed: ["list_events"],
  };
  const withConnector = (over = {}) =>
    ctx({
      connectors: [calendar],
      connectorServers: [
        "claude.ai Gmail",
        "claude.ai Google Calendar",
        "claude.ai Slack",
      ],
      ...over,
    });

  it("a bot granted a Claude connector gets the account's connectors, the rest hidden", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(withConnector()));
    assert.equal(captured.options.env.ENABLE_CLAUDEAI_MCP_SERVERS, "true");
    assert.equal(captured.options.strictMcpConfig, false);
    assert.deepEqual(captured.options.settingSources, []);
    assert.deepEqual(captured.options.disallowedTools, [
      "mcp__claude_ai_Gmail",
      "mcp__claude_ai_Slack",
    ]);
  });

  it("a run with a connector sends its task only once the connector has connected", async () => {
    const order = [];
    let statusCalls = 0;
    claudeAgentEngine.__setQueryForTest((args) => {
      captured = args;
      return {
        async mcpServerStatus() {
          statusCalls++;
          order.push("status");
          return statusCalls < 2
            ? []
            : [{ name: "claude.ai Google Calendar", status: "connected" }];
        },
        async *[Symbol.asyncIterator]() {
          for await (const m of args.prompt) {
            order.push("task");
            assert.equal(m.type, "user");
            assert.equal(m.message.content, "do the thing");
          }
          yield { type: "result", subtype: "success", usage: {} };
        },
        interrupt() {},
        close() {},
      };
    });
    await collect(claudeAgentEngine.run(withConnector()));
    assert.equal(typeof captured.prompt, "object");
    assert.deepEqual(order, ["status", "status", "task"]);
  });

  it("a run without connectors sends its task as before", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(ctx()));
    assert.equal(captured.prompt, "do the thing");
  });

  it("connector tools: only the allowed ones, through the Dash gate", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    const asked = [];
    await collect(
      claudeAgentEngine.run(
        withConnector({
          approvalPolicy: "ask",
          requestPermission: async (name) => {
            asked.push(name);
            return { allow: true };
          },
        }),
      ),
    );
    const can = captured.options.canUseTool;
    const ok = await can("mcp__claude_ai_Google_Calendar__list_events", {});
    assert.equal(ok.behavior, "allow");
    assert.deepEqual(asked, ["mcp__claude_ai_Google_Calendar__list_events"]);
    const no = await can("mcp__claude_ai_Google_Calendar__delete_event", {});
    assert.equal(no.behavior, "deny");
    // A connector it wasn't granted is refused outright.
    const other = await can("mcp__claude_ai_Slack__send_message", {});
    assert.equal(other.behavior, "deny");
    assert.equal(asked.length, 1);
  });

  // DASH-140: a self-test skips a connector's tools that could change
  // something, as it does a provider's; reading still runs.
  it("a self-test skips a connector tool that could change something", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    const asked = [];
    const skipped = [];
    await collect(
      claudeAgentEngine.run(
        withConnector({
          approvalPolicy: "allow",
          selfTest: true,
          onTestSkip: (n) => skipped.push(n),
          connectors: [
            { ...calendar, allowed: ["list_events", "create_event"] },
          ],
          requestPermission: async (name) => {
            asked.push(name);
            return { allow: true };
          },
        }),
      ),
    );
    const can = captured.options.canUseTool;
    const write = await can("mcp__claude_ai_Google_Calendar__create_event", {
      title: "x",
    });
    assert.equal(write.behavior, "deny");
    assert.match(write.message, /^Skipped in a test: create_event/);
    assert.equal(skipped.length, 1);
    assert.equal(skipped[0].tool, "create_event");
    assert.equal(skipped[0].server, "Google Calendar");
    assert.equal(
      (await can("mcp__claude_ai_Google_Calendar__list_events", {})).behavior,
      "allow",
    );
  });

  // DASH-38: built-ins none or read-only govern Claude's own tools only — a
  // granted connector's tools still go to the connector check.
  for (const builtinTools of ["none", "read-only", "all"]) {
    it(`built-ins ${builtinTools}: a granted connector's allowed tools run, the rest don't`, async () => {
      stubQuery([{ type: "result", subtype: "success", usage: {} }]);
      const asked = [];
      await collect(
        claudeAgentEngine.run(
          withConnector({
            builtinTools,
            approvalPolicy: "ask",
            requestPermission: async (name) => {
              asked.push(name);
              return { allow: true };
            },
          }),
        ),
      );
      const can = captured.options.canUseTool;
      const ok = await can("mcp__claude_ai_Google_Calendar__list_events", {});
      assert.equal(ok.behavior, "allow");
      const no = await can("mcp__claude_ai_Google_Calendar__delete_event", {});
      assert.equal(no.behavior, "deny");
      assert.match(no.message, /isn't allowed for this bot/);
      const other = await can("mcp__claude_ai_Slack__send_message", {});
      assert.equal(other.behavior, "deny");
      assert.deepEqual(asked, ["mcp__claude_ai_Google_Calendar__list_events"]);
    });
  }

  it("built-ins none, allow policy: a connector tool runs, but asks on a lead's run", async () => {
    const asked = [];
    const run = async (leadRequest) => {
      stubQuery([{ type: "result", subtype: "success", usage: {} }]);
      await collect(
        claudeAgentEngine.run(
          withConnector({
            builtinTools: "none",
            approvalPolicy: "allow",
            leadRequest,
            requestPermission: async (name) => {
              asked.push(name);
              return { allow: true };
            },
          }),
        ),
      );
      return captured.options.canUseTool(
        "mcp__claude_ai_Google_Calendar__list_events",
        {},
      );
    };
    assert.equal((await run(false)).behavior, "allow");
    assert.deepEqual(asked, []);
    assert.equal((await run(true)).behavior, "allow");
    assert.deepEqual(asked, ["mcp__claude_ai_Google_Calendar__list_events"]);
  });

  for (const builtinTools of ["none", "read-only"]) {
    it(`built-ins ${builtinTools}: a connector doesn't open Bash, Edit or Write`, async () => {
      stubQuery([{ type: "result", subtype: "success", usage: {} }]);
      await collect(
        claudeAgentEngine.run(
          withConnector({ builtinTools, approvalPolicy: "allow" }),
        ),
      );
      const can = captured.options.canUseTool;
      for (const tool of ["Bash", "Edit", "Write"]) {
        const r = await can(tool, { command: "ls", file_path: "/tmp/x" });
        assert.equal(r.behavior, "deny", tool);
      }
    });
  }

  it("a connector run on an API key is refused with the reason", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    const events = await collect(
      claudeAgentEngine.run(withConnector({ credentials: { apiKey: "sk-x" } })),
    );
    const err = events.find((e) => e.type === "error");
    assert.equal(err.code, "CONNECTOR_NEEDS_SUBSCRIPTION");
    assert.match(
      err.message,
      /only works when this bot runs on your Claude subscription/,
    );
  });

  it("builtinTools 'none' disables every SDK built-in but Read (team leads)", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(ctx({ builtinTools: "none" })));
    // Read stays only for the run's own saved tool results (DASH-203).
    assert.deepEqual(captured.options.tools, ["Read"]);
  });

  it("by default a bot gets only the standard built-ins, named explicitly", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(ctx()));
    assert.deepEqual(captured.options.tools, [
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
    ]);
  });

  for (const policy of ["ask", "allow"]) {
    it(`denies built-ins outside the list without asking (policy ${policy})`, async () => {
      stubQuery([{ type: "result", subtype: "success", usage: {} }]);
      const created = [];
      await collect(
        claudeAgentEngine.run(
          ctx({
            approvalPolicy: policy,
            createApproval: (req) => {
              created.push(req);
              return { promise: Promise.resolve({ allow: true }) };
            },
          }),
        ),
      );
      for (const name of [
        "RemoteTrigger",
        "Skill",
        "ToolSearch",
        "CronCreate",
        "Agent",
        "AskUserQuestion",
        "mcp__claude_ai_Slack__slack_send_message",
      ]) {
        const res = await captured.options.canUseTool(name, {});
        assert.equal(res.behavior, "deny", name);
      }
      assert.equal(created.length, 0);
    });
  }

  it("bridged Dash tools still reach the gate for a default bot", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    let asked = null;
    await collect(
      claudeAgentEngine.run(
        ctx({
          approvalPolicy: "ask",
          requestPermission: async (name) => {
            asked = name;
            return { allow: true };
          },
        }),
      ),
    );
    const res = await captured.options.canUseTool(
      "mcp__bot-mcp__slack_post",
      {},
    );
    assert.equal(res.behavior, "allow");
    assert.equal(asked, "slack_post");
  });

  it("with builtinTools 'none', a built-in that slips through is denied without asking", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    const created = [];
    await collect(
      claudeAgentEngine.run(
        ctx({
          builtinTools: "none",
          approvalPolicy: "allow", // even "allow" mustn't let it through
          createApproval: (req) => {
            created.push(req);
            return { promise: Promise.resolve({ allow: true }) };
          },
        }),
      ),
    );
    const res = await captured.options.canUseTool("Bash", { command: "ls" });
    assert.equal(res.behavior, "deny");
    assert.equal(created.length, 0);
  });

  it("always-blocked shell commands are refused at once, even under allow (flows phase 5)", async () => {
    const created = [];
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(
      claudeAgentEngine.run(
        ctx({
          approvalPolicy: "allow",
          createApproval: (req) => {
            created.push(req);
            return { promise: Promise.resolve({ allow: true }) };
          },
        }),
      ),
    );
    const can = captured.options.canUseTool;
    const r = await can("Bash", { command: "git push --force origin feat/x" });
    assert.equal(r.behavior, "deny");
    assert.match(r.message, /git push --force is always blocked/);
    assert.equal(created.length, 0);
    // Anything else under "allow" still runs.
    assert.equal((await can("Bash", { command: "ls" })).behavior, "allow");
  });

  it("the bot's own lists: allowed runs without asking, blocked never runs, the rest asks", async () => {
    const created = [];
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(
      claudeAgentEngine.run(
        ctx({
          approvalPolicy: "ask",
          commands: { allowed: ["git", "npm run ci"], blocked: ["curl"] },
          createApproval: (req) => {
            created.push(req);
            return { promise: Promise.resolve({ allow: false, reason: "no" }) };
          },
        }),
      ),
    );
    const can = captured.options.canUseTool;
    assert.equal(
      (await can("Bash", { command: "git status && npm run ci" })).behavior,
      "allow",
    );
    assert.equal(created.length, 0);
    const blocked = await can("Bash", { command: "curl https://x.example" });
    assert.equal(blocked.behavior, "deny");
    assert.match(blocked.message, /curl/);
    assert.equal(created.length, 0);
    const asked = await can("Bash", { command: "make build" });
    assert.equal(asked.behavior, "deny");
    assert.equal(created.length, 1);
  });

  // DASH-115: what its setup refuses goes to the runner (it ends the run
  // failed); a command that needs approval still asks.
  it("tells the runner what its setup refused; a tool needing approval still asks", async () => {
    const created = [];
    const refused = [];
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(
      claudeAgentEngine.run(
        ctx({
          approvalPolicy: "ask",
          commands: { allowed: ["git status"], blocked: ["git push"] },
          onRefused: (info) => {
            refused.push(info);
            return { message: "PR Bot can't run it." };
          },
          createApproval: (req) => {
            created.push(req);
            return { promise: Promise.resolve({ allow: true }) };
          },
        }),
      ),
    );
    const can = captured.options.canUseTool;
    const blocked = await can("Bash", { command: "git push -u origin feat/x" });
    assert.equal(blocked.behavior, "deny");
    assert.equal(blocked.message, "PR Bot can't run it.");
    assert.deepEqual(refused, [
      {
        reason: "blocked-list",
        command: "git push -u origin feat/x",
        rule: "git push",
      },
    ]);
    const always = await can("Bash", { command: "git push --force" });
    assert.equal(always.behavior, "deny");
    assert.equal(refused[1].reason, "always-blocked");
    assert.equal(refused[1].label, "git push --force");
    // Not refused: it asks (the normal approval prompt).
    const asked = await can("Bash", { command: "make build" });
    assert.equal(asked.behavior, "allow");
    assert.equal(created.length, 1);
    assert.equal(refused.length, 2);
  });

  it("passes the bot's API key per run — never via process-global env", async () => {
    const before = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try {
      stubQuery([{ type: "result", subtype: "success", usage: {} }]);
      await collect(
        claudeAgentEngine.run(ctx({ credentials: { apiKey: "sk-bot-1" } })),
      );
      assert.equal(captured.options.env.ANTHROPIC_API_KEY, "sk-bot-1");
      assert.equal(process.env.ANTHROPIC_API_KEY, undefined);
    } finally {
      if (before === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = before;
    }
  });

  it("the bot's shell never inherits Dash's esbuild or ELECTRON_* (DASH-188)", async () => {
    const saved = {
      ESBUILD_BINARY_PATH: process.env.ESBUILD_BINARY_PATH,
      ELECTRON_RUN_AS_NODE: process.env.ELECTRON_RUN_AS_NODE,
    };
    process.env.ESBUILD_BINARY_PATH = "/Applications/Dash.app/esbuild";
    process.env.ELECTRON_RUN_AS_NODE = "1";
    try {
      stubQuery([{ type: "result", subtype: "success", usage: {} }]);
      await collect(claudeAgentEngine.run(ctx({ gitToken: "ghp_bot" })));
      const env = captured.options.env;
      assert.equal("ESBUILD_BINARY_PATH" in env, false);
      assert.equal("ELECTRON_RUN_AS_NODE" in env, false);
      assert.equal(env.GH_TOKEN, "ghp_bot");
      assert.ok(env.PATH);
      // Dash's own process keeps them (its widget builds need esbuild's).
      assert.equal(
        process.env.ESBUILD_BINARY_PATH,
        "/Applications/Dash.app/esbuild",
      );
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("without a bot API key, does not inject one (Claude Code login is used)", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(ctx()));
    // Inherits whatever the environment had; the engine adds none.
    assert.equal(
      captured.options.env.ANTHROPIC_API_KEY,
      process.env.ANTHROPIC_API_KEY,
    );
  });

  // Bridged Dash provider tools (mcp__bot-mcp__*) must go through the SAME
  // Dash permission gate as the tool-loop engine (ctx.requestPermission), so
  // remembered approvals ("Always allow") and grants apply. Regression: the
  // engine's hook bypassed the gate and asked every time.
  it("routes bridged provider tools through ctx.requestPermission", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    const seen = [];
    let approvals = 0;
    await collect(
      claudeAgentEngine.run(
        ctx({
          approvalPolicy: "ask",
          requestPermission: async (name, input) => {
            seen.push({ name, input });
            return { allow: true };
          },
          createApproval: () => {
            approvals++;
            return { promise: Promise.resolve({ allow: false }) };
          },
        }),
      ),
    );
    const res = await captured.options.canUseTool(
      "mcp__bot-mcp__search_emails",
      { q: "is:unread" },
    );
    assert.equal(res.behavior, "allow");
    assert.deepEqual(seen, [
      { name: "search_emails", input: { q: "is:unread" } },
    ]);
    assert.equal(approvals, 0); // the gate decided — no extra prompt
  });

  it("denies a bridged tool when the Dash gate denies it", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(
      claudeAgentEngine.run(
        ctx({
          approvalPolicy: "ask",
          requestPermission: async () => ({ allow: false, reason: "no grant" }),
        }),
      ),
    );
    const res = await captured.options.canUseTool(
      "mcp__bot-mcp__send_email",
      {},
    );
    assert.equal(res.behavior, "deny");
    assert.match(res.message, /no grant/);
  });

  it("built-in tools (e.g. Bash) still ask via the approval queue every time", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    let gateCalls = 0;
    const created = [];
    await collect(
      claudeAgentEngine.run(
        ctx({
          approvalPolicy: "ask",
          requestPermission: async () => {
            gateCalls++;
            return { allow: true };
          },
          createApproval: (req) => {
            created.push(req);
            return { promise: Promise.resolve({ allow: true }) };
          },
        }),
      ),
    );
    const res = await captured.options.canUseTool("Bash", { command: "ls" });
    assert.equal(res.behavior, "allow");
    assert.equal(gateCalls, 0);
    assert.equal(created.length, 1);
    assert.equal(created[0].toolName, "Bash");
  });

  it("canUseTool auto-allows when approvalPolicy is allow", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(ctx({ approvalPolicy: "allow" })));
    const d = await captured.options.canUseTool("Bash", { command: "ls" });
    assert.deepEqual(d, { behavior: "allow", updatedInput: { command: "ls" } });
  });

  it("canUseTool routes through the approval queue when policy is ask", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    let seen = null;
    const c = ctx({
      approvalPolicy: "ask",
      createApproval: (req) => {
        seen = req;
        return { id: "a1", promise: Promise.resolve({ allow: true }) };
      },
    });
    await collect(claudeAgentEngine.run(c));
    const d = await captured.options.canUseTool("Bash", { command: "ls" });
    assert.equal(d.behavior, "allow");
    assert.equal(seen.toolName, "Bash");
    assert.equal(seen.botId, "bot_1");
  });

  it("canUseTool denies when the approval is refused", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    const c = ctx({
      approvalPolicy: "ask",
      createApproval: () => ({
        id: "a1",
        promise: Promise.resolve({ allow: false, reason: "nope" }),
      }),
    });
    await collect(claudeAgentEngine.run(c));
    const d = await captured.options.canUseTool("Bash", {});
    assert.equal(d.behavior, "deny");
    assert.match(d.message, /nope/);
  });

  it("emits an error event when the SDK throws", async () => {
    claudeAgentEngine.__setQueryForTest(() => {
      throw new Error("boom");
    });
    const events = await collect(claudeAgentEngine.run(ctx()));
    assert.equal(events.length, 1);
    assert.equal(events[0].type, "error");
    assert.match(events[0].message, /boom/);
  });

  describe("Claude CLI binary", () => {
    it("runs the user's installed claude when one is found", async () => {
      claudeAgentEngine.__setCliResolverForTest(
        () => "/Users/me/.local/bin/claude",
      );
      stubQuery([{ type: "result", subtype: "success", usage: {} }]);
      await collect(claudeAgentEngine.run(ctx()));
      assert.equal(
        captured.options.pathToClaudeCodeExecutable,
        "/Users/me/.local/bin/claude",
      );
    });

    it("falls back to the SDK's bundled CLI when none is installed", async () => {
      stubQuery([{ type: "result", subtype: "success", usage: {} }]);
      await collect(claudeAgentEngine.run(ctx()));
      assert.equal("pathToClaudeCodeExecutable" in captured.options, false);
    });

    it("skips a Windows .cmd shim the SDK can't spawn", () => {
      assert.equal(
        claudeAgentEngine.usableCliPath(
          "C:\\Users\\me\\AppData\\Roaming\\npm\\claude.cmd",
          "win32",
        ),
        null,
      );
      assert.equal(
        claudeAgentEngine.usableCliPath(
          "C:\\Users\\me\\.local\\bin\\claude.exe",
          "win32",
        ),
        "C:\\Users\\me\\.local\\bin\\claude.exe",
      );
      assert.equal(
        claudeAgentEngine.usableCliPath("/usr/local/bin/claude", "darwin"),
        "/usr/local/bin/claude",
      );
      assert.equal(claudeAgentEngine.usableCliPath(null, "darwin"), null);
    });

    it("explains a missing bundled CLI in plain words", async () => {
      claudeAgentEngine.__setQueryForTest(() => {
        throw new Error(
          "Native CLI binary for darwin-x64 not found. Reinstall @anthropic-ai/claude-agent-sdk without --omit=optional, or set options.pathToClaudeCodeExecutable.",
        );
      });
      const events = await collect(claudeAgentEngine.run(ctx()));
      assert.equal(events[0].type, "error");
      assert.equal(events[0].code, "CLAUDE_CLI_NOT_FOUND");
      assert.match(events[0].message, /Claude Code CLI not found/);
      assert.doesNotMatch(events[0].message, /pathToClaudeCodeExecutable/);
    });
  });
});

describe("claudeAgentEngine — usage (CRE-012)", () => {
  it("reports cache tokens and the SDK's API-price cost", async () => {
    stubQuery([
      {
        type: "result",
        subtype: "success",
        session_id: "sess_2",
        total_cost_usd: 0.0123,
        usage: {
          input_tokens: 10,
          output_tokens: 5,
          cache_read_input_tokens: 800,
          cache_creation_input_tokens: 40,
        },
      },
    ]);
    const events = await collect(claudeAgentEngine.run(ctx()));
    const done = events.find((e) => e.type === "done");
    assert.deepEqual(done.usage, {
      inputTokens: 10,
      outputTokens: 5,
      cacheReadTokens: 800,
      cacheWriteTokens: 40,
      reportedUsd: 0.0123,
    });
  });
});

describe("claudeAgentEngine — read-only built-ins (CRE-011)", () => {
  it("keeps only Read, Glob and Grep", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(ctx({ builtinTools: "read-only" })));
    assert.deepEqual(captured.options.tools, ["Read", "Glob", "Grep"]);
  });

  it("denies any other built-in, even under allow; reads go through the policy", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(
      claudeAgentEngine.run(
        ctx({ builtinTools: "read-only", approvalPolicy: "allow" }),
      ),
    );
    const write = await captured.options.canUseTool("Write", {
      file_path: "/x",
    });
    assert.equal(write.behavior, "deny");
    const bash = await captured.options.canUseTool("Bash", { command: "ls" });
    assert.equal(bash.behavior, "deny");
    const read = await captured.options.canUseTool("Read", { file_path: "/x" });
    assert.equal(read.behavior, "allow");
  });
});

describe("claudeAgentEngine — a run its lead started (DASH-29)", () => {
  function leadCtx(seen) {
    return ctx({
      leadRequest: true,
      requestPermission: async (name) => {
        seen.push(name);
        return { allow: !/delete/.test(name) };
      },
      createApproval: () => {
        seen.push("asked");
        return { promise: Promise.resolve({ allow: false }) };
      },
    });
  }

  it('"allow": provider tools go to the gate, which holds back delete and send', async () => {
    const seen = [];
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(leadCtx(seen)));
    const save = await captured.options.canUseTool(
      "mcp__bot-mcp__save_model",
      {},
    );
    assert.equal(save.behavior, "allow");
    const del = await captured.options.canUseTool(
      "mcp__bot-mcp__delete_model",
      {},
    );
    assert.equal(del.behavior, "deny");
    assert.deepEqual(seen, ["save_model", "delete_model"]);
  });

  it("built-ins that only read run; writing and shell commands ask", async () => {
    const seen = [];
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(leadCtx(seen)));
    const read = await captured.options.canUseTool("Read", { file_path: "/x" });
    assert.equal(read.behavior, "allow");
    const write = await captured.options.canUseTool("Write", {
      file_path: "/x",
    });
    assert.equal(write.behavior, "deny");
    const bash = await captured.options.canUseTool("Bash", {
      command: "touch notes.txt",
    });
    assert.equal(bash.behavior, "deny");
    assert.deepEqual(seen, ["asked", "asked"]);
  });
});

describe("claudeAgentEngine — a turn that ends on an API error (US-023)", () => {
  it("is an error event with its status, not an answer", async () => {
    stubQuery([
      { type: "system", subtype: "init", session_id: "s1" },
      {
        type: "assistant",
        error: "overloaded",
        session_id: "s1",
        message: {
          content: [
            {
              type: "text",
              text: 'API Error: 529 {"type":"overloaded_error"}',
            },
          ],
        },
      },
      {
        type: "result",
        subtype: "success",
        is_error: true,
        api_error_status: 529,
        result: 'API Error: 529 {"type":"overloaded_error"}',
        session_id: "s1",
        usage: { input_tokens: 4, output_tokens: 0 },
      },
    ]);
    const events = await collect(claudeAgentEngine.run(ctx()));
    assert.equal(
      events.some((e) => e.type === "text"),
      false,
    );
    assert.equal(
      events.some((e) => e.type === "done"),
      false,
    );
    const err = events.find((e) => e.type === "error");
    assert.equal(err.status, 529);
    assert.equal(err.code, "CLAUDE_API_ERROR");
    assert.match(err.message, /529/);
    assert.equal(err.usage.inputTokens, 4);
  });

  it("takes the status from the error kind when the result has none", async () => {
    stubQuery([
      {
        type: "assistant",
        error: "rate_limit",
        message: { content: [{ type: "text", text: "Rate limited" }] },
      },
      {
        type: "result",
        subtype: "success",
        is_error: true,
        result: "Rate limited",
      },
    ]);
    const events = await collect(claudeAgentEngine.run(ctx()));
    assert.equal(events.find((e) => e.type === "error").status, 429);
  });

  it("a normal turn still ends with done", async () => {
    stubQuery([
      {
        type: "assistant",
        message: { content: [{ type: "text", text: "Hi" }] },
      },
      { type: "result", subtype: "success", is_error: false, result: "Hi" },
    ]);
    const events = await collect(claudeAgentEngine.run(ctx()));
    assert.equal(
      events.some((e) => e.type === "error"),
      false,
    );
    assert.equal(events[events.length - 1].type, "done");
  });
});

describe("claudeAgentEngine — Settings › AI (style, limits, cache)", () => {
  const done = { type: "result", subtype: "success", result: "ok", usage: {} };

  it("passes effort, the step and cost limits, and the hour-long cache", async () => {
    stubQuery([done]);
    await collect(
      claudeAgentEngine.run(
        ctx({ effort: "low", maxTurns: 25, maxCostUsd: 1, longCache: true }),
      ),
    );
    assert.equal(captured.options.effort, "low");
    assert.equal(captured.options.maxTurns, 25);
    assert.equal(captured.options.maxBudgetUsd, 1);
    assert.equal(captured.options.env.ENABLE_PROMPT_CACHING_1H, "1");
  });

  it("leaves them out when they aren't set", async () => {
    stubQuery([done]);
    await collect(claudeAgentEngine.run(ctx()));
    assert.equal(captured.options.effort, undefined);
    assert.equal(captured.options.maxBudgetUsd, undefined);
    assert.equal(captured.options.env.ENABLE_PROMPT_CACHING_1H, undefined);
  });

  it("a run stopped by its step limit says so (RUN_LIMIT)", async () => {
    stubQuery([
      { type: "result", subtype: "error_max_turns", is_error: true, usage: {} },
    ]);
    const events = await collect(claudeAgentEngine.run(ctx({ maxTurns: 25 })));
    const err = events.find((e) => e.type === "error");
    assert.equal(err.code, "RUN_LIMIT");
    assert.match(err.message, /^Stopped after 25 steps — its step limit\./);
  });

  it("keeps the limit note when Claude Code then exits with an error", async () => {
    // The real SDK: the error result, then a throw once the CLI exits.
    claudeAgentEngine.__setQueryForTest((args) => {
      captured = args;
      return {
        async *[Symbol.asyncIterator]() {
          yield {
            type: "result",
            subtype: "error_max_turns",
            is_error: true,
            usage: {},
          };
          throw new Error(
            "Claude Code returned an error result: Reached maximum number of turns (1)",
          );
        },
        interrupt() {},
        close() {},
      };
    });
    const events = await collect(claudeAgentEngine.run(ctx({ maxTurns: 1 })));
    const errs = events.filter((e) => e.type === "error");
    assert.equal(errs.length, 1);
    assert.equal(errs[0].code, "RUN_LIMIT");
    assert.match(errs[0].message, /^Stopped after 1 step — its step limit\./);
  });

  it("a stopped run doesn't leave interrupt()'s rejection unhandled", async () => {
    const ac = new AbortController();
    const unhandled = [];
    const onUnhandled = (e) => unhandled.push(e);
    process.on("unhandledRejection", onUnhandled);
    claudeAgentEngine.__setQueryForTest(() => ({
      async *[Symbol.asyncIterator]() {
        yield { type: "assistant", message: { content: [] } };
        ac.abort();
        yield { type: "assistant", message: { content: [] } };
      },
      interrupt() {
        return Promise.reject(
          new Error("Query closed before response received"),
        );
      },
      close() {},
    }));
    try {
      await collect(claudeAgentEngine.run(ctx({ signal: ac.signal })));
      await new Promise((r) => setImmediate(r));
      assert.deepEqual(unhandled, []);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("tells a limit by the thrown text when no result came", async () => {
    claudeAgentEngine.__setQueryForTest(() => ({
      async *[Symbol.asyncIterator]() {
        throw new Error(
          "Claude Code returned an error result: Reached maximum number of turns (25)",
        );
      },
      interrupt() {},
      close() {},
    }));
    const events = await collect(claudeAgentEngine.run(ctx({ maxTurns: 25 })));
    const err = events.find((e) => e.type === "error");
    assert.equal(err.code, "RUN_LIMIT");
  });

  it("a run stopped by its cost limit says so (RUN_LIMIT)", async () => {
    stubQuery([
      {
        type: "result",
        subtype: "error_max_budget_usd",
        is_error: true,
        usage: { input_tokens: 5 },
      },
    ]);
    const events = await collect(claudeAgentEngine.run(ctx({ maxCostUsd: 1 })));
    const err = events.find((e) => e.type === "error");
    assert.equal(err.code, "RUN_LIMIT");
    assert.match(
      err.message,
      /^Stopped at \$1\.00 — its cost limit for one run\./,
    );
    assert.equal(err.usage.inputTokens, 5);
  });
});

describe("claudeAgentEngine — a bot's folders (DASH-47)", () => {
  const fs = require("fs");
  const path = require("path");
  const { tempDir } = require("../../testUtils/tempDir");

  let repo;
  let sandbox;
  function fencedCtx(seen, over = {}) {
    repo = repo || tempDir("engine-fence-repo-");
    sandbox = sandbox || tempDir("engine-fence-sandbox-");
    return ctx({
      workingDir: sandbox,
      projects: [repo],
      leadRequest: true,
      commands: { allowed: ["cat", "git status"], blocked: ["rm"] },
      requestPermission: async (name) => {
        seen.push(name);
        return { allow: true };
      },
      createApproval: () => {
        seen.push("asked");
        return { promise: Promise.resolve({ allow: false }) };
      },
      ...over,
    });
  }
  async function hook(c) {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(c));
    return captured.options.canUseTool;
  }

  it("gives Claude Code its folders as extra directories", async () => {
    await hook(fencedCtx([]));
    assert.deepEqual(captured.options.additionalDirectories, [repo]);
  });

  it('"allow", started by its lead: works in its folders without asking', async () => {
    const seen = [];
    const can = await hook(fencedCtx(seen));
    const file = path.join(repo, "src", "a.js");
    for (const [tool, input] of [
      ["Read", { file_path: file }],
      ["Grep", { pattern: "x", path: repo }],
      ["Write", { file_path: file, content: "x" }],
      ["Edit", { file_path: file, old_string: "x", new_string: "y" }],
      ["Bash", { command: `cd ${repo} && git switch -c fix/x && npm run ci` }],
      ["Bash", { command: `cd ${repo} && ./scripts/ci.sh --pr -m "x"` }],
    ]) {
      const r = await can(tool, input);
      assert.equal(r.behavior, "allow", `${tool} ${JSON.stringify(input)}`);
    }
    assert.deepEqual(seen, []);
  });

  it('"allow": refuses anything outside its folders without asking', async () => {
    const seen = [];
    const can = await hook(fencedCtx(seen));
    for (const [tool, input] of [
      ["Read", { file_path: "~/.ssh/config" }],
      ["Write", { file_path: "/tmp/x" }],
      ["Edit", { file_path: path.join(repo, "..", "elsewhere.js") }],
      ["Bash", { command: "cat ~/.ssh/config" }],
      ["Bash", { command: `cd ${repo} && cd .. && ls` }],
    ]) {
      const r = await can(tool, input);
      assert.equal(r.behavior, "deny", `${tool} ${JSON.stringify(input)}`);
      assert.match(r.message, /outside this bot's folders/);
    }
    assert.deepEqual(seen, []);
  });

  it('"allow", started by its lead: still asks before commands that send, and refuses blocked ones', async () => {
    const seen = [];
    const can = await hook(fencedCtx(seen));
    const send = await can("Bash", { command: `cd ${repo} && git push` });
    assert.equal(send.behavior, "deny"); // asked, and the stub said no
    const curl = await can("Bash", { command: "curl https://example.com" });
    assert.equal(curl.behavior, "deny");
    const rm = await can("Bash", { command: `cd ${repo} && rm x` });
    assert.equal(rm.behavior, "deny");
    assert.match(rm.message, /blocked list/);
    const web = await can("WebFetch", { url: "https://example.com" });
    assert.equal(web.behavior, "deny");
    assert.deepEqual(seen, ["asked", "asked", "asked"]);
  });

  it('"allow", started directly: runs commands inside, refuses ones outside', async () => {
    const seen = [];
    const can = await hook(fencedCtx(seen, { leadRequest: false }));
    const ok = await can("Bash", {
      command: `cd ${repo} && git merge --ff-only main`,
    });
    assert.equal(ok.behavior, "allow");
    const out = await can("Bash", { command: "sed -i s/a/b/ /etc/hosts" });
    assert.equal(out.behavior, "deny");
    assert.deepEqual(seen, []);
  });

  it('"ask": reads inside never ask; reads outside are refused; writes ask', async () => {
    const seen = [];
    const can = await hook(fencedCtx(seen, { approvalPolicy: "ask" }));
    const read = await can("Read", { file_path: path.join(repo, "a.js") });
    assert.equal(read.behavior, "allow");
    const glob = await can("Glob", { pattern: "**/*.js" });
    assert.equal(glob.behavior, "allow");
    const outside = await can("Read", { file_path: "/etc/hosts" });
    assert.equal(outside.behavior, "deny");
    const write = await can("Write", { file_path: path.join(repo, "a.js") });
    assert.equal(write.behavior, "deny"); // asked, and the stub said no
    assert.deepEqual(seen, ["asked"]);
  });

  it('"ask": an allowed command that names a path outside asks', async () => {
    const seen = [];
    const can = await hook(fencedCtx(seen, { approvalPolicy: "ask" }));
    const inside = await can("Bash", { command: `cat ${repo}/a.js` });
    assert.equal(inside.behavior, "allow");
    const outside = await can("Bash", { command: "cat /etc/hosts" });
    assert.equal(outside.behavior, "deny");
    assert.deepEqual(seen, ["asked"]);
  });

  it('"ask-every": reads inside still ask', async () => {
    const seen = [];
    const can = await hook(fencedCtx(seen, { approvalPolicy: "ask-every" }));
    await can("Read", { file_path: path.join(repo, "a.js") });
    assert.deepEqual(seen, ["asked"]);
  });

  it("a read-only bot with folders reads inside them without asking", async () => {
    const seen = [];
    const can = await hook(
      fencedCtx(seen, { approvalPolicy: "ask", builtinTools: "read-only" }),
    );
    const grep = await can("Grep", { pattern: "x", path: repo });
    assert.equal(grep.behavior, "allow");
    const out = await can("Grep", { pattern: "x", path: "/etc" });
    assert.equal(out.behavior, "deny");
    assert.deepEqual(seen, []);
  });

  it("a bot without folders works as before (no fence)", async () => {
    const seen = [];
    const can = await hook(fencedCtx(seen, { projects: [] }));
    assert.equal(captured.options.additionalDirectories, undefined);
    const read = await can("Read", { file_path: "/etc/hosts" });
    assert.equal(read.behavior, "allow"); // lead run: reads are free
    const write = await can("Write", { file_path: "/tmp/x" });
    assert.equal(write.behavior, "deny"); // asked, as DASH-29
    assert.deepEqual(seen, ["asked"]);
  });

  it("the fence follows symlinks out of a folder", async () => {
    const seen = [];
    const can = await hook(fencedCtx(seen));
    const other = tempDir("engine-fence-other-");
    fs.symlinkSync(other, path.join(repo, "link-out"));
    const r = await can("Write", {
      file_path: path.join(repo, "link-out", "x.js"),
    });
    assert.equal(r.behavior, "deny");
  });
});

describe('claudeAgentEngine — "unattended" (DASH-54)', () => {
  const fs = require("fs");
  const path = require("path");
  const { tempDir } = require("../../testUtils/tempDir");

  let root;
  function unattendedCtx(seen, over = {}) {
    root = root || tempDir("engine-unattended-");
    return ctx({
      approvalPolicy: "unattended",
      workingDir: root,
      projects: [root],
      leadRequest: true,
      requestPermission: async (name) => {
        seen.push(`gate:${name}`);
        return { allow: false };
      },
      createApproval: () => {
        seen.push("asked");
        return { promise: Promise.resolve({ allow: false }) };
      },
      ...over,
    });
  }
  async function hook(c) {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(c));
    return captured.options.canUseTool;
  }

  it("on a run its lead started, does everything inside its folders without asking", async () => {
    const seen = [];
    const can = await hook(unattendedCtx(seen));
    const clone = path.join(root, "DASH-60");
    fs.mkdirSync(clone, { recursive: true });
    const file = path.join(clone, "src", "a.js");
    for (const [tool, input] of [
      [
        "Bash",
        { command: `cd ${root} && git clone https://github.com/o/r DASH-60` },
      ],
      ["Write", { file_path: file, content: "x" }],
      ["Edit", { file_path: file, old_string: "x", new_string: "y" }],
      ["Bash", { command: `cd ${clone} && npm ci && ./scripts/ci.sh` }],
      ["Bash", { command: `cd ${clone} && git push -u origin fix/DASH-60` }],
      ["Bash", { command: `rm -rf ${clone}` }],
      ["WebFetch", { url: "https://example.com" }],
      ["mcp__bot-mcp__create_pull_request", { title: "x" }],
    ]) {
      const r = await can(tool, input);
      assert.equal(r.behavior, "allow", `${tool} ${JSON.stringify(input)}`);
    }
    assert.deepEqual(seen, []);
  });

  it("refuses anything outside its folders, never asking", async () => {
    const seen = [];
    const can = await hook(unattendedCtx(seen));
    for (const [tool, input] of [
      ["Write", { file_path: "/tmp/elsewhere.js" }],
      ["Read", { file_path: "~/.ssh/config" }],
      ["Bash", { command: "cat ~/.ssh/config" }],
      ["Bash", { command: `cd ${root} && cd .. && ls` }],
    ]) {
      const r = await can(tool, input);
      assert.equal(r.behavior, "deny", `${tool} ${JSON.stringify(input)}`);
    }
    assert.deepEqual(seen, []);
  });

  it("rm -rf only of folders strictly inside its folders", async () => {
    const seen = [];
    const can = await hook(unattendedCtx(seen));
    for (const command of [
      `rm -rf ${root}`, // its folder itself
      "rm -rf /tmp/x", // outside
      `rm -rf ${path.join(root, "..", "x")}`, // up and out
      `rm -rf ${path.join(root, "*")}`, // a wildcard
      "rm -rf build", // relative: the shell may have moved
      `rm -rf ${path.join(root, "a")} && ls`, // more than the rm
      `rm -rf $HOME/x`, // a variable
    ]) {
      const r = await can("Bash", { command });
      assert.equal(r.behavior, "deny", command);
    }
    assert.deepEqual(seen, []);
  });

  it("still refuses the always-blocked rules (force-push, publishing)", async () => {
    const seen = [];
    const can = await hook(unattendedCtx(seen));
    for (const command of [
      `cd ${root} && git push --force`,
      `cd ${root} && npm publish`,
    ]) {
      const r = await can("Bash", { command });
      assert.equal(r.behavior, "deny", command);
      assert.match(r.message, /always blocked/);
    }
    assert.deepEqual(seen, []);
  });

  it("with no folders, changes nothing on the computer", async () => {
    const seen = [];
    const can = await hook(unattendedCtx(seen, { projects: [] }));
    const w = await can("Write", { file_path: "/tmp/bot_1/files/x" });
    assert.equal(w.behavior, "deny");
    assert.match(w.message, /no folders to work in/);
    const b = await can("Bash", { command: "ls" });
    assert.equal(b.behavior, "deny");
    const r = await can("Read", { file_path: "/tmp/bot_1/files/x" });
    assert.equal(r.behavior, "allow");
    assert.deepEqual(seen, []);
  });
});

describe("GitHub sign-in (DASH-55)", () => {
  const TOKEN = "github_pat_ENGINE123456";

  it("a run with a GitHub token signs git and gh in, in its own env only", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(ctx({ gitToken: TOKEN })));
    const env = captured.options.env;
    assert.equal(env.GH_TOKEN, TOKEN);
    assert.equal(env.DASH_GIT_TOKEN, TOKEN);
    assert.equal(env.GIT_TERMINAL_PROMPT, "0");
    assert.ok(Number(env.GIT_CONFIG_COUNT) >= 4);
    assert.notEqual(process.env.GH_TOKEN, TOKEN);
  });

  it("without one, nothing is added", async () => {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(ctx()));
    assert.equal(captured.options.env.DASH_GIT_TOKEN, undefined);
  });

  it("the token never shows in what the run sends back", async () => {
    stubQuery([
      {
        type: "assistant",
        message: {
          content: [
            { type: "text", text: `the token is ${TOKEN}` },
            {
              type: "tool_use",
              id: "t1",
              name: "Bash",
              input: { command: `echo ${TOKEN}` },
            },
          ],
        },
      },
      {
        type: "user",
        message: {
          content: [{ type: "tool_result", tool_use_id: "t1", content: TOKEN }],
        },
      },
      { type: "result", subtype: "success", usage: {} },
    ]);
    const events = await collect(
      claudeAgentEngine.run(ctx({ gitToken: TOKEN })),
    );
    assert.ok(events.some((e) => e.type === "tool_result"));
    assert.ok(!JSON.stringify(events).includes(TOKEN));
  });
});

// DASH-116: a strict bot does only what's listed.
describe("claudeAgentEngine — strict (DASH-116)", () => {
  const path = require("path");
  const { tempDir } = require("../../testUtils/tempDir");

  let root;
  function strictCtx(seen, over = {}) {
    root = root || tempDir("engine-strict-");
    return ctx({
      approvalPolicy: "unattended",
      workingDir: root,
      projects: [root],
      commands: { allowed: ["git status", "npm test"] },
      onRefused: (info) => {
        seen.push(info);
        return null;
      },
      createApproval: () => {
        seen.push("asked");
        return { promise: Promise.resolve({ allow: true }) };
      },
      ...over,
    });
  }
  async function hook(c) {
    stubQuery([{ type: "result", subtype: "success", usage: {} }]);
    await collect(claudeAgentEngine.run(c));
    return captured.options.canUseTool;
  }

  it("an unlisted command is refused, even unattended inside its folders", async () => {
    const seen = [];
    const can = await hook(strictCtx(seen, { strict: true }));
    const r = await can("Bash", { command: "git push -u origin x" });
    assert.equal(r.behavior, "deny");
    assert.deepEqual(seen, [
      { reason: "not-allowed", command: "git push -u origin x", strict: true },
    ]);
    // rm -rf inside its folders isn't an exception for a strict bot.
    const rm = await can("Bash", { command: `rm -rf ${path.join(root, "b")}` });
    assert.equal(rm.behavior, "deny");
    // Its allowed commands run, one per call.
    assert.equal(
      (await can("Bash", { command: "npm test 2>&1" })).behavior,
      "allow",
    );
  });

  // DASH-140: one command per call, and the basics inside its folders.
  it("a chained command is refused, even of allowed parts", async () => {
    const seen = [];
    const can = await hook(strictCtx(seen, { strict: true }));
    const command = "git status && npm test";
    const r = await can("Bash", { command });
    assert.equal(r.behavior, "deny");
    assert.match(r.message, /one command per call/);
    assert.deepEqual(seen, [{ reason: "chained", command, strict: true }]);
  });

  it("the basics run inside its folders, and stay fenced", async () => {
    const seen = [];
    const can = await hook(strictCtx(seen, { strict: true }));
    for (const command of [`cd ${root}`, "ls DASH-97 2>/dev/null", "pwd"]) {
      assert.equal((await can("Bash", { command })).behavior, "allow", command);
    }
    const out = await can("Bash", { command: "ls /etc" });
    assert.equal(out.behavior, "deny");
    assert.equal(seen[0].reason, "outside-folders");
  });

  it("an allowed command reaching outside its folders is refused", async () => {
    const seen = [];
    const can = await hook(
      strictCtx(seen, {
        strict: true,
        approvalPolicy: "ask",
        commands: { allowed: ["cat"] },
      }),
    );
    const r = await can("Bash", { command: "cat ~/.ssh/config" });
    assert.equal(r.behavior, "deny");
    assert.equal(seen[0].reason, "outside-folders");
    assert.ok(!seen.includes("asked"));
  });

  it("with no folders, its file tools are refused", async () => {
    const seen = [];
    const can = await hook(
      strictCtx(seen, { strict: true, approvalPolicy: "ask", projects: [] }),
    );
    const r = await can("Read", { file_path: "/etc/hosts" });
    assert.equal(r.behavior, "deny");
    assert.equal(seen[0].reason, "no-folders");
  });

  it("a self-test's own block comes first: skipped, not refused as unlisted", async () => {
    const seen = [];
    const can = await hook(
      strictCtx(seen, {
        strict: true,
        commands: { allowed: ["git status"], blocked: ["git push"] },
      }),
    );
    await can("Bash", { command: "git push -u origin x" });
    assert.equal(seen[0].reason, "blocked-list");
    assert.equal(seen[0].rule, "git push");
  });

  // DASH-115: a multi-line command says why it can't run.
  it("a multi-line or $(…) command is refused with its real reason", async () => {
    const seen = [];
    const can = await hook(strictCtx(seen, { strict: true }));
    const r = await can("Bash", { command: "git status\nnpm test" });
    assert.equal(r.behavior, "deny");
    assert.equal(r.interrupt, false);
    assert.match(r.message, /a new line/);
    assert.doesNotMatch(r.message, /only run its allowed commands/);
    assert.equal(seen[0].reason, "opaque");
    assert.match(seen[0].detail, /new line/);
    await can("Bash", { command: "echo $(git status)" });
    assert.match(seen[1].detail, /\$\(…\)/);
  });

  // DASH-115: every deny is Dash's own words and never interrupts — the
  // SDK's generic "STOP … wait for the user" can't reach the bot.
  it("every deny carries Dash's words and interrupt: false", async () => {
    const seen = [];
    const can = await hook(strictCtx(seen, { strict: true }));
    for (const [tool, input] of [
      ["Bash", { command: "git push origin x" }],
      ["Bash", { command: "git status && npm test" }],
      ["Bash", { command: "cat /etc/hosts" }],
      ["Read", { file_path: "/etc/hosts" }],
      ["Agent", {}],
    ]) {
      const r = await can(tool, input);
      assert.equal(r.behavior, "deny", tool);
      assert.equal(r.interrupt, false, tool);
      assert.ok(r.message && r.message.trim(), tool);
      assert.match(r.message, /^Refused by Dash: /, tool);
      assert.doesNotMatch(r.message, /wait for the user|stop and say/i, tool);
    }
  });

  it("a deny with no words gets Dash's", () => {
    assert.equal(
      claudeAgentEngine.denyText(""),
      "Refused by Dash: Dash refused it. Carry on without it, or say in your answer what you couldn't do.",
    );
    assert.equal(
      claudeAgentEngine.denyText("Skipped in a test: x"),
      "Skipped in a test: x",
    );
  });

  it("a bot that isn't strict behaves as before", async () => {
    const seen = [];
    const can = await hook(strictCtx(seen));
    const r = await can("Bash", {
      command: `cd ${root} && git push -u origin x`,
    });
    assert.equal(r.behavior, "allow");
    const rm = await can("Bash", { command: `rm -rf ${path.join(root, "b")}` });
    assert.equal(rm.behavior, "allow");
    assert.deepEqual(seen, []);
  });
});

// DASH-183: a long command's end reaches the bot, its whole output the log.
describe("claudeAgentEngine — long command output (DASH-183)", () => {
  const fs = require("fs");
  const os = require("os");
  const path = require("path");
  const { spawnSync } = require("child_process");

  it("runs Bash with its output kept, tells the bot its end, and logs all of it", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-cap-"));
    const seen = {};
    // A fake Claude Code: asks canUseTool, runs what it's given in bash,
    // shows the bot only the start (as Claude Code does), then the hook.
    claudeAgentEngine.__setQueryForTest(({ options }) => ({
      async *[Symbol.asyncIterator]() {
        const asked = { command: "npm run ci" };
        const ok = await options.canUseTool("Bash", asked, {
          toolUseID: "toolu_ci",
        });
        seen.command = ok.updatedInput.command;
        const script = ok.updatedInput.command.replace(
          /^\{ npm run ci\n/,
          '{ for i in $(seq 1 4000); do echo "console.error Warning: act $i"; done; echo "FAIL src/x.test.js"; echo "Tests: 1 failed, 9 passed"; false\n',
        );
        const r = spawnSync("bash", ["-c", script], {
          cwd: root,
          encoding: "utf8",
        });
        assert.equal(r.status, 1);
        const shown = `Exit code 1\n${r.stdout.slice(0, 10000)}`;
        const [failHook] = options.hooks.PostToolUseFailure[0].hooks;
        assert.equal(options.hooks.PostToolUseFailure[0].matcher, "Bash");
        seen.hook = await failHook({
          hook_event_name: "PostToolUseFailure",
          tool_name: "Bash",
          tool_use_id: "toolu_ci",
          tool_input: ok.updatedInput,
          error: shown,
        });
        yield {
          type: "assistant",
          message: {
            content: [
              { type: "tool_use", id: "toolu_ci", name: "Bash", input: asked },
            ],
          },
        };
        yield {
          type: "user",
          message: {
            content: [
              {
                type: "tool_result",
                tool_use_id: "toolu_ci",
                content: shown,
                is_error: true,
              },
            ],
          },
        };
        yield { type: "result", subtype: "success", usage: {} };
      },
      interrupt() {},
      close() {},
    }));
    const events = await collect(
      claudeAgentEngine.run(ctx({ captureRoot: root })),
    );
    // The command ran as asked, with its output copied to a file.
    assert.match(seen.command, /^\{ npm run ci\n\} > '[^']+' 2>&1; /);
    // The bot is told the end: the failure and the summary.
    const note = seen.hook.hookSpecificOutput.additionalContext;
    assert.equal(
      seen.hook.hookSpecificOutput.hookEventName,
      "PostToolUseFailure",
    );
    assert.match(note, /you were shown only its start/);
    assert.match(note, /FAIL src\/x\.test\.js/);
    assert.match(note, /Tests: 1 failed, 9 passed/);
    // The job log gets the whole output, its exit code first.
    const call = events.find((e) => e.type === "tool_call");
    assert.equal(call.input.command, "npm run ci");
    const result = events.find((e) => e.type === "tool_result");
    assert.match(
      result.output,
      /^Exit code 1\nconsole\.error Warning: act 1\n/,
    );
    assert.match(result.output, /Tests: 1 failed, 9 passed$/);
    // The run's folder is gone.
    assert.deepEqual(fs.readdirSync(root), []);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("tells nothing for a short output, and leaves a call with no id alone", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-cap-"));
    let hookOut = null;
    let plain = null;
    claudeAgentEngine.__setQueryForTest(({ options }) => ({
      async *[Symbol.asyncIterator]() {
        plain = await options.canUseTool("Bash", { command: "ls" });
        const ok = await options.canUseTool(
          "Bash",
          { command: "ls" },
          {
            toolUseID: "toolu_ls",
          },
        );
        spawnSync("bash", ["-c", ok.updatedInput.command], { cwd: root });
        hookOut = await options.hooks.PostToolUse[0].hooks[0]({
          hook_event_name: "PostToolUse",
          tool_name: "Bash",
          tool_use_id: "toolu_ls",
          tool_response: { stdout: "" },
        });
        yield { type: "result", subtype: "success", usage: {} };
      },
      interrupt() {},
      close() {},
    }));
    await collect(claudeAgentEngine.run(ctx({ captureRoot: root })));
    assert.deepEqual(plain.updatedInput, { command: "ls" });
    assert.deepEqual(hookOut, {});
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe("claudeAgentEngine — a run's saved tool results (DASH-203)", () => {
  const fs = require("fs");
  const path = require("path");
  const { tempDir } = require("../../testUtils/tempDir");

  const SESSION = "1b792395-914d-48b4-a6dd-448e2f6c2c95";
  const OTHER = "85dcf7b6-ad21-4997-a75a-dfe60e1ba0d8";
  let savedConfigDir;
  let configDir;
  let spilled;
  let othersSpilled;
  let repo;

  beforeEach(() => {
    savedConfigDir = process.env.CLAUDE_CONFIG_DIR;
    configDir = tempDir("engine-spill-config-");
    process.env.CLAUDE_CONFIG_DIR = configDir;
    const mk = (id, name) => {
      const dir = path.join(
        configDir,
        "projects",
        "-tmp-bot",
        id,
        "tool-results",
      );
      fs.mkdirSync(dir, { recursive: true });
      const f = path.join(dir, name);
      fs.writeFileSync(f, "x".repeat(1000));
      return f;
    };
    spilled = mk(SESSION, "b8cbg6md2.txt");
    othersSpilled = mk(OTHER, "zz.txt");
    repo = tempDir("engine-spill-repo-");
  });

  afterEach(() => {
    if (savedConfigDir === undefined) delete process.env.CLAUDE_CONFIG_DIR;
    else process.env.CLAUDE_CONFIG_DIR = savedConfigDir;
  });

  async function hook(over = {}, messages = null) {
    stubQuery(
      messages || [
        { type: "system", subtype: "init", session_id: SESSION },
        { type: "result", subtype: "success", session_id: SESSION, usage: {} },
      ],
    );
    const created = [];
    const refused = [];
    await collect(
      claudeAgentEngine.run(
        ctx({
          createApproval: (req) => {
            created.push(req);
            return { promise: Promise.resolve({ allow: true }) };
          },
          onRefused: (info) => {
            refused.push(info);
          },
          ...over,
        }),
      ),
    );
    return { can: captured.options.canUseTool, created, refused };
  }

  for (const policy of ["allow", "ask", "unattended"]) {
    it(`a "none" bot reads its own saved result in parts, and nothing else (${policy})`, async () => {
      const { can, created } = await hook({
        builtinTools: "none",
        approvalPolicy: policy,
      });
      assert.deepEqual(captured.options.tools, ["Read"]);
      const ok = await can("Read", {
        file_path: spilled,
        offset: 1,
        limit: 200,
      });
      assert.equal(ok.behavior, "allow");
      assert.deepEqual(ok.updatedInput, {
        file_path: spilled,
        offset: 1,
        limit: 200,
      });
      for (const file of ["/etc/hosts", othersSpilled, path.join(repo, "a")]) {
        const no = await can("Read", { file_path: file });
        assert.equal(no.behavior, "deny", file);
        assert.match(no.message, /This bot has no built-in tools/);
      }
      // Everything else on that file stays refused.
      const dir = path.dirname(spilled);
      for (const [name, input] of [
        ["Glob", { pattern: "*", path: dir }],
        ["Grep", { pattern: "x", path: dir }],
        ["Grep", { pattern: "x", path: spilled }],
        ["Write", { file_path: spilled, content: "y" }],
        ["Edit", { file_path: spilled, old_string: "x", new_string: "y" }],
        ["Bash", { command: `cat ${spilled}` }],
      ]) {
        const no = await can(name, input);
        assert.equal(no.behavior, "deny", name);
        assert.match(no.message, /This bot has no built-in tools/);
      }
      assert.equal(created.length, 0);
    });
  }

  it("a `..` escape from its folder into another session's is refused", async () => {
    const { can } = await hook({ builtinTools: "none" });
    const sneaky = path.join(
      path.dirname(spilled),
      "..",
      "..",
      OTHER,
      "tool-results",
      "zz.txt",
    );
    assert.equal((await can("Read", { file_path: sneaky })).behavior, "deny");
  });

  it("before the CLI names the session, no saved result is allowed", async () => {
    const { can } = await hook({ builtinTools: "none" }, [
      { type: "result", subtype: "success", usage: {} },
    ]);
    assert.equal((await can("Read", { file_path: spilled })).behavior, "deny");
  });

  it("a resumed run's session counts from the start", async () => {
    const { can } = await hook(
      { builtinTools: "none", session: { id: SESSION } },
      [{ type: "result", subtype: "success", usage: {} }],
    );
    assert.equal((await can("Read", { file_path: spilled })).behavior, "allow");
  });

  it("a read-only bot with folders reads its saved result past the fence, not other paths", async () => {
    const { can, refused } = await hook({
      builtinTools: "read-only",
      projects: [repo],
      workingDir: repo,
    });
    assert.deepEqual(captured.options.tools, ["Read", "Glob", "Grep"]);
    assert.equal((await can("Read", { file_path: spilled })).behavior, "allow");
    const inside = await can("Read", { file_path: path.join(repo, "a.js") });
    assert.equal(inside.behavior, "allow");
    for (const file of ["/etc/hosts", othersSpilled]) {
      const no = await can("Read", { file_path: file });
      assert.equal(no.behavior, "deny", file);
      assert.match(no.message, /outside this bot's folders/);
    }
    const grep = await can("Grep", {
      pattern: "x",
      path: path.dirname(spilled),
    });
    assert.equal(grep.behavior, "deny");
    assert.match(grep.message, /outside this bot's folders/);
    assert.ok(refused.every((r) => r.reason === "outside-folders"));
  });

  it("a full bot with folders reads its saved result, but can't change it", async () => {
    const { can } = await hook({ projects: [repo], workingDir: repo });
    assert.equal((await can("Read", { file_path: spilled })).behavior, "allow");
    const w = await can("Write", { file_path: spilled, content: "y" });
    assert.equal(w.behavior, "deny");
    assert.match(w.message, /outside this bot's folders/);
  });
});
