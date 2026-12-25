import {
  retryNote,
  waitingText,
  buildConversation,
  botStatus,
  attentionCount,
  triggerLabel,
  errorNextSteps,
  jobRunNote,
  readableError,
  skipNotice,
  toPlainText,
  mcpViaLabel,
  askedText,
} from "./botConversation";

test("jobRunNote: what a message does to a bot that runs on its own", () => {
  expect(
    jobRunNote({ name: "Inbox Watch", schedules: [{ cron: "0 9 * * *" }] }),
  ).toBe(
    "Inbox Watch usually runs on a schedule. A message here runs it now, using your message as its instructions. It can use its tools while it runs.",
  );
  expect(
    jobRunNote({ name: "Relay", subscriptions: [{ event: "x" }] }),
  ).toMatch(/^Relay usually runs on events\./);
  expect(
    jobRunNote({
      name: "Both",
      schedules: [{ cron: "* * * * *" }],
      subscriptions: [{}],
    }),
  ).toMatch(/runs on a schedule and on events\./);
  // Runs only when asked; a lead (asked, not run); nothing.
  expect(jobRunNote({ name: "Plain", schedules: [{}] })).toBeNull();
  expect(
    jobRunNote({ name: "Lead", schedules: [{ cron: "* * * * *" }] }, true),
  ).toBeNull();
  expect(jobRunNote(null)).toBeNull();
});

test("toPlainText drops a lead's hand-off marker (2c-2)", () => {
  expect(
    toPlainText('Sure.\n<handoff>{"type":"bot","request":"x"}</handoff>'),
  ).toBe("Sure.");
});

test("toPlainText drops a lead's reply buttons and job offer", () => {
  expect(
    toPlainText(
      'Want me to build it?\n<replies>["Yes, build it", "Change something"]</replies>',
    ),
  ).toBe("Want me to build it?");
  expect(toPlainText('On it.\n<job>{"title":"x"}</job>')).toBe("On it.");
});

test("toPlainText drops Markdown markers, quote marks too", () => {
  expect(
    toPlainText('## Today\n> "Keep going."\n> — Someone\n**Done** `now`'),
  ).toBe('Today\n"Keep going."\n— Someone\nDone now');
});

const run = (over) => ({
  trigger: "manual",
  status: "completed",
  startedAt: "2026-10-02T09:00:00.000Z",
  endedAt: "2026-10-02T09:00:14.000Z",
  prompt: "",
  output: "",
  toolCalls: [],
  continued: false,
  ...over,
});

describe("buildConversation — runs become chat turns", () => {
  it("a manual run: your prompt, its tool calls, then the answer", () => {
    const turns = buildConversation([
      run({
        prompt: "Check my inbox",
        output: "2 need attention",
        toolCalls: [{ tool: "search_emails", provider: "Gmail New", ok: true }],
      }),
    ]);
    expect(turns.map((t) => t.kind)).toEqual(["user", "tools", "bot"]);
    expect(turns[0].text).toBe("Check my inbox");
    expect(turns[1].calls[0].tool).toBe("search_emails");
    expect(turns[2].text).toBe("2 need attention");
  });

  it("a reply continues the thread; a fresh run starts a new one", () => {
    const turns = buildConversation([
      run({ prompt: "First", output: "A" }),
      run({
        prompt: "Follow-up",
        output: "B",
        continued: true,
        trigger: "reply",
      }),
      run({ prompt: "Fresh", output: "C" }),
    ]);
    const dividers = turns.filter((t) => t.kind === "divider");
    expect(dividers).toHaveLength(1); // only before "Fresh"
    expect(turns.indexOf(dividers[0])).toBe(4);
  });

  it("scheduled and event runs show what started them, not the raw prompt", () => {
    const turns = buildConversation([
      run({ trigger: "schedule", prompt: "prepare digest", output: "Done" }),
      run({
        trigger: "event",
        prompt: "An event you subscribe to just fired. <event_payload>…",
        output: "Posted",
      }),
    ]);
    expect(turns[0]).toMatchObject({ kind: "system", text: "Scheduled run" });
    const event = turns.find((t) => t.kind === "system" && t !== turns[0]);
    expect(event.text).toBe("Triggered by an event");
    expect(JSON.stringify(turns)).not.toMatch(/event_payload/);
  });

  it("a failed run shows its error; an unreadable answer says so", () => {
    const turns = buildConversation([
      run({ prompt: "Sync", status: "failed", error: "Token expired" }),
      run({ prompt: "Again", output: null, outputUnavailable: true }),
    ]);
    expect(turns.find((t) => t.kind === "error").text).toBe("Token expired");
    expect(turns.find((t) => t.kind === "bot" && t.unavailable)).toBeTruthy();
  });

  it("appends the run in progress (streamed text + tools)", () => {
    const turns = buildConversation([run({ prompt: "Hi", output: "Hello" })], {
      live: {
        prompt: "What now?",
        text: "Working",
        toolCalls: [{ tool: "read_email", provider: "Gmail New", ok: null }],
        continued: true,
      },
    });
    const last = turns.slice(-3);
    expect(last.map((t) => t.kind)).toEqual(["user", "tools", "bot"]);
    expect(last[2]).toMatchObject({ text: "Working", pending: true });
  });

  it("handles no runs", () => {
    expect(buildConversation([])).toEqual([]);
    expect(buildConversation(null)).toEqual([]);
  });
});

describe("botStatus", () => {
  const base = {
    botId: "b1",
    running: [],
    paused: { global: false, bots: [] },
    approvals: [],
    lastRun: null,
  };

  it("Idle by default", () => {
    expect(botStatus(base)).toBe("Idle");
  });

  it("Needs approval beats everything", () => {
    expect(
      botStatus({
        ...base,
        running: ["b1"],
        approvals: [{ id: "a", request: { botId: "b1" } }],
      }),
    ).toBe("Needs approval");
  });

  it("Running, Paused, then Failed (last run)", () => {
    expect(botStatus({ ...base, running: ["b1"] })).toBe("Running");
    expect(
      botStatus({ ...base, paused: { global: false, bots: ["b1"] } }),
    ).toBe("Paused");
    expect(botStatus({ ...base, paused: { global: true, bots: [] } })).toBe(
      "Paused",
    );
    expect(botStatus({ ...base, lastRun: { status: "failed" } })).toBe(
      "Failed",
    );
    expect(botStatus({ ...base, lastRun: { status: "completed" } })).toBe(
      "Idle",
    );
  });
});

describe("attentionCount — the Bots switch badge", () => {
  it("counts pending approvals for the team plus bots whose last run failed", () => {
    expect(
      attentionCount({
        botIds: ["b1", "b2", "b3"],
        approvals: [
          { id: "a1", request: { botId: "b1" } },
          { id: "a2", request: { botId: "b1" } },
          { id: "a3", request: { botId: "other-team" } },
        ],
        lastRunByBot: { b2: { status: "failed" }, b3: { status: "completed" } },
      }),
    ).toBe(3);
  });

  it("zero when nothing needs you", () => {
    expect(
      attentionCount({ botIds: [], approvals: [], lastRunByBot: {} }),
    ).toBe(0);
  });
});

describe("triggerLabel (TEAM-011 gaps)", () => {
  const names = { b0: "Lead Scout", b1: "Inbox Watch" };
  const nameOf = (id) => names[id] || id;

  it("names the event a run was triggered by", () => {
    expect(
      triggerLabel(
        {
          trigger: "event",
          source: {
            eventType: "Gmail[w1].newEmail",
            label: "Gmail › new email",
            chain: [],
          },
        },
        nameOf,
      ),
    ).toBe("Triggered by Gmail › new email");
  });

  it("falls back to the event type, then to the old text", () => {
    expect(
      triggerLabel({
        trigger: "event",
        source: { eventType: "X[1].ping", label: null },
      }),
    ).toBe("Triggered by X[1].ping");
    expect(triggerLabel({ trigger: "event" })).toBe("Triggered by an event");
  });

  it("shows the bot chain with names", () => {
    expect(
      triggerLabel(
        {
          trigger: "event",
          source: {
            eventType: "bot:local/inbox-watch[b1].completed",
            label: "Inbox Watch › completed",
            originBotId: "b1",
            chain: ["b0", "b1"],
          },
        },
        nameOf,
      ),
    ).toBe("Started after Inbox Watch completed · Lead Scout → Inbox Watch");
  });

  it("schedules and typed runs are unchanged", () => {
    expect(triggerLabel({ trigger: "schedule" })).toBe("Scheduled run");
    expect(triggerLabel({ trigger: "manual" })).toBe(null);
  });

  it("buildConversation uses it, and error turns carry the prompt to run again", () => {
    const turns = buildConversation(
      [
        {
          trigger: "event",
          source: { eventType: "e", label: "Gmail › new email", chain: [] },
          status: "failed",
          error: "boom",
          prompt: "EVENT PROMPT",
        },
      ],
      { nameOf },
    );
    expect(turns[0]).toMatchObject({
      kind: "system",
      text: "Triggered by Gmail › new email",
    });
    expect(turns[1]).toMatchObject({
      kind: "error",
      text: "boom",
      prompt: "EVENT PROMPT",
    });
  });
});

describe("errorNextSteps (TEAM-011 gaps)", () => {
  const actions = (text, opts) =>
    errorNextSteps(text, opts).map((s) => s.action);

  it("always offers Run again (Ask again for a lead)", () => {
    expect(errorNextSteps("Something odd happened")).toEqual([
      { action: "run-again", label: "Run again" },
    ]);
    expect(errorNextSteps("x", { isLead: true })[0].label).toBe("Ask again");
  });

  it("points AI model problems at the bot's AI model", () => {
    for (const text of [
      "Your credit balance is too low to access the Anthropic API.",
      "401 invalid x-api-key",
      "Invalid API key provided",
      "You exceeded your current quota, please check your plan and billing details.",
      "No AI model chosen for this bot. Choose one in its Settings tab.",
    ]) {
      expect(actions(text)).toEqual(["run-again", "change-model"]);
    }
    expect(errorNextSteps("401 invalid x-api-key")[1]).toEqual({
      action: "change-model",
      label: "Change AI model",
    });
  });

  it("points provider problems at the Providers page", () => {
    for (const text of [
      "Slack couldn't start: Authentication required: …. Check its settings on the Connections page.",
      "Token expired",
      "403 Forbidden",
    ]) {
      expect(actions(text)).toEqual(["run-again", "open-settings"]);
    }
    expect(errorNextSteps("Token expired")[1]).toEqual({
      action: "open-settings",
      section: "providers",
      label: "Open Connections",
    });
  });

  it("nothing for an empty error", () => {
    expect(errorNextSteps("")).toEqual([]);
  });
});

describe("via the AI Assistant (TEAM-004)", () => {
  it("labels a lead question the Assistant asked, then shows the question", () => {
    const turns = buildConversation([
      {
        trigger: "ask",
        via: "assistant",
        status: "completed",
        prompt: "Anything urgent?",
        output: "No.",
      },
    ]);
    expect(turns[0]).toMatchObject({
      kind: "system",
      text: "Asked via the AI Assistant",
    });
    expect(turns[1]).toMatchObject({ kind: "user", text: "Anything urgent?" });
    expect(turns[2]).toMatchObject({ kind: "bot", text: "No." });
  });

  it("labels a lead question another app asked through Dash's MCP server (5e-2c)", () => {
    const turns = buildConversation([
      {
        trigger: "ask",
        via: "mcp",
        status: "completed",
        prompt: "Anything urgent?",
        output: "No.",
      },
    ]);
    expect(turns[0]).toMatchObject({
      kind: "system",
      text: "Asked through Dash's MCP server",
    });
    expect(turns[1]).toMatchObject({ kind: "user", text: "Anything urgent?" });
  });

  it("labels a lead question asked from Create's Ask box (5e-2a)", () => {
    const turns = buildConversation([
      {
        trigger: "ask",
        via: "create",
        status: "completed",
        prompt: "Anything urgent?",
        output: "No.",
      },
    ]);
    expect(turns[0]).toMatchObject({
      kind: "system",
      text: "Asked from Create",
    });
    expect(turns[1]).toMatchObject({ kind: "user", text: "Anything urgent?" });
  });

  it("a question the user typed has no label", () => {
    const turns = buildConversation([
      { trigger: "ask", status: "completed", prompt: "Hi", output: "Hello" },
    ]);
    expect(turns[0]).toMatchObject({ kind: "user", text: "Hi" });
  });
});

describe("answer turns keep their run's times (5b)", () => {
  it("carries startedAt / endedAt on the bot turn", () => {
    const turns = buildConversation([
      {
        trigger: "ask",
        status: "completed",
        prompt: "Add a bot",
        output: "Drafted it.",
        startedAt: "2026-10-03T10:00:00.000Z",
        endedAt: "2026-10-03T10:00:20.000Z",
      },
    ]);
    const answer = turns.find((t) => t.kind === "bot");
    expect(answer.startedAt).toBe("2026-10-03T10:00:00.000Z");
    expect(answer.endedAt).toBe("2026-10-03T10:00:20.000Z");
  });
});

describe("readableError", () => {
  it("pulls the message out of a raw API error", () => {
    expect(
      readableError(
        '400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."},"request_id":"req_1"}',
      ),
    ).toBe("Your credit balance is too low to access the Anthropic API.");
    expect(readableError('{"message":"Rate limited"}')).toBe("Rate limited");
    expect(readableError('401 {"error":"invalid x-api-key"}')).toBe(
      "invalid x-api-key",
    );
  });

  it("leaves plain text (and unparseable JSON) alone", () => {
    expect(readableError("Something odd")).toBe("Something odd");
    expect(readableError("bad {json")).toBe("bad {json");
    expect(readableError("")).toBe("");
    expect(readableError(null)).toBe("");
  });

  it("is what a failed run's error turn shows", () => {
    const turns = buildConversation([
      {
        status: "failed",
        error: '400 {"type":"error","error":{"message":"Out of credits"}}',
        prompt: "x",
      },
    ]);
    expect(turns.find((t) => t.kind === "error").text).toBe("Out of credits");
  });
});

describe("each run reads as its own run (Bots view conversation)", () => {
  const nameOf = (id) => ({ b1: "Schema Planner" })[id] || id;

  it("bot events say what the other bot did, not just '› Completed'", () => {
    const label = (eventType, lbl) =>
      triggerLabel(
        { trigger: "event", source: { eventType, label: lbl, chain: ["b1"] } },
        nameOf,
      );
    expect(
      label("bot:local/sp[b1].completed", "Schema Planner › Completed"),
    ).toBe("Started after Schema Planner completed");
    expect(label("bot:local/sp[b1].failed", "Schema Planner › Failed")).toBe(
      "Started after Schema Planner failed",
    );
    expect(label("bot:local/sp[b1].tool.algolia.search_index", "x")).toBe(
      "Started after Schema Planner used search_index",
    );
    // A deleted / unknown bot falls back to the trigger's label.
    expect(
      triggerLabel(
        {
          trigger: "event",
          source: {
            eventType: "bot:local/gone[b9].completed",
            label: "Old Bot › Completed",
            chain: [],
          },
        },
        nameOf,
      ),
    ).toBe("Started after Old Bot completed");
  });

  it("a run nobody typed a prompt for gets a 'Run now' header", () => {
    const turns = buildConversation([
      { trigger: "manual", prompt: "", status: "completed", output: "ok" },
    ]);
    expect(turns[0]).toMatchObject({ kind: "system", text: "Run now" });
  });

  it("only the latest run's error is current; earlier ones are marked stale", () => {
    const failed = (at) => ({
      trigger: "manual",
      prompt: "go",
      status: "failed",
      error: "credit balance is too low",
      startedAt: at,
    });
    const turns = buildConversation([failed("t1"), failed("t2")]);
    const errors = turns.filter((t) => t.kind === "error");
    expect(errors.map((e) => !!e.stale)).toEqual([true, false]);
    // A run in progress makes the last error stale too.
    const withLive = buildConversation([failed("t1")], {
      live: { trigger: "running", text: "", toolCalls: [] },
    });
    expect(withLive.find((t) => t.kind === "error").stale).toBe(true);
  });

  it("a run in progress started elsewhere is its own run: divider + 'Running now'", () => {
    const turns = buildConversation(
      [{ trigger: "manual", prompt: "go", status: "failed", error: "x" }],
      { live: { trigger: "running", text: "", toolCalls: [] } },
    );
    const tail = turns.slice(-3);
    expect(tail.map((t) => t.kind)).toEqual(["divider", "system", "bot"]);
    expect(tail[1].text).toBe("Running now");
  });

  it("tool calls of a finished run are never 'in progress'", () => {
    const turns = buildConversation([
      {
        trigger: "manual",
        prompt: "go",
        status: "failed",
        error: "x",
        toolCalls: [{ tool: "search", ok: null }],
      },
    ]);
    expect(turns.find((t) => t.kind === "tools").live).toBe(false);
    const live = buildConversation([], {
      live: { prompt: "go", toolCalls: [{ tool: "search", ok: null }] },
    });
    expect(live.find((t) => t.kind === "tools").live).toBe(true);
  });
});

describe("skipNotice (TEAM-015)", () => {
  it("says all paused, busy, or the reason — and that the message is kept", () => {
    // Only "all bots are paused" stops a message the user sends.
    expect(skipNotice("Inbox Watch", "all bots are paused")).toBe(
      "All bots are paused — turn them back on in the Bots page, then send again.",
    );
    expect(skipNotice("Inbox Watch", "a run is already in progress")).toBe(
      "Inbox Watch is busy with another run — send again when it finishes.",
    );
    expect(skipNotice("Inbox Watch", "no AI connection")).toBe(
      "Inbox Watch didn't run: no AI connection. Your message is still in the box.",
    );
    expect(skipNotice(null, null)).toBe(
      "This bot didn't run. Your message is still in the box.",
    );
  });
});

describe("bot turns carry the run model and usage (TEAM-015 AC8)", () => {
  it("so the reply can say model · tokens", () => {
    const turns = buildConversation([
      run({
        model: "claude-sonnet-4-6",
        usage: { inputTokens: 10 },
        output: "Hi",
      }),
    ]);
    const bot = turns.find((x) => x.kind === "bot");
    expect(bot).toMatchObject({
      model: "claude-sonnet-4-6",
      usage: { inputTokens: 10 },
    });
  });
});

describe("a stopped run (TEAM-015)", () => {
  it("says Stopped when it ended before answering", () => {
    const turns = buildConversation([
      run({ status: "stopped", output: "", prompt: "Count to fifty" }),
    ]);
    expect(turns.map((x) => [x.kind, x.text])).toContainEqual([
      "system",
      "Stopped",
    ]);
  });
  it("no Stopped note when it had answered", () => {
    const turns = buildConversation([
      run({ status: "stopped", output: "1, 2, 3" }),
    ]);
    expect(turns.some((x) => x.text === "Stopped")).toBe(false);
  });
});

describe("a run interrupted when Dash quit (US-018 AC6)", () => {
  it("says so after whatever it had said", () => {
    const turns = buildConversation([
      run({ status: "interrupted", output: "Checked 3 of 10" }),
    ]);
    const kinds = turns.map((x) => [x.kind, x.text]);
    expect(kinds).toContainEqual(["system", "Interrupted when Dash quit"]);
    const bot = kinds.findIndex((k) => k[0] === "bot");
    const note = kinds.findIndex((k) => k[1] === "Interrupted when Dash quit");
    expect(bot).toBeGreaterThanOrEqual(0);
    expect(note).toBeGreaterThan(bot);
  });
  it("says so when it hadn't answered yet", () => {
    const turns = buildConversation([
      run({ status: "interrupted", output: "" }),
    ]);
    expect(turns.map((x) => [x.kind, x.text])).toContainEqual([
      "system",
      "Interrupted when Dash quit",
    ]);
  });
});

describe("retries (US-023)", () => {
  it("retryNote says why and when", () => {
    expect(
      retryNote({ reason: "Rate limited", attempt: 2, of: 3, delayMs: 2000 }),
    ).toBe("Rate limited — trying again in 2s (2 of 3)");
  });
  it("the live run shows the note while it waits", () => {
    const turns = buildConversation([], {
      live: {
        prompt: "Go",
        text: "",
        retry: { reason: "Overloaded", attempt: 3, of: 3, delayMs: 8000 },
      },
    });
    expect(turns.map((t) => t.text)).toContain(
      "Overloaded — trying again in 8s (3 of 3)",
    );
  });
});

describe("paused bots (US-011 AC8)", () => {
  it("waitingText", () => {
    expect(waitingText(0)).toBeNull();
    expect(waitingText(1)).toBe("1 event waiting");
    expect(waitingText(4)).toBe("4 events waiting");
  });
  it("an event skipped while paused is one line", () => {
    const turns = buildConversation([
      run({
        trigger: "event",
        status: "skipped",
        skipped: "paused",
        prompt: "",
        output: "",
        source: { label: "Clock · tick", eventType: "Clock[1].tick" },
      }),
    ]);
    expect(turns.map((t) => [t.kind, t.text])).toEqual([
      ["system", "Skipped while paused · Clock · tick"],
    ]);
  });
});

describe("tasks via MCP (TEAM-016)", () => {
  const taskPrompt =
    "Design the guest bedroom\n\n(A task given via MCP by voice-assistant; the user confirmed it with their task passphrase. Do it with your team's bots, then sum up in a few sentences what was done and anything still waiting on the user.)";

  it("labels a team lead's task: via MCP, who, confirmed — and shows just the task", () => {
    const turns = buildConversation([
      {
        trigger: "ask",
        via: "mcp-task:voice-assistant",
        status: "completed",
        prompt: taskPrompt,
        output: "Added to Rooms.",
      },
    ]);
    expect(turns[0]).toMatchObject({
      kind: "system",
      text: "via MCP · voice-assistant",
    });
    expect(turns[1]).toMatchObject({
      kind: "user",
      text: "Design the guest bedroom",
    });
    // Whether a passphrase was asked is the task's to say, not the run's.
    expect(mcpViaLabel("mcp-task")).toBe("via MCP");
    expect(mcpViaLabel("mcp")).toBe(null);
  });

  it("the Dash Lead's routing run: its label, the task, and no <route> block", () => {
    const run = {
      trigger: "ask",
      via: "mcp-route",
      status: "completed",
      prompt:
        "A task came in via MCP with no team named. Pick the team…\n<task>\nFix up the garage\n</task>\n\nDon't do the task…",
      output: 'Home Projects does this.\n<route>{"teams": ["8"]}</route>',
    };
    const turns = buildConversation([run]);
    expect(turns[0]).toMatchObject({
      kind: "system",
      text: "Picking a team for a task via MCP",
    });
    expect(turns[1]).toMatchObject({ kind: "user", text: "Fix up the garage" });
    expect(toPlainText(run.output)).toBe("Home Projects does this.");
    expect(askedText({ prompt: "Hi", via: "create" })).toBe("Hi");
  });
});
