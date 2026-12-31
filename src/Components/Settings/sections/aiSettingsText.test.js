import {
  anyOnMostExpensive,
  cheaperDefaults,
  connectorBots,
  connectorBotsNote,
  effectiveJobModel,
  monthText,
  perRunText,
  runsText,
  shortModel,
} from "./aiSettingsText";

const MODELS = [
  {
    value: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    tier: "deep",
    pricing: { input: 4, output: 20 },
  },
  {
    value: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    tier: "balanced",
    pricing: { input: 2, output: 10 },
  },
  {
    value: "claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    tier: "fast",
    pricing: { input: 0.1, output: 0.5 },
  },
  { value: "claude-x", label: "Claude X" },
];

const ai = (defaults = {}) => ({ defaults });

test("a job runs on its default, else what it ran on before", () => {
  expect(effectiveJobModel("bots", ai(), MODELS)).toBe("claude-opus-5-5");
  expect(effectiveJobModel("leads", ai(), MODELS)).toBe("claude-haiku-5-5");
  expect(effectiveJobModel("planner", ai(), MODELS)).toBe("claude-opus-5-5");
  expect(effectiveJobModel("builder", ai(), MODELS)).toBe("claude-sonnet-5-5");
  expect(
    effectiveJobModel(
      "bots",
      ai({ bots: { model: "claude-haiku-5-5" } }),
      MODELS,
    ),
  ).toBe("claude-haiku-5-5");
});

test("cost per run: an estimate from the price list, or nothing", () => {
  expect(perRunText(MODELS, "claude-haiku-5-5")).toBe("≈ $0.0011 a run");
  expect(perRunText(MODELS, "claude-sonnet-5-5")).toBe("≈ $0.023 a run");
  expect(perRunText(MODELS, "claude-opus-5-5", "")).toBe("≈ $0.046");
  expect(perRunText(MODELS, "claude-x")).toBe("");
});

test("cheaper defaults: Haiku for bots and leads, Sonnet for Create", () => {
  const d = cheaperDefaults(MODELS);
  expect(d.bots).toEqual({
    model: "claude-haiku-5-5",
    thinking: "low",
    answerLength: "short",
  });
  expect(d.planner).toEqual({
    model: "claude-sonnet-5-5",
    thinking: "high",
    answerLength: "normal",
  });
  expect(d.builder).toEqual({
    model: "claude-sonnet-5-5",
    thinking: "medium",
    answerLength: "normal",
  });
  // Create's checker and scout keep Normal: their answers have formats.
  expect(d.checker.answerLength).toBe("normal");
  expect(d.scout.answerLength).toBe("normal");
  // A job the user set keeps its choice.
  expect(
    cheaperDefaults(MODELS, {
      defaults: { bots: { model: "claude-opus-5-5", style: "thorough" } },
    }).bots,
  ).toBeUndefined();
  expect(anyOnMostExpensive(ai(), MODELS)).toBe(true);
  expect(anyOnMostExpensive(ai(d), MODELS)).toBe(false);
});

test("labels", () => {
  expect(shortModel(MODELS, "claude-haiku-5-5")).toBe("Haiku 5.5");
  expect(shortModel(MODELS, "unknown-id")).toBe("unknown-id");
  expect(runsText({ schedules: [{ cron: "30 7 * * 0" }] })).toBe(
    "Every Sunday at 7:30 AM",
  );
  expect(runsText({ subscriptions: [{}] })).toBe("When an event arrives");
  expect(runsText({})).toBe("When asked");
  expect(monthText(0.3, 10)).toBe("$0.30 of $10.00");
  expect(monthText(0.3, null)).toBe("$0.30");
});

describe("bots on an LLM connector (DASH-343, 42)", () => {
  const providers = {
    "Gmail (Claude)": { providerClass: "connector", type: "claude-connector" },
    GitHub: { providerClass: "mcp" },
  };
  const workspaces = [{ id: 7, name: "Inbox summary" }];

  test("names each bot that follows Settings › AI and uses a connector", () => {
    const list = connectorBots(
      [
        {
          id: "a",
          name: "Mail summarizer",
          workspaceId: "7",
          mcpServers: ["Gmail (Claude)", "GitHub"],
        },
        { id: "b", name: "Coder", mcpServers: ["GitHub"] },
        // Its own model source: it stays on it.
        {
          id: "c",
          name: "Own source",
          provider: "claude-code",
          mcpServers: ["Gmail (Claude)"],
        },
      ],
      providers,
      workspaces,
    );
    expect(list).toEqual([
      {
        bot: "Mail summarizer",
        dashboard: "Inbox summary",
        connectors: ["Gmail (Claude)"],
      },
    ]);
    expect(connectorBotsNote(list)).toBe(
      "An API key has no LLM connectors. Mail summarizer (Inbox summary) uses Gmail (Claude), so it won't run until it picks another account in its dashboard's Connections.",
    );
  });

  test("several bots read as they; none says nothing", () => {
    const list = connectorBots(
      [
        { id: "a", name: "One", mcpServers: ["Gmail (Claude)"] },
        {
          id: "b",
          name: "Two",
          provider: "default",
          mcpServers: ["Gmail (Claude)"],
        },
      ],
      providers,
    );
    expect(connectorBotsNote(list)).toBe(
      "An API key has no LLM connectors. One uses Gmail (Claude); Two uses Gmail (Claude), so they won't run until they pick another account in their dashboard's Connections.",
    );
    expect(
      connectorBots([{ id: "a", mcpServers: ["GitHub"] }], providers),
    ).toEqual([]);
    expect(connectorBotsNote([])).toBe("");
  });
});
