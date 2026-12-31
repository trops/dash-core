import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  within,
} from "@testing-library/react";
import { BotDetail } from "../../../test-utils/BotDetailHarness";

// Model source and Engine sit behind the Model page's More.
const openMore = () => {
  const more = screen.queryByText(/^More: model/);
  if (more) fireEvent.click(more);
};
const modelSource = () => {
  openMore();
  return screen.getByLabelText("Model source");
};

describe("BotDetail (create)", () => {
  it("keeps Create disabled until name + instructions are filled", () => {
    render(<BotDetail isCreating providers={{}} onSave={jest.fn()} />);
    expect(screen.getByText("Create bot")).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "PR Digest" },
    });
    expect(screen.getByText("Create bot")).toBeDisabled(); // instructions still empty
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: { value: "Summarize PRs" },
      },
    );
    expect(screen.getByText("Create bot")).not.toBeDisabled();
  });

  it("a new bot follows the default (Settings › AI), even with an API key marked default", () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(
      <BotDetail
        isCreating
        providers={{
          p1: { type: "anthropic", isDefaultForType: true },
          p2: { type: "openai" },
        }}
        onSave={onSave}
      />,
    );
    expect(modelSource()).toHaveValue("default");
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "X" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: { value: "Y" },
      },
    );
    fireEvent.click(screen.getByText("Create bot"));
    expect(onSave.mock.calls[0][0].provider).toBeNull();
  });

  it("offers Claude Code (CLI) as a provider option", () => {
    render(<BotDetail isCreating providers={{}} onSave={jest.fn()} />);
    expect(modelSource()).toHaveValue("default");
    expect(
      screen.getByRole("option", { name: "Claude Code (CLI) — no API key" }),
    ).toBeInTheDocument();
  });

  it("does not label the AI dropdown 'Provider' (that word means Dash MCP providers)", () => {
    render(<BotDetail isCreating providers={{}} onSave={jest.fn()} />);
    expect(screen.queryByLabelText("Connection")).toBeNull();
    expect(modelSource()).toBeInTheDocument();
  });

  it("saves the selected engine (Claude Agent)", () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail isCreating providers={{}} onSave={onSave} />);
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "X" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: { value: "Y" },
      },
    );
    openMore();
    fireEvent.change(screen.getByLabelText("Engine"), {
      target: { value: "claude-agent" },
    });
    fireEvent.click(screen.getByText("Create bot"));
    expect(onSave.mock.calls[0][0].engine).toBe("claude-agent");
  });

  it("defaults engine to null (Standard)", () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail isCreating providers={{}} onSave={onSave} />);
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "X" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: { value: "Y" },
      },
    );
    fireEvent.click(screen.getByText("Create bot"));
    expect(onSave.mock.calls[0][0].engine).toBeNull();
  });
});

// "Run on events" — pick Dashboard › Widget › Event; never typed (US-011 AC9).
describe("BotDetail — Providers (the user's Dash MCP providers)", () => {
  const sources = [
    {
      name: "gmail",
      type: "gmail",
      running: true,
      toolCount: 17,
      declared: true,
      tools: ["search_emails", "read_email", "send_email"],
    },
    {
      name: "notion",
      type: "notion",
      running: false,
      toolCount: null,
      declared: false,
      tools: null,
    },
  ];
  let listToolSources;

  beforeEach(() => {
    listToolSources = jest.fn().mockResolvedValue(sources);
    window.mainApi = { bots: { listToolSources } };
  });
  afterEach(() => {
    delete window.mainApi;
  });

  const fillRequired = () => {
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "Inbox triage" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: { value: "Summarize unread mail" },
      },
    );
  };

  it("lists every configured MCP provider — including ones not running", async () => {
    render(<BotDetail isCreating providers={{}} onSave={jest.fn()} />);
    expect(await screen.findByLabelText("Use Gmail")).toBeInTheDocument();
    // Not running, but configured → still offered.
    expect(screen.getByLabelText("Use Notion")).toBeInTheDocument();
    expect(listToolSources).toHaveBeenCalled();
  });

  it("shows running status / tool count for each provider", async () => {
    render(<BotDetail isCreating providers={{}} onSave={jest.fn()} />);
    await screen.findByLabelText("Use Gmail");
    // Its tools, counted as the board does (DASH-313); one whose tools
    // aren't known says how it stands.
    expect(screen.getByText("3 tools")).toBeInTheDocument();
    expect(screen.getByText(/starts when the bot runs/i)).toBeInTheDocument();
  });

  it("saves the selected providers as mcpServers", async () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail isCreating providers={{}} onSave={onSave} />);
    fillRequired();
    fireEvent.click(await screen.findByLabelText("Use Notion"));
    fireEvent.click(screen.getByText("Create bot"));
    expect(onSave.mock.calls[0][0].mcpServers).toEqual(["notion"]);
  });

  it("checking a provider expands its declared tools, all allowed by default", async () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail isCreating providers={{}} onSave={onSave} />);
    fillRequired();
    // Tools stay hidden until the provider is selected.
    expect(screen.queryByLabelText("Search emails")).toBeNull();
    fireEvent.click(await screen.findByLabelText("Use Gmail"));
    fireEvent.click(screen.getByLabelText("Show Gmail tools"));
    expect(screen.getByLabelText("Search emails")).toBeChecked();
    expect(screen.getByLabelText("Read email")).toBeChecked();
    expect(screen.getByLabelText("Send email")).toBeChecked();
    fireEvent.click(screen.getByText("Create bot"));
    const def = onSave.mock.calls[0][0];
    expect(def.mcpServers).toEqual(["gmail"]);
    // Untouched → no narrowing stored (every tool the provider allows).
    expect(def.toolSelections).toEqual({});
  });

  it("unchecking a tool saves the narrowed selection for that provider", async () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail isCreating providers={{}} onSave={onSave} />);
    fillRequired();
    fireEvent.click(await screen.findByLabelText("Use Gmail"));
    fireEvent.click(screen.getByLabelText("Show Gmail tools"));
    fireEvent.click(screen.getByLabelText("Send email"));
    fireEvent.click(screen.getByText("Create bot"));
    expect(onSave.mock.calls[0][0].toolSelections).toEqual({
      gmail: ["search_emails", "read_email"],
    });
  });

  describe("one provider of each type (DASH-353)", () => {
    const git = (name) => ({
      name,
      type: "github",
      running: false,
      toolCount: null,
      declared: false,
      tools: null,
    });
    beforeEach(() => {
      listToolSources.mockResolvedValue([
        ...sources,
        git("GitHub (home)"),
        git("GitHub (work)"),
      ]);
    });

    it("a second one can't be ticked and says which is used; unticking frees it", async () => {
      const onSave = jest.fn().mockResolvedValue({});
      render(<BotDetail isCreating providers={{}} onSave={onSave} />);
      fillRequired();
      const work = await screen.findByLabelText("Use GitHub (work)");
      expect(screen.getByLabelText("Use GitHub (home)")).toBeEnabled();
      fireEvent.click(work);
      expect(screen.getByLabelText("Use GitHub (home)")).toBeDisabled();
      expect(
        screen.getByText("Already uses GitHub (work)"),
      ).toBeInTheDocument();
      // Another type isn't touched.
      expect(screen.getByLabelText("Use Gmail")).toBeEnabled();
      fireEvent.click(screen.getByLabelText("Use GitHub (work)"));
      fireEvent.click(screen.getByLabelText("Use GitHub (home)"));
      expect(screen.getByLabelText("Use GitHub (work)")).toBeDisabled();
      fireEvent.click(screen.getByText("Create bot"));
      expect(onSave.mock.calls[0][0].mcpServers).toEqual(["GitHub (home)"]);
    });

    it("a bot that has two keeps both ticked; the second says it's not used and can be unticked", async () => {
      render(
        <BotDetail
          bot={{
            id: "b1",
            name: "Two",
            instructions: "x",
            mcpServers: ["GitHub (work)", "GitHub (home)"],
          }}
          providers={{}}
          onSave={jest.fn()}
        />,
      );
      const home = await screen.findByLabelText("Use GitHub (home)");
      expect(home).toBeChecked();
      expect(home).toBeEnabled();
      expect(screen.getByLabelText("Use GitHub (work)")).toBeChecked();
      await screen.findByText("Not used: already uses GitHub (work)");
      fireEvent.click(home);
      expect(screen.getByLabelText("Use GitHub (home)")).toBeDisabled();
      expect(screen.getByLabelText("Use GitHub (work)")).toBeEnabled();
    });
  });

  it("a provider with no declared tool limit says it allows every tool", async () => {
    render(<BotDetail isCreating providers={{}} onSave={jest.fn()} />);
    fireEvent.click(await screen.findByLabelText("Use Notion"));
    fireEvent.click(screen.getByLabelText("Show Notion tools"));
    expect(
      screen.getByText(/All tools this connection offers/i),
    ).toBeInTheDocument();
  });

  it("restores an existing bot's narrowed selection", async () => {
    render(
      <BotDetail
        bot={{
          id: "bot_9",
          name: "x",
          instructions: "y",
          mcpServers: ["gmail"],
          toolSelections: { gmail: ["read_email"] },
          schedules: [],
        }}
        providers={{}}
        onSave={jest.fn()}
      />,
    );
    fireEvent.click(await screen.findByLabelText("Show Gmail tools"));
    expect(screen.getByLabelText("Read email")).toBeChecked();
    expect(screen.getByLabelText("Search emails")).not.toBeChecked();
  });

  it("with no providers yet it still lists the apps to connect", async () => {
    listToolSources.mockResolvedValue([]);
    render(<BotDetail isCreating providers={{}} onSave={jest.fn()} />);
    expect(await screen.findByLabelText("Find a service")).toBeInTheDocument();
    expect(screen.queryByText(/the Connections page/)).toBeNull();
  });

  // Remembered approvals ("Always allow") — visible + revocable per tool.
  describe("remembered approvals", () => {
    const editBot = {
      id: "bot_9",
      name: "x",
      instructions: "y",
      mcpServers: ["gmail"],
      schedules: [],
    };

    it("lists what the bot runs without asking, one row each, with Ask again", async () => {
      window.mainApi.bots.listAlwaysAllowed = jest.fn().mockResolvedValue([
        { kind: "tool", provider: "gmail", tool: "search_emails", folders: [] },
        { kind: "builtin", tool: "WebFetch", site: "news.example.com" },
      ]);
      window.mainApi.bots.forgetAlwaysAllowed = jest
        .fn()
        .mockResolvedValue([
          { kind: "builtin", tool: "WebFetch", site: "news.example.com" },
        ]);
      render(<BotDetail bot={editBot} providers={{}} onSave={jest.fn()} />);
      expect(
        await screen.findByText("Runs without asking · 2"),
      ).toBeInTheDocument();
      expect(window.mainApi.bots.listAlwaysAllowed).toHaveBeenCalledWith(
        "bot_9",
      );
      expect(screen.getByText("Search emails · gmail")).toBeInTheDocument();
      expect(screen.getByText("Pages on news.example.com")).toBeInTheDocument();
      fireEvent.click(
        screen.getByLabelText("Ask again before Search emails · gmail"),
      );
      expect(window.mainApi.bots.forgetAlwaysAllowed).toHaveBeenCalledWith(
        "bot_9",
        expect.objectContaining({ provider: "gmail", tool: "search_emails" }),
      );
      expect(
        await screen.findByText("Runs without asking · 1"),
      ).toBeInTheDocument();
    });

    it("reloads when an Always allow for this bot is answered elsewhere", async () => {
      window.mainApi.bots.listAlwaysAllowed = jest
        .fn()
        .mockResolvedValueOnce([
          {
            kind: "tool",
            provider: "gmail",
            tool: "search_emails",
            folders: [],
          },
        ])
        .mockResolvedValue([
          {
            kind: "tool",
            provider: "gmail",
            tool: "search_emails",
            folders: [],
          },
          { kind: "builtin", tool: "WebFetch", site: "https://a.example" },
        ]);
      render(<BotDetail bot={editBot} providers={{}} onSave={jest.fn()} />);
      expect(
        await screen.findByText("Runs without asking · 1"),
      ).toBeInTheDocument();
      window.dispatchEvent(
        new CustomEvent("dash:always-allowed-changed", {
          detail: { botId: "other" },
        }),
      );
      window.dispatchEvent(
        new CustomEvent("dash:always-allowed-changed", {
          detail: { botId: "bot_9" },
        }),
      );
      expect(
        await screen.findByText("Runs without asking · 2"),
      ).toBeInTheDocument();
      expect(window.mainApi.bots.listAlwaysAllowed).toHaveBeenCalledTimes(2);
    });

    it("shows a provider tool's remembered folders", async () => {
      window.mainApi.bots.listAlwaysAllowed = jest.fn().mockResolvedValue([
        {
          kind: "tool",
          provider: "gmail",
          tool: "read_email",
          folders: ["/Users/me/Inbox"],
        },
      ]);
      render(<BotDetail bot={editBot} providers={{}} onSave={jest.fn()} />);
      expect(await screen.findByText(/\/Users\/me\/Inbox/)).toBeInTheDocument();
    });

    it("a new (unsaved) bot doesn't look up remembered approvals", async () => {
      window.mainApi.bots.listAlwaysAllowed = jest.fn().mockResolvedValue([]);
      render(<BotDetail isCreating providers={{}} onSave={jest.fn()} />);
      await screen.findByLabelText("Use Gmail");
      expect(window.mainApi.bots.listAlwaysAllowed).not.toHaveBeenCalled();
    });
  });
});

describe("BotDetail (edit)", () => {
  const bot = {
    id: "bot_1",
    name: "A",
    instructions: "do it",
    provider: "anthropic",
    approvalPolicy: "ask",
    mcpServers: ["github"],
    schedules: [],
  };

  it("preserves id + attached servers", () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail bot={bot} providers={{}} onSave={onSave} />);
    // An attached-but-not-connected server still renders, checked, and is kept.
    expect(screen.getByLabelText("Use GitHub")).toBeChecked();
    // Mark the form changed (Save is disabled until it is); saved
    // instructions are trimmed, so the values checked below are unchanged.
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: {
          value:
            screen.getByPlaceholderText("Who this bot is and how it works.")
              .value + " ",
        },
      },
    );
    fireEvent.click(screen.getByText("Save"));
    const def = onSave.mock.calls[0][0];
    expect(def.id).toBe("bot_1");
    expect(def.mcpServers).toEqual(["github"]);
  });

  it("saving keeps changes made elsewhere since the form opened (only edited fields win)", async () => {
    // The form opened on Anthropic; since then the provider was switched to
    // the CLI elsewhere and a trigger was added on the team diagram.
    window.mainApi = {
      bots: {
        get: jest.fn().mockResolvedValue({
          ...bot,
          provider: "claude-code",
          subscriptions: [{ eventType: "bot:local/x[b2].completed" }],
        }),
      },
    };
    const onSave = jest.fn().mockResolvedValue({});
    render(
      <BotDetail
        bot={{ ...bot, subscriptions: [] }}
        providers={{}}
        onSave={onSave}
      />,
    );
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: { value: "do it better" },
      },
    );
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const saved = onSave.mock.calls[0][0];
    expect(window.mainApi.bots.get).toHaveBeenCalledWith("bot_1");
    expect(saved.instructions).toBe("do it better");
    expect(saved.provider).toBe("claude-code");
    expect(saved.subscriptions).toEqual([
      { eventType: "bot:local/x[b2].completed" },
    ]);
    delete window.mainApi;
  });
});

// "Run on events" → From: Another bot → Bot › Event (PRD US-010 / US-011 AC9).
// Team = the dashboard this bot belongs to (bot-teams TEAM-001).
// Bots view (TEAM-011): the inline Settings tab guards unsaved changes.
describe("BotDetail — onDirtyChange", () => {
  const existing = {
    id: "bot_1",
    name: "Inbox Watch",
    instructions: "Watch it",
    schedules: [],
  };

  it("reports dirty when a field changes, clean when it's changed back", () => {
    const onDirtyChange = jest.fn();
    render(
      <BotDetail
        bot={existing}
        providers={{}}
        onSave={jest.fn()}
        onDirtyChange={onDirtyChange}
      />,
    );
    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
    const nameInput = screen.getByPlaceholderText("e.g. PR Digest");
    fireEvent.change(nameInput, { target: { value: "Inbox Watch 2" } });
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    fireEvent.change(nameInput, { target: { value: "Inbox Watch" } });
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("is clean again after a successful save", async () => {
    const onDirtyChange = jest.fn();
    const onSave = jest.fn().mockResolvedValue({});
    render(
      <BotDetail
        bot={existing}
        providers={{}}
        onSave={onSave}
        onDirtyChange={onDirtyChange}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
  });
});

describe("BotDetail (a bot with no AI model of its own)", () => {
  const bot = {
    id: "bot_lead",
    name: "Daily Lead",
    instructions: "Lead the team",
    provider: null,
  };

  it("shows it runs on the default, Claude Code (CLI) — not an API key marked default", () => {
    render(
      <BotDetail
        bot={bot}
        providers={{
          p1: { type: "openai" },
          p2: { type: "anthropic", isDefaultForType: true },
        }}
        onSave={jest.fn()}
      />,
    );
    const select = modelSource();
    expect(select).toHaveValue("default");
    expect(
      screen.getByRole("option", {
        name: "Default — Claude Code (CLI) (from Settings › AI)",
      }),
    ).toBeInTheDocument();
  });

  it("no warning that runs fail, and keeps provider null on save", async () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(
      <BotDetail
        bot={bot}
        providers={{ p1: { type: "openai" } }}
        onSave={onSave}
      />,
    );
    expect(modelSource()).toHaveValue("default");
    expect(
      screen.getByRole("option", {
        name: "Default — Claude Code (CLI) (from Settings › AI)",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/runs fail until you choose one/i),
    ).not.toBeInTheDocument();
    // Mark the form changed (Save is disabled until it is); saved
    // instructions are trimmed, so the values checked below are unchanged.
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: {
          value:
            screen.getByPlaceholderText("Who this bot is and how it works.")
              .value + " ",
        },
      },
    );
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].provider).toBeNull();
  });

  it("saves an explicit choice when the user picks one", async () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(
      <BotDetail
        bot={bot}
        providers={{ p1: { type: "openai" } }}
        onSave={onSave}
      />,
    );
    fireEvent.change(modelSource(), {
      target: { value: "claude-code" },
    });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].provider).toBe("claude-code");
  });
});

describe("BotDetail (approval policy)", () => {
  it("offers Ask before every tool and explains what each policy does", () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(
      <BotDetail
        bot={{
          id: "b1",
          name: "Agenda",
          instructions: "x",
          provider: "claude-code",
        }}
        providers={{}}
        onSave={onSave}
      />,
    );
    // The board's buttons and its hint (DASH-313).
    const policy = screen.getByRole("group", { name: "Approval policy" });
    expect(
      within(policy).getByRole("button", { name: "Ask before writes" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByText(
        "Writes: editing files, moving tickets, commenting, pushing.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      within(policy).getByRole("button", { name: "Ask me every time" }),
    );
    expect(
      within(policy).getByRole("button", { name: "Ask me every time" }),
    ).toHaveAttribute("aria-pressed", "true");
    // Unattended keeps its own warning.
    fireEvent.click(within(policy).getByRole("button", { name: "Unattended" }));
    expect(screen.getByText(/Never asks, on any run/)).toBeInTheDocument();
    fireEvent.click(
      within(policy).getByRole("button", { name: "Ask me every time" }),
    );
    fireEvent.click(screen.getByText("Save"));
    expect(onSave.mock.calls[0][0].approvalPolicy).toBe("ask-every");
  });
});

describe("BotDetail (save feedback)", () => {
  const bot = {
    id: "bot_1",
    name: "Agenda",
    instructions: "Read the calendar.",
    provider: "claude-code",
  };
  const edit = () =>
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: { value: "Read today's calendar." },
      },
    );

  it("keeps Save disabled until something changes", () => {
    render(<BotDetail bot={bot} providers={{}} onSave={jest.fn()} />);
    expect(screen.getByText("Save")).toBeDisabled();
    edit();
    expect(screen.getByText("Save")).not.toBeDisabled();
  });

  it("says Saved after a successful save, until the next edit", async () => {
    const onSave = jest.fn().mockResolvedValue({ id: "bot_1" });
    render(<BotDetail bot={bot} providers={{}} onSave={onSave} />);
    edit();
    fireEvent.click(screen.getByText("Save"));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(screen.getByText("Save")).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "Agenda 2" },
    });
    expect(screen.queryByText("Saved")).toBeNull();
  });

  it("shows Saving… while saving", async () => {
    let finish;
    const onSave = jest.fn(() => new Promise((r) => (finish = r)));
    render(<BotDetail bot={bot} providers={{}} onSave={onSave} />);
    edit();
    fireEvent.click(screen.getByText("Save"));
    expect(screen.getByText("Saving…")).toBeDisabled();
    finish({});
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("shows a failed save next to the button, and keeps the changes", async () => {
    const onSave = jest
      .fn()
      .mockRejectedValue(new Error("invalid bot — name is required"));
    render(<BotDetail bot={bot} providers={{}} onSave={onSave} />);
    edit();
    fireEvent.click(screen.getByText("Save"));
    const msg = await screen.findByText("invalid bot — name is required");
    expect(msg.closest("[data-testid='bot-detail-footer']")).not.toBeNull();
    expect(screen.queryByText("Saved")).toBeNull();
    expect(screen.getByText("Save")).not.toBeDisabled();
  });
});

describe("BotDetail — Results (team-dashboards TD-001)", () => {
  const bot = {
    id: "bot_r",
    name: "Triage",
    instructions: "Find important emails",
    provider: "anthropic",
    approvalPolicy: "ask",
    mcpServers: [],
    schedules: [],
    publishes: [
      {
        name: "importantEmails",
        label: "Important emails",
        description: "Need a reply today",
      },
    ],
  };
  const renderEdit = (b = bot) => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail bot={b} providers={{}} onSave={onSave} />);
    return onSave;
  };

  it("explains results when the bot has none", () => {
    renderEdit({ ...bot, publishes: [] });
    expect(screen.getAllByText("Results it reports")[0]).toBeInTheDocument();
    expect(
      screen.getByText(/doesn.t report any results yet/),
    ).toBeInTheDocument();
  });

  it("adds a result named from its label and saves it", () => {
    const onSave = renderEdit({ ...bot, publishes: [] });
    expect(screen.getByText("Add result")).toBeDisabled();
    fireEvent.change(
      screen.getByPlaceholderText("Result, e.g. Important emails"),
      {
        target: { value: "Important emails" },
      },
    );
    fireEvent.change(screen.getByPlaceholderText("What it holds (optional)"), {
      target: { value: "Need a reply today" },
    });
    fireEvent.click(screen.getByText("Add result"));
    expect(screen.getByText("importantEmails")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Save"));
    expect(onSave.mock.calls[0][0].publishes).toEqual([
      {
        name: "importantEmails",
        label: "Important emails",
        description: "Need a reply today",
      },
    ]);
  });

  it("numbers a second result with the same label", () => {
    const onSave = renderEdit();
    fireEvent.change(
      screen.getByPlaceholderText("Result, e.g. Important emails"),
      {
        target: { value: "Important emails" },
      },
    );
    fireEvent.click(screen.getByText("Add result"));
    fireEvent.click(screen.getByText("Save"));
    expect(onSave.mock.calls[0][0].publishes.map((p) => p.name)).toEqual([
      "importantEmails",
      "importantEmails2",
    ]);
  });

  it("renaming a result keeps its name, so wired widgets keep working", () => {
    const onSave = renderEdit();
    fireEvent.change(screen.getByDisplayValue("Important emails"), {
      target: { value: "Priority mail" },
    });
    fireEvent.click(screen.getByText("Save"));
    expect(onSave.mock.calls[0][0].publishes).toEqual([
      {
        name: "importantEmails",
        label: "Priority mail",
        description: "Need a reply today",
      },
    ]);
  });

  it("removes a result", () => {
    const onSave = renderEdit();
    fireEvent.click(screen.getByLabelText("Remove result Important emails"));
    fireEvent.click(screen.getByText("Save"));
    expect(onSave.mock.calls[0][0].publishes).toEqual([]);
  });
});

describe("BotDetail — Dash team role (CRE-011)", () => {
  it("has no Team, Schedule or events", () => {
    render(
      <BotDetail
        bot={{
          id: "b_scout",
          name: "Scout",
          system: "dash-team",
          role: "scout",
          instructions: "Look things up.",
          provider: "claude-code",
          schedules: [],
          subscriptions: [],
        }}
        providers={{}}
        onSave={jest.fn()}
      />,
    );
    expect(screen.getByDisplayValue("Scout")).toBeInTheDocument();
    expect(screen.queryByLabelText("Team")).toBeNull();
    expect(screen.queryByText("Schedule")).toBeNull();
    expect(screen.queryByText("Runs on events")).toBeNull();
  });
});

describe("BotDetail — Settings › AI defaults", () => {
  const reasoning = {
    levels: ["low", "medium", "high", "xhigh", "max"],
    recommended: "medium",
  };
  const MODELS = [
    { value: "claude-opus-5-5", label: "Claude Opus 5.5", tier: "deep" },
    { value: "claude-haiku-5-5", label: "Claude Haiku 5.5", tier: "fast" },
  ].map((m) => ({ ...m, reasoning }));
  const EVERYDAY = {
    id: "apr_1",
    name: "Everyday",
    provider: null,
    model: "claude-opus-5-5",
    thinking: "max",
    answerLength: "short",
  };
  const limits = {
    steps: 25,
    createSteps: 80,
    costPerRun: 1,
    minutes: 20,
    perBot: 10,
  };
  beforeEach(() => {
    window.mainApi = {
      bots: {
        getSettings: jest.fn(async () => ({
          aiResolved: {
            backend: "api",
            profiles: [EVERYDAY],
            defaults: {
              bots: { model: "claude-haiku-5-5", style: "brief" },
              leads: { model: null, style: null },
            },
            limits,
          },
        })),
      },
      llm: { listModels: jest.fn(async () => ({ models: MODELS })) },
    };
  });
  afterEach(() => {
    delete window.mainApi;
  });

  const fill = () => {
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "Weekend Weather" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: { value: "Post the weekend forecast." },
      },
    );
  };

  it("a new bot starts on the defaults and says where they come from", async () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail isCreating providers={{}} onSave={onSave} />);
    openMore();
    expect(
      await screen.findByRole("option", {
        name: "Default — Anthropic API key (from Settings › AI)",
      }),
    ).toBeInTheDocument();
    expect(
      // Its job's default, first in the one model list (the board's words;
      // the model it is shows under it in dash-react's picker).
      await screen.findByRole("option", {
        name: "Default (from Settings › AI models)",
      }),
    ).toBeInTheDocument();
    // What it gets from Settings › AI (an older "Brief") shows.
    await waitFor(() =>
      expect(screen.getByLabelText("How much it thinks")).toHaveValue("low"),
    );
    expect(screen.getByLabelText("Answer length")).toHaveValue("short");
    expect(
      screen.getByText("Uses your Bots default: Haiku 5.5."),
    ).toBeInTheDocument();
    // Max turns starts on Settings › AI's 25.
    expect(screen.getByTestId("stepper-value")).toHaveTextContent("25");
    expect(screen.getByText("Dash default")).toBeInTheDocument();
    expect(screen.getByLabelText("Cost per run")).toHaveAttribute(
      "placeholder",
      "Default · $1",
    );
    fill();
    fireEvent.click(screen.getByText("Create bot"));
    const def = onSave.mock.calls[0][0];
    expect(def.provider).toBeNull();
    expect(def.model).toBeNull();
    expect(def).toMatchObject({
      style: null,
      thinking: null,
      answerLength: null,
      aiProfile: null,
    });
    expect(def.runLimits).toEqual({});
  });

  it("a bot can have its own thinking, answer length and run limits", async () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail isCreating providers={{}} onSave={onSave} />);
    openMore();
    await waitFor(() =>
      expect(screen.getByLabelText("How much it thinks")).toHaveValue("low"),
    );
    fill();
    fireEvent.change(screen.getByLabelText("How much it thinks"), {
      target: { value: "xhigh" },
    });
    // 25 → 60 in steps of 5.
    for (let i = 0; i < 7; i++)
      fireEvent.click(screen.getByLabelText("More turns"));
    expect(screen.getByTestId("stepper-value")).toHaveTextContent("60");
    fireEvent.change(screen.getByLabelText("Cost per run"), {
      target: { value: "$2.50" },
    });
    // Not a whole number: ignored, so the default stays.
    fireEvent.change(screen.getByLabelText("Minutes"), {
      target: { value: "1.5" },
    });
    fireEvent.click(screen.getByText("Create bot"));
    const def = onSave.mock.calls[0][0];
    expect(def).toMatchObject({ thinking: "xhigh", answerLength: null });
    expect(def.runLimits).toEqual({ steps: 60, costPerRun: 2.5 });
  });

  const pickProfile = (value) =>
    fireEvent.change(screen.getByLabelText("Provider profile"), {
      target: { value },
    });

  it("a provider profile sets the model, thinking and answers, greyed", async () => {
    const onSave = jest.fn().mockResolvedValue({});
    const bot = {
      id: "b1",
      name: "Helper",
      instructions: "Help.",
      model: "claude-haiku-5-5",
      style: "thorough",
    };
    render(<BotDetail bot={bot} providers={{}} onSave={onSave} />);
    openMore();
    await screen.findByRole("option", { name: "Everyday" });
    expect(screen.getByLabelText("How much it thinks")).toHaveValue("high");
    pickProfile("apr_1");
    for (const [label, value] of [
      ["Model", "claude-opus-5-5"],
      ["How much it thinks", "max"],
      ["Answer length", "short"],
      ["Model source", "default"],
    ]) {
      expect(screen.getByLabelText(label)).toHaveValue(value);
      expect(screen.getByLabelText(label)).toBeDisabled();
    }
    // Back to no profile: its own choices are still there.
    pickProfile("");
    expect(screen.getByLabelText("Model")).toHaveValue("claude-haiku-5-5");
    expect(screen.getByLabelText("How much it thinks")).toHaveValue("high");
    pickProfile("apr_1");
    fireEvent.click(screen.getByText("Save"));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      aiProfile: "apr_1",
      provider: null,
      model: null,
      style: null,
      thinking: null,
      answerLength: null,
    });
  });

  it("a deleted provider profile says so", async () => {
    const bot = { id: "b1", name: "H", instructions: "x", aiProfile: "gone" };
    render(<BotDetail bot={bot} providers={{}} onSave={jest.fn()} />);
    expect(
      await screen.findByRole("option", { name: "A deleted provider profile" }),
    ).toBeInTheDocument();
  });
});

describe("BotDetail — Claude connectors", () => {
  const sources = [
    {
      name: "Google Calendar",
      type: "claude-connector",
      connector: true,
      server: "claude.ai Google Calendar",
      status: "connected",
      running: true,
      toolCount: 9,
      declared: true,
      tools: ["list_events", "get_event"],
    },
  ];
  const withBackend = (backend) => {
    window.mainApi = {
      bots: {
        listToolSources: jest.fn().mockResolvedValue(sources),
        getSettings: jest.fn(async () => ({
          aiResolved: {
            backend,
            defaults: { bots: { model: null, style: null } },
            limits: {
              steps: 25,
              createSteps: 80,
              costPerRun: 1,
              minutes: 20,
              perBot: null,
            },
          },
        })),
      },
    };
  };
  afterEach(() => {
    delete window.mainApi;
  });
  const bot = {
    id: "bot_1",
    name: "Agenda",
    instructions: "List today's meetings.",
    provider: null,
    mcpServers: ["Google Calendar"],
  };

  it("shows as a Claude connector, with no warning on the subscription", async () => {
    withBackend("subscription");
    render(<BotDetail bot={bot} providers={{}} onSave={jest.fn()} />);
    expect(await screen.findByLabelText("Use Google Calendar")).toBeChecked();
    expect(screen.getByText(/· LLM connector/)).toBeInTheDocument();
    expect(
      screen.queryByText(
        /only works when this bot runs on your Claude subscription/,
      ),
    ).toBeNull();
  });

  it("on the API key: warned, with a one-click fix", async () => {
    withBackend("api");
    render(<BotDetail bot={bot} providers={{}} onSave={jest.fn()} />);
    expect(
      await screen.findByText(
        /Google Calendar is a Claude connector\. It only works when this bot runs on your Claude subscription, and this bot runs on your API key\./,
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("Run this bot on my Claude subscription"));
    await waitFor(() =>
      expect(
        screen.queryByText(
          /only works when this bot runs on your Claude subscription/,
        ),
      ).toBeNull(),
    );
  });

  it("on the API key a connector can't be picked; on the subscription it can", async () => {
    withBackend("api");
    const { unmount } = render(
      <BotDetail
        bot={{ ...bot, mcpServers: [] }}
        providers={{}}
        onSave={jest.fn()}
      />,
    );
    expect(
      await screen.findByText("Needs your Claude subscription"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Use Google Calendar")).toBeDisabled();
    unmount();
    withBackend("subscription");
    render(
      <BotDetail
        bot={{ ...bot, mcpServers: [] }}
        providers={{}}
        onSave={jest.fn()}
      />,
    );
    expect(await screen.findByText("Connected · 9 tools")).toBeInTheDocument();
    expect(screen.getByLabelText("Use Google Calendar")).not.toBeDisabled();
  });
});

describe("BotDetail — a copy of another bot", () => {
  const initial = {
    name: "Morning Inbox (Life HQ)",
    instructions: "List what needs a reply.",
    engine: "claude-agent",
    approvalPolicy: "ask",
    schedules: [{ cron: "0 7 * * 1-5", prompt: "" }],
    modelSelection: "pinned",
    allowedTools: ["search_threads"],
    workspaceId: "7",
  };
  it("starts from the copy and creates a new bot with it", () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(
      <BotDetail
        isCreating
        initial={initial}
        defaultWorkspaceId="7"
        providers={{}}
        onSave={onSave}
      />,
    );
    expect(screen.getByPlaceholderText("e.g. PR Digest")).toHaveValue(
      "Morning Inbox (Life HQ)",
    );
    expect(
      screen.getByPlaceholderText("Who this bot is and how it works."),
    ).toHaveValue("List what needs a reply.");
    fireEvent.click(screen.getByText("Create bot"));
    const saved = onSave.mock.calls[0][0];
    expect(saved.id).toBeUndefined();
    expect(saved).toMatchObject({
      name: "Morning Inbox (Life HQ)",
      engine: "claude-agent",
      modelSelection: "pinned",
      allowedTools: ["search_threads"],
      schedules: [{ cron: "0 7 * * 1-5", prompt: "" }],
    });
  });
});

// Test the form before it's saved (bot-test-run).
describe("BotDetail — Test", () => {
  const SAMPLE = { at: "t", answer: '{"deals":[]}', results: [], shape: {} };
  let resolveTest;
  beforeEach(() => {
    window.mainApi = {
      bots: {
        test: jest.fn(
          () =>
            new Promise((r) => {
              resolveTest = r;
            }),
        ),
        stop: jest.fn(),
        onStream: jest.fn(() => "s1"),
        removeListener: jest.fn(),
        listApprovals: jest.fn().mockResolvedValue([]),
        onApprovalsChanged: jest.fn(() => "a1"),
      },
    };
  });
  afterEach(() => {
    delete window.mainApi;
  });

  const fill = () => {
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "Deal Finder" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: { value: "Find three deals. Answer with JSON." },
      },
    );
  };

  it("tests the unsaved form, shows what came back, and Create keeps the sample", async () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail isCreating providers={{}} onSave={onSave} />);
    expect(screen.getByText("Test")).toBeDisabled();
    fill();
    fireEvent.change(screen.getByPlaceholderText(/What to ask it/), {
      target: { value: "Only knives" },
    });
    fireEvent.click(screen.getByText("Test"));
    const [definition, opts] = window.mainApi.bots.test.mock.calls[0];
    expect(definition).toMatchObject({
      name: "Deal Finder",
      instructions: "Find three deals. Answer with JSON.",
    });
    expect(definition.id).toBeUndefined();
    expect(opts.prompt).toBe("Only knives");
    expect(opts.testId).toMatch(/^test-[a-z0-9]{6,40}$/);
    expect(screen.getByText("Testing…")).toBeDisabled();
    expect(screen.getByText("Testing Deal Finder…")).toBeInTheDocument();
    await act(async () => {
      resolveTest({
        status: "completed",
        answer: '{"deals":[]}',
        shape: { kind: "json", top: "object", fields: [] },
        sample: SAMPLE,
      });
    });
    expect(screen.getByText("What Deal Finder returned")).toBeInTheDocument();
    expect(screen.getByText("Test again")).not.toBeDisabled();
    fireEvent.click(screen.getByText("Create bot"));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].sample).toEqual(SAMPLE);
  });

  it("Create is on without a test; Test is offered and an edit after it says so (John, 2026-12-15)", async () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail isCreating providers={{}} onSave={onSave} />);
    fill();
    expect(screen.getByText("Create bot")).not.toBeDisabled();
    expect(screen.queryByTestId("bot-test-note")).toBeNull();
    fireEvent.click(screen.getByText("Test"));
    await act(async () => {
      resolveTest({ status: "failed", error: "Web search isn't connected" });
    });
    expect(screen.getByText("Didn't finish")).toBeInTheDocument();
    expect(screen.getByText("Create bot")).not.toBeDisabled();
    fireEvent.click(screen.getAllByText("Test again")[0]);
    await act(async () => {
      resolveTest({ status: "completed", answer: "ok", sample: SAMPLE });
    });
    expect(screen.getByText("Create bot")).not.toBeDisabled();
    expect(screen.queryByTestId("bot-test-note")).toBeNull();
    // An edit after the test says so; Create stays on.
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "Deal Finder 2" },
    });
    expect(screen.getByText("Create bot")).not.toBeDisabled();
    expect(screen.getByTestId("bot-test-note")).toHaveTextContent(
      "Changed since its test.",
    );
  });

  it("a saved bot has no Test it: its jobs are the proof (DASH-313)", () => {
    const bot = { id: "b1", name: "Digest", instructions: "Sum up the week." };
    render(<BotDetail bot={bot} providers={{}} onSave={jest.fn()} />);
    expect(screen.queryByTestId("bot-test")).toBeNull();
    expect(screen.queryByText("Test")).toBeNull();
  });

  it("a later test that doesn't finish keeps the last good sample", async () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail isCreating providers={{}} onSave={onSave} />);
    fill();
    fireEvent.click(screen.getByText("Test"));
    await act(async () => {
      resolveTest({
        status: "completed",
        answer: "{}",
        shape: { kind: "json", top: "object", fields: [] },
        sample: SAMPLE,
      });
    });
    fireEvent.click(screen.getByText("Test again"));
    await act(async () => {
      resolveTest({ status: "stopped" });
    });
    expect(screen.getByText("Stopped")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Create bot"));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].sample).toEqual(SAMPLE);
  });

  it("a new bot's form closed before Create is kept, as it stands", () => {
    const onLeave = jest.fn();
    const { unmount } = render(
      <BotDetail
        isCreating
        providers={{}}
        onSave={jest.fn()}
        onLeave={onLeave}
      />,
    );
    fill();
    unmount();
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onLeave.mock.calls[0][0]).toMatchObject({
      name: "Deal Finder",
      instructions: "Find three deals. Answer with JSON.",
    });
  });

  it("once created, closing it keeps nothing", async () => {
    const onLeave = jest.fn();
    const onSave = jest.fn().mockResolvedValue({});
    const { unmount } = render(
      <BotDetail isCreating providers={{}} onSave={onSave} onLeave={onLeave} />,
    );
    fill();
    fireEvent.click(screen.getByText("Test"));
    await act(async () => {
      resolveTest({ status: "completed", answer: "ok", sample: SAMPLE });
    });
    fireEvent.click(screen.getByText("Create bot"));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    unmount();
    expect(onLeave).not.toHaveBeenCalled();
  });

  it("a lead has no Test: it's asked in its conversation", () => {
    render(
      <BotDetail
        bot={{ id: "lead_1", name: "Lead", role: "lead", instructions: "" }}
        providers={{}}
        onSave={jest.fn()}
      />,
    );
    expect(screen.queryByText("Test")).toBeNull();
    expect(screen.queryByLabelText("Test it with (optional)")).toBeNull();
  });
});

describe("BotDetail — Strict: only what's listed (DASH-116)", () => {
  afterEach(() => {
    delete window.mainApi;
  });
  const fill = () => {
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "PR Bot" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: { value: "Open the PR." },
      },
    );
  };

  it("left alone, the bot keeps its team's default (nothing saved)", () => {
    const onSave = jest.fn().mockResolvedValue({});
    render(<BotDetail isCreating providers={{}} onSave={onSave} />);
    expect(
      within(screen.getByTestId("bot-strict")).getByRole("switch", {
        name: "Strict: refuse other commands and files",
      }),
    ).toBeInTheDocument();
    fill();
    fireEvent.click(screen.getByText("Create bot"));
    expect(onSave.mock.calls[0][0].strict).toBeUndefined();
  });

  it("shows its team's default, and saves the switch once turned", async () => {
    window.mainApi = {
      bots: { getTeamSettings: jest.fn(async () => ({ strictBots: true })) },
    };
    const onSave = jest.fn().mockResolvedValue({});
    render(
      <BotDetail
        isCreating
        providers={{}}
        onSave={onSave}
        initial={{ workspaceId: "7", name: "", instructions: "" }}
      />,
    );
    const box = screen.getByTestId("bot-strict");
    const sw = within(box).getByRole("switch");
    await waitFor(() => expect(sw).toBeChecked());
    expect(box).toHaveTextContent(
      "On because its team uses the standard handoff",
    );
    fireEvent.click(sw);
    fill();
    fireEvent.click(screen.getByText("Create bot"));
    expect(onSave.mock.calls[0][0].strict).toBe(false);
  });
});

// Its schedule, events and team are set on the Workflow and the Team page
// (DASH-338), not in this form.
describe("BotDetail — what it leaves alone", () => {
  const bot = {
    id: "b",
    name: "Morning",
    instructions: "Do it",
    workspaceId: 7,
    schedules: [
      { cron: "*/10 * * * *", prompt: "Look" },
      { cron: "0 9 1 * *", prompt: "Report" },
    ],
    subscriptions: [
      { eventType: "bot:local/a[a].completed", note: "go", when: "x" },
    ],
    whilePaused: "drop",
  };

  it("saving another change keeps every schedule, event and the pause rule", async () => {
    const onSave = jest.fn();
    render(<BotDetail bot={bot} providers={{}} onSave={onSave} />);
    expect(screen.queryByText("Schedule")).toBeNull();
    expect(screen.queryByText("Runs on events")).toBeNull();
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Evening" },
    });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      name: "Evening",
      workspaceId: "7",
      schedules: bot.schedules,
      subscriptions: bot.subscriptions,
      whilePaused: "drop",
    });
  });

  it("a new bot joins the dashboard it's made from, with no schedule or events", async () => {
    const onSave = jest.fn();
    render(
      <BotDetail
        isCreating
        providers={{}}
        defaultWorkspaceId={7}
        onSave={onSave}
      />,
    );
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "New" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("Who this bot is and how it works."),
      {
        target: { value: "Do it" },
      },
    );
    fireEvent.click(screen.getByText("Create bot"));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      workspaceId: "7",
      schedules: [],
      subscriptions: [],
      whilePaused: "queue",
    });
  });
});
