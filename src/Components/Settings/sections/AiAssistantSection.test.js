import React from "react";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import "@testing-library/jest-dom";
import { AiAssistantSection, maskedKey } from "./AiAssistantSection";
import { AppContext } from "../../../Context/App/AppContext";

const LEVELS = ["low", "medium", "high", "xhigh", "max"];
const reasoning = { levels: LEVELS, recommended: "medium" };
const MODELS = [
  {
    value: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    tier: "deep",
    reasoning,
    pricing: { input: 4, output: 20 },
  },
  {
    value: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    tier: "balanced",
    reasoning,
    pricing: { input: 2, output: 10 },
  },
  {
    value: "claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    tier: "fast",
    reasoning,
    pricing: { input: 0.1, output: 0.5 },
  },
];

const LIMITS = {
  steps: 25,
  createSteps: 80,
  costPerRun: 1,
  minutes: 20,
  perBot: null,
};

function resolved(over = {}) {
  const defaults = {};
  for (const job of [
    "bots",
    "leads",
    "planner",
    "builder",
    "checker",
    "scout",
    "dashLead",
  ]) {
    defaults[job] = { model: null, style: null };
  }
  return {
    backend: "subscription",
    defaults,
    limits: { ...LIMITS },
    migrated: true,
    ...over,
  };
}

let botsApi;

function setup({
  ai = resolved(),
  providers = {},
  bots,
  llm = {},
  workspaces,
  aiProviders,
} = {}) {
  let current = ai;
  botsApi = {
    getSettings: jest.fn(async () => ({ aiResolved: current })),
    setSettings: jest.fn(async ({ ai: patch }) => {
      current = {
        ...current,
        ...(patch.backend ? { backend: patch.backend } : {}),
        defaults: { ...current.defaults, ...(patch.defaults || {}) },
        limits: { ...current.limits, ...(patch.limits || {}) },
      };
      return {};
    }),
    list: jest.fn(
      async () =>
        bots || [
          { id: "b1", name: "Agenda", subscriptions: [] },
          {
            id: "b2",
            name: "Recipe Bot",
            schedules: [{ cron: "0 8 * * 0" }],
          },
          { id: "l1", name: "Home Lead", role: "lead" },
        ],
    ),
    listLeads: jest.fn(async () => [{ id: "l1", name: "Home Lead" }]),
    listDashTeam: jest.fn(async () => [
      { id: "t1", role: "planner" },
      { id: "t2", role: "builder" },
    ]),
    save: jest.fn(async (d) => d),
    spendingSummary: jest.fn(async () => ({
      overall: { usd: 0.3, budget: null },
      bots: [],
    })),
    setBudget: jest.fn(async () => ({})),
    onListChanged: () => "1",
    removeListener: () => true,
  };
  window.mainApi = {
    aiProviders,
    bots: botsApi,
    llm: {
      listModels: jest.fn(async () => ({ models: MODELS })),
      checkCliAvailable: jest.fn(async () => ({ available: true })),
      ...llm,
    },
  };
  const changeSettings = jest.fn();
  render(
    <AppContext.Provider
      value={{
        providers,
        settings: {},
        changeSettings,
        credentials: aiProviders ? { appId: "app" } : {},
      }}
    >
      <AiAssistantSection workspaces={workspaces} />
    </AppContext.Provider>,
  );
  return { changeSettings };
}

afterEach(() => {
  delete window.mainApi;
});

const KEY = {
  "Anthropic (AI Assistant)": { type: "anthropic", credentials: {} },
};

test("today: no bot picks a model, so they run on Opus — flagged plainly", async () => {
  setup();
  await waitFor(() =>
    expect(screen.getByTestId("ai-bot-models-summary")).toHaveTextContent(
      "All 2 bots use the default (Opus 5.5). That's the most expensive model.",
    ),
  );
  const bots = screen.getByTestId("ai-job-bots");
  expect(bots).toHaveTextContent("Most expensive");
  expect(bots).toHaveTextContent("Included in plan");
  // The lead isn't counted as a bot.
  expect(bots).toHaveTextContent("2 bots use it");
});

const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

test("a job's default model and thinking wait for Save, then save to Settings › AI", async () => {
  setup();
  const select = await screen.findByLabelText("Bots model");
  fireEvent.change(select, { target: { value: "claude-haiku-5-5" } });
  fireEvent.change(screen.getByLabelText("Create · Planner thinks"), {
    target: { value: "high" },
  });
  expect(botsApi.setSettings).not.toHaveBeenCalled();
  expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  // The row shows the model picked, before it's saved.
  expect(screen.getByTestId("ai-job-bots")).not.toHaveTextContent(
    "Most expensive",
  );
  save();
  await waitFor(() =>
    expect(botsApi.setSettings).toHaveBeenCalledWith({
      ai: {
        defaults: {
          bots: { model: "claude-haiku-5-5" },
          planner: { thinking: "high" },
        },
      },
    }),
  );
  await waitFor(() =>
    expect(screen.getByText("No unsaved changes")).toBeInTheDocument(),
  );
});

test("Discard puts a job's model back", async () => {
  setup();
  const select = await screen.findByLabelText("Bots model");
  fireEvent.change(select, { target: { value: "claude-haiku-5-5" } });
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  expect(screen.getByLabelText("Bots model")).toHaveValue("");
  expect(screen.getByText("No unsaved changes")).toBeInTheDocument();
});

test("a limit that isn't a number says so and keeps Save off", async () => {
  setup();
  const field = await screen.findByLabelText("Steps per run · Create");
  fireEvent.change(field, { target: { value: "2.5" } });
  expect(screen.getByText("Enter a whole number.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
});

test("the monthly limit for all AI saves with Save", async () => {
  setup({ providers: KEY });
  const field = await screen.findByTestId("ai-limit-total");
  fireEvent.change(field.querySelector("input"), { target: { value: "50" } });
  save();
  await waitFor(() =>
    expect(botsApi.setBudget).toHaveBeenCalledWith("global", null, 50),
  );
});

test("the API key can't be chosen without a key", async () => {
  setup();
  const radio = await screen.findByDisplayValue("api");
  fireEvent.click(radio);
  expect(screen.queryByTestId("ai-switch")).toBeNull();
  expect(screen.getByLabelText("Anthropic API key")).toBeInTheDocument();
});

test("choosing the API key asks first and offers cheaper defaults", async () => {
  const { changeSettings } = setup({ providers: KEY });
  const radio = await screen.findByDisplayValue("api");
  fireEvent.click(radio);
  const dialog = await screen.findByTestId("ai-switch");
  expect(dialog).toHaveTextContent("2 bots");
  expect(dialog).toHaveTextContent("1 dashboard lead");
  expect(dialog).toHaveTextContent(
    "Some jobs run on Opus 5.5 by default, the most expensive model",
  );
  expect(
    screen.getByLabelText(
      "Use cheaper defaults where you haven't chosen: Haiku for bots and leads, Sonnet for Create",
    ),
  ).toBeChecked();
  fireEvent.click(screen.getByText("Use my API key"));
  await waitFor(() =>
    expect(botsApi.setSettings).toHaveBeenCalledWith({
      ai: {
        backend: "api",
        defaults: {
          bots: {
            model: "claude-haiku-5-5",
            thinking: "low",
            answerLength: "short",
          },
          leads: {
            model: "claude-haiku-5-5",
            thinking: "low",
            answerLength: "short",
          },
          planner: {
            model: "claude-sonnet-5-5",
            thinking: "high",
            answerLength: "normal",
          },
          builder: {
            model: "claude-sonnet-5-5",
            thinking: "medium",
            answerLength: "normal",
          },
          checker: {
            model: "claude-sonnet-5-5",
            thinking: "medium",
            answerLength: "normal",
          },
          scout: {
            model: "claude-haiku-5-5",
            thinking: "medium",
            answerLength: "normal",
          },
          dashLead: {
            model: "claude-haiku-5-5",
            thinking: "medium",
            answerLength: "normal",
          },
        },
      },
    }),
  );
  // The old app setting follows.
  expect(changeSettings).toHaveBeenCalledWith(
    expect.objectContaining({
      aiAssistant: expect.objectContaining({ preferredBackend: "anthropic" }),
    }),
  );
});

test("the API key dialog names the bots that use an LLM connector (42)", async () => {
  setup({
    providers: {
      ...KEY,
      "Gmail (Claude)": {
        type: "claude-connector",
        providerClass: "connector",
      },
    },
    bots: [
      {
        id: "b1",
        name: "Mail summarizer",
        workspaceId: 3,
        mcpServers: ["Gmail (Claude)"],
      },
      { id: "b2", name: "Recipe Bot", mcpServers: [] },
    ],
    workspaces: [{ id: 3, name: "Inbox summary" }],
  });
  fireEvent.click(await screen.findByDisplayValue("api"));
  const dialog = await screen.findByTestId("ai-switch");
  await waitFor(() =>
    expect(dialog).toHaveTextContent(
      "An API key has no LLM connectors. Mail summarizer (Inbox summary) uses Gmail (Claude), so it won't run until it picks another account in its dashboard's Connections.",
    ),
  );
});

test("no bot on an LLM connector: the dialog says nothing of them", async () => {
  setup({ providers: KEY });
  fireEvent.click(await screen.findByDisplayValue("api"));
  const dialog = await screen.findByTestId("ai-switch");
  expect(dialog).not.toHaveTextContent("LLM connectors");
});

test("unticking cheaper defaults switches without changing them", async () => {
  setup({ providers: KEY });
  fireEvent.click(await screen.findByDisplayValue("api"));
  await screen.findByTestId("ai-switch");
  fireEvent.click(
    screen.getByLabelText(
      "Use cheaper defaults where you haven't chosen: Haiku for bots and leads, Sonnet for Create",
    ),
  );
  fireEvent.click(screen.getByText("Use my API key"));
  await waitFor(() =>
    expect(botsApi.setSettings).toHaveBeenCalledWith({
      ai: { backend: "api" },
    }),
  );
});

test("on the API key: costs per run and the limits", async () => {
  setup({
    providers: KEY,
    ai: resolved({
      backend: "api",
      defaults: {
        ...resolved().defaults,
        bots: { model: "claude-haiku-5-5", style: "brief" },
      },
    }),
  });
  const row = await screen.findByTestId("ai-job-bots");
  expect(row).toHaveTextContent("≈ $0.0011 a run");
  expect(row).not.toHaveTextContent("Most expensive");
  expect(screen.getByLabelText("Steps per run · bots and leads")).toHaveValue(
    "25",
  );
  fireEvent.change(screen.getByLabelText("Time per run (minutes)"), {
    target: { value: "10" },
  });
  save();
  await waitFor(() =>
    expect(botsApi.setSettings).toHaveBeenCalledWith({
      ai: { limits: { minutes: 10 } },
    }),
  );
});

test("the default monthly limit per bot saves to Settings › AI", async () => {
  setup({ providers: KEY });
  const field = await screen.findByTestId("ai-limit-per-bot");
  fireEvent.change(field.querySelector("input"), { target: { value: "10" } });
  save();
  await waitFor(() =>
    expect(botsApi.setSettings).toHaveBeenCalledWith({
      ai: { limits: { perBot: 10 } },
    }),
  );
});

test("Review all bots opens Bot models", async () => {
  setup();
  fireEvent.click(await screen.findByText("Review all 2 bots"));
  expect(await screen.findByTestId("bot-models")).toBeInTheDocument();
});

test("cheaper defaults keep what the user already chose", async () => {
  setup({
    providers: KEY,
    ai: resolved({
      defaults: {
        ...resolved().defaults,
        bots: { model: "claude-sonnet-5-5", style: null },
      },
    }),
  });
  fireEvent.click(await screen.findByDisplayValue("api"));
  await screen.findByTestId("ai-switch");
  fireEvent.click(screen.getByText("Use my API key"));
  await waitFor(() => expect(botsApi.setSettings).toHaveBeenCalled());
  const patch = botsApi.setSettings.mock.calls[0][0].ai;
  // Its model stays; only what it hadn't set is filled in.
  expect(patch.defaults.bots).toEqual({
    thinking: "low",
    answerLength: "short",
  });
  expect(patch.defaults.leads).toEqual({
    model: "claude-haiku-5-5",
    thinking: "low",
    answerLength: "short",
  });
});

test("a saved key says so, by its last characters, and Replace key opens the field", async () => {
  setup({
    providers: {
      anthropic: {
        type: "anthropic",
        credentials: { apiKey: "sk-ant-api03-abcdefghij3f2a" },
      },
    },
  });
  const field = await screen.findByTestId("ai-api-key");
  expect(field).toHaveTextContent("Key saved");
  expect(field).toHaveTextContent("sk-ant-…3f2a");
  expect(field).not.toHaveTextContent("abcdefghij");
  expect(screen.queryByLabelText("New key")).toBeNull();
  fireEvent.click(screen.getByText("Replace key"));
  expect(screen.getByLabelText("New key")).toBeInTheDocument();
  expect(field).toHaveTextContent("Replaces the saved key (sk-ant-…3f2a)");
  fireEvent.click(screen.getByText("Cancel"));
  expect(screen.queryByLabelText("New key")).toBeNull();
});

test("no key: says none is saved yet", async () => {
  setup();
  expect(await screen.findByTestId("ai-api-key")).toHaveTextContent(
    "No key saved yet.",
  );
});

test("maskedKey never gives the key", () => {
  expect(maskedKey("sk-ant-api03-abcdefghij3f2a")).toBe("sk-ant-…3f2a");
  expect(maskedKey("short")).toBeNull();
  expect(maskedKey(undefined)).toBeNull();
});

describe("models stay current", () => {
  const FAMILY_MODELS = [
    {
      value: "claude-opus-5-5",
      label: "Claude Opus 5.5",
      family: "opus",
      status: "current",
      tier: "deep",
    },
    {
      value: "claude-sonnet-5-5",
      label: "Claude Sonnet 5.5",
      family: "sonnet",
      status: "current",
      tier: "balanced",
    },
    {
      value: "claude-haiku-5-5",
      label: "Claude Haiku 5.5",
      family: "haiku",
      status: "current",
      tier: "fast",
    },
    {
      value: "claude-fable-5-2",
      label: "Claude Fable 5.2",
      family: "fable",
      status: "current",
      tier: "deep",
    },
    {
      value: "claude-opus-4-8",
      label: "Claude Opus 4.8",
      family: "opus",
      status: "older",
      tier: "deep",
    },
  ];
  const checkedAt = new Date(2026, 10, 15, 9, 12).getTime();
  const llm = (status, over = {}) => ({
    listModels: jest.fn(async () => ({ models: FAMILY_MODELS })),
    modelListStatus: jest.fn(async () => status),
    checkModelList: jest.fn(async () => status),
    modelListSeen: jest.fn(async () => ({ ...status, added: [] })),
    onModelListChanged: () => "m1",
    removeStreamListener: () => true,
    ...over,
  });

  test("says when the list was checked, and Check now asks again", async () => {
    const api = llm({ source: "dash", checkedAt, error: null, added: [] });
    setup({ llm: api });
    await waitFor(() =>
      expect(screen.getByTestId("ai-model-list-status")).toHaveTextContent(
        /Model list checked /,
      ),
    );
    fireEvent.click(screen.getByText("Check now"));
    await waitFor(() => expect(api.checkModelList).toHaveBeenCalled());
  });

  test("a failed check says so and keeps the last list", async () => {
    setup({
      llm: llm({ source: "dash", checkedAt, error: "offline", added: [] }),
    });
    await waitFor(() =>
      expect(screen.getByTestId("ai-model-list-status")).toHaveTextContent(
        /Last checked .* · couldn't reach the list/,
      ),
    );
  });

  test("a default can follow the newest of a family", async () => {
    const ai = resolved();
    ai.defaults.bots = { model: "latest:haiku", style: "brief" };
    setup({
      ai,
      llm: llm({ source: "dash", checkedAt, error: null, added: [] }),
    });
    await waitFor(() =>
      expect(screen.getByTestId("ai-bot-models-summary")).toHaveTextContent(
        "All 2 bots use the default (Latest Haiku, now Haiku 5.5).",
      ),
    );
    const select = screen.getByLabelText("Create · Builder model");
    const labels = [...select.querySelectorAll("option")].map(
      (o) => o.textContent,
    );
    expect(labels).toEqual(
      expect.arrayContaining(["Latest Opus", "Latest Fable", "Opus 4.8"]),
    );
    fireEvent.change(select, { target: { value: "latest:opus" } });
    save();
    await waitFor(() =>
      expect(botsApi.setSettings).toHaveBeenCalledWith({
        ai: { defaults: { builder: { model: "latest:opus" } } },
      }),
    );
  });

  test("a retired model still saved: where, what it runs on, and Move all", async () => {
    const OLD = "claude-sonnet-4-20250514";
    const usage = {
      retired: [
        {
          model: OLD,
          to: "latest:sonnet",
          count: 12,
          kinds: { default: 0, bot: 0, teamPick: 0, widget: 12 },
          dashboards: [
            { workspaceId: 1, name: "Kitchen Sink", count: 2 },
            { workspaceId: 2, name: "Kitchen Sink", count: 2 },
            { workspaceId: 3, name: "Kitchen Sink", count: 2 },
            { workspaceId: 4, name: "Kitchen Sink 2", count: 2 },
            { workspaceId: 5, name: "Workshop Command Center", count: 2 },
            { workspaceId: 6, name: "Kitchen Sinkq", count: 1 },
            { workspaceId: 7, name: "Chat test", count: 1 },
          ],
          bots: [],
          defaultJobs: [],
        },
      ],
      widgetsFollowing: {},
    };
    let moved = false;
    const api = llm(
      { source: "dash", checkedAt, error: null, added: [] },
      {
        modelUsage: jest.fn(async () =>
          moved ? { retired: [], widgetsFollowing: {} } : usage,
        ),
        moveRetiredModel: jest.fn(async () => {
          moved = true;
          return { moved: 12, to: "latest:sonnet", dashboards: 7, failed: 0 };
        }),
      },
    );
    setup({ llm: api });
    const notice = await screen.findByTestId("ai-retired-model");
    expect(notice).toHaveTextContent(
      "12 widgets are set to Claude Sonnet 4, which Anthropic retired",
    );
    expect(notice).toHaveTextContent(
      "They've been running on Sonnet 5.5 instead.",
    );
    expect(notice).toHaveTextContent("Kitchen Sink (3 dashboards)6 widgets");
    expect(notice).toHaveTextContent("Chat test1 widget");
    fireEvent.click(screen.getByText("Move all 12 to Latest Sonnet"));
    await waitFor(() =>
      expect(api.moveRetiredModel).toHaveBeenCalledWith(OLD, "latest:sonnet", {
        forAll: true,
      }),
    );
    expect(await screen.findByTestId("ai-model-moved")).toHaveTextContent(
      "Moved 12 widgets on 7 dashboards from Claude Sonnet 4 to Latest Sonnet (now Sonnet 5.5).",
    );
    await waitFor(() =>
      expect(screen.queryByTestId("ai-retired-model")).toBeNull(),
    );
  });

  test("move them to Latest, or to the exact version", async () => {
    const OLD = "claude-sonnet-4-20250514";
    const api = llm(
      { source: "dash", checkedAt, error: null, added: [] },
      {
        modelUsage: jest.fn(async () => ({
          retired: [
            {
              model: OLD,
              to: "latest:sonnet",
              count: 10,
              kinds: { default: 0, bot: 0, teamPick: 0, widget: 10 },
              exactWidgets: 10,
              dashboards: [
                {
                  workspaceId: 1,
                  name: "Kitchen Sink",
                  count: 10,
                  otherProfile: true,
                },
              ],
              bots: [],
              defaultJobs: [],
            },
          ],
          widgetsFollowing: {},
        })),
        moveRetiredModel: jest.fn(async () => ({
          moved: 10,
          to: "claude-sonnet-5-5",
          dashboards: 1,
          failed: 0,
          exact: 0,
        })),
      },
    );
    setup({ llm: api });
    const notice = await screen.findByTestId("ai-retired-model");
    expect(notice).toHaveTextContent("Kitchen Sink · in another profile");
    expect(notice).not.toHaveTextContent("exact versions");
    expect(
      screen.getByText("Move all 10 to Latest Sonnet"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("Move all 10 to Sonnet 5.5"));
    await waitFor(() =>
      expect(api.moveRetiredModel).toHaveBeenCalledWith(
        OLD,
        "claude-sonnet-5-5",
        { forAll: true },
      ),
    );
    expect(await screen.findByTestId("ai-model-moved")).toHaveTextContent(
      "Moved 10 widgets on 1 dashboard from Claude Sonnet 4 to Sonnet 5.5.",
    );
  });

  test("Choose another model moves them to the one picked", async () => {
    const OLD = "claude-3-5-haiku-20241022";
    const api = llm(
      { source: "dash", checkedAt, error: null, added: [] },
      {
        modelUsage: jest.fn(async () => ({
          retired: [
            {
              model: OLD,
              to: "latest:haiku",
              count: 1,
              kinds: { default: 0, bot: 1, teamPick: 0, widget: 0 },
              dashboards: [],
              bots: [{ id: "b1", name: "Recipe Bot" }],
              defaultJobs: [],
            },
          ],
          widgetsFollowing: {},
        })),
        moveRetiredModel: jest.fn(async () => ({
          moved: 1,
          to: "latest:sonnet",
          dashboards: 0,
          failed: 0,
        })),
      },
    );
    setup({ llm: api });
    const notice = await screen.findByTestId("ai-retired-model");
    expect(notice).toHaveTextContent(
      "1 bot is set to Claude 3.5 Haiku, which Anthropic retired",
    );
    expect(notice).toHaveTextContent("Recipe Botbot");
    fireEvent.click(screen.getByText("Choose another model"));
    fireEvent.change(screen.getByLabelText("Move them to"), {
      target: { value: "latest:sonnet" },
    });
    fireEvent.click(screen.getByText("Move all 1"));
    await waitFor(() =>
      expect(api.moveRetiredModel).toHaveBeenCalledWith(OLD, "latest:sonnet", {
        forAll: true,
      }),
    );
  });

  const exactDefaults = () => {
    const ai = resolved({ followAsked: false });
    ai.defaults.bots = { model: "claude-haiku-5-5", style: "brief" };
    ai.defaults.planner = { model: "claude-opus-5-5", style: "thorough" };
    ai.defaults.checker = { model: "claude-sonnet-5-5", style: "normal" };
    return ai;
  };

  test("once: exact defaults are offered to follow the newest instead", async () => {
    setup({
      ai: exactDefaults(),
      llm: llm({ source: "dash", checkedAt, error: null, added: [] }),
    });
    const dialog = await screen.findByTestId("ai-follow-newest");
    expect(dialog).toHaveTextContent("Haiku 5.5→Latest Haiku");
    expect(dialog).toHaveTextContent(
      "Nothing changes today: each one is already the newest of its family.",
    );
    // Untick one: it keeps its exact version.
    fireEvent.click(screen.getByLabelText("Create · Checker"));
    fireEvent.click(screen.getByText("Follow the newest (2)"));
    await waitFor(() =>
      expect(botsApi.setSettings).toHaveBeenCalledWith({
        ai: {
          followAsked: true,
          defaults: {
            bots: { model: "latest:haiku" },
            planner: { model: "latest:opus" },
          },
        },
      }),
    );
  });

  test("Keep exact versions only says it was asked", async () => {
    setup({
      ai: exactDefaults(),
      llm: llm({ source: "dash", checkedAt, error: null, added: [] }),
    });
    await screen.findByTestId("ai-follow-newest");
    fireEvent.click(screen.getByText("Keep exact versions"));
    await waitFor(() =>
      expect(botsApi.setSettings).toHaveBeenCalledWith({
        ai: { followAsked: true },
      }),
    );
  });

  test("not asked again once answered", async () => {
    setup({
      ai: { ...exactDefaults(), followAsked: true },
      llm: llm({ source: "dash", checkedAt, error: null, added: [] }),
    });
    await screen.findByTestId("ai-model-list-status");
    expect(screen.queryByTestId("ai-follow-newest")).toBeNull();
  });

  test("a new model: what came out and that nothing changed, until dismissed", async () => {
    const api = llm({
      source: "dash",
      checkedAt,
      error: null,
      added: ["claude-fable-5-2"],
    });
    setup({ llm: api });
    const notice = await screen.findByTestId("ai-new-model");
    expect(notice).toHaveTextContent("Claude Fable 5.2 is out");
    expect(notice).toHaveTextContent(
      "None of your defaults, bots or widgets use Fable, so nothing changed.",
    );
    expect(screen.getByTestId("ai-model-list-status")).toHaveTextContent(
      /Model list updated/,
    );
    fireEvent.click(screen.getByText("Dismiss"));
    await waitFor(() => expect(api.modelListSeen).toHaveBeenCalled());
  });
});

describe("the user's own model server (DASH-360)", () => {
  const model = (value, tools) => ({
    value,
    label: value,
    can: { tools, images: !tools },
    contextLength: 32768,
  });
  const HOME = {
    id: "aip_1",
    type: "own-model",
    name: "Homelab",
    usedBy: [
      { kind: "lead", name: "Home Lead" },
      { kind: "default", name: "Dashboard leads default" },
    ],
    config: {
      baseURL: "http://192.168.1.40:11434",
      server: "ollama",
      models: [model("qwen3:32b", true), model("gemma3:27b", false)],
    },
  };
  const own = (providers = [HOME]) => ({
    list: jest.fn(async () => ({ ok: true, providers })),
    refresh: jest.fn(async () => ({ ok: true, provider: HOME })),
    fits: jest.fn(async () => ({
      ok: true,
      refused: [
        {
          provider: "aip_1",
          model: "gemma3:27b",
          reason: "Can't use tools",
        },
      ],
    })),
  });
  const onHome = (job) => {
    const ai = resolved();
    ai.defaults[job] = {
      model: "qwen3:32b",
      provider: "aip_1",
      style: null,
    };
    return ai;
  };
  // (The mock select is a native one: its options are always there.)
  const pick = async (label, value) => {
    await screen.findByTestId("ai-server-aip_1");
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  };

  test("its row says where it is and who uses it, and Edit opens it", async () => {
    setup({ aiProviders: own() });
    const row = await screen.findByTestId("ai-server-aip_1");
    expect(row).toHaveTextContent(
      "192.168.1.40:11434 · 2 models · free, on your machine",
    );
    expect(row).toHaveTextContent("1 lead");
    expect(screen.getByLabelText("Run AI with Homelab")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
    expect(
      await screen.findByRole("dialog", { name: "Homelab" }),
    ).toBeInTheDocument();
  });

  test("Add provider opens the window to add one", async () => {
    setup({ aiProviders: own([]) });
    fireEvent.click(
      await screen.findByRole("button", { name: "Add provider" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Your own model" }),
    ).toBeInTheDocument();
  });

  test("a job is set to one of its models, with the server", async () => {
    setup({ aiProviders: own() });
    await pick("Dashboard leads model", "aip_1/qwen3:32b");
    expect(screen.getByTestId("ai-job-leads")).toHaveTextContent("Free");
    save();
    await waitFor(() =>
      expect(botsApi.setSettings).toHaveBeenCalledWith({
        ai: {
          defaults: { leads: { model: "qwen3:32b", provider: "aip_1" } },
        },
      }),
    );
  });

  test("a model that can't do the job can't be picked", async () => {
    const ai = own();
    setup({ aiProviders: ai });
    await waitFor(() =>
      expect(ai.fits).toHaveBeenCalledWith("app", { job: "leads" }),
    );
    await act(async () => {});
    await pick("Dashboard leads model", "aip_1/gemma3:27b");
    expect(screen.getByText("No unsaved changes")).toBeInTheDocument();
  });

  test("a job on it says so, and goes back to Claude", async () => {
    setup({ ai: onHome("bots"), aiProviders: own() });
    const row = await screen.findByTestId("ai-job-bots");
    await waitFor(() => expect(row).toHaveTextContent("Homelab · qwen3:32b"));
    expect(row).toHaveTextContent("Free");
    expect(screen.getByTestId("ai-bot-models-summary")).toHaveTextContent(
      "All 2 bots use the default (Homelab · qwen3:32b).",
    );
    await pick("Bots model", "claude-haiku-5-5");
    save();
    await waitFor(() =>
      expect(botsApi.setSettings).toHaveBeenCalledWith({
        ai: {
          defaults: { bots: { model: "claude-haiku-5-5", provider: null } },
        },
      }),
    );
  });

  test("Bot models names the server, not its id", async () => {
    setup({
      aiProviders: own(),
      bots: [
        { id: "b1", name: "Agenda", provider: "aip_1", model: "qwen3:32b" },
      ],
    });
    await screen.findByTestId("ai-server-aip_1");
    fireEvent.click(screen.getByRole("button", { name: "Review all 1 bots" }));
    const row = await screen.findByTestId("bot-models-row-b1");
    expect(row).toHaveTextContent("Homelab · qwen3:32b — set in its settings");
    expect(row).toHaveTextContent("Free");
    expect(row).not.toHaveTextContent("aip_1");
  });
});

describe("provider profiles (DASH-369)", () => {
  const FREE = {
    id: "apr_1",
    name: "Everyday",
    provider: null,
    model: "claude-sonnet-5-5",
    thinking: "high",
    answerLength: "short",
    usedBy: [
      { kind: "bot", name: "Agenda" },
      { kind: "bot", name: "Recipe Bot" },
    ],
  };
  const DEEP = {
    id: "apr_2",
    name: "Deep work",
    provider: null,
    model: "claude-opus-5-5",
    thinking: "max",
    answerLength: "normal",
    usedBy: [],
  };
  const withProfiles = (over = {}) =>
    resolved({ profiles: [FREE, DEEP], ...over });
  const fits = (cantFollow = []) => ({
    list: jest.fn(async () => ({ ok: true, providers: [] })),
    fits: jest.fn(async () => ({ ok: true, refused: [], cantFollow })),
  });
  const STUCK = [
    {
      id: "b1",
      name: "Agenda",
      reason: "Can't use files or commands",
      now: "Everyday",
    },
  ];
  const set = (label, value) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const click = (name) => fireEvent.click(screen.getByRole("button", { name }));

  test("with none, it says what they're for", async () => {
    setup();
    expect(await screen.findByTestId("ai-provider-profiles")).toHaveTextContent(
      "No provider profiles yet. Make one, like “Lightweight Free”",
    );
  });

  test("each says what it sets and who uses it", async () => {
    setup({ ai: withProfiles() });
    const row = await screen.findByTestId("ai-profile-apr_1");
    expect(row).toHaveTextContent("Sonnet 5.5 · high · short answers");
    expect(row).toHaveTextContent("2 bots");
    expect(screen.getByTestId("ai-profile-apr_2")).toHaveTextContent(
      "Not used yet",
    );
  });

  test("a new one is saved with its model, thinking and answer length", async () => {
    setup();
    await screen.findByTestId("ai-provider-profiles");
    click("New provider profile");
    const window_ = screen.getByTestId("provider-profile-window");
    const saveIt = () => within(window_).getByRole("button", { name: "Save" });
    expect(saveIt()).toBeDisabled();
    set("Name", " Lightweight ");
    expect(screen.getByLabelText("How much it thinks")).toBeDisabled();
    set("Model", "claude-haiku-5-5");
    // The model's own default shows until one is picked.
    expect(screen.getByLabelText("How much it thinks")).toHaveValue("medium");
    set("How much it thinks", "xhigh");
    set("Answer length", "short");
    fireEvent.click(saveIt());
    await waitFor(() =>
      expect(botsApi.setSettings).toHaveBeenCalledWith({
        ai: {
          saveProfile: {
            name: "Lightweight",
            provider: null,
            model: "claude-haiku-5-5",
            thinking: "xhigh",
            answerLength: "short",
          },
        },
      }),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("provider-profile-window")).toBeNull(),
    );
  });

  test("a name that's taken is said in the window, which stays open", async () => {
    setup({ ai: withProfiles() });
    await screen.findByTestId("ai-profile-apr_1");
    botsApi.setSettings.mockRejectedValue(new Error("That name is taken."));
    click("Edit Everyday");
    const window_ = screen.getByTestId("provider-profile-window");
    expect(window_).toHaveTextContent(
      "Used by 2 bots. They all change when you save.",
    );
    fireEvent.click(within(window_).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("That name is taken.")).toBeInTheDocument();
  });

  test("deleting one in use asks what they use instead", async () => {
    setup({ ai: withProfiles() });
    await screen.findByTestId("ai-profile-apr_1");
    click("Edit Everyday");
    click("Delete provider profile…");
    expect(screen.getByTestId("profile-delete")).toHaveTextContent(
      "2 bots use it: Agenda and Recipe Bot.",
    );
    expect(screen.getByLabelText("What should they use instead?")).toHaveValue(
      "own",
    );
    set("What should they use instead?", "apr_2");
    click("Delete");
    await waitFor(() =>
      expect(botsApi.setSettings).toHaveBeenCalledWith({
        ai: { removeProfile: { id: "apr_1", to: "apr_2" } },
      }),
    );
  });

  test("a job follows one: what it sets shows greyed; saved as the profile", async () => {
    setup({ ai: withProfiles() });
    await screen.findByTestId("ai-profile-apr_1");
    set("Bots answers", "short");
    set("Bots model", "profile:apr_1");
    expect(screen.getByLabelText("Bots thinks")).toHaveValue("high");
    expect(screen.getByLabelText("Bots thinks")).toBeDisabled();
    expect(screen.getByLabelText("Bots answers")).toHaveValue("short");
    save();
    await waitFor(() =>
      expect(botsApi.setSettings).toHaveBeenCalledWith({
        ai: { defaults: { bots: { aiProfile: "apr_1" } } },
      }),
    );
  });

  test("a job leaves one for a model of its own", async () => {
    const ai = withProfiles();
    ai.defaults.bots = { ...FREE, id: undefined, aiProfile: "apr_1" };
    setup({ ai });
    await waitFor(() =>
      expect(screen.getByTestId("ai-bot-models-summary")).toHaveTextContent(
        "(Everyday)",
      ),
    );
    set("Bots model", "claude-haiku-5-5");
    expect(screen.getByLabelText("Bots thinks")).toHaveValue("medium");
    save();
    await waitFor(() =>
      expect(botsApi.setSettings).toHaveBeenCalledWith({
        ai: {
          defaults: {
            bots: {
              aiProfile: null,
              provider: null,
              model: "claude-haiku-5-5",
            },
          },
        },
      }),
    );
  });

  test("bots that can't follow: Cancel saves nothing, Keep leaves them", async () => {
    setup({ ai: withProfiles(), aiProviders: fits(STUCK) });
    await screen.findByTestId("ai-profile-apr_1");
    set("Bots model", "profile:apr_2");
    save();
    const asked = await screen.findByTestId("ai-keep-bots");
    expect(asked).toHaveTextContent("1 bot can't use Deep work");
    expect(asked).toHaveTextContent(
      "Agenda uses files or commands, which claude-opus-5-5 can't do in Dash yet.",
    );
    expect(asked).toHaveTextContent("The other 1 bot changes.");
    click("Cancel");
    await waitFor(() =>
      expect(screen.queryByTestId("ai-keep-bots")).toBeNull(),
    );
    expect(botsApi.setSettings).not.toHaveBeenCalled();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    save();
    fireEvent.click(
      await screen.findByRole("button", { name: "Keep it on Everyday" }),
    );
    await waitFor(() =>
      expect(botsApi.setSettings).toHaveBeenCalledWith({
        ai: { defaults: { bots: { aiProfile: "apr_2" } }, keep: true },
      }),
    );
  });
});
