/**
 * BotRunner.test.js
 *
 * Pins the run loop with a mock engine and mock collaborators (no Electron):
 * event streaming, session persistence, run-log append, failure handling,
 * session resume gating, and skip-if-running.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const BotRunner = require("./BotRunner");

// A mock engine whose run() yields the given events. If `gate` is provided,
// it awaits the gate before yielding anything (to hold a run "in progress").
function mockEngine(events, gate) {
  const engine = {
    id: "tool-loop",
    lastCtx: null,
    run(ctx) {
      engine.lastCtx = ctx;
      return (async function* () {
        if (gate) await gate;
        for (const e of events) yield e;
      })();
    },
  };
  return engine;
}

function makeRunner(engine, over = {}) {
  const saved = [];
  const runs = [];
  const bots = {
    bot_1: {
      id: "bot_1",
      instructions: "do it",
      provider: null,
      model: null,
      mcpServers: ["github"],
      allowedTools: [],
      workspaceId: "ws_1",
      ...(over.bot || {}),
    },
  };
  const runner = new BotRunner({
    engines: { getEngine: (id) => (id === "tool-loop" ? engine : null) },
    store: {
      get: (id) => bots[id] || null,
      saveSession: (id, eng, state) => saved.push({ id, eng, state }),
      appendRun: (id, run) => {
        runs.push({ id, run });
        return run;
      },
    },
    approvals: {
      create: () => ({ id: "a1", promise: Promise.resolve({ allow: false }) }),
    },
    resolveRunProfile: async () => ({
      providerId: "anthropic",
      engineId: over.engineId || "tool-loop",
      adapterId: "anthropic",
      baseURL: undefined,
      model: "claude-opus-4-8",
      credentials: { apiKey: "sk" },
    }),
    resolveTools: async () => ({ tools: [], resolveServer: () => "github" }),
    callTool: async () => ({ text: "ok" }),
    // Stub so the real PermissionGate (and its lazy electron require) is never touched.
    makeRequestPermission: () => async () => ({ allow: true }),
    ...(over.deps || {}),
  });
  return { runner, saved, runs, bots };
}

async function collectEmit(runnerRunPromiseFactory) {
  const events = [];
  const record = await runnerRunPromiseFactory((e) => events.push(e));
  return { events, record };
}

describe("BotRunner.run — happy path", () => {
  it("streams events, saves session, and appends a completed run", async () => {
    const engine = mockEngine([
      { type: "text", text: "hi" },
      { type: "session", session: { messages: [1] } },
      { type: "done", stopReason: "end_turn", usage: { inputTokens: 3 } },
    ]);
    const { runner, saved, runs } = makeRunner(engine);
    const { events, record } = await collectEmit((emit) =>
      runner.run("bot_1", { prompt: "go", emit }),
    );
    assert.deepEqual(
      events.map((e) => e.type),
      ["text", "session", "done"],
    );
    assert.deepEqual(saved, [
      { id: "bot_1", eng: "tool-loop", state: { messages: [1] } },
    ]);
    assert.equal(record.status, "completed");
    assert.deepEqual(record.usage, { inputTokens: 3 });
    assert.equal(runs.length, 1);
    assert.equal(runs[0].run.trigger, "manual");
  });

  // Bots view (TEAM-011): a run is a conversation turn — its prompt, which
  // tools it used (never their arguments or results), and whether it
  // continued the previous conversation.
  it("records the prompt and whether the run continued a conversation", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine);
    const fresh = await runner.run("bot_1", { prompt: "Check my inbox" });
    assert.equal(fresh.prompt, "Check my inbox");
    assert.equal(fresh.continued, false);
    const reply = await runner.run("bot_1", {
      prompt: "And yesterday?",
      continueSession: true,
    });
    assert.equal(reply.continued, true);
  });

  it("records a tool-call summary — tool, provider, ok — never args or results", async () => {
    const engine = mockEngine([
      {
        type: "tool_call",
        id: "t1",
        name: "search_emails",
        input: { q: "SECRET QUERY" },
      },
      {
        type: "tool_result",
        id: "t1",
        output: "SECRET RESULT",
        isError: false,
      },
      {
        type: "tool_call",
        id: "t2",
        name: "mcp__bot-mcp__read_email",
        input: {},
      },
      { type: "tool_result", id: "t2", output: "nope", isError: true },
      { type: "tool_call", id: "t3", name: "Bash", input: { command: "ls" } },
      { type: "done", stopReason: "end_turn" },
    ]);
    const { runner } = makeRunner(engine, {
      deps: {
        resolveTools: async () => ({
          tools: [],
          resolveServer: (n) =>
            ["search_emails", "read_email"].includes(n) ? "Gmail New" : null,
        }),
      },
    });
    const record = await runner.run("bot_1", { prompt: "go" });
    assert.deepEqual(record.toolCalls, [
      { tool: "search_emails", provider: "Gmail New", ok: true },
      { tool: "read_email", provider: "Gmail New", ok: false },
      // A built-in with no result yet → not known to have succeeded.
      { tool: "Bash", provider: null, ok: null },
    ]);
    assert.doesNotMatch(JSON.stringify(record.toolCalls), /SECRET/);
  });

  it("keeps the run's answer (its text) on the run record", async () => {
    const engine = mockEngine([
      { type: "text", text: "Found " },
      { type: "tool_call", name: "x" },
      { type: "text", text: "3 important emails." },
      { type: "done", stopReason: "end_turn" },
    ]);
    const { runner, runs } = makeRunner(engine);
    const record = await runner.run("bot_1", { prompt: "go" });
    assert.equal(record.output, "Found 3 important emails.");
    assert.equal(runs[0].run.output, "Found 3 important emails.");
  });

  it("separates text written before and after a tool call", async () => {
    const engine = mockEngine([
      { type: "text", text: "I'll check what you " },
      { type: "text", text: "prefer." },
      { type: "tool_call", id: "t1", name: "team_list_bots" },
      { type: "tool_result", id: "t1", output: "ok" },
      { type: "text", text: "Done" },
      { type: "done", stopReason: "end_turn" },
    ]);
    const { runner } = makeRunner(engine);
    const record = await runner.run("bot_1", { prompt: "go" });
    assert.equal(record.output, "I'll check what you prefer.\n\nDone");
    // Its final answer is the text after its last tool (DASH-249).
    assert.equal(record.answerFrom, "I'll check what you prefer.\n\n".length);
  });

  it("marks no final answer when text goes on mid-sentence after a tool (DASH-249)", async () => {
    const engine = mockEngine([
      { type: "text", text: "Found " },
      { type: "tool_call", name: "x" },
      { type: "text", text: "3 important emails." },
      { type: "done", stopReason: "end_turn" },
    ]);
    const { runner } = makeRunner(engine);
    const record = await runner.run("bot_1", { prompt: "go" });
    assert.equal(record.answerFrom, undefined);
  });

  it("caps a long answer to its last 8 KB", async () => {
    const long = "a".repeat(9000) + "END";
    const engine = mockEngine([
      { type: "text", text: long },
      { type: "done", stopReason: "end_turn" },
    ]);
    const { runner } = makeRunner(engine);
    const record = await runner.run("bot_1", { prompt: "go" });
    assert.ok(record.output.length < 8300);
    assert.ok(record.output.endsWith("END"));
  });

  // DASH-36: a plan for several bots is longer than 8 KB and can't be read
  // without its start — the run handed back carries it whole; the stored
  // run keeps its last 8 KB.
  it("hands back the whole answer, and stores only its last 8 KB", async () => {
    const long = "<plan>" + "a".repeat(20000) + "</plan>END";
    const engine = mockEngine([
      { type: "text", text: long },
      { type: "done", stopReason: "end_turn" },
    ]);
    const { runner, runs } = makeRunner(engine);
    const record = await runner.run("bot_1", { prompt: "go" });
    assert.equal(record.wholeAnswer, long);
    assert.ok(record.output.length < 8300);
    const stored = runs.at(-1).run;
    assert.equal(stored.wholeAnswer, undefined);
    assert.ok(stored.output.endsWith("END"));
  });

  it("a short answer has no separate whole answer", async () => {
    const engine = mockEngine([
      { type: "text", text: "Done." },
      { type: "done", stopReason: "end_turn" },
    ]);
    const { runner } = makeRunner(engine);
    const record = await runner.run("bot_1", { prompt: "go" });
    assert.equal(record.output, "Done.");
    assert.equal(record.wholeAnswer, undefined);
  });

  it("a team lead runs with no built-in engine tools", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine, { bot: { role: "lead" } });
    await runner.run("bot_1", { prompt: "what happened?" });
    assert.equal(engine.lastCtx.builtinTools, "none");
  });

  it("ordinary bots keep the engine's built-in tools", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine);
    await runner.run("bot_1", { prompt: "go" });
    assert.equal(engine.lastCtx.builtinTools, undefined);
  });

  it("a bot's own built-in tools setting (DASH-27); a lead's run stays without", async () => {
    for (const [setting, expected] of [
      ["none", "none"],
      ["read-only", "read-only"],
      ["all", undefined],
    ]) {
      const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
      const { runner } = makeRunner(engine, { bot: { builtinTools: setting } });
      await runner.run("bot_1", { prompt: "go" });
      assert.equal(engine.lastCtx.builtinTools, expected, setting);
    }
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine, {
      bot: { role: "lead", builtinTools: "all" },
    });
    await runner.run("bot_1", { prompt: "go" });
    assert.equal(engine.lastCtx.builtinTools, "none");
  });

  it("a run its lead started keeps the bot's policy and says so (DASH-29)", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine, { bot: { approvalPolicy: "allow" } });
    await runner.run("bot_1", { prompt: "go", leadRequest: true });
    assert.equal(engine.lastCtx.approvalPolicy, "allow");
    assert.equal(engine.lastCtx.leadRequest, true);
  });

  it("passes the bot's folders to the engine for its fence (DASH-47)", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine, {
      bot: { projects: ["/Users/x/dev/repo-a", "/Users/x/dev/repo-b"] },
    });
    await runner.run("bot_1", { prompt: "go" });
    assert.deepEqual(engine.lastCtx.projects, [
      "/Users/x/dev/repo-a",
      "/Users/x/dev/repo-b",
    ]);
    const plain = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner: r2 } = makeRunner(plain);
    await r2.run("bot_1", { prompt: "go" });
    assert.deepEqual(plain.lastCtx.projects, []);
  });

  it("passes the bot id (and workspace) to callTool so per-bot tool limits can be enforced", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const seen = [];
    const { runner } = makeRunner(engine, {
      deps: {
        callTool: async (serverName, toolName, args, opts) => {
          seen.push({ serverName, toolName, opts });
          return { text: "ok" };
        },
      },
    });
    await runner.run("bot_1", { prompt: "go" });
    await engine.lastCtx.executeTool("search_repositories", { q: "x" });
    assert.deepEqual(seen, [
      {
        serverName: "github",
        toolName: "search_repositories",
        opts: {
          workspaceId: "ws_1",
          botId: "bot_1",
          botName: null,
          // The run's loaded skills (DASH-268): one Map per run.
          skillCache: new Map(),
        },
      },
    ]);
  });

  it("tells the bot what its tools can't do this run (a connector left out)", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine, {
      deps: {
        resolveTools: async () => ({
          tools: [],
          resolveServer: () => null,
          notes: ["Gmail isn't available this run."],
        }),
      },
    });
    await runner.run("bot_1", { prompt: "go" });
    assert.match(
      engine.lastCtx.systemPrompt,
      /^do it\n\nGmail isn't available this run\.\n\nToday is /,
    );
  });

  it("reads its dashboard's brief after its own instructions (DASH-316)", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const asked = [];
    const { runner } = makeRunner(engine, {
      deps: {
        briefFor: (ws) => {
          asked.push(ws);
          return "This dashboard's brief.\n<dashboard_brief>\n# Code Factory\n</dashboard_brief>";
        },
      },
    });
    await runner.run("bot_1", { prompt: "go" });
    assert.deepEqual(asked, ["ws_1"]);
    assert.match(
      engine.lastCtx.systemPrompt,
      /^do it\n\nThis dashboard's brief\.\n<dashboard_brief>\n# Code Factory\n<\/dashboard_brief>\n\nToday is /,
    );
  });

  it("runs without a brief when its dashboard has none or can't be read", async () => {
    for (const briefFor of [
      () => null,
      () => {
        throw new Error("no window");
      },
    ]) {
      const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
      const { runner } = makeRunner(engine, { deps: { briefFor } });
      await runner.run("bot_1", { prompt: "go" });
      assert.match(engine.lastCtx.systemPrompt, /^do it\n\nToday is /);
    }
  });

  it("runs on its dashboard's account for each service (DASH-335, AC-C6)", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const seen = [];
    const asked = [];
    const { runner } = makeRunner(engine, {
      bot: {
        mcpServers: ["trops"],
        toolSelections: { trops: ["get_pr"] },
      },
      deps: {
        accountsFor: (ws) => {
          asked.push(ws);
          return {
            serviceAccounts: { github: "trops-bot" },
            providers: [
              { name: "trops", type: "github", isDefaultForType: true },
              { name: "trops-bot", type: "github" },
            ],
          };
        },
        resolveTools: async (bot) => {
          seen.push(bot);
          return { tools: [], resolveServer: () => null };
        },
      },
    });
    await runner.run("bot_1", { prompt: "go" });
    assert.deepEqual(asked, ["ws_1"]);
    // A bot added later, with no pick of its own, uses the dashboard's.
    assert.deepEqual(seen[0].mcpServers, ["trops-bot"]);
    assert.deepEqual(seen[0].toolSelections, { "trops-bot": ["get_pr"] });
  });

  it("keeps a bot's own pick, and runs as named when accounts can't be read", async () => {
    const providers = [
      { name: "trops", type: "github" },
      { name: "trops-reviewer", type: "github" },
    ];
    for (const [bot, accountsFor, want] of [
      [
        { mcpServers: ["trops"] },
        () => ({
          serviceAccounts: { github: "trops" },
          botAccounts: { bot_1: { github: "trops-reviewer" } },
          providers,
        }),
        ["trops-reviewer"],
      ],
      [
        { mcpServers: ["trops"] },
        () => {
          throw new Error("no window");
        },
        ["trops"],
      ],
    ]) {
      const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
      const seen = [];
      const { runner } = makeRunner(engine, {
        bot,
        deps: {
          accountsFor,
          resolveTools: async (b) => {
            seen.push(b);
            return { tools: [], resolveServer: () => null };
          },
        },
      });
      await runner.run("bot_1", { prompt: "go" });
      assert.deepEqual(seen[0].mcpServers, want);
    }
  });

  it("passes the run prompt, model, and instructions into the engine ctx", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine);
    await runner.run("bot_1", { prompt: "summarize" });
    assert.equal(engine.lastCtx.prompt, "summarize");
    assert.equal(engine.lastCtx.model, "claude-opus-4-8");
    // The bot's instructions, then today's date (it has no other clock).
    assert.match(
      engine.lastCtx.systemPrompt,
      /^do it\n\nToday is \w+day, \w+ \d+, \d{4} \(/,
    );
    assert.equal(engine.lastCtx.adapterId, "anthropic");
    assert.ok(engine.lastCtx.signal); // AbortSignal present
  });
});

describe("BotRunner.run — failures", () => {
  it("marks a run failed when the engine emits an error event", async () => {
    const engine = mockEngine([{ type: "error", message: "boom", code: "X" }]);
    const { runner, runs } = makeRunner(engine);
    const record = await runner.run("bot_1", {});
    assert.equal(record.status, "failed");
    assert.equal(record.error, "boom");
    assert.equal(runs[0].run.status, "failed");
  });

  it("marks a run failed (and emits error) when a collaborator throws", async () => {
    const engine = mockEngine([{ type: "done" }]);
    const { runner } = makeRunner(engine, {
      deps: {
        resolveRunProfile: async () => {
          throw new Error("no creds");
        },
      },
    });
    const events = [];
    const record = await runner.run("bot_1", { emit: (e) => events.push(e) });
    assert.equal(record.status, "failed");
    assert.match(record.error, /no creds/);
    assert.ok(events.some((e) => e.type === "error"));
  });

  it("fails cleanly when the resolved engine is not registered", async () => {
    const engine = mockEngine([{ type: "done" }]);
    const { runner } = makeRunner(engine, { engineId: "claude-agent" });
    const record = await runner.run("bot_1", {});
    assert.equal(record.status, "failed");
    assert.match(record.error, /no engine registered/);
  });

  it("throws for an unknown bot id", async () => {
    const { runner } = makeRunner(mockEngine([]));
    await assert.rejects(() => runner.run("bot_nope", {}), /no bot/);
  });
});

describe("BotRunner.run — session resume gating", () => {
  // A run (manual / scheduled / event) does the bot's job against current
  // data, so it starts a FRESH conversation. Regression: runs resumed the last
  // conversation and a scheduled email check answered "I've already finished"
  // without checking again. Continuing a conversation is opt-in
  // (continueSession) — the reply-to-continue path.
  it("starts fresh by default, even with a stored session for this engine", async () => {
    const engine = mockEngine([{ type: "done" }]);
    const { runner } = makeRunner(engine, {
      bot: { session: { engine: "tool-loop", state: { messages: ["prev"] } } },
    });
    await runner.run("bot_1", {});
    assert.equal(engine.lastCtx.session, null);
  });

  it("resumes the stored session when continueSession is set and the engine matches", async () => {
    const engine = mockEngine([{ type: "done" }]);
    const { runner } = makeRunner(engine, {
      bot: { session: { engine: "tool-loop", state: { messages: ["prev"] } } },
    });
    await runner.run("bot_1", { continueSession: true });
    assert.deepEqual(engine.lastCtx.session, { messages: ["prev"] });
  });

  it("ignores stored session from a different engine (even when continuing)", async () => {
    const engine = mockEngine([{ type: "done" }]);
    const { runner } = makeRunner(engine, {
      bot: { session: { engine: "claude-agent", state: { foo: 1 } } },
    });
    await runner.run("bot_1", { continueSession: true });
    assert.equal(engine.lastCtx.session, null);
  });
});

describe("BotRunner.run — a conversation hears what changed", () => {
  // John, 2026-12-24: a skill and a connection's token were changed, and the
  // bot in an open conversation went on with the old ones.
  const setup = (hash) => ({ connections: {}, skills: { digest: hash } });
  const go = async (opts, now) => {
    const engine = mockEngine([
      { type: "session", session: { messages: ["new"] } },
      { type: "done" },
    ]);
    const kept = [];
    const bot = {
      id: "bot_1",
      instructions: "do it",
      session: {
        engine: "tool-loop",
        state: { messages: ["prev"] },
        setup: setup("h1"),
      },
    };
    const { runner } = makeRunner(engine, {
      deps: {
        store: {
          get: () => bot,
          saveSession: (...args) => kept.push(args[5]),
          appendRun: (id, run) => run,
        },
        resolveTools: async () => ({
          tools: [],
          resolveServer: () => null,
          ...(now ? { setup: now } : {}),
        }),
      },
    });
    const run = await runner.run("bot_1", { prompt: "go on", ...opts });
    return { prompt: engine.lastCtx.prompt, run, kept };
  };

  it("tells the bot, not the user's own message, and keeps the new setup", async () => {
    const r = await go({ continueSession: true }, setup("h2"));
    assert.match(r.prompt, /skill "digest" was changed[\s\S]*go on$/);
    assert.equal(r.run.prompt, "go on");
    assert.deepEqual(r.kept, [setup("h2")]);
  });

  it("says nothing when nothing changed, or in a new conversation", async () => {
    const same = await go({ continueSession: true }, setup("h1"));
    assert.equal(same.prompt, "go on");
    assert.equal((await go({}, setup("h2"))).prompt, "go on");
  });

  it("a run with no tools keeps what was known", async () => {
    const r = await go({ continueSession: true }, null);
    assert.equal(r.prompt, "go on");
    assert.deepEqual(r.kept, [setup("h1")]);
  });
});

describe("BotRunner.run — the user's chat keeps its own session", () => {
  // QA 2026-10-28: a scheduled run between two messages took over the
  // conversation — the reply continued the scheduled run instead.
  function chatRunner(bot) {
    const engine = mockEngine([
      { type: "session", session: { messages: ["new"] } },
      { type: "done" },
    ]);
    const slots = [];
    const { runner } = makeRunner(engine, {
      bot,
      deps: {
        store: {
          get: () => ({ id: "bot_1", instructions: "do it", ...bot }),
          saveSession: (id, eng, state, slot) => slots.push(slot),
          appendRun: (id, run) => run,
        },
      },
    });
    return { runner, engine, slots };
  }
  const job = { engine: "tool-loop", state: { messages: ["scheduled"] } };
  const chat = { engine: "tool-loop", state: { messages: ["chat"] } };

  it("a reply resumes the chat's session, not the last scheduled run's", async () => {
    const { runner, engine } = chatRunner({ session: job, chatSession: chat });
    await runner.run("bot_1", { trigger: "reply", continueSession: true });
    assert.deepEqual(engine.lastCtx.session, { messages: ["chat"] });
  });

  it("messages save to the chat's session; scheduled and event runs to the job's", async () => {
    const { runner, slots } = chatRunner({ session: job, chatSession: chat });
    await runner.run("bot_1", { trigger: "manual" });
    await runner.run("bot_1", { trigger: "schedule" });
    await runner.run("bot_1", { trigger: "event" });
    await runner.run("bot_1", { trigger: "reply", continueSession: true });
    assert.deepEqual(slots, ["chat", "job", "job", "chat"]);
  });

  it("a question asked of a lead is the user's; one asked on someone's behalf isn't", async () => {
    const { runner, slots } = chatRunner({ chatSession: null });
    await runner.run("bot_1", { trigger: "ask" });
    await runner.run("bot_1", { trigger: "ask", via: "create" });
    await runner.run("bot_1", { trigger: "ask", via: "mcp" });
    await runner.run("bot_1", { trigger: "ask", via: "dash-team:planner" });
    assert.deepEqual(slots, ["chat", "chat", "job", "job"]);
  });

  it("a bot from before chats had their own session carries on from the shared one", async () => {
    const { runner, engine } = chatRunner({ session: chat });
    await runner.run("bot_1", { trigger: "reply", continueSession: true });
    assert.deepEqual(engine.lastCtx.session, { messages: ["chat"] });
  });
});

describe("BotRunner.run — a run inside a plan (4e-1)", () => {
  // The plan's memory: its tools come from resolveTools (which needs the
  // planId) and every tool call carries it to the plan's bucket.
  function planRunner() {
    const engine = mockEngine([{ type: "done" }]);
    const seen = { resolve: [], calls: [] };
    const { runner } = makeRunner(engine, {
      deps: {
        resolveTools: async (bot, opts) => {
          seen.resolve.push(opts.planId || null);
          return { tools: [], resolveServer: () => "dash-memory" };
        },
        callTool: async (server, tool, input, opts) => {
          seen.calls.push(opts.planId || null);
          return { text: "ok" };
        },
      },
    });
    return { runner, engine, seen };
  }

  it("the planId reaches the tool list and every tool call", async () => {
    const { runner, engine, seen } = planRunner();
    await runner.run("bot_1", { trigger: "ask", planId: "plan_7" });
    await engine.lastCtx.executeTool("memory_get", { key: "plan" });
    assert.deepEqual(seen, { resolve: ["plan_7"], calls: ["plan_7"] });
  });

  it("a run outside a plan has none", async () => {
    const { runner, engine, seen } = planRunner();
    await runner.run("bot_1", { trigger: "manual" });
    await engine.lastCtx.executeTool("memory_get", { key: "plan" });
    assert.deepEqual(seen, { resolve: [null], calls: [null] });
  });
});

describe("BotRunner.run — one run per bot", () => {
  it("skips a second run while the first is in progress", async () => {
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    const engine = mockEngine([{ type: "done" }], gate);
    const { runner, runs } = makeRunner(engine);

    const p1 = runner.run("bot_1", {}); // _active set synchronously
    assert.equal(runner.isRunning("bot_1"), true);

    const r2 = await runner.run("bot_1", {});
    assert.equal(r2.skipped, true);
    assert.match(r2.reason, /already in progress/);

    release();
    await p1;
    assert.equal(runner.isRunning("bot_1"), false);
    // Only the first run produced a run-log entry.
    assert.equal(runs.length, 1);
  });

  it("abort() returns true for a running bot, false otherwise", async () => {
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    const engine = mockEngine([{ type: "done" }], gate);
    const { runner } = makeRunner(engine);
    assert.equal(runner.abort("bot_1"), false); // not running yet
    const p1 = runner.run("bot_1", {});
    assert.equal(runner.abort("bot_1"), true); // running → aborted
    release();
    await p1;
  });

  it("listActive reports the running bot id, empty otherwise", async () => {
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    const engine = mockEngine([{ type: "done" }], gate);
    const { runner } = makeRunner(engine);
    assert.deepEqual(runner.listActive(), []);
    const p1 = runner.run("bot_1", {});
    assert.deepEqual(runner.listActive(), ["bot_1"]);
    release();
    await p1;
    assert.deepEqual(runner.listActive(), []);
  });

  it("startedAt reports when the running bot's run began (Bot monitor)", async () => {
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    const engine = mockEngine([{ type: "done" }], gate);
    const { runner } = makeRunner(engine);
    assert.equal(runner.startedAt("bot_1"), null);
    const p1 = runner.run("bot_1", {});
    assert.equal(typeof runner.startedAt("bot_1"), "string");
    assert.ok(!Number.isNaN(Date.parse(runner.startedAt("bot_1"))));
    release();
    await p1;
    assert.equal(runner.startedAt("bot_1"), null);
  });
});

describe("BotRunner — usage hook (budgets)", () => {
  it("calls onUsage with provider/model/usage after a run that reported usage", async () => {
    const engine = mockEngine([
      {
        type: "done",
        stopReason: "end_turn",
        usage: { inputTokens: 10, outputTokens: 4 },
      },
    ]);
    const seen = [];
    const { runner } = makeRunner(engine, {
      deps: { onUsage: (u) => seen.push(u) },
    });
    await runner.run("bot_1", {});
    assert.equal(seen.length, 1);
    assert.equal(seen[0].botId, "bot_1");
    assert.equal(seen[0].workspaceId, "ws_1");
    assert.equal(seen[0].providerId, "anthropic");
    assert.equal(seen[0].model, "claude-opus-4-8");
    assert.deepEqual(seen[0].usage, { inputTokens: 10, outputTokens: 4 });
  });

  it("does not call onUsage when a run reports no usage", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const seen = [];
    const { runner } = makeRunner(engine, {
      deps: { onUsage: (u) => seen.push(u) },
    });
    await runner.run("bot_1", {});
    assert.equal(seen.length, 0);
  });
});

// A test of the form as it stands (bot-test-run PRD): runs the definition
// it's given and keeps nothing.
describe("BotRunner — a test run", () => {
  const usage = { inputTokens: 5, outputTokens: 2 };
  const events = () => [
    { type: "text", text: '{"deals":[1,2]}' },
    { type: "session", session: { messages: [1] } },
    { type: "done", stopReason: "end_turn", usage },
  ];
  const draft = {
    id: "test-abc123",
    name: "Deal Finder",
    instructions: "find deals",
    mcpServers: [],
    allowedTools: [],
    workspaceId: "ws_1",
  };

  it("runs a bot that was never saved, from its definition", async () => {
    const engine = mockEngine(events());
    const { runner, saved, runs } = makeRunner(engine);
    const record = await runner.run("test-abc123", {
      bot: draft,
      test: true,
      prompt: "today's deals",
    });
    assert.equal(record.status, "completed");
    assert.equal(record.test, true);
    assert.equal(record.answer, '{"deals":[1,2]}');
    assert.match(engine.lastCtx.systemPrompt, /find deals/);
    // Nothing kept: no session, no run record.
    assert.deepEqual(saved, []);
    assert.deepEqual(runs, []);
  });

  it("keeps the answer from its start, cut at 32 KB", async () => {
    const long = "x".repeat(40 * 1024);
    const engine = mockEngine([
      { type: "text", text: JSON.stringify({ notes: long }) },
      { type: "done", stopReason: "end_turn" },
    ]);
    const { runner } = makeRunner(engine);
    const record = await runner.run("test-abc123", { bot: draft, test: true });
    assert.equal(record.answer.length, 32 * 1024);
    // Its shape comes from the whole answer, before the cut.
    assert.equal(record.answerShape.kind, "json");
    assert.ok(record.answer.startsWith('{"notes":"x'));
    assert.equal(record.answerCut, true);
  });

  it("charges its usage to the saved bot it tests, else to no bot", async () => {
    const seen = [];
    const { runner } = makeRunner(mockEngine(events()), {
      deps: { onUsage: (u) => seen.push(u) },
    });
    await runner.run("test-abc123", { bot: draft, test: true });
    // A bot never saved: its dashboard and the totals still count it.
    assert.equal(seen.length, 1);
    assert.equal(seen[0].botId, null);
    assert.equal(seen[0].workspaceId, "ws_1");
    seen.length = 0;
    const again = makeRunner(mockEngine(events()), {
      deps: { onUsage: (u) => seen.push(u) },
    });
    await again.runner.run("test-abc123", {
      bot: draft,
      test: true,
      chargeTo: "bot_1",
    });
    assert.equal(seen.length, 1);
    assert.equal(seen[0].botId, "bot_1");
  });

  it("stays a normal run without `test`", async () => {
    const { runner, runs } = makeRunner(mockEngine(events()));
    const record = await runner.run("bot_1", {});
    assert.equal(record.test, undefined);
    assert.equal(record.answer, undefined);
    assert.equal(runs.length, 1);
  });
});

describe("BotRunner construction", () => {
  it("requires its core collaborators", () => {
    assert.throws(() => new BotRunner({}), /missing dependency/);
  });
});

describe("BotRunner — run record extras (TEAM-011 gaps)", () => {
  it("records what triggered an event run", async () => {
    const engine = mockEngine([{ type: "done" }]);
    const { runner, runs } = makeRunner(engine);
    const source = {
      eventType: "Gmail[w1].newEmail",
      label: "Gmail › new email",
      originBotId: null,
      chain: [],
    };
    await runner.run("bot_1", { trigger: "event", source });
    assert.deepEqual(runs[0].run.source, source);
  });

  it("has no source for other runs", async () => {
    const engine = mockEngine([{ type: "done" }]);
    const { runner, runs } = makeRunner(engine);
    await runner.run("bot_1", {});
    assert.equal(runs[0].run.source, undefined);
  });

  it("records each approval decision (engine and permission-gate paths)", async () => {
    const decisions = [
      { allow: true },
      { allow: true, remember: true },
      { allow: false, reason: "denied by user" },
    ];
    let n = 0;
    const approvals = {
      create: () => ({ id: "a" + n, promise: Promise.resolve(decisions[n++]) }),
    };
    let gateCreate = null;
    const engine = {
      id: "tool-loop",
      run(ctx) {
        return (async function* () {
          // Built-in tool via the engine's channel.
          await ctx.createApproval({ toolName: "Bash" }).promise;
          // Provider tools via the permission gate's channel.
          await gateCreate({ serverName: "Slack", toolName: "send_message" })
            .promise;
          await gateCreate({ serverName: "Gmail New", toolName: "send_email" })
            .promise;
          yield { type: "done" };
        })();
      },
    };
    const { runner, runs } = makeRunner(engine, {
      deps: {
        approvals,
        makeRequestPermission: (opts) => {
          gateCreate = opts.createApproval;
          return async () => ({ allow: true });
        },
      },
    });
    await runner.run("bot_1", {});
    assert.deepEqual(runs[0].run.approvals, [
      { tool: "Bash", provider: null, decision: "allowed" },
      { tool: "send_message", provider: "Slack", decision: "allowed-always" },
      { tool: "send_email", provider: "Gmail New", decision: "denied" },
    ]);
  });

  it("tells the gate the bot's policy and which tools are read-only, and logs read-only runs", async () => {
    let gateOpts = null;
    const engine = {
      id: "tool-loop",
      run() {
        return (async function* () {
          // The gate audits a read-only tool it ran without asking.
          gateOpts.audit({
            outcome: "read-only",
            toolName: "list_events",
            serverName: "Google Calendar",
          });
          gateOpts.audit({ outcome: "granted", toolName: "x" });
          yield { type: "done" };
        })();
      },
    };
    const { runner, runs } = makeRunner(engine, {
      bot: { approvalPolicy: "ask-every" },
      deps: {
        resolveTools: async () => ({
          tools: [
            { name: "list_events", annotations: { readOnlyHint: true } },
            { name: "create_event", annotations: { readOnlyHint: false } },
            { name: "send_email" },
          ],
          resolveServer: () => "Google Calendar",
        }),
        makeRequestPermission: (opts) => {
          gateOpts = opts;
          return async () => ({ allow: true });
        },
      },
    });
    await runner.run("bot_1", {});
    assert.equal(gateOpts.approvalPolicy, "ask-every");
    assert.equal(gateOpts.isReadOnly("list_events"), true);
    assert.equal(gateOpts.isReadOnly("create_event"), false);
    assert.equal(gateOpts.isReadOnly("send_email"), false);
    assert.deepEqual(runs[0].run.approvals, [
      {
        tool: "list_events",
        provider: "Google Calendar",
        decision: "read-only",
      },
    ]);
  });

  it("records no approvals when none were asked", async () => {
    const engine = mockEngine([{ type: "done" }]);
    const { runner, runs } = makeRunner(engine);
    await runner.run("bot_1", {});
    assert.deepEqual(runs[0].run.approvals, []);
  });
});

describe("BotRunner — via (TEAM-004)", () => {
  it("records who asked when given (the AI Assistant)", async () => {
    const { runner, runs } = makeRunner(mockEngine([{ type: "done" }]));
    await runner.run("bot_1", { trigger: "ask", via: "assistant" });
    assert.equal(runs[0].run.via, "assistant");
  });

  it("has no via otherwise", async () => {
    const { runner, runs } = makeRunner(mockEngine([{ type: "done" }]));
    await runner.run("bot_1", { trigger: "ask" });
    assert.equal(runs[0].run.via, undefined);
    assert.equal(runs[0].run.conversationId, undefined);
  });

  it("records the lead conversation it came from (lead-workspace release 5)", async () => {
    const { runner, runs } = makeRunner(mockEngine([{ type: "done" }]));
    await runner.run("bot_1", {
      trigger: "ask",
      via: "lead:lead_7",
      conversationId: "q_42",
    });
    assert.equal(runs[0].run.conversationId, "q_42");
  });
});

describe("BotRunner.run — stopped runs", () => {
  // An engine that yields some text, then waits until the run is aborted and
  // either ends quietly or throws like an aborted fetch.
  function stoppableEngine({ throwOnAbort }) {
    return {
      id: "tool-loop",
      run(ctx) {
        return (async function* () {
          yield { type: "text", text: "partial" };
          await new Promise((resolve) =>
            ctx.signal.addEventListener("abort", resolve, { once: true }),
          );
          if (throwOnAbort) {
            const e = new Error("This operation was aborted");
            e.name = "AbortError";
            throw e;
          }
        })();
      },
    };
  }

  for (const throwOnAbort of [false, true]) {
    it(`records "stopped", not completed or failed (engine ${throwOnAbort ? "throws" : "ends quietly"})`, async () => {
      const { runner, runs } = makeRunner(stoppableEngine({ throwOnAbort }));
      const pending = runner.run("bot_1", {});
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(runner.abort("bot_1"), true);
      const record = await pending;
      assert.equal(record.status, "stopped");
      assert.equal(record.error, null);
      assert.equal(runs[0].run.status, "stopped");
      assert.equal(runs[0].run.output, "partial");
    });
  }

  for (const throwOnAbort of [false, true]) {
    it(`a run stopped as failed (an unanswered approval, DASH-32) records that error (engine ${throwOnAbort ? "throws" : "ends quietly"})`, async () => {
      const { runner, runs } = makeRunner(stoppableEngine({ throwOnAbort }));
      const events = [];
      const pending = runner.run("bot_1", { emit: (e) => events.push(e) });
      await new Promise((r) => setTimeout(r, 10));
      const why = "Approval for Undo on Sawhorse wasn't answered within 4 h";
      assert.equal(runner.abort("bot_1", "fail", why), true);
      const record = await pending;
      assert.equal(record.status, "failed");
      assert.equal(record.error, why);
      assert.equal(runs[0].run.error, why);
      assert.ok(
        events.some((e) => e.type === "error" && e.code === "APPROVAL_TIMEOUT"),
      );
    });
  }

  it(`records "interrupted" when stopped because Dash is quitting (US-018 AC6)`, async () => {
    const { runner, runs } = makeRunner(
      stoppableEngine({ throwOnAbort: true }),
    );
    const pending = runner.run("bot_1", {});
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(runner.abort("bot_1", "quit"), true);
    const record = await pending;
    assert.equal(record.status, "interrupted");
    assert.equal(record.error, null);
    assert.equal(runs[0].run.output, "partial");
    assert.deepEqual(runner.listActive(), []);
  });

  it("is saved straight away on quit even when the engine never winds down", async () => {
    // An engine that ignores the abort entirely (a CLI still shutting down).
    const stuck = {
      id: "tool-loop",
      run() {
        return (async function* () {
          yield { type: "text", text: "working" };
          await new Promise(() => {});
        })();
      },
    };
    const { runner, runs } = makeRunner(stuck);
    const pending = runner.run("bot_1", {});
    await new Promise((r) => setTimeout(r, 10));
    runner.abort("bot_1", "quit");
    const record = await Promise.race([
      pending,
      new Promise((r) => setTimeout(() => r("timed out"), 500)),
    ]);
    assert.notEqual(record, "timed out");
    assert.equal(record.status, "interrupted");
    assert.equal(runs[0].run.output, "working");
    assert.deepEqual(runner.listActive(), []);
  });
});

describe("BotRunner — model, provider and cost on the run (CRE-012)", () => {
  it("keeps the style and whether the model was the user's choice (which model ran it)", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner, runs } = makeRunner(engine, {
      deps: {
        resolveRunProfile: async () => ({
          providerId: "claude-code",
          engineId: "tool-loop",
          adapterId: "anthropic",
          model: "claude-opus-5-5",
          style: "thorough",
          modelChosen: true,
          credentials: {},
        }),
      },
    });
    await runner.run("bot_1", {});
    assert.equal(runs[0].run.model, "claude-opus-5-5");
    assert.equal(runs[0].run.style, "thorough");
    assert.equal(runs[0].run.modelChosen, true);
  });

  it("no style saved: none recorded, and the model counts as built in", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner, runs } = makeRunner(engine);
    await runner.run("bot_1", {});
    assert.equal(runs[0].run.style, null);
    assert.equal(runs[0].run.modelChosen, false);
  });

  it("records the provider, model and the costOf result", async () => {
    const engine = mockEngine([
      {
        type: "done",
        stopReason: "end_turn",
        usage: { inputTokens: 10, outputTokens: 4 },
      },
    ]);
    const seen = [];
    const { runner, runs } = makeRunner(engine, {
      deps: {
        costOf: (p) => {
          seen.push(p);
          return {
            usd: 0.01,
            includedInPlan: false,
            estimated: false,
            equivalentUsd: 0.01,
          };
        },
      },
    });
    await runner.run("bot_1", {});
    const run = runs[0].run;
    assert.equal(run.provider, "anthropic");
    assert.equal(run.model, "claude-opus-4-8");
    assert.deepEqual(run.cost, {
      usd: 0.01,
      includedInPlan: false,
      estimated: false,
      equivalentUsd: 0.01,
    });
    assert.deepEqual(seen[0], {
      providerId: "anthropic",
      model: "claude-opus-4-8",
      usage: { inputTokens: 10, outputTokens: 4 },
    });
  });

  it("a failed run keeps the usage its error reported", async () => {
    const engine = mockEngine([
      {
        type: "error",
        message: "boom",
        usage: { inputTokens: 7, outputTokens: 1 },
      },
    ]);
    const { runner, runs } = makeRunner(engine, {
      deps: {
        costOf: () => ({
          usd: 0,
          includedInPlan: true,
          estimated: false,
          equivalentUsd: 0,
        }),
      },
    });
    await runner.run("bot_1", {});
    assert.equal(runs[0].run.status, "failed");
    assert.deepEqual(runs[0].run.usage, { inputTokens: 7, outputTokens: 1 });
    assert.equal(runs[0].run.cost.includedInPlan, true);
  });

  it("no usage → no cost", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner, runs } = makeRunner(engine, {
      deps: { costOf: () => ({ usd: 1 }) },
    });
    await runner.run("bot_1", {});
    assert.equal(runs[0].run.cost, null);
  });
});

describe("BotRunner — Dash team (CRE-011)", () => {
  it("a blocked bot (paused) doesn't start", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner, runs } = makeRunner(engine, {
      deps: { startBlocker: () => "this bot is paused" },
    });
    const res = await runner.run("bot_1", { prompt: "go" });
    assert.deepEqual(res, {
      botId: "bot_1",
      skipped: true,
      reason: "this bot is paused",
    });
    assert.equal(engine.lastCtx, null);
    assert.equal(runs.length, 0);
  });

  it("the run profile's built-ins reach the engine", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine, {
      deps: {
        resolveRunProfile: async () => ({
          providerId: "claude-code",
          engineId: "tool-loop",
          model: "claude-sonnet-4-6",
          credentials: {},
          builtinTools: "read-only",
        }),
      },
    });
    await runner.run("bot_1", { prompt: "go" });
    assert.equal(engine.lastCtx.builtinTools, "read-only");
  });

  it("a run with noTools gets no built-ins, whatever its profile (TEAM-016)", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine, {
      deps: {
        resolveRunProfile: async () => ({
          providerId: "claude-code",
          engineId: "tool-loop",
          model: "claude-sonnet-4-6",
          credentials: {},
          builtinTools: "read-only",
        }),
      },
    });
    await runner.run("bot_1", { prompt: "go", noTools: true });
    assert.equal(engine.lastCtx.builtinTools, "none");
  });
});

describe("BotRunner — servers a run is configured with (CRE-011, 3b-1)", () => {
  it("servers from resolveTools join the bot's providers at the gate", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    let gateCtx = null;
    const { runner } = makeRunner(engine, {
      deps: {
        resolveTools: async () => ({
          tools: [],
          resolveServer: () => null,
          servers: ["dash-team-build"],
        }),
        makeRequestPermission: (ctx) => {
          gateCtx = ctx;
          return async () => ({ allow: true });
        },
      },
    });
    await runner.run("bot_1", { prompt: "go" });
    assert.deepEqual(gateCtx.mcpServers, ["github", "dash-team-build"]);
  });
});

describe("BotRunner — a run's approval policy (phase 4d-1)", () => {
  it("opts.approvalPolicy overrides the bot's for that run only", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const seen = [];
    const { runner } = makeRunner(engine, {
      bot: { approvalPolicy: "ask" },
      deps: {
        makeRequestPermission: (ctx) => {
          seen.push(ctx.approvalPolicy);
          return async () => ({ allow: true });
        },
      },
    });
    await runner.run("bot_1", { prompt: "go", approvalPolicy: "allow" });
    assert.equal(engine.lastCtx.approvalPolicy, "allow");
    await runner.run("bot_1", { prompt: "go" });
    assert.equal(engine.lastCtx.approvalPolicy, "ask");
    assert.deepEqual(seen, ["allow", "ask"]);
  });
});

describe("BotRunner — retries (US-023 AC1/AC2)", () => {
  // An engine whose attempts play the given scripts in turn.
  function scriptedEngine(scripts) {
    const engine = {
      id: "tool-loop",
      calls: 0,
      run() {
        const events = scripts[Math.min(engine.calls, scripts.length - 1)];
        engine.calls++;
        return (async function* () {
          for (const e of events) yield e;
        })();
      },
    };
    return engine;
  }
  const overloaded = {
    type: "error",
    message: 'API Error: 529 {"type":"overloaded_error"}',
    usage: { inputTokens: 5 },
  };
  const ok = [
    { type: "text", text: "All good" },
    { type: "done", usage: { inputTokens: 10, outputTokens: 2 } },
  ];
  const fastDeps = (waits) => ({
    sleep: async (ms) => waits.push(ms),
    retry: { random: () => 0.5 },
  });

  it("retries temporary trouble and completes; failed attempts' text is dropped", async () => {
    const waits = [];
    const engine = scriptedEngine([
      [{ type: "text", text: "Half" }, overloaded],
      ok,
    ]);
    const { runner, runs } = makeRunner(engine, { deps: fastDeps(waits) });
    const { events, record } = await collectEmit((emit) =>
      runner.run("bot_1", { emit }),
    );
    assert.equal(engine.calls, 2);
    assert.equal(record.status, "completed");
    assert.equal(record.output, "All good");
    assert.equal(record.attempts, 2);
    assert.equal(record.error, null);
    // Both attempts' tokens count.
    assert.deepEqual(record.usage, { inputTokens: 15, outputTokens: 2 });
    assert.deepEqual(waits, [2000]);
    const retrying = events.find((e) => e.type === "retrying");
    assert.deepEqual(
      { ...retrying, message: undefined },
      {
        type: "retrying",
        reason: "Overloaded",
        attempt: 2,
        of: 3,
        delayMs: 2000,
        message: undefined,
      },
    );
    // The held-back error never reached the chat.
    assert.equal(
      events.some((e) => e.type === "error"),
      false,
    );
    assert.equal(runs.length, 1);
  });

  it("gives up after three attempts and says so", async () => {
    const waits = [];
    const engine = scriptedEngine([[overloaded]]);
    const { runner } = makeRunner(engine, { deps: fastDeps(waits) });
    const { events, record } = await collectEmit((emit) =>
      runner.run("bot_1", { emit }),
    );
    assert.equal(engine.calls, 3);
    assert.equal(record.status, "failed");
    assert.equal(record.attempts, 3);
    assert.match(record.error, /gave up after 3 attempts/);
    assert.deepEqual(waits, [2000, 8000]);
    const errors = events.filter((e) => e.type === "error");
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /gave up after 3 attempts/);
  });

  it("never retries an attempt that already used a tool", async () => {
    const waits = [];
    const engine = scriptedEngine([
      [
        { type: "tool_call", id: "t1", name: "send_email", input: {} },
        { type: "tool_result", id: "t1", isError: false },
        overloaded,
      ],
      ok,
    ]);
    const { runner } = makeRunner(engine, { deps: fastDeps(waits) });
    const record = await runner.run("bot_1", {});
    assert.equal(engine.calls, 1);
    assert.equal(record.status, "failed");
    assert.match(record.error, /not retried: it had already used tools/);
    assert.equal(record.attempts, undefined);
    assert.deepEqual(waits, []);
  });

  it("fails at once on a problem another try can't fix", async () => {
    const waits = [];
    const engine = scriptedEngine([
      [{ type: "error", message: "401 invalid x-api-key" }],
      ok,
    ]);
    const { runner } = makeRunner(engine, { deps: fastDeps(waits) });
    const record = await runner.run("bot_1", {});
    assert.equal(engine.calls, 1);
    assert.equal(record.status, "failed");
    assert.equal(record.error, "401 invalid x-api-key");
    assert.deepEqual(waits, []);
  });

  it("honors the provider's retry-after", async () => {
    const waits = [];
    const engine = scriptedEngine([
      [
        {
          type: "error",
          message: "Rate limited",
          status: 429,
          retryAfterMs: 12000,
        },
      ],
      ok,
    ]);
    const { runner } = makeRunner(engine, { deps: fastDeps(waits) });
    const record = await runner.run("bot_1", {});
    assert.equal(record.status, "completed");
    assert.deepEqual(waits, [12000]);
  });

  it("a model that's gone: runs once more on its replacement and records it", async () => {
    const gone = {
      type: "error",
      message:
        'API Error: 404 {"type":"not_found_error","message":"model: claude-opus-4-8"}',
    };
    const engine = scriptedEngine([[gone], ok]);
    const seen = [];
    engine.run = ((run) => (ctx) => {
      seen.push(ctx.model);
      return run(ctx);
    })(engine.run);
    const asked = [];
    const { runner } = makeRunner(engine, {
      deps: {
        ...fastDeps([]),
        replacementModel: async (g) => {
          asked.push(g);
          return "claude-opus-5-5";
        },
      },
    });
    const { events, record } = await collectEmit((emit) =>
      runner.run("bot_1", { emit }),
    );
    assert.deepEqual(seen, ["claude-opus-4-8", "claude-opus-5-5"]);
    assert.deepEqual(asked, [
      { botId: "bot_1", providerId: "anthropic", model: "claude-opus-4-8" },
    ]);
    assert.equal(record.status, "completed");
    assert.equal(record.model, "claude-opus-5-5");
    const retrying = events.find((e) => e.type === "retrying");
    assert.equal(retrying.reason, "Model unavailable");
  });

  it("a replacement without an effort setting runs without one, named in words", async () => {
    const gone = { type: "error", message: "model_not_found: claude-x" };
    const engine = scriptedEngine([[gone], ok]);
    const efforts = [];
    engine.run = ((run) => (ctx) => {
      efforts.push(ctx.effort);
      return run(ctx);
    })(engine.run);
    const { runner } = makeRunner(engine, {
      deps: {
        ...fastDeps([]),
        resolveRunProfile: async () => ({
          providerId: "anthropic",
          engineId: "tool-loop",
          model: "claude-x",
          effort: "high",
          credentials: {},
        }),
        replacementModel: async () => ({
          model: "claude-haiku-4-5",
          known: true,
          takesEffort: false,
        }),
        modelName: (_p, id) => (id === "claude-haiku-4-5" ? "Haiku 4.5" : "X"),
      },
    });
    const { events } = await collectEmit((emit) =>
      runner.run("bot_1", { emit }),
    );
    assert.deepEqual(efforts, ["high", null]);
    assert.equal(
      events.find((e) => e.type === "retrying").message,
      "X isn't available any more. Running on Haiku 4.5 instead.",
    );
  });

  it("a model that's gone with nothing to run instead fails at once", async () => {
    const gone = {
      type: "error",
      message: "model_not_found: claude-x",
    };
    const engine = scriptedEngine([[gone], ok]);
    const { runner } = makeRunner(engine, {
      deps: { ...fastDeps([]), replacementModel: async () => null },
    });
    const { record } = await collectEmit((emit) =>
      runner.run("bot_1", { emit }),
    );
    assert.equal(engine.calls, 1);
    assert.equal(record.status, "failed");
  });

  it("stops retrying when the bot is paused or over budget meanwhile", async () => {
    const engine = scriptedEngine([[overloaded], ok]);
    let blocked = null;
    const { runner } = makeRunner(engine, {
      deps: {
        ...fastDeps([]),
        startBlocker: () => blocked,
      },
    });
    // Allowed to start, then over budget by the time it would retry.
    const pending = runner.run("bot_1", {});
    blocked = "this bot is over its budget";
    const record = await pending;
    assert.equal(engine.calls, 1);
    assert.equal(record.status, "failed");
    assert.match(record.error, /not retried: this bot is over its budget/);
  });

  it("Stop during the wait ends the run as stopped", async () => {
    const engine = scriptedEngine([[overloaded], ok]);
    let runner;
    ({ runner } = makeRunner(engine, {
      deps: {
        retry: { random: () => 0.5 },
        sleep: async () => {
          runner.abort("bot_1");
        },
      },
    }));
    const record = await runner.run("bot_1", {});
    assert.equal(engine.calls, 1);
    assert.equal(record.status, "stopped");
    assert.equal(record.error, null);
  });
});

// Claude connectors (the user's Claude account): only a run on the Claude
// login has them — anything else stops before it starts, saying why.
describe("BotRunner.run — Claude connectors", () => {
  const calendar = {
    provider: "Google Calendar",
    server: "claude.ai Google Calendar",
    allowed: null,
  };
  const connectorTools = async () => ({
    tools: [],
    resolveServer: (n) =>
      n === "mcp__claude_ai_Google_Calendar__list_events"
        ? "Google Calendar"
        : null,
    connectors: [calendar],
    connectorServers: ["claude.ai Google Calendar", "claude.ai Slack"],
    readOnlyTools: ["mcp__claude_ai_Google_Calendar__list_events"],
  });

  it("refuses a connector run on an API key, with the reason", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine, {
      deps: { resolveTools: connectorTools },
    });
    const record = await runner.run("bot_1", { prompt: "today?" });
    assert.equal(record.status, "failed");
    assert.match(
      record.error,
      /Google Calendar is a Claude connector, so it only works when this bot runs on your Claude subscription/,
    );
    assert.equal(engine.lastCtx, null);
  });

  it("on the Claude login: the engine gets them, and calls show by name", async () => {
    const engine = mockEngine([
      {
        type: "tool_call",
        id: "t1",
        name: "mcp__claude_ai_Google_Calendar__list_events",
        input: {},
      },
      { type: "tool_result", id: "t1", output: "[]", isError: false },
      { type: "done", stopReason: "end_turn" },
    ]);
    engine.id = "claude-agent";
    const { runner } = makeRunner(engine, {
      deps: {
        engines: { getEngine: () => engine },
        resolveRunProfile: async () => ({
          providerId: "claude-code",
          engineId: "claude-agent",
          model: "claude-haiku-5-5",
          credentials: {},
        }),
        resolveTools: connectorTools,
      },
    });
    const record = await runner.run("bot_1", { prompt: "today?" });
    assert.equal(record.status, "completed");
    assert.deepEqual(engine.lastCtx.connectors, [calendar]);
    assert.deepEqual(engine.lastCtx.connectorServers, [
      "claude.ai Google Calendar",
      "claude.ai Slack",
    ]);
    assert.deepEqual(record.toolCalls, [
      { tool: "list_events", provider: "Google Calendar", ok: true },
    ]);
  });
});

describe("BotRunner — what went wrong is kept on the run (issues PRD)", () => {
  it("keeps warnings sent while its tools resolve, and still shows them", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const seen = [];
    const { runner } = makeRunner(engine, {
      deps: {
        resolveTools: async (bot, opts) => {
          opts.emit({
            type: "warning",
            message:
              "Notes MCP couldn't start, so its tools aren't available this run: ENOENT",
          });
          return { tools: [], resolveServer: () => null };
        },
      },
    });
    const record = await runner.run("bot_1", {
      prompt: "go",
      emit: (e) => seen.push(e),
    });
    // Kept as JSON so the store seals it (a server error can echo anything).
    assert.deepEqual(JSON.parse(record.warnings), [
      {
        message:
          "Notes MCP couldn't start, so its tools aren't available this run: ENOENT",
      },
    ]);
    assert.ok(seen.some((e) => e.type === "warning"));
  });

  it("a failed call keeps what it was asked (secrets hidden) and why — apart from the plain summary", async () => {
    const engine = mockEngine([
      {
        type: "tool_call",
        id: "t1",
        name: "get_thread",
        input: { id: "abc", apiKey: "SECRET" },
      },
      {
        type: "tool_result",
        id: "t1",
        output: "429 rate limited",
        isError: true,
      },
      {
        type: "tool_call",
        id: "t2",
        name: "search_threads",
        input: { q: "fine" },
      },
      { type: "tool_result", id: "t2", output: "ok", isError: false },
      { type: "done", stopReason: "end_turn" },
    ]);
    const { runner } = makeRunner(engine, {
      deps: {
        resolveTools: async () => ({ tools: [], resolveServer: () => "Gmail" }),
      },
    });
    const record = await runner.run("bot_1", { prompt: "go" });
    assert.deepEqual(record.toolCalls, [
      { tool: "get_thread", provider: "Gmail", ok: false },
      { tool: "search_threads", provider: "Gmail", ok: true },
    ]);
    const errors = JSON.parse(record.toolErrors);
    assert.equal(errors.length, 1);
    assert.equal(errors[0].call, 0);
    assert.equal(errors[0].error, "429 rate limited");
    assert.match(errors[0].args, /"apiKey":"\(hidden\)"/);
    assert.doesNotMatch(record.toolErrors, /SECRET/);
  });

  it("a clean run has neither", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine);
    const record = await runner.run("bot_1", { prompt: "go" });
    assert.equal(record.warnings, undefined);
    assert.equal(record.toolErrors, undefined);
  });
});

describe("BotRunner — a built-in tool the user always allowed", () => {
  it("runs without asking (and is logged as granted); anything else still asks", async () => {
    const created = [];
    const audited = [];
    const approvals = {
      create: (req) => {
        created.push(req.toolName);
        return { id: "a1", promise: Promise.resolve({ allow: true }) };
      },
    };
    const answers = [];
    const engine = {
      id: "tool-loop",
      run(ctx) {
        return (async function* () {
          answers.push(
            await ctx.createApproval({
              toolName: "WebFetch",
              input: { url: "https://news.example.com/today" },
            }).promise,
          );
          answers.push(
            await ctx.createApproval({
              toolName: "WebFetch",
              input: { url: "https://other.example/" },
            }).promise,
          );
          yield { type: "done" };
        })();
      },
    };
    const seen = [];
    const { runner, runs } = makeRunner(engine, {
      deps: {
        approvals,
        audit: (e) => audited.push(e),
        builtinAllowed: (req) => {
          seen.push(req);
          return req.input.url.startsWith("https://news.example.com/");
        },
      },
    });
    await runner.run("bot_1", {});
    assert.deepEqual(answers, [{ allow: true }, { allow: true }]);
    assert.deepEqual(created, ["WebFetch"]);
    assert.equal(seen[0].botId, "bot_1");
    assert.ok(
      audited.some(
        (e) =>
          e.outcome === "granted" &&
          e.toolName === "WebFetch" &&
          e.botId === "bot_1",
      ),
    );
    // Only the ask that was answered is in the run's approvals.
    assert.equal(runs[0].run.approvals.length, 1);
  });

  it("a provider tool's ask never takes the built-in path", async () => {
    const created = [];
    const approvals = {
      create: (req) => {
        created.push(req.toolName);
        return { id: "a1", promise: Promise.resolve({ allow: false }) };
      },
    };
    const engine = {
      id: "tool-loop",
      run(ctx) {
        return (async function* () {
          await ctx.createApproval({
            serverName: "Web",
            toolName: "WebFetch",
            input: {},
          }).promise;
          yield { type: "done" };
        })();
      },
    };
    const { runner } = makeRunner(engine, {
      deps: { approvals, builtinAllowed: () => true },
    });
    await runner.run("bot_1", {});
    assert.deepEqual(created, ["WebFetch"]);
  });
});

describe("BotRunner — GitHub sign-in (DASH-55)", () => {
  it("passes its GitHub provider's token to the engine, and warns once when GitHub refuses it", async () => {
    const refused =
      "remote: Invalid username or token.\nfatal: Authentication failed for 'https://github.com/o/r.git/'";
    const engine = mockEngine([
      {
        type: "tool_call",
        id: "c1",
        name: "Bash",
        input: { command: "git push" },
      },
      { type: "tool_result", id: "c1", output: refused, isError: true },
      {
        type: "tool_call",
        id: "c2",
        name: "Bash",
        input: { command: "git push" },
      },
      { type: "tool_result", id: "c2", output: refused, isError: true },
      { type: "done", stopReason: "end_turn" },
    ]);
    const seen = [];
    const { runner } = makeRunner(engine, {
      deps: {
        resolveTools: async () => ({
          tools: [],
          resolveServer: () => null,
          gitToken: "github_pat_RUNNER123456",
        }),
      },
    });
    await runner.run("bot_1", { prompt: "go", emit: (e) => seen.push(e) });
    assert.equal(engine.lastCtx.gitToken, "github_pat_RUNNER123456");
    const warned = seen.filter(
      (e) => e.type === "warning" && e.provider === "GitHub",
    );
    assert.equal(warned.length, 1);
    assert.match(
      warned[0].message,
      /check the token in this bot's GitHub connection/,
    );
  });

  it("no GitHub provider: no token on the run", async () => {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine);
    await runner.run("bot_1", { prompt: "go" });
    assert.equal(engine.lastCtx.gitToken, undefined);
  });
});

// DASH-115: a bot's setup is the answer. What Dash refused is kept on the
// run with the exact reason and fix; the bot is told Dash's reason and a way
// on and carries on (never interrupted); a handoff that asks about it fails
// the run. A self-test's own block is listed with what it skipped.
describe("BotRunner.run — refusals (DASH-115)", () => {
  const { refusalsOf } = require("./refusals");
  // An engine that tries a command, is refused, then answers.
  function refusingEngine(info, answer = "done") {
    const engine = {
      id: "tool-loop",
      told: null,
      run(ctx) {
        return (async function* () {
          const r = ctx.onRefused(info);
          engine.told = r && r.message;
          yield { type: "text", text: answer };
          yield { type: "done", stopReason: "end_turn" };
        })();
      },
    };
    return engine;
  }

  // DASH-140: a chained command ran nothing; the bot splits it and goes on.
  it("a chained command doesn't end the run: the bot is told to split it", async () => {
    const engine = refusingEngine(
      { reason: "chained", command: "cd x && npm test", strict: true },
      "split it",
    );
    const { runner } = makeRunner(engine);
    const record = await runner.run("bot_1", {
      prompt: "go",
      failOnRefusal: true,
    });
    assert.equal(record.status, "completed");
    assert.match(engine.told, /one command per call/);
    assert.match(engine.told, /Nothing ran/);
  });

  it("past three chained commands, the bot is told to carry on without it, and isn't stopped", async () => {
    const engine = {
      id: "tool-loop",
      told: [],
      run(ctx) {
        return (async function* () {
          for (let i = 0; i < 4; i++) {
            const r = ctx.onRefused({
              reason: "chained",
              command: "cd x && npm test",
              strict: true,
            });
            engine.told.push(r && r.message);
          }
          yield { type: "text", text: "done" };
          yield { type: "done", stopReason: "end_turn" };
        })();
      },
    };
    const { runner } = makeRunner(engine);
    const record = await runner.run("bot_1", {
      prompt: "go",
      failOnRefusal: true,
    });
    assert.equal(record.status, "completed");
    assert.match(engine.told[2], /Nothing ran/);
    assert.match(engine.told[3], /^Refused by Dash: /);
    assert.match(engine.told[3], /Carry on without it/);
  });

  it("a blocked command: the bot is told Dash's reason and finishes; what, why and the fix are kept", async () => {
    const engine = refusingEngine({
      reason: "blocked-list",
      command: "git push -u origin feat/DASH-1",
      rule: "git push",
    });
    const { runner, runs } = makeRunner(engine, {
      bot: { name: "PR Bot", commands: { blocked: ["git push"] } },
    });
    const events = [];
    const record = await runner.run("bot_1", {
      prompt: "go",
      failOnRefusal: true,
      emit: (e) => events.push(e),
    });
    assert.equal(record.status, "completed");
    assert.equal(record.error, null);
    assert.equal(record.output, "done");
    assert.equal(
      engine.told,
      "Refused by Dash: you can't run `git push -u origin feat/DASH-1`: it's on the bot's blocked commands (\"git push\"). Carry on without it, or say in your answer what you couldn't do.",
    );
    assert.doesNotMatch(engine.told, /wait for the user|STOP/);
    assert.equal(refusalsOf(record).length, 1);
    // The user's line keeps the fix.
    assert.equal(
      refusalsOf(record)[0].message,
      "PR Bot can't run `git push -u origin feat/DASH-1`: it's on the bot's blocked commands (\"git push\"). Take \"git push\" off the bot's Commands, or give it a connection's tool that does this.",
    );
    assert.equal(refusalsOf(record)[0].kind, "command");
    assert.equal(refusalsOf(record)[0].section, "commands");
    assert.equal(
      refusalsOf(runs[0].run)[0].what,
      "git push -u origin feat/DASH-1",
    );
    assert.ok(events.some((e) => e.type === "refused"));
    assert.ok(!events.some((e) => e.type === "error"));
  });

  it("an ask about the refusal is never put to the user: the run fails with the reason", async () => {
    const engine = {
      id: "tool-loop",
      run(ctx) {
        return (async function* () {
          // Its answer arrives before Dash stops it.
          yield {
            type: "text",
            text: '```json\n{ "status": "ask", "question": "Can you allow git push for this bot?" }\n```',
          };
          ctx.onRefused({
            reason: "blocked-list",
            command: "git push origin feat/x",
            rule: "git push",
          });
          yield { type: "done", stopReason: "end_turn" };
        })();
      },
    };
    const { runner } = makeRunner(engine, {
      bot: { name: "PR Bot", commands: { blocked: ["git push"] } },
    });
    const record = await runner.run("bot_1", {
      prompt: "go",
      failOnRefusal: true,
    });
    assert.equal(record.status, "failed");
    assert.match(record.error, /^PR Bot can't run `git push origin feat\/x`/);
  });

  it("a provider tool it isn't set up with is refused the same way", async () => {
    const engine = {
      id: "tool-loop",
      got: null,
      run(ctx) {
        return (async function* () {
          engine.got = await ctx.executeTool("merge_pull_request", {
            number: 4,
          });
          yield { type: "text", text: "left it unmerged" };
          yield { type: "done", stopReason: "end_turn" };
        })();
      },
    };
    const { runner } = makeRunner(engine, {
      bot: { name: "PR Bot" },
      deps: {
        callTool: async (server, tool) => ({
          text: `Tool "${tool}" is not allowed for this bot on "${server}".`,
          isError: true,
          refused: { reason: "not-its-tool", tool, server },
        }),
      },
    });
    const record = await runner.run("bot_1", {
      prompt: "go",
      failOnRefusal: true,
    });
    assert.equal(record.status, "completed");
    assert.equal(record.output, "left it unmerged");
    assert.equal(engine.got.isError, true);
    assert.equal(
      engine.got.text,
      "Refused by Dash: you can't use `merge_pull_request {\"number\":4}`: it isn't one of the bot's tools on github. Carry on without it, or say in your answer what you couldn't do.",
    );
    assert.equal(
      refusalsOf(record)[0].message,
      "PR Bot can't use `merge_pull_request {\"number\":4}`: it isn't one of the bot's tools on github. Add the tool to the bot's github tools, on its Connections.",
    );
    assert.equal(refusalsOf(record)[0].section, "providers");
  });

  it("a tool no provider has (missing, or not signed in) is refused", async () => {
    const engine = {
      id: "tool-loop",
      run(ctx) {
        return (async function* () {
          await ctx.executeTool("create_issue", {});
          yield { type: "done", stopReason: "end_turn" };
        })();
      },
    };
    const { runner } = makeRunner(engine, {
      bot: { name: "Reporter" },
      deps: {
        resolveTools: async () => ({ tools: [], resolveServer: () => null }),
      },
    });
    const record = await runner.run("bot_1", {
      prompt: "go",
      failOnRefusal: true,
    });
    assert.equal(record.status, "completed");
    const [r] = refusalsOf(record);
    assert.match(r.message, /no connection on this computer has that tool/);
    assert.match(r.message, /Settings › Connections/);
  });

  it("in a self-test, its own block isn't a failure: listed as skipped, and the bot carries on", async () => {
    const engine = refusingEngine({
      reason: "blocked-list",
      command: "git push -u origin feat/x",
      rule: "git push",
    });
    const { runner } = makeRunner(engine, { bot: { name: "PR Bot" } });
    const skipped = [];
    const record = await runner.run("bot_1", {
      prompt: "go",
      selfTest: true,
      failOnRefusal: true,
      onTestSkip: (n) => skipped.push(n),
    });
    assert.equal(record.status, "completed");
    assert.match(
      engine.told,
      /^Skipped in a test: `git push -u origin feat\/x`/,
    );
    assert.deepEqual(skipped, [
      { command: "git push -u origin feat/x", botName: "PR Bot" },
    ]);
    assert.equal(refusalsOf(record)[0].test, true);
  });

  it("in a self-test, a command on the bot's own blocked list is a real refusal, not a skip", async () => {
    const engine = refusingEngine({
      reason: "blocked-list",
      command: "git push origin x",
      rule: "git push",
    });
    const { runner } = makeRunner(engine, {
      bot: { name: "PR Bot", commands: { blocked: ["git push"] } },
    });
    const record = await runner.run("bot_1", {
      prompt: "go",
      selfTest: true,
      failOnRefusal: true,
    });
    assert.equal(record.status, "completed");
    assert.match(engine.told, /^Refused by Dash: /);
    assert.notEqual(refusalsOf(record)[0].test, true);
  });
});

// DASH-116: a strict bot's run knows exactly what it may do.
describe("BotRunner.run — strict (DASH-116)", () => {
  const tools = [
    { name: "create_pull_request" },
    { name: "getJiraIssue" },
    { name: "memory_get" },
  ];
  const serverOf = {
    create_pull_request: "GitHub",
    getJiraIssue: "Atlassian",
    memory_get: "bot-memory",
  };
  function strictRunner(bot, team = null) {
    const engine = mockEngine([{ type: "done", stopReason: "end_turn" }]);
    const { runner } = makeRunner(engine, {
      bot: {
        name: "PR Bot",
        commands: { allowed: ["git status", "npm test"] },
        projects: ["/Users/me/DashFactory"],
        ...bot,
      },
      deps: {
        resolveTools: async () => ({
          tools,
          resolveServer: (t) => serverOf[t] || null,
        }),
        internalServers: ["bot-memory"],
      },
    });
    runner._store.getTeamSettings = () => team;
    return { runner, engine };
  }

  it("a strict bot runs strict, told exactly its tools, commands and folders", async () => {
    const { runner, engine } = strictRunner({ strict: true });
    await runner.run("bot_1", { prompt: "go" });
    const ctx = engine.lastCtx;
    assert.equal(ctx.strict, true);
    assert.ok(
      ctx.systemPrompt.includes(
        [
          "Provider tools:",
          "- Atlassian: getJiraIssue",
          "- GitHub: create_pull_request",
          "Shell commands (each covers the command and anything after it):",
          "- git status",
          "- npm test",
          "Also inside your folders: cd, pwd, ls, test, [, head, tail, wc, echo, true, and 2>/dev/null or 2>&1.",
          "Run one command per call: no &&, ;, || or |. The shell keeps its folder between calls.",
          "Folders (its file tools and commands work only inside these):",
          "- /Users/me/DashFactory",
          "Anything else is refused.",
        ].join("\n"),
      ),
      ctx.systemPrompt,
    );
    // Dash's own memory tools aren't its provider tools.
    assert.ok(!ctx.systemPrompt.includes("memory_get"));
  });

  it("on a team with strictBots, a bot is strict unless it says not", async () => {
    const on = strictRunner({}, { strictBots: true });
    await on.runner.run("bot_1", { prompt: "go" });
    assert.equal(on.engine.lastCtx.strict, true);
    const off = strictRunner({ strict: false }, { strictBots: true });
    await off.runner.run("bot_1", { prompt: "go" });
    assert.equal(off.engine.lastCtx.strict, undefined);
  });

  it("a bot that isn't strict runs as before: no block", async () => {
    const { runner, engine } = strictRunner({});
    await runner.run("bot_1", { prompt: "go" });
    assert.equal(engine.lastCtx.strict, undefined);
    assert.ok(!engine.lastCtx.systemPrompt.includes("WHAT YOU CAN DO"));
  });
});

describe("BotRunner.run — a refusal outside a handoff job (DASH-115)", () => {
  const { refusalsOf } = require("./refusals");
  it("a bot that isn't in a handoff job is told Dash's reason too: its run goes on, the refusal kept", async () => {
    const engine = {
      id: "tool-loop",
      told: undefined,
      run(ctx) {
        return (async function* () {
          const r = ctx.onRefused({
            reason: "outside-folders",
            command: "cat ~/.ssh/config",
            detail: "~/.ssh/config",
            folders: "~/Notes",
          });
          engine.told = r;
          yield {
            type: "text",
            text: "I couldn't read it, so here's the rest.",
          };
          yield { type: "done", stopReason: "end_turn" };
        })();
      },
    };
    const { runner, runs } = makeRunner(engine, { bot: { name: "Life HQ" } });
    const record = await runner.run("bot_1", { prompt: "go" });
    assert.equal(record.status, "completed");
    assert.equal(record.error, null);
    assert.match(
      engine.told.message,
      /^Refused by Dash: you can't run `cat ~\/.ssh\/config`: ~\/.ssh\/config is outside the bot's folders \(~\/Notes\)\. Carry on without it/,
    );
    assert.equal(refusalsOf(record)[0].section, "folders");
    // Kept as JSON, so the store seals it at rest.
    assert.equal(typeof runs[0].run.refusals, "string");
  });
});

describe("BotRunner.run — a strict bot's refusal (DASH-116)", () => {
  it("tells it Dash's reason and lets it finish; asking about it fails the run, in a job or not", async () => {
    const engine = {
      id: "tool-loop",
      told: null,
      run(ctx) {
        return (async function* () {
          engine.told = ctx.onRefused({
            reason: "not-allowed",
            command: "git push origin x",
            strict: true,
          });
          yield {
            type: "text",
            text: '```json\n{ "status": "ask", "question": "May I run git push origin x?" }\n```',
          };
          yield { type: "done", stopReason: "end_turn" };
        })();
      },
    };
    const { runner } = makeRunner(engine, {
      bot: { name: "PR Bot", strict: true },
    });
    const record = await runner.run("bot_1", { prompt: "go" });
    assert.match(engine.told.message, /^Refused by Dash: /);
    assert.equal(record.status, "failed");
    assert.equal(
      record.error,
      "PR Bot can't run `git push origin x`: it isn't in the bot's allowed commands. Add it on the bot's Commands, or give it a connection's tool that does this.",
    );
  });
});

// DASH-177: a self-test's planned skip is marked skipped, not failed.
describe("BotRunner.run — a self-test's skipped tool (DASH-177)", () => {
  const skipText =
    "Skipped in a test: transitionJiraIssue on Atlassian wasn't called (it could change something). Carry on.";
  const events = [
    {
      type: "tool_call",
      id: "t1",
      name: "transitionJiraIssue",
      input: { issueIdOrKey: "DASH-141" },
    },
    { type: "tool_result", id: "t1", output: skipText, isError: true },
    { type: "done", stopReason: "end_turn" },
  ];

  it("marks the result skipped: 'self-test', not an error", async () => {
    const { runner } = makeRunner(mockEngine(events));
    const seen = [];
    const record = await runner.run("bot_1", {
      prompt: "go",
      selfTest: true,
      emit: (e) => seen.push(e),
    });
    const result = seen.find((e) => e.type === "tool_result");
    assert.equal(result.skipped, "self-test");
    assert.equal(result.isError, false);
    assert.equal(record.toolCalls[0].skipped, "self-test");
    assert.equal(record.toolCalls[0].ok, true);
  });

  it("outside a self-test, the same text stays what the engine said", async () => {
    const { runner } = makeRunner(mockEngine(events));
    const seen = [];
    await runner.run("bot_1", { prompt: "go", emit: (e) => seen.push(e) });
    const result = seen.find((e) => e.type === "tool_result");
    assert.equal(result.skipped, undefined);
    assert.equal(result.isError, true);
  });
});

// DASH-115 (DASH-141's Triage): an unattended strict bot whose tool or
// command Dash refuses gets Dash's reason — never Claude Code's "STOP …
// wait for the user" — the run isn't interrupted, and it finishes.
describe("BotRunner.run — a refusal on the Claude engine never stops the bot (DASH-115)", () => {
  const claudeAgentEngine = require("./engines/claudeAgentEngine");
  const { tempDir } = require("../testUtils/tempDir");
  const { refusalsOf } = require("./refusals");

  function agentRunner(tries) {
    const root = tempDir("refused-run-");
    const seen = { results: [], interrupted: 0 };
    claudeAgentEngine.__setCliResolverForTest(() => null);
    claudeAgentEngine.__setQueryForTest(({ options }) => ({
      async *[Symbol.asyncIterator]() {
        for (const [tool, input] of tries) {
          seen.results.push(await options.canUseTool(tool, input));
        }
        yield {
          type: "assistant",
          session_id: "s1",
          message: { content: [{ type: "text", text: "Triage done." }] },
        };
        yield { type: "result", subtype: "success", usage: {} };
      },
      interrupt() {
        seen.interrupted += 1;
        return Promise.resolve();
      },
      close() {},
    }));
    const engine = {
      ...claudeAgentEngine,
      id: "tool-loop",
      run: (ctx) => claudeAgentEngine.run(ctx),
    };
    const { runner } = makeRunner(engine, {
      bot: {
        name: "Triage",
        strict: true,
        approvalPolicy: "unattended",
        projects: [root],
        commands: { allowed: ["git status"] },
      },
    });
    return { runner, seen };
  }

  function cleanUp() {
    claudeAgentEngine.__setQueryForTest(null);
    claudeAgentEngine.__setCliResolverForTest(null);
  }

  it("a refused tool: Dash's reason, not interrupted, and it finishes", async () => {
    const { runner, seen } = agentRunner([
      ["mcp__claude_ai_Atlassian__listJiraIssueComments", { issue: "DASH-1" }],
    ]);
    try {
      const record = await runner.run("bot_1", {
        prompt: "go",
        failOnRefusal: true,
      });
      const [r] = seen.results;
      assert.equal(r.behavior, "deny");
      assert.equal(r.interrupt, false);
      assert.match(
        r.message,
        /^Refused by Dash: you can't use `mcp__claude_ai_Atlassian__listJiraIssueComments/,
      );
      assert.match(r.message, /Carry on without it/);
      assert.doesNotMatch(
        r.message,
        /doesn't want to proceed|STOP|wait for the user/,
      );
      assert.equal(seen.interrupted, 0);
      assert.equal(record.status, "completed");
      assert.equal(record.output, "Triage done.");
      assert.equal(refusalsOf(record)[0].kind, "tool");
    } finally {
      cleanUp();
    }
  });

  it("a refused command: the same", async () => {
    const { runner, seen } = agentRunner([
      ["Bash", { command: "git push origin x" }],
    ]);
    try {
      const record = await runner.run("bot_1", {
        prompt: "go",
        failOnRefusal: true,
      });
      const [r] = seen.results;
      assert.equal(r.behavior, "deny");
      assert.equal(r.interrupt, false);
      assert.equal(
        r.message,
        "Refused by Dash: you can't run `git push origin x`: it isn't in the bot's allowed commands. Carry on without it, or say in your answer what you couldn't do.",
      );
      assert.equal(seen.interrupted, 0);
      assert.equal(record.status, "completed");
      assert.equal(record.output, "Triage done.");
    } finally {
      cleanUp();
    }
  });

  it("a multi-line command says why: its new line, not 'not allowed'", async () => {
    const { runner, seen } = agentRunner([
      ["Bash", { command: "git status\ngit status" }],
    ]);
    try {
      const record = await runner.run("bot_1", { prompt: "go" });
      const [r] = seen.results;
      assert.match(r.message, /a new line/);
      assert.match(r.message, /Nothing ran/);
      assert.doesNotMatch(r.message, /allowed commands/);
      assert.match(refusalsOf(record)[0].why, /a new line/);
      assert.equal(record.status, "completed");
    } finally {
      cleanUp();
    }
  });
});
