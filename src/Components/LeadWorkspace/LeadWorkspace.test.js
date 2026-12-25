/**
 * LeadWorkspace (lead-workspace release 2): opens on the lead you picked;
 * the switcher lists leads and lone bots; each lead shows only its own
 * conversations; asking opens the conversation with that lead; the right
 * column shows outputs and what each bot did.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";

// The app's widget registry: what a reused widget's steps list (tests set it).
const mockRegistry = { map: {} };
jest.mock("../../ComponentManager", () => ({
  ComponentManager: {
    componentMap: () => mockRegistry.map,
    config: (id) => (mockRegistry.map[id] ? { ...mockRegistry.map[id] } : null),
  },
}));

jest.mock("@trops/dash-react", () => {
  const actual = jest.requireActual("@trops/dash-react");
  return {
    ...actual,
    // The real Modal portals and animates; the content is what's tested.
    Modal: ({ children }) => <div data-testid="modal">{children}</div>,
  };
});

// Connect new opens the providers screen: not what's tested here.
jest.mock("../Settings/sections/ProvidersSection", () => ({
  ProvidersSection: () => <div data-testid="providers-section" />,
}));

let mockAskProps = null;
// Conversations the Planner is still answering in (tests set it).
const mockAsking = new Set();
jest.mock("../Create/AskStep", () => ({
  isAsking: (id) => mockAsking.has(id),
  AskStep: (props) => {
    mockAskProps = props;
    return (
      <div data-testid="ask-step">
        {props.recentId ? `thread ${props.recentId}` : `new: ${props.question}`}
      </div>
    );
  },
}));
jest.mock("../Bots/BotChat", () => ({
  BotChat: ({ bot }) => <div data-testid="bot-chat">chat with {bot.name}</div>,
}));
let mockApprovals = [];
jest.mock("../AppPages/useAllBots", () => ({
  useAllBots: () => ({
    approvals: mockApprovals,
    bots: [
      {
        id: "lead_7",
        role: "lead",
        name: "Kitchen Sink Lead",
        workspaceId: "7",
      },
      { id: "b1", name: "Inbox Watch", workspaceId: "7" },
      { id: "w1", name: "Word Keeper", workspaceId: null },
    ],
    dashTeam: [
      { id: "d_p", role: "planner", name: "Planner" },
      { id: "d_s", role: "scout", name: "Scout" },
      { id: "d_l", role: "dashlead", name: "Dash Lead" },
      { id: "d_b", role: "builder", name: "Builder" },
      { id: "d_c", role: "checker", name: "Checker" },
    ],
    statusOf: () => "Idle",
  }),
}));
let mockLeadsLoaded = true;
jest.mock("../AiAssistant/components/RecipientPicker", () => ({
  useTeamLeads: () => ({
    loaded: mockLeadsLoaded,
    leads: [
      {
        botId: "lead_7",
        leadName: "Kitchen Sink Lead",
        dashboardId: "7",
        dashboardName: "Kitchen Sink",
        dashboardLabel: "Kitchen Sink",
      },
    ],
  }),
}));

// Which widget a Change with AI is about (release 6c): set per test.
let mockWidgetTarget = { status: "none", target: null, mode: null, usedOn: [] };
jest.mock("./useWidgetTarget", () => ({
  useWidgetTarget: (widget) =>
    widget
      ? mockWidgetTarget
      : { status: "none", target: null, mode: null, usedOn: [] },
}));

import { LeadWorkspace } from "./LeadWorkspace";
import { AppContext } from "../../Context/App/AppContext";

// A new conversation as the start asks it (one place to start): a card's
// example goes in the box, then Ask.
// (A dashboard or a bot card opens its ways — "make it in Create".)
function askStarter(example = "A widget that shows my calendar") {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(example) }));
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
}
import { WorkspaceSide } from "./WorkspaceSide";

beforeEach(() => {
  mockAskProps = null;
  mockApprovals = [];
  mockLeadsLoaded = true;
  window.mainApi = {
    bots: {
      listCreateRecent: jest.fn().mockResolvedValue([
        {
          id: "q1",
          kind: "question",
          title: "Anything urgent?",
          with: "lead:lead_7",
          updatedAt: "2026-10-28T09:00:00Z",
        },
        {
          id: "q2",
          kind: "question",
          title: "Do I have a clock?",
          with: "role:dashlead",
          updatedAt: "2026-10-28T08:00:00Z",
        },
      ]),
      onCreateRecent: jest.fn(() => 1),
      saveCreateRecent: jest.fn().mockResolvedValue({ id: "q_new" }),
      getCreateRecent: jest.fn().mockResolvedValue(null),
      listApprovals: jest.fn().mockResolvedValue([]),
      listDashTeam: jest.fn().mockResolvedValue([]),
      onApprovalsChanged: jest.fn(() => 2),
      onStream: jest.fn(() => 3),
      getRuns: jest.fn().mockResolvedValue([
        {
          trigger: "schedule",
          status: "completed",
          endedAt: "2026-10-28T19:46:00Z",
          output: "TICK",
        },
      ]),
      onRunActive: jest.fn(() => 4),
      removeListener: jest.fn(),
    },
  };
});
afterEach(() => {
  delete window.mainApi;
});

test("opens on the lead you picked, with only its own conversations", async () => {
  render(
    <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
  );
  expect(screen.getByTestId("workspace-switcher")).toHaveTextContent(
    "Kitchen Sink Lead",
  );
  expect(await screen.findByText("Anything urgent?")).toBeInTheDocument();
  expect(screen.queryByText("Do I have a clock?")).toBeNull();
  // It starts on a new conversation with that lead.
  expect(screen.getByTestId("workspace-start")).toHaveTextContent(
    "Ask Kitchen Sink Lead",
  );
});

describe("All conversations (the left nav's Conversations)", () => {
  test("every lead's conversations, each saying whose; opening one goes on with its lead", async () => {
    render(
      <LeadWorkspace
        request={{ key: "role:dashlead", all: true }}
        onClose={jest.fn()}
      />,
    );
    const switcher = screen.getByTestId("workspace-switcher");
    expect(switcher).toHaveTextContent("All conversations");
    expect(await screen.findByText("Anything urgent?")).toBeInTheDocument();
    expect(screen.getByText("Do I have a clock?")).toBeInTheDocument();
    const rows = screen.getAllByTestId("workspace-thread");
    expect(rows[0]).toHaveTextContent("Kitchen Sink Lead");
    expect(rows[1]).toHaveTextContent("Dash Lead");
    expect(switcher).toHaveTextContent("Every lead · 2 conversations");
    // A new one starts with the Dash Lead, and says so.
    expect(screen.getByTestId("workspace-start")).toHaveTextContent(
      "What should we make?",
    );
    expect(
      screen.getByRole("button", { name: "+ New conversation with Dash Lead" }),
    ).toBeInTheDocument();
    fireEvent.click(within(rows[0]).getByText("Anything urgent?"));
    expect(screen.getByTestId("ask-step")).toHaveTextContent("thread q1");
    await waitFor(() => expect(mockAskProps.recipient.botId).toBe("lead_7"));
    // Recents still shows all of them; a new one now goes to that lead.
    expect(screen.getByText("Do I have a clock?")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "+ New conversation with Kitchen Sink Lead",
      }),
    ).toBeInTheDocument();
  });

  test("the lead box: All conversations, or one lead's", async () => {
    render(
      <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
    );
    await screen.findByText("Anything urgent?");
    expect(screen.queryByText("Do I have a clock?")).toBeNull();
    fireEvent.click(screen.getByTestId("workspace-switcher"));
    // Each lead's count; a bot with none shows nothing.
    expect(
      screen.getByRole("button", {
        name: "Kitchen Sink Lead, 1 conversation (current)",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Dash Lead, 1 conversation" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Word Keeper" })).toBeNull();
    expect(
      within(screen.getByTestId("workspace-switcher-all")).getByText(
        "2 conversations · newest first",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId("workspace-switcher-all")).getByText(
        "All conversations",
      ),
    );
    expect(screen.getByTestId("workspace-switcher")).toHaveTextContent(
      "All conversations",
    );
    expect(screen.getByText("Do I have a clock?")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("workspace-switcher"));
    fireEvent.click(
      within(screen.getByTestId("workspace-switcher-menu")).getByText(
        "Kitchen Sink Lead",
      ),
    );
    expect(screen.getByTestId("workspace-switcher")).toHaveTextContent(
      "Kitchen Sink Lead",
    );
    expect(screen.queryByText("Do I have a clock?")).toBeNull();
  });
});

test("the switcher lists the Dash Lead and dashboard leads (no lone bots, DASH-341); switching follows", async () => {
  render(
    <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
  );
  fireEvent.click(screen.getByTestId("workspace-switcher"));
  const menu = screen.getByTestId("workspace-switcher-menu");
  expect(within(menu).getByText("Team leads")).toBeInTheDocument();
  // You talk only to leads (DASH-341): a bot on no dashboard isn't listed.
  expect(within(menu).queryByText("Bots on no dashboard")).toBeNull();
  expect(
    within(menu).queryByRole("button", { name: "Word Keeper" }),
  ).toBeNull();
  // A bot on a dashboard is never a row of its own: it's listed under its
  // lead.
  expect(
    within(menu).queryByRole("button", { name: "Inbox Watch" }),
  ).toBeNull();
  const teamLine = within(menu).getByText(
    /^Kitchen Sink · Team: .*Inbox Watch/,
  );
  // Cut short when long: hovering shows all of it.
  expect(teamLine).toHaveAttribute("title", teamLine.textContent);
  fireEvent.click(within(menu).getByText("Dash Lead"));
  expect(screen.getByTestId("workspace-switcher")).toHaveTextContent(
    "Dash Lead",
  );
  expect(await screen.findByText("Do I have a clock?")).toBeInTheDocument();
  expect(screen.queryByText("Anything urgent?")).toBeNull();
});

test("asking starts a conversation with that lead, its team's approvals with it", () => {
  render(
    <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
  );
  fireEvent.change(
    screen.getByRole("textbox", { name: "Ask Kitchen Sink Lead" }),
    {
      target: { value: "Anything urgent?" },
    },
  );
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
  expect(screen.getByTestId("ask-step")).toHaveTextContent(
    "new: Anything urgent?",
  );
  expect(mockAskProps.recipient.botId).toBe("lead_7");
  expect(mockAskProps.hideTo).toBe(true);
  expect(mockAskProps.approvalBots.map((b) => b.id)).toEqual(["lead_7", "b1"]);
});

test("a starter asks it straight away; a thread reopens", async () => {
  render(
    <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Ask Inbox Watch to run now" }),
  );
  expect(screen.getByTestId("ask-step")).toHaveTextContent(
    "new: Ask Inbox Watch to run now",
  );
  fireEvent.click(await screen.findByText("Anything urgent?"));
  expect(screen.getByTestId("ask-step")).toHaveTextContent("thread q1");
});

describe("deleting conversations from Recents (conversation cleanup, frames 3.1–3.3)", () => {
  afterEach(() => mockAsking.clear());

  test("… › Delete conversation, confirmed: the open one closes and it's removed", async () => {
    window.mainApi.bots.removeCreateRecent = jest
      .fn()
      .mockResolvedValue({ ok: true });
    render(
      <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
    );
    fireEvent.click(await screen.findByText("Anything urgent?"));
    expect(screen.getByTestId("ask-step")).toHaveTextContent("thread q1");
    const row = screen.getByTestId("workspace-thread");
    fireEvent.click(
      within(row).getByRole("button", { name: "Conversation options" }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Delete conversation/ }),
    );
    expect(
      screen.getByText(/Its messages and plan are removed from this computer/),
    ).toHaveTextContent(
      "The open one closes and you start a new conversation.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(window.mainApi.bots.removeCreateRecent).toHaveBeenCalledWith(
        "q1",
        {
          deleteGoals: false,
        },
      ),
    );
    expect(screen.getByTestId("workspace-start")).toBeInTheDocument();
  });

  test("a conversation that started a job: the job is listed and deleted with it (jobs ledger, frame 8)", async () => {
    window.mainApi.bots.removeCreateRecent = jest
      .fn()
      .mockResolvedValue({ ok: true });
    window.mainApi.goals = {
      forConversation: jest.fn(async (id) =>
        id === "q1"
          ? [
              {
                id: "goal_abc123",
                title: "Fix the Recents menu",
                tasks: [{ id: "task_1" }, { id: "task_2" }],
              },
            ]
          : [],
      ),
    };
    render(
      <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
    );
    await screen.findByText("Anything urgent?");
    const row = screen.getByTestId("workspace-thread");
    fireEvent.click(
      within(row).getByRole("button", { name: "Conversation options" }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Delete conversation/ }),
    );
    expect(
      await screen.findByText("Delete this conversation and its job?"),
    ).toBeInTheDocument();
    const list = screen.getByTestId("recents-delete-goals");
    expect(list).toHaveTextContent(
      "Job “Fix the Recents menu”: 2 tasks and their records",
    );
    expect(list).toHaveTextContent("What the bots learned");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(window.mainApi.bots.removeCreateRecent).toHaveBeenCalledWith(
        "q1",
        {
          deleteGoals: true,
        },
      ),
    );
    delete window.mainApi.goals;
  });

  test("Delete clicked before the job lookup answers still deletes the jobs", async () => {
    window.mainApi.bots.removeCreateRecent = jest
      .fn()
      .mockResolvedValue({ ok: true });
    let answer = () => {};
    window.mainApi.goals = {
      forConversation: jest.fn(
        () =>
          new Promise((resolve) => {
            answer = () =>
              resolve([{ id: "goal_late01", title: "Late", tasks: [] }]);
          }),
      ),
    };
    render(
      <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
    );
    await screen.findByText("Anything urgent?");
    const row = screen.getByTestId("workspace-thread");
    fireEvent.click(
      within(row).getByRole("button", { name: "Conversation options" }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Delete conversation/ }),
    );
    // Delete before the lookup answers: it waits, then deletes the goals too.
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(window.mainApi.bots.removeCreateRecent).not.toHaveBeenCalled();
    answer();
    await waitFor(() =>
      expect(window.mainApi.bots.removeCreateRecent).toHaveBeenCalledWith(
        "q1",
        { deleteGoals: true },
      ),
    );
    delete window.mainApi.goals;
  });

  test("Select: one still answering can't be ticked, and says why", async () => {
    mockAsking.add("q1");
    window.mainApi.bots.removeCreateRecent = jest.fn();
    render(
      <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
    );
    await screen.findByText("Anything urgent?");
    fireEvent.click(screen.getByTestId("workspace-recents-select"));
    const pick = screen.getByTestId("workspace-thread-pick");
    expect(within(pick).getByRole("checkbox")).toBeDisabled();
    expect(pick).toHaveTextContent("Running");
    expect(
      screen.getByText(
        "“Anything urgent?” is still working on an answer. Stop it first to delete it.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });
});

test("a bot on no dashboard has no conversation (DASH-341): no chat with it", () => {
  render(<LeadWorkspace request={{ key: "bot:w1" }} onClose={jest.fn()} />);
  expect(screen.queryByText("chat with Word Keeper")).toBeNull();
});

// A plan whose one widget went through the steps: nothing ticked in step 2,
// the List look in step 4.
const readsOnly = (plan) => ({
  ...plan,
  pieces: [
    {
      ...plan.pieces[0],
      changes: [],
      // Built step by step: the build holds it to these choices.
      chosen: true,
      look: { id: "list", options: expect.any(Object) },
      whenEmpty: "Nothing to show",
    },
  ],
});

// The wizard's steps 2, 3 and 4, as proposed (the List look), to Review &
// build.
function throughSteps(msg, i, api) {
  for (const next of [
    "Next: talks to",
    "Next: looks",
    "Use List",
    "Next: review",
  ]) {
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(msg, i, api);
    });
    const c = render(node);
    const b = within(c.container).queryByRole("button", { name: next });
    if (b) fireEvent.click(b);
    c.unmount();
  }
}

describe("WorkspaceSide", () => {
  const contact = {
    key: "lead:lead_7",
    kind: "lead",
    name: "Kitchen Sink Lead",
    botId: "lead_7",
    members: [
      { id: "b1", name: "Inbox Watch" },
      { id: "b2", name: "Morning Briefer" },
    ],
  };
  const messages = [
    { who: "you", text: "Anything urgent?" },
    {
      who: "step",
      id: "t1",
      bot: "Inbox Watch",
      label: "Asked Inbox Watch",
      request: "Anything urgent since 9:00?",
      status: "done",
      answer: "2 need attention.\nDana wants to move Thursday.",
      result: "2 need attention.",
    },
  ];

  test("a preview that's past (it went in): Outputs, not an empty page (6c-2)", () => {
    render(
      <WorkspaceSide
        contact={contact}
        messages={messages}
        open="preview"
        build={{ buildId: "b1", kind: "cell" }}
        pb={{ state: { status: "done", steps: [] } }}
      />,
    );
    expect(screen.getByTestId("workspace-side")).toHaveTextContent("Outputs");
  });

  test("an answer is an output; the sidebar holds only outputs (DASH-21)", () => {
    render(<WorkspaceSide contact={contact} messages={messages} />);
    expect(screen.getByTestId("workspace-output")).toHaveTextContent(
      "Inbox Watch's answer",
    );
    expect(screen.getByTestId("workspace-output")).toHaveTextContent(
      "2 need attention.",
    );
    // No team list, no models table.
    expect(screen.queryByTestId("workspace-team")).toBeNull();
    expect(screen.queryByTestId("workspace-member")).toBeNull();
    expect(screen.queryByTestId("workspace-who-works")).toBeNull();
  });

  test("it tells the folded button how many outputs it holds (release 6a)", () => {
    const onSummary = jest.fn();
    render(
      <WorkspaceSide
        contact={contact}
        messages={messages}
        onSummary={onSummary}
      />,
    );
    expect(onSummary).toHaveBeenLastCalledWith({ count: 1, needsYou: false });
  });

  test("opening an answer shows what it was asked and said; Expand asks for room", () => {
    const onToggleWide = jest.fn();
    // What's open is the workspace's (the chat's plan card opens it too).
    const Host = () => {
      const [open, setOpen] = React.useState(null);
      return (
        <WorkspaceSide
          contact={contact}
          messages={messages}
          open={open}
          onOpen={setOpen}
          onToggleWide={onToggleWide}
        />
      );
    };
    render(<Host />);
    fireEvent.click(screen.getByTestId("workspace-output"));
    expect(screen.getByText("Anything urgent since 9:00?")).toBeInTheDocument();
    expect(screen.getByTestId("workspace-output-detail")).toHaveTextContent(
      "Dana wants to move Thursday.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Expand" }));
    expect(onToggleWide).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "← Outputs" }));
    expect(screen.getByTestId("workspace-output")).toBeInTheDocument();
  });

  test("a bot still asking isn't an output yet", () => {
    render(
      <WorkspaceSide
        contact={contact}
        messages={[
          {
            ...messages[1],
            status: "asking",
            answer: undefined,
            result: undefined,
          },
        ]}
      />,
    );
    expect(screen.queryByTestId("workspace-output")).toBeNull();
    expect(screen.getByTestId("workspace-side")).toHaveTextContent(
      "show up here as the team makes them",
    );
  });
});

test("while the leads load nothing can be asked; a lead that's gone says so", () => {
  mockLeadsLoaded = false;
  const { unmount } = render(
    <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
  );
  expect(screen.getByTestId("workspace-loading")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByTestId("workspace-side")).toBeNull();
  unmount();
  mockLeadsLoaded = true;
  render(<LeadWorkspace request={{ key: "lead:gone" }} onClose={jest.fn()} />);
  expect(screen.getByTestId("workspace-missing")).toHaveTextContent(
    "isn't available any more",
  );
  expect(screen.queryByRole("textbox")).toBeNull();
});

describe("a plan in the conversation (release 3a)", () => {
  const PLAN = {
    summary: "A home dashboard with your lights",
    pieces: [
      { kind: "widget", name: "Lights panel", source: "new" },
      { kind: "layout", name: "Home", source: "new" },
    ],
    beforeBuilding: [{ kind: "approve", what: "Turn on the lights-off bot" }],
  };
  const conversation = [
    { who: "you", text: "Plan me a home dashboard" },
    {
      who: "step",
      id: "1:t1",
      bot: "the Planner",
      label: "Asked the Planner",
      status: "done",
      answer: "Here's a plan.",
      result: "Here's a plan.",
      plan: PLAN,
    },
    { who: "role", text: "The Planner has a plan. Want it built?" },
  ];

  const openWithPlan = async () => {
    const onClose = jest.fn();
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={onClose} />,
    );
    askStarter();
    expect(mockAskProps).not.toBeNull();
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange(conversation);
    });
    return onClose;
  };
  const api = { busy: false, send: jest.fn(), focusReply: jest.fn() };
  const after = (i) => {
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(conversation[i], i, api);
    });
    return node;
  };

  test("a change to a widget, in full in the chat: what changes, how, what stays, what happens next — Yes under it (DASH-21 frame 1)", async () => {
    const CHANGE = {
      summary: "Make the player list fill the widget",
      widgetChange: {
        component: "trops.ma.Player",
        displayName: "Music Assistant Player",
        package: "@trops/ma",
        mode: "update",
        workspaceId: 7,
      },
      pieces: [
        {
          kind: "widget",
          name: "Music Assistant Player",
          source: "update",
          package: "@trops/ma",
          adds: "The player list fills the rest of the widget, with a scrollbar when it's long.",
          notes:
            "Only the layout changes: a full-height column; the list takes the space left.",
          keeps: ["Default player setting", "The queue"],
        },
      ],
      beforeBuilding: [],
      checks: ["The list reaches the bottom of the widget"],
      estimate: { build: "a few minutes" },
    };
    const talk = [
      { who: "you", text: "Make the list fill the space" },
      { ...conversation[1], plan: CHANGE },
      conversation[2],
    ];
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    askStarter();
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange(talk);
    });
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(talk[1], 1, api);
    });
    const inChat = within(render(node).container).getByTestId("chat-plan");
    expect(within(inChat).getByTestId("chat-plan-intro")).toHaveTextContent(
      "This is exactly what the Builder will be asked to do",
    );
    expect(within(inChat).getByTestId("plan-detail-changes")).toHaveTextContent(
      "What changesThe player list fills the rest of the widget",
    );
    expect(within(inChat).getByTestId("plan-detail-how")).toHaveTextContent(
      "How the Builder will do itOnly the layout changes",
    );
    const keeps = within(inChat).getByTestId("plan-detail-keeps");
    expect(keeps).toHaveTextContent("Stays the same · 2 things");
    expect(keeps).toHaveTextContent("Default player setting");
    expect(keeps).toHaveTextContent("The queue");
    expect(within(inChat).getByTestId("plan-detail-next")).toHaveTextContent(
      "Nothing changes on your dashboard until you say the preview looks good",
    );
    // The row that only pointed at what it does is gone; the sections say it.
    expect(inChat).not.toHaveTextContent(
      "What it does — the Builder changes it",
    );
    // Yes is right under it: the lead's next words carry the choices.
    let next = null;
    act(() => {
      next = mockAskProps.renderAfter(talk[2], 2, api);
    });
    const choices = within(render(next).container).getByTestId(
      "chat-plan-next",
    );
    expect(
      within(choices).getByRole("button", { name: "Yes, change it" }),
    ).toBeInTheDocument();
  });

  test("the whole plan shows in the chat; Before it builds names who asks", async () => {
    await openWithPlan();
    const side = screen.getByTestId("workspace-side");
    expect(within(side).getByTestId("workspace-output-plan")).toHaveTextContent(
      "Home — plan",
    );
    expect(within(side).getByTestId("workspace-output-plan")).toHaveTextContent(
      "Waiting for your go-ahead · 1 before it builds",
    );
    // The Planner's step is the plan, not another answer.
    expect(within(side).queryAllByTestId("workspace-output")).toHaveLength(0);
    // What has to happen first is in the plan in the chat, above Yes
    // (DASH-21 frame 5) — never only on the right.
    expect(within(side).queryByTestId("workspace-before")).toBeNull();
    let plan = render(after(1));
    const before = within(plan.container).getByTestId("workspace-before");
    expect(before).toHaveTextContent("Before it builds · 0 of 1 done");
    expect(before).toHaveTextContent("Planner · Dash team");
    expect(
      within(plan.container).getByTestId("workspace-before-yes"),
    ).toHaveTextContent("Say yes now and I'll ask you about these first");
    fireEvent.click(within(before).getByRole("button", { name: "OK" }));
    plan.unmount();
    plan = render(after(1));
    expect(
      within(plan.container).getByTestId("workspace-before"),
    ).toHaveTextContent("Before it builds · 1 of 1 done");
    plan.unmount();

    // Under the Planner's step: the whole plan, not a card to click.
    expect(after(0)).toBeNull();
    const inChat = within(render(after(1)).container).getByTestId("chat-plan");
    expect(inChat).toHaveTextContent("Lights panel");
    // One row per piece, read only: changes are asked for in the chat.
    expect(
      within(inChat).getAllByTestId("workspace-plan-row")[0],
    ).toHaveTextContent("Lights panelNew");
    expect(
      within(inChat).queryByRole("button", { name: /Swap|Remove/ }),
    ).toBeNull();
  });

  test("Yes, build it asks what's left to review, then builds here; Change something goes to the reply box", async () => {
    window.mainApi.bots.startPlanBuild = jest
      .fn()
      .mockResolvedValue({ buildId: "build_1", state: null });
    const onClose = await openWithPlan();
    const choices = render(after(2));
    fireEvent.click(
      within(choices.container).getByRole("button", {
        name: "Change something",
      }),
    );
    expect(api.focusReply).toHaveBeenCalled();
    fireEvent.click(
      within(choices.container).getByRole("button", { name: "Yes, build it" }),
    );
    // The Planner's approval is asked first, as Create does.
    await waitFor(() =>
      // The window (the plan's own row is in the chat, rendered apart).
      expect(screen.getAllByText("Turn on the lights-off bot")).toHaveLength(1),
    );
    expect(window.mainApi.bots.startPlanBuild).not.toHaveBeenCalled();
    // The window's OK.
    fireEvent.click(screen.getAllByRole("button", { name: "OK" }).pop());
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalledWith(PLAN, {
        recentId: "q_new",
      }),
    );
    // Built here: the window stays, and the build is saved with the
    // conversation, after the message it started from.
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(window.mainApi.bots.saveCreateRecent).toHaveBeenCalledWith({
        id: "q_new",
        conversation: {
          workspacePlan: expect.objectContaining({
            checks: { "approve:Turn on the lights-off bot": "done" },
            builds: [
              {
                stepId: "1:t1",
                leftOff: [],
                buildId: "build_1",
                kind: "dashboard",
                at: 2,
              },
            ],
          }),
        },
      }),
    );
  });

  test("a typed reply takes the plan along; the plan is saved with the conversation", async () => {
    await openWithPlan();
    expect(mockAskProps.prepareSend("Make it blue")).toContain(
      JSON.stringify(PLAN),
    );
    await waitFor(() =>
      expect(window.mainApi.bots.saveCreateRecent).toHaveBeenCalledWith({
        id: "q_new",
        conversation: {
          workspacePlan: {
            stepId: "1:t1",
            plan: PLAN,
            checks: {},
            edits: [],
            sent: false,
            builds: [],
            // When the plan came in (release 4's notifications).
            madeAt: expect.any(Number),
            picked: [],
            pickStepId: null,
            wizardStage: null,
            choices: {},
            choicesFor: null,
          },
        },
      }),
    );
  });

  test("the Planner's questions are taps under the answer; an answer goes straight to the Planner", async () => {
    await openWithPlan();
    const askPlanner = jest.fn(() => true);
    mockAskProps.controlRef.current = { askPlanner, stopPlanner: jest.fn() };
    const asking = {
      ...conversation[1],
      id: "2:t1",
      plan: {
        summary: "",
        pieces: [],
        questions: [
          { question: "Which rooms?", options: ["All", "Downstairs"] },
        ],
      },
    };
    act(() => {
      mockAskProps.onMessagesChange([...conversation, asking, conversation[2]]);
    });
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(conversation[2], 4, api);
    });
    const q = render(node);
    fireEvent.click(
      within(q.container).getByRole("button", { name: "Downstairs" }),
    );
    // Not through the lead (it may not pass it on): the app asks the
    // Planner itself, with the plan; the chat shows the option picked.
    expect(api.send).not.toHaveBeenCalled();
    const [shown, made] = askPlanner.mock.calls[0];
    // Made only once it's asked (it takes the plan's edits then).
    const request = made();
    expect(shown).toBe("Downstairs");
    expect(request).toContain("Which rooms? — Downstairs");
    expect(request).toContain(JSON.stringify(asking.plan));
    expect(request).toContain("<plan></plan>");
  });
});

describe("release 3a review fixes", () => {
  const PLAN = {
    summary: "A home dashboard with your lights",
    pieces: [
      { kind: "widget", name: "Lights panel", source: "new" },
      { kind: "layout", name: "Home", source: "new" },
    ],
    beforeBuilding: [{ kind: "approve", what: "Turn on the lights-off bot" }],
  };
  const planStep = (id, plan = PLAN) => ({
    who: "step",
    id,
    bot: "the Planner",
    label: "Asked the Planner",
    status: "done",
    answer: "Here's a plan.",
    result: "Here's a plan.",
    plan,
  });
  const you = (text) => ({ who: "you", text });
  const reply = { who: "role", text: "Want it built?" };
  const api = { busy: false, send: jest.fn(), focusReply: jest.fn() };

  // Opens the Dash Lead's saved conversation q2, saved with `saved`.
  const reopen = async (saved, conversation) => {
    window.mainApi.bots.getCreateRecent = jest
      .fn()
      .mockResolvedValue({ conversation: { workspacePlan: saved } });
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    fireEvent.click(await screen.findByText("Do I have a clock?"));
    await waitFor(() =>
      expect(window.mainApi.bots.getCreateRecent).toHaveBeenCalledWith("q2"),
    );
    act(() => {
      mockAskProps.onMessagesChange(conversation);
    });
  };

  test("a plan that came in after the window closed keeps what was done before building", async () => {
    await reopen(
      {
        stepId: "1:t1",
        plan: PLAN,
        checks: { "approve:Turn on the lights-off bot": "done" },
        edits: [],
      },
      [
        you("Plan it"),
        planStep("1:t1"),
        reply,
        you("Bigger"),
        planStep("2:t1"),
        reply,
      ],
    );
    await screen.findByTestId("workspace-output-plan");
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(planStep("2:t1"), 4, api);
    });
    expect(
      within(render(node).container).getByTestId("workspace-before"),
    ).toHaveTextContent("Before it builds · 1 of 1 done");
  });

  test("sent to Create: reopened, it says so and isn't offered to build again", async () => {
    await reopen(
      { stepId: "1:t1", plan: PLAN, checks: {}, edits: [], sent: true },
      [you("Plan it"), planStep("1:t1"), reply],
    );
    await screen.findByTestId("workspace-output-plan");
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    const choices = render(node);
    expect(
      within(choices.container).getByTestId("workspace-plan-sent"),
    ).toHaveTextContent("Sent to be built by an older version of Dash");
    expect(
      within(choices.container).queryByRole("button", {
        name: "Yes, build it",
      }),
    ).toBeNull();
  });

  test("while the lead answers, the plan can't be changed; the plan on the right builds once", async () => {
    const onClose = jest.fn();
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={onClose} />,
    );
    askStarter();
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange([
        you("Plan it"),
        planStep("1:t1"),
        reply,
        you("Bigger"),
      ]);
    });
    // Answering: nothing to press in Before it builds, no remove on pieces.
    let planNode = null;
    act(() => {
      planNode = mockAskProps.renderAfter(planStep("1:t1"), 1, api);
    });
    const inChat = render(planNode);
    expect(
      within(inChat.getByTestId("workspace-before")).queryByRole("button"),
    ).toBeNull();
    inChat.unmount();
    fireEvent.click(screen.getByText("Home — plan"));
    expect(
      screen.queryByRole("button", { name: /Remove .* from the plan/ }),
    ).toBeNull();
    expect(screen.getByTestId("workspace-plan-output")).toHaveTextContent(
      "the plan may change",
    );

    // Answered: Yes, build it on the plan itself — once.
    act(() => {
      mockAskProps.onMessagesChange([
        you("Plan it"),
        planStep("1:t1"),
        reply,
        you("Bigger"),
        { who: "note", text: "Stopped." },
      ]);
    });
    window.mainApi.bots.startPlanBuild = jest
      .fn()
      .mockResolvedValue({ buildId: "build_1", state: null });
    fireEvent.click(
      within(screen.getByTestId("workspace-plan-output")).getByRole("button", {
        name: "Yes, build it",
      }),
    );
    // The plan is open on the right: the window's OK is the only one.
    fireEvent.click(await screen.findByRole("button", { name: "OK" }));
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalledTimes(1),
    );
    expect(onClose).not.toHaveBeenCalled();
    // Built once: the plan now says where the build stands, with no second yes.
    await waitFor(() =>
      expect(
        within(screen.getByTestId("workspace-plan-output")).queryByRole(
          "button",
          { name: "Yes, build it" },
        ),
      ).toBeNull(),
    );
  });

  test("a broken plan: plain words, the problems go to the lead unseen", async () => {
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    askStarter();
    const broken = { summary: "x", pieces: "nope" };
    act(() => {
      mockAskProps.onMessagesChange([
        you("Plan it"),
        planStep("1:t1", broken),
        reply,
      ]);
    });
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    const askPlanner = jest.fn(() => true);
    mockAskProps.controlRef.current = { askPlanner, stopPlanner: jest.fn() };
    const r = render(node);
    expect(r.container).toHaveTextContent("The plan has a few gaps");
    expect(r.container).not.toHaveTextContent("pieces");
    fireEvent.click(
      within(r.container).getByRole("button", {
        name: "Ask the Planner to fix it",
      }),
    );
    // Straight to the Planner, with what's missing — not in your words.
    const [shown, made, label] = askPlanner.mock.calls[0];
    const request = made();
    expect(shown).toBe("Fill the gaps in the plan");
    expect(request).toMatch(/What's missing:\n- /);
    expect(label).toBe("Asked the Planner to fill the gaps");
  });
});

describe("release 3a: matches the mockup", () => {
  const PLAN = {
    summary: "A home dashboard with your lights",
    pieces: [
      {
        kind: "widget",
        name: "Weather",
        source: "registry",
        package: "@trops/weather",
      },
      {
        kind: "widget",
        name: "Lights panel",
        source: "new",
        providers: ["home-assistant"],
      },
      { kind: "layout", name: "Home", source: "new" },
    ],
  };
  const planStep = (id, plan = PLAN) => ({
    who: "step",
    id,
    bot: "the Planner",
    label: "Asked the Planner",
    status: "done",
    answer: "Here's a plan.",
    result: "Here's a plan.",
    plan,
  });
  const you = (text) => ({ who: "you", text });
  const reply = { who: "role", text: "Want it built?" };
  const api = { busy: false, send: jest.fn(), focusReply: jest.fn() };

  test("the switcher's list scrolls, each with its avatar, the current one ticked", () => {
    render(
      <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
    );
    // Under the name at the top: its dashboard and how many bots — never
    // a bot's name, which read like the lead's job.
    expect(screen.getByTestId("workspace-switcher")).toHaveTextContent(
      /Kitchen Sink · \d+ bots?/,
    );
    expect(screen.getByTestId("workspace-switcher")).not.toHaveTextContent(
      "Inbox Watch",
    );
    fireEvent.click(screen.getByTestId("workspace-switcher"));
    const menu = screen.getByTestId("workspace-switcher-menu");
    expect(menu.className).toMatch(/overflow-y-auto/);
    expect(menu.style.maxHeight).toBe("calc(100% - 88px)");
    const items = within(menu).getAllByTestId("workspace-switcher-item");
    for (const it of items) {
      expect(within(it).getByTestId("bot-avatar")).toBeInTheDocument();
    }
    // Screen readers hear which one is current.
    const current = within(menu).getByRole("button", {
      name: "Kitchen Sink Lead (current)",
    });
    expect(within(current).getByLabelText("Current")).toBeInTheDocument();
    expect(
      within(
        within(menu).getByRole("button", { name: "Dash Lead" }),
      ).queryByLabelText("Current"),
    ).toBeNull();
  });

  test("a new Dash Lead conversation: Start from, the team ready, a New conversation row", () => {
    const onClose = jest.fn();
    const onOpenPage = jest.fn();
    render(
      <LeadWorkspace
        request={{ key: "role:dashlead" }}
        onClose={onClose}
        onOpenPage={onOpenPage}
      />,
    );
    expect(screen.getByTestId("workspace-start")).toHaveTextContent(
      "What should we make?",
    );
    expect(screen.getByTestId("workspace-thread-new")).toHaveTextContent(
      "New conversation",
    );
    // One place to start (frame 1): what the team can make, a card each —
    // its example goes in the box — then Or start from, all in the middle.
    const start = screen.getByTestId("workspace-start");
    const kinds = within(start).getByTestId("workspace-make-kinds");
    expect(
      within(kinds)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual([
      "A dashboardWidgets and bots together on one screen“A dashboard for my smart home”",
      "A widgetOne tile that shows or does one thing“A widget that shows my calendar”",
      "A botWorks on its own — on a schedule, an event or a click“A bot that sums up my email each morning”",
      "A themeColors for the app or one dashboard“A Halloween theme”",
      "A skillKnow-how your bots load only when they need it“A skill for opening pull requests”",
    ]);
    fireEvent.click(within(kinds).getByRole("button", { name: /A theme/ }));
    const box = screen.getByRole("textbox", { name: "Ask Dash Lead" });
    expect(box).toHaveValue("A Halloween theme");
    expect(document.activeElement).toBe(box);
    // Nothing is asked until Ask.
    expect(mockAskProps).toBeNull();
    const from = within(start).getByTestId("workspace-start-from");
    expect(
      within(from)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual([
      "A dashboard from the registryInstall a ready-made one and its bots, then adjust it",
      "Copy one of your dashboardsStart from what you have and change it",
      "A blank dashboardStart empty and add widgets yourself",
      "A dashboard fileImport one someone shared with you",
      "Edit a widget you haveOpen it in the Widget Builder",
    ]);
    // Outputs holds only what's made: nothing yet.
    const side = screen.getByTestId("workspace-side");
    expect(within(side).queryByTestId("workspace-start-from")).toBeNull();
    expect(side).toHaveTextContent(
      "The plan, its build log, the check report and the preview show up here as the team makes them.",
    );
    // Only outputs (DASH-21): no team list.
    expect(within(side).queryByTestId("workspace-member")).toBeNull();
    fireEvent.click(within(from).getByText("Edit a widget you have"));
    expect(onOpenPage).toHaveBeenLastCalledWith("widgets");
    // The registry's dashboards open on their own, in the middle — no box
    // beside them (make it in Create, frame 12).
    fireEvent.click(within(from).getByText("A dashboard from the registry"));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId("make-way-registry")).toContainElement(
      screen.getByTestId("workspace-registry"),
    );
    expect(screen.queryByRole("textbox", { name: "Ask Dash Lead" })).toBeNull();
    // Back: making a dashboard's ways; Copy opens its own list.
    fireEvent.click(screen.getByRole("button", { name: "← Back" }));
    expect(screen.getByTestId("make-ways")).toHaveTextContent(
      "How do you want to make the dashboard?",
    );
    fireEvent.click(screen.getByTestId("make-way-copy"));
    expect(screen.getByTestId("make-way-copy")).toHaveTextContent(
      "Copy one of your dashboards",
    );
    expect(onOpenPage).not.toHaveBeenCalledWith("dashboards");
  });

  test("a dashboard's lead starts with its own questions: no cards, no Or start from", () => {
    render(
      <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
    );
    expect(screen.queryByTestId("workspace-make-kinds")).toBeNull();
    expect(screen.queryByTestId("workspace-start-from")).toBeNull();
  });

  test("Start from › a blank dashboard, or a file: the no-AI starts (6c-4)", () => {
    const onStartWithoutAi = jest.fn();
    render(
      <LeadWorkspace
        request={{ key: "role:dashlead" }}
        onClose={jest.fn()}
        onStartWithoutAi={onStartWithoutAi}
      />,
    );
    fireEvent.click(screen.getByText("A blank dashboard"));
    expect(onStartWithoutAi).toHaveBeenLastCalledWith("blank-dashboard");
    fireEvent.click(screen.getByText("A dashboard file"));
    expect(onStartWithoutAi).toHaveBeenLastCalledWith("import-dashboard");
  });

  test("New Dashboard shows its ways; a door's words open on Ask AI, in the box (6c-4)", () => {
    const { unmount } = render(
      <LeadWorkspace
        request={{
          key: "role:dashlead",
          making: { kind: "dashboard", from: "dashboards" },
        }}
        onClose={jest.fn()}
      />,
    );
    const ways = screen.getByTestId("make-ways");
    expect(ways).toHaveTextContent("A blank dashboard");
    expect(ways).not.toHaveTextContent("Edit a widget you have");
    expect(screen.queryByTestId("workspace-start-from")).toBeNull();
    unmount();
    render(
      <LeadWorkspace
        request={{
          key: "role:dashlead",
          making: { kind: "dashboard", from: "dashboards" },
          draft: "A bot that sums up my email",
        }}
        onClose={jest.fn()}
      />,
    );
    expect(screen.getByRole("textbox", { name: "Ask Dash Lead" })).toHaveValue(
      "A bot that sums up my email",
    );
    expect(screen.getByRole("button", { name: "← Back" })).toBeInTheDocument();
  });

  describe("a page's New (release 6c, frame 41)", () => {
    test("opening a Recent drops it; a reopened conversation shows its own", async () => {
      render(
        <LeadWorkspace
          request={{
            key: "role:dashlead",
            making: { kind: "widget", from: "widgets" },
          }}
          onClose={jest.fn()}
        />,
      );
      fireEvent.click(
        await screen.findByRole("button", { name: /Do I have a clock/ }),
      );
      expect(screen.queryByTestId("workspace-about")).toBeNull();
      expect(mockAskProps.about).toBeNull();
      act(() =>
        mockAskProps.onAbout({ label: "Making", text: "a bot", note: "(n)" }),
      );
      expect(screen.getByTestId("workspace-about")).toHaveTextContent(
        "Making: a bot",
      );
    });

    test("says what's being made, its greeting and starters; no Start from", () => {
      render(
        <LeadWorkspace
          request={{
            key: "role:dashlead",
            making: { kind: "widget", from: "widgets" },
          }}
          onClose={jest.fn()}
        />,
      );
      expect(screen.getByTestId("workspace-about")).toHaveTextContent(
        "Making: a widget — from the Widgets page",
      );
      const start = screen.getByTestId("workspace-start");
      expect(start).toHaveTextContent("What should the widget do?");
      expect(
        within(start).getByRole("button", { name: "Track a stock price" }),
      ).toBeInTheDocument();
      expect(screen.queryByTestId("workspace-start-from")).toBeNull();
    });

    test("the first question tells the Dash Lead what's being made; the line stays", () => {
      render(
        <LeadWorkspace
          request={{
            key: "role:dashlead",
            making: { kind: "bot", from: "bots" },
          }}
          onClose={jest.fn()}
        />,
      );
      fireEvent.click(screen.getByTestId("make-way-ai"));
      fireEvent.click(
        screen.getByRole("button", { name: "Sum up my email each morning" }),
      );
      expect(mockAskProps.question).toBe("Sum up my email each morning");
      expect(mockAskProps.about).toEqual({
        label: "Making",
        text: "a bot — from the Bots page",
        note: "(The user wants to make a bot — plan a bot. Ask which of their dashboards it goes on, or no dashboard; a bot never makes a new dashboard.)",
      });
      expect(screen.getByTestId("workspace-about")).toHaveTextContent(
        "Making: a bot — from the Bots page",
      );
    });

    test("New conversation starts an ordinary one", () => {
      render(
        <LeadWorkspace
          request={{
            key: "role:dashlead",
            making: { kind: "dashboard", from: "dashboards" },
          }}
          onClose={jest.fn()}
        />,
      );
      fireEvent.click(screen.getByTestId("make-way-ai"));
      fireEvent.click(screen.getByRole("button", { name: "My AWS costs" }));
      fireEvent.click(
        screen.getByRole("button", { name: "+ New conversation" }),
      );
      expect(screen.queryByTestId("workspace-about")).toBeNull();
      expect(screen.getByTestId("workspace-start")).toHaveTextContent(
        "What should we make?",
      );
      expect(screen.getByTestId("workspace-start-from")).toBeInTheDocument();
    });
  });

  describe("Start from › a dashboard from the registry (release 6c, frame 42)", () => {
    const index = {
      packages: [
        {
          type: "dashboard",
          scope: "trops",
          name: "home",
          displayName: "Home",
          widgets: [{}, {}, {}, {}],
          team: { members: [{ role: "lights" }] },
          providerTypes: ["home-assistant"],
        },
        { type: "dashboard", name: "secret", visibility: "private" },
        { type: "widget", name: "clock" },
      ],
    };
    const config = {
      name: "Home",
      description: "Your home at a glance",
      workspace: { layout: [{ id: 1, component: "trops.weather.Weather" }] },
      widgets: [{ scope: "trops", packageName: "weather" }],
      providers: [],
      team: { members: [] },
    };

    test("lists the public dashboards; Use this starts a conversation with its plan", async () => {
      window.mainApi.registry = {
        fetchIndex: jest.fn().mockResolvedValue(index),
      };
      window.mainApi.dashboardConfig = {
        getPackageConfig: jest
          .fn()
          .mockResolvedValue({ success: true, config }),
      };
      render(
        <LeadWorkspace
          request={{ key: "role:dashlead" }}
          onClose={jest.fn()}
        />,
      );
      fireEvent.click(screen.getByText("A dashboard from the registry"));
      const rows = await screen.findAllByTestId("workspace-registry-row");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toHaveTextContent("Home");
      expect(rows[0]).toHaveTextContent(
        "trops · 4 widgets · 1 bot · needs Home Assistant",
      );
      fireEvent.click(
        within(rows[0]).getByRole("button", { name: "Use this: Home" }),
      );
      await waitFor(() =>
        expect(mockAskProps && mockAskProps.recentId).toBe("q_new"),
      );
      expect(
        window.mainApi.dashboardConfig.getPackageConfig,
      ).toHaveBeenCalledWith("home");
      const saved = window.mainApi.bots.saveCreateRecent.mock.calls[0][0];
      expect(saved.prompt).toBe("Start from Home");
      const msgs = saved.conversation.messages;
      expect(msgs[0]).toEqual({
        who: "you",
        text: "Start from Home, from the registry",
      });
      expect(msgs[1]).toMatchObject({
        who: "step",
        bot: "the registry",
        label: "Read Home",
      });
      expect(msgs[1].plan.pieces.map((p) => p.kind)).toEqual([
        "widget",
        "layout",
      ]);
      expect(msgs[2].text).toMatch(/^Here's Home from the registry as a plan/);
    });

    test("the registry out of reach says so", async () => {
      window.mainApi.registry = {
        fetchIndex: jest.fn().mockRejectedValue(new Error("offline")),
      };
      render(
        <LeadWorkspace
          request={{ key: "role:dashlead" }}
          onClose={jest.fn()}
        />,
      );
      fireEvent.click(screen.getByText("A dashboard from the registry"));
      expect(
        await screen.findByText(/The registry couldn't be reached/),
      ).toBeInTheDocument();
    });

    test("a package that can't be read says so on its row", async () => {
      window.mainApi.registry = {
        fetchIndex: jest.fn().mockResolvedValue(index),
      };
      window.mainApi.dashboardConfig = {
        getPackageConfig: jest
          .fn()
          .mockResolvedValue({ success: false, error: "Not found." }),
      };
      render(
        <LeadWorkspace
          request={{ key: "role:dashlead" }}
          onClose={jest.fn()}
        />,
      );
      fireEvent.click(screen.getByText("A dashboard from the registry"));
      const [row] = await screen.findAllByTestId("workspace-registry-row");
      fireEvent.click(
        within(row).getByRole("button", { name: "Use this: Home" }),
      );
      expect(await within(row).findByRole("alert")).toHaveTextContent(
        "Home couldn't be read.",
      );
      expect(window.mainApi.bots.saveCreateRecent).not.toHaveBeenCalled();
    });

    const deferred = () => {
      let resolve;
      const promise = new Promise((r) => (resolve = r));
      return { promise, resolve };
    };
    const openList = async () => {
      render(
        <LeadWorkspace
          request={{ key: "role:dashlead" }}
          onClose={jest.fn()}
        />,
      );
      fireEvent.click(screen.getByText("A dashboard from the registry"));
      const [row] = await screen.findAllByTestId("workspace-registry-row");
      return row;
    };

    test("a conversation that couldn't be saved says so on its row", async () => {
      window.mainApi.registry = {
        fetchIndex: jest.fn().mockResolvedValue(index),
      };
      window.mainApi.dashboardConfig = {
        getPackageConfig: jest
          .fn()
          .mockResolvedValue({ success: true, config }),
      };
      window.mainApi.bots.saveCreateRecent = jest.fn().mockResolvedValue({});
      const row = await openList();
      fireEvent.click(
        within(row).getByRole("button", { name: "Use this: Home" }),
      );
      expect(await within(row).findByRole("alert")).toHaveTextContent(
        "Home didn't come over.",
      );
      expect(screen.queryByTestId("ask-step")).toBeNull();
    });

    test("busy until it's open: a second click doesn't make two", async () => {
      window.mainApi.registry = {
        fetchIndex: jest.fn().mockResolvedValue(index),
      };
      window.mainApi.dashboardConfig = {
        getPackageConfig: jest
          .fn()
          .mockResolvedValue({ success: true, config }),
      };
      const saving = deferred();
      window.mainApi.bots.saveCreateRecent = jest.fn(() => saving.promise);
      const row = await openList();
      const use = within(row).getByRole("button", { name: "Use this: Home" });
      fireEvent.click(use);
      await waitFor(() =>
        expect(window.mainApi.bots.saveCreateRecent).toHaveBeenCalledTimes(1),
      );
      expect(use).toBeDisabled();
      fireEvent.click(use);
      await act(async () => saving.resolve({ id: "q_new" }));
      expect(window.mainApi.bots.saveCreateRecent).toHaveBeenCalledTimes(1);
      expect(mockAskProps.recentId).toBe("q_new");
    });

    test("moved on while it was read: nothing opens", async () => {
      window.mainApi.registry = {
        fetchIndex: jest.fn().mockResolvedValue(index),
      };
      const reading = deferred();
      window.mainApi.dashboardConfig = {
        getPackageConfig: jest.fn(() => reading.promise),
      };
      const row = await openList();
      fireEvent.click(
        within(row).getByRole("button", { name: "Use this: Home" }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "+ New conversation" }),
      );
      await act(async () => reading.resolve({ success: true, config }));
      expect(window.mainApi.bots.saveCreateRecent).not.toHaveBeenCalled();
      expect(screen.queryByTestId("ask-step")).toBeNull();
    });

    test("moved on while it was saved: it isn't opened over what you did", async () => {
      window.mainApi.registry = {
        fetchIndex: jest.fn().mockResolvedValue(index),
      };
      window.mainApi.dashboardConfig = {
        getPackageConfig: jest
          .fn()
          .mockResolvedValue({ success: true, config }),
      };
      const saving = deferred();
      window.mainApi.bots.saveCreateRecent = jest.fn(() => saving.promise);
      const row = await openList();
      fireEvent.click(
        within(row).getByRole("button", { name: "Use this: Home" }),
      );
      await waitFor(() =>
        expect(window.mainApi.bots.saveCreateRecent).toHaveBeenCalled(),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "+ New conversation" }),
      );
      await act(async () => saving.resolve({ id: "q_new" }));
      expect(screen.queryByTestId("ask-step")).toBeNull();
      expect(screen.getByTestId("workspace-start")).toBeInTheDocument();
    });

    test("an empty registry says so", async () => {
      window.mainApi.registry = {
        fetchIndex: jest.fn().mockResolvedValue({ packages: [] }),
      };
      render(
        <LeadWorkspace
          request={{ key: "role:dashlead" }}
          onClose={jest.fn()}
        />,
      );
      fireEvent.click(screen.getByText("A dashboard from the registry"));
      expect(
        await screen.findByText("There are no dashboards in the registry yet."),
      ).toBeInTheDocument();
    });
  });

  test("a plan ready: Outputs first, the team waits for the go-ahead, providers at the foot", () => {
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    askStarter();
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange([you("Plan it"), planStep("1:t1"), reply]);
    });
    expect(mockAskProps.placeholder).toBe("Reply");
    expect(mockAskProps.hint).toBeNull();
    const side = screen.getByTestId("workspace-side");
    // Outputs heads the column; Before it builds is in the chat (frame 5).
    expect(side).toHaveTextContent("Outputs");
    expect(within(side).queryByTestId("workspace-before")).toBeNull();
    expect(screen.queryByTestId("workspace-start-from")).toBeNull();
    expect(within(side).getByTestId("workspace-output-plan")).toHaveTextContent(
      "Plan",
    );
    // Only outputs (DASH-21): no team list, no providers line.
    expect(within(side).queryByTestId("workspace-member")).toBeNull();
    expect(screen.queryByTestId("workspace-providers")).toBeNull();
    // Before it builds, in the plan in the chat: the action on each row.
    let planNode = null;
    act(() => {
      planNode = mockAskProps.renderAfter(planStep("1:t1"), 1, api);
    });
    const before = within(render(planNode).container).getByTestId(
      "workspace-before",
    );
    expect(
      within(before)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(expect.arrayContaining(["Review", "Connect"]));
    // The opened plan: what's missing to connect, as a row.
    fireEvent.click(within(side).getByTestId("workspace-output-plan"));
    // The one opened on the right (the chat's plan is rendered after it).
    const out = screen.getAllByTestId("workspace-plan-output")[0];
    expect(out).toHaveTextContent("2 widgets · uses Home Assistant");
    expect(out).toHaveTextContent("Needs Home Assistant connected");
  });

  test("a changed plan: the earlier card stays and opens the earlier plan", () => {
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    askStarter();
    const OLD = { ...PLAN, pieces: PLAN.pieces.slice(1) };
    const msgs = [
      you("Plan it"),
      planStep("1:t1", OLD),
      reply,
      you("Add the weather"),
      planStep("2:t1"),
      reply,
    ];
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange(msgs);
    });
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(msgs[1], 1, api);
    });
    const card = render(node);
    expect(card.container).toHaveTextContent("changed since");
    fireEvent.click(within(card.container).getByRole("button"));
    const out = screen.getByTestId("workspace-plan-output");
    expect(out).toHaveTextContent("Planner · an earlier plan");
    expect(out).not.toHaveTextContent("Weather");
    expect(
      within(out).queryByRole("button", { name: "Yes, build it" }),
    ).toBeNull();
  });
});

describe("release 3b: building in the conversation", () => {
  const PLAN = {
    summary: "A home dashboard with your lights",
    pieces: [
      { kind: "widget", name: "Lights panel", source: "new" },
      { kind: "widget", name: "Camera strip", source: "new" },
      { kind: "layout", name: "Home", source: "new" },
    ],
  };
  const planStep = (id, plan = PLAN) => ({
    who: "step",
    id,
    bot: "the Planner",
    label: "Asked the Planner",
    status: "done",
    answer: "Here's a plan.",
    result: "Here's a plan.",
    plan,
  });
  const you = (text) => ({ who: "you", text });
  const reply = { who: "role", text: "Want it built?" };
  const api = { busy: false, send: jest.fn(), focusReply: jest.fn() };
  const at = (hh, mm) => new Date(2026, 9, 29, hh, mm).toISOString();
  const s = (over) => ({ status: "waiting", role: "dash", ...over });
  const RUNNING = {
    status: "running",
    startedAt: at(21, 14),
    steps: [
      s({
        id: "dashboard",
        kind: "dashboard",
        label: 'Create the "Home" dashboard',
        status: "done",
        finishedAt: at(21, 14),
      }),
      s({
        id: "build:0",
        kind: "build",
        piece: 0,
        role: "builder",
        label: "Build Lights panel",
        status: "done",
        finishedAt: at(21, 15),
      }),
      s({
        id: "check:0",
        kind: "check",
        piece: 0,
        role: "checker",
        label: "Check Lights panel",
        status: "done",
        detail: "Renders.\nVERDICT: PASSED",
        finishedAt: at(21, 16),
      }),
      s({
        id: "build:1",
        kind: "build",
        piece: 1,
        role: "builder",
        label: "Build Camera strip",
        status: "running",
        startedAt: at(21, 16),
      }),
      s({
        id: "check:1",
        kind: "check",
        piece: 1,
        role: "checker",
        label: "Check Camera strip",
      }),
      s({
        id: "place:0",
        kind: "place",
        piece: 0,
        label: "Place Lights panel",
      }),
      s({
        id: "place:1",
        kind: "place",
        piece: 1,
        label: "Place Camera strip",
      }),
    ],
  };
  const FAILED = {
    ...RUNNING,
    status: "finished-with-problems",
    finishedAt: at(21, 18),
    dashboard: { id: "12", name: "Home" },
    steps: RUNNING.steps.map((x) =>
      x.id === "build:1"
        ? {
            ...x,
            status: "failed",
            error: "cameras timed out after 30s",
            canFix: true,
            fixesLeft: 2,
            finishedAt: at(21, 17),
          }
        : x.id === "check:1" || x.id === "place:1"
          ? {
              ...x,
              status: "skipped",
              error: "Build Camera strip didn't finish",
            }
          : x.id === "place:0"
            ? { ...x, status: "done", finishedAt: at(21, 18) }
            : x,
    ),
  };

  let push = null;
  beforeEach(() => {
    push = null;
    Object.assign(window.mainApi.bots, {
      startPlanBuild: jest
        .fn()
        .mockResolvedValue({ buildId: "build_1", state: null }),
      getPlanBuild: jest.fn().mockResolvedValue(null),
      onPlanBuild: jest.fn((cb) => {
        push = (state) => act(() => cb({ buildId: "build_1", state }));
        return 9;
      }),
      stopPlanBuild: jest.fn().mockResolvedValue({ ok: true }),
      fixPlanBuild: jest.fn().mockResolvedValue({ ok: true }),
      retryPlanBuild: jest.fn().mockResolvedValue({ ok: true }),
      resumePlanBuild: jest.fn().mockResolvedValue({ ok: true }),
      approvePlanStep: jest.fn().mockResolvedValue({ ok: true }),
    });
  });

  // Asks the Dash Lead, gets the plan, and says Yes, build it.
  const buildIt = async (plan = PLAN, props = {}) => {
    render(
      <LeadWorkspace
        request={{ key: "role:dashlead" }}
        onClose={jest.fn()}
        {...props}
      />,
    );
    askStarter();
    const msgs = [you("Plan it"), planStep("1:t1", plan), reply];
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange(msgs);
    });
    throughSteps(reply, 2, api);
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    const choices = render(node);
    fireEvent.click(
      within(choices.container).getByRole("button", { name: "Yes, build it" }),
    );
    choices.unmount();
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalled(),
    );
    await waitFor(() => expect(push).not.toBeNull());
  };
  // The chat after the message the build started from.
  const chat = () => {
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    return render(node).container;
  };

  test("it builds here: the step, the lead's words, Stop in the reply box, the team at work (frame 3)", async () => {
    await buildIt();
    expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalledWith(PLAN, {
      recentId: "q_new",
    });
    push(RUNNING);
    const c = chat();
    expect(c).toHaveTextContent("Yes, build it");
    // Told as it goes (DASH-21 frame 2): the steps up front, then the one
    // it's on — not just "I'll tell you when it's done".
    expect(within(c).getByTestId("workspace-build-intro")).toHaveTextContent(
      "Building it now, in",
    );
    expect(within(c).getByTestId("workspace-build-now")).toHaveTextContent(
      "Builder is writing the draft",
    );
    expect(within(c).queryByTestId("workspace-build-reply")).toBeNull();
    // The reply box says what's going on, and its Stop stops the build.
    expect(mockAskProps.working.text).toBe(
      "The team is working · the Builder is building 2 widgets",
    );
    await act(async () => {
      await mockAskProps.working.onStop();
    });
    expect(window.mainApi.bots.stopPlanBuild).toHaveBeenCalledWith("build_1");

    // The outputs (DASH-21): the plan you said yes to, and its Build log.
    const side = screen.getByTestId("workspace-side");
    expect(within(side).getByTestId("workspace-output-plan")).toHaveTextContent(
      "You said yes",
    );
    expect(
      within(side).getByTestId("workspace-output-buildlog"),
    ).toHaveTextContent(/Step 4 of 7 · building for/);
    expect(within(side).queryByTestId("workspace-member")).toBeNull();
    fireEvent.click(within(side).getByTestId("workspace-output-buildlog"));
    const log = screen.getByTestId("workspace-build-log");
    // Every step from the start (DASH-20): where it is, and who's next.
    expect(
      within(log).getByTestId("workspace-build-log-head"),
    ).toHaveTextContent(/^Step 4 of 7 · building for/);
    const logRows = screen.getAllByTestId("workspace-build-log-row");
    expect(logRows.map((r) => r.getAttribute("data-state"))).toEqual([
      "done",
      "done",
      "done",
      "running",
      "next",
      "next",
      "next",
    ]);
    expect(logRows[3]).toHaveTextContent("Builder · writing the draft");
    expect(logRows[4]).toHaveTextContent("Check Camera stripChecker · next");
  });

  test("a failure: Let the Builder fix it, or leave it off — then Open Home (frames 33, 8)", async () => {
    const onOpenDashboard = jest.fn();
    await buildIt(PLAN, { onOpenDashboard });
    push(FAILED);
    let c = chat();
    // What happened, why, what's kept, what you can do (DASH-21 frame 3).
    const stopped = within(c).getByTestId("workspace-build-stopped");
    expect(stopped).toHaveTextContent("Camera strip didn't work.");
    expect(stopped).toHaveTextContent("Cameras timed out after 30s.");
    expect(stopped).toHaveTextContent(
      "Everything else that could be done is done",
    );
    expect(
      within(stopped)
        .getAllByTestId("workspace-build-stopped-option")
        .map((o) => o.textContent.split(" — ")[0]),
    ).toEqual(["Let the Builder fix it", "Change the plan", "Leave it out"]);
    fireEvent.click(
      within(c).getByRole("button", { name: "Let the Builder fix it" }),
    );
    await waitFor(() =>
      expect(window.mainApi.bots.fixPlanBuild).toHaveBeenCalledWith(
        "build_1",
        "build:1",
      ),
    );
    expect(
      within(screen.getByTestId("workspace-side")).getByTestId(
        "workspace-output-buildlog",
      ),
    ).toHaveTextContent("Stopped at step 4 of 7");
    c = chat();
    fireEvent.click(within(c).getByRole("button", { name: "Leave it out" }));
    c = chat();
    expect(within(c).getByTestId("workspace-build-reply")).toHaveTextContent(
      "Camera strip is left off.",
    );
    expect(
      within(screen.getByTestId("workspace-side")).getByTestId(
        "workspace-output-buildlog",
      ),
    ).toHaveTextContent(/Build log.*Done/);
    // The built dashboard is an output; it opens the Check report (frame 7).
    fireEvent.click(screen.getByTestId("workspace-output-dashboard"));
    expect(screen.getByTestId("workspace-check-report")).toHaveTextContent(
      "Lights panel — passed",
    );
    fireEvent.click(within(c).getByRole("button", { name: "Open Home" }));
    expect(onOpenDashboard).toHaveBeenCalledWith("12");
  });

  test("a provider it waits for: asked in the chat, with Connect or Later (DASH-21 frame 6)", async () => {
    await buildIt();
    const waiting = {
      ...RUNNING,
      status: "waiting-for-providers",
      finishedAt: at(21, 20),
      steps: [
        ...RUNNING.steps.map((x) => ({ ...x, status: "done" })),
        s({
          id: "bot:0",
          kind: "bot",
          label: "Save the Lights-off bot",
          status: "needs-provider",
          waitingFor: ["home-assistant"],
        }),
      ],
    };
    push(waiting);
    // Asked in the chat as it's needed (DASH-21 frame 6), not on the right.
    expect(
      within(screen.getByTestId("workspace-side")).queryByTestId(
        "workspace-build-needs",
      ),
    ).toBeNull();
    const c = chat();
    const needs = within(c).getByTestId("workspace-build-needs");
    expect(needs).toHaveTextContent(
      "The Lights-off bot needs Home Assistant before it can work.",
    );
    expect(
      within(needs).getByRole("button", { name: "Connect Home Assistant" }),
    ).toBeInTheDocument();
    // Later: it waits, and the chat stops asking.
    fireEvent.click(
      within(needs).getByRole("button", { name: "Later — it waits" }),
    );
    expect(within(c).queryByTestId("workspace-build-needs")).toBeNull();
    // …and one line stays, to connect it later.
    expect(
      within(c).getByTestId("workspace-build-needs-later"),
    ).toHaveTextContent(
      "Connect Home Assistant — The Lights-off bot waits for it",
    );
    expect(window.mainApi.bots.resumePlanBuild).not.toHaveBeenCalled();
  });

  test("each bot the build saves is told once to onBotMade (Create: a Workflow step places it)", async () => {
    const onBotMade = jest.fn();
    await buildIt(PLAN, { onBotMade });
    push({ ...RUNNING, bots: { 0: { id: "b_new", name: "Lights-off bot" } } });
    push({ ...RUNNING, bots: { 0: { id: "b_new", name: "Lights-off bot" } } });
    await waitFor(() => expect(onBotMade).toHaveBeenCalledTimes(1));
    expect(onBotMade).toHaveBeenCalledWith({
      id: "b_new",
      name: "Lights-off bot",
    });
  });

  test("a bot to test before it's saved: the test runs in the chat, not on the right (DASH-21 frame 8)", async () => {
    await buildIt();
    push({
      ...RUNNING,
      status: "waiting-for-you",
      steps: [
        ...RUNNING.steps.map((x) => ({ ...x, status: "done" })),
        s({
          id: "testbot:0",
          kind: "testbot",
          role: "you",
          label: "Test Lights-off bot",
          status: "needs-you",
          definition: {
            name: "Lights-off bot",
            mcpServers: ["Home Assistant"],
          },
        }),
      ],
    });
    const c = chat();
    expect(within(c).getByTestId("workspace-build-reply")).toHaveTextContent(
      "Lights-off bot is made — test it here before it's saved.",
    );
    const test = within(c).getByTestId("bot-test-output");
    expect(
      within(test).getByRole("button", { name: "Test" }),
    ).toBeInTheDocument();
    // No forced test (John, 2026-12-15): Save the bot is on.
    expect(
      within(test).getByRole("button", { name: "Save the bot" }),
    ).not.toBeDisabled();
    // Nothing to open on the right for it.
    expect(screen.queryByTestId("workspace-output-test")).toBeNull();
    expect(within(c).queryByTestId("workspace-build-card")).toBeNull();
  });

  test("one widget on its own: built to look at first — Looks good adds it (frame 31)", async () => {
    const ONE = {
      summary: "A calendar widget",
      pieces: [{ kind: "widget", name: "Calendar", source: "new" }],
    };
    await buildIt(ONE);
    // Through step 2 with nothing ticked: it only reads, said.
    expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalledWith(
      readsOnly(ONE),
      {
        cell: true,
        standalone: true,
        recentId: "q_new",
      },
    );
    push({
      status: "waiting-for-you",
      steps: [
        s({
          id: "build:0",
          kind: "build",
          piece: 0,
          role: "builder",
          label: "Build Calendar",
          status: "done",
        }),
        s({
          id: "check:0",
          kind: "check",
          piece: 0,
          role: "checker",
          label: "Check Calendar",
          status: "done",
        }),
        s({
          id: "preview:0",
          kind: "preview",
          piece: 0,
          role: "you",
          label: "Preview Calendar",
          status: "needs-you",
        }),
        s({ id: "save:0", kind: "save", piece: 0, label: "Install Calendar" }),
      ],
    });
    // Ready: listed in Outputs, never opened on the right by itself.
    expect(screen.queryByTestId("workspace-preview")).toBeNull();
    expect(screen.getByTestId("workspace-output-preview")).toBeInTheDocument();
    const c = chat();
    fireEvent.click(within(c).getByRole("button", { name: "Looks good" }));
    await waitFor(() =>
      expect(window.mainApi.bots.approvePlanStep).toHaveBeenCalledWith(
        "build_1",
        "preview:0",
        {},
      ),
    );
  });

  test("its preview ready after yes here: listed in Outputs, opened only by a click", async () => {
    const ONE = {
      summary: "A light shopping list",
      pieces: [{ kind: "widget", name: "Shopping Lite", source: "new" }],
    };
    await buildIt(ONE);
    const steps = (build, preview) => [
      s({
        id: "build:0",
        kind: "build",
        piece: 0,
        role: "builder",
        label: "Build Shopping Lite",
        status: build,
      }),
      s({
        id: "preview:0",
        kind: "preview",
        piece: 0,
        role: "you",
        label: "Preview Shopping Lite",
        status: preview,
      }),
    ];
    push({ status: "running", steps: steps("running", "waiting") });
    expect(screen.queryByTestId("workspace-preview")).toBeNull();
    push({ status: "waiting-for-you", steps: steps("done", "needs-you") });
    expect(screen.queryByTestId("workspace-preview")).toBeNull();
    fireEvent.click(screen.getByTestId("workspace-output-preview"));
    expect(screen.getByTestId("workspace-preview")).toBeInTheDocument();
  });

  test("a typed change at the preview is a fix for the Builder — your words show, never a new plan", async () => {
    const ONE = {
      summary: "A light shopping list",
      pieces: [{ kind: "widget", name: "Shopping Lite", source: "new" }],
    };
    await buildIt(ONE);
    window.mainApi.bots.revisePlanStep = jest
      .fn()
      .mockResolvedValue({ ok: true });
    const steps = (preview, build = "done") => [
      s({
        id: "build:0",
        kind: "build",
        piece: 0,
        role: "builder",
        label: "Build Shopping Lite",
        status: build,
      }),
      s({
        id: "check:0",
        kind: "check",
        piece: 0,
        role: "checker",
        label: "Check Shopping Lite",
        status: build === "done" ? "done" : "waiting",
      }),
      s({
        id: "preview:0",
        kind: "preview",
        piece: 0,
        role: "you",
        label: "Preview Shopping Lite",
        status: preview,
      }),
    ];
    push({ status: "waiting-for-you", steps: steps("needs-you") });
    // The reply box says where a change goes.
    expect(mockAskProps.placeholder).toBe(
      "Tell me what to change — it goes to the Builder as a fix",
    );
    const say = jest.fn();
    mockAskProps.controlRef.current = { say, focusReply: jest.fn() };
    let taken = false;
    act(() => {
      taken = mockAskProps.takeReply("Too much padding around the list items");
    });
    expect(taken).toBe(true);
    await waitFor(() =>
      expect(window.mainApi.bots.revisePlanStep).toHaveBeenCalledWith(
        "build_1",
        "preview:0",
        "Too much padding around the list items",
        null,
      ),
    );
    // Not to the Lead or the Planner.
    expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(say).toHaveBeenCalledWith({
        who: "you",
        text: "Too much padding around the list items",
        fix: true,
      }),
    );
    // In the chat: the build as it was, then the fix under your words.
    const fixMsg = {
      who: "you",
      text: "Too much padding around the list items",
      fix: true,
    };
    act(() => {
      mockAskProps.onMessagesChange([
        you("Plan it"),
        planStep("1:t1", ONE),
        reply,
        fixMsg,
      ]);
    });
    push({ status: "running", steps: steps("waiting", "running") });
    const earlier = chat();
    expect(earlier).toHaveTextContent("Builder built Shopping Lite");
    expect(
      within(earlier).queryByRole("button", { name: "Looks good" }),
    ).toBeNull();
    const under = () => {
      let node = null;
      act(() => {
        node = mockAskProps.renderAfter(fixMsg, 3, api);
      });
      return render(node).container;
    };
    expect(under()).toHaveTextContent(
      "Sent to the Builder as a fix · changing Shopping Lite",
    );
    push({ status: "waiting-for-you", steps: steps("needs-you") });
    const done = under();
    expect(done).toHaveTextContent("Builder changed Shopping Lite · fix 1");
    expect(
      within(done).getByRole("button", { name: "Looks good" }),
    ).toBeInTheDocument();
    // Something bigger: the next reply goes to the Planner instead.
    fireEvent.click(
      within(done).getByRole("button", { name: "Change the plan instead" }),
    );
    expect(mockAskProps.placeholder).toBe(
      "Tell the Planner what to change in the plan",
    );
    let toLead = true;
    act(() => {
      toLead = mockAskProps.takeReply("Use my other calendar instead");
    });
    expect(toLead).toBe(false);
    expect(window.mainApi.bots.revisePlanStep).toHaveBeenCalledTimes(1);
  });

  describe("at the preview, what's typed", () => {
    const ONE = {
      summary: "A light shopping list",
      pieces: [{ kind: "widget", name: "Shopping Lite", source: "new" }],
    };
    const steps = (preview, build = "done", save = "waiting") => [
      s({
        id: "build:0",
        kind: "build",
        piece: 0,
        role: "builder",
        label: "Build Shopping Lite",
        status: build,
      }),
      s({
        id: "check:0",
        kind: "check",
        piece: 0,
        role: "checker",
        label: "Check Shopping Lite",
        status: build === "done" ? "done" : "waiting",
      }),
      s({
        id: "preview:0",
        kind: "preview",
        piece: 0,
        role: "you",
        label: "Preview Shopping Lite",
        status: preview,
      }),
      s({
        id: "save:0",
        kind: "save",
        piece: 0,
        label: "Install Shopping Lite",
        status: save,
      }),
    ];
    const atPreview = async () => {
      await buildIt(ONE);
      window.mainApi.bots.revisePlanStep = jest
        .fn()
        .mockResolvedValue({ ok: true });
      push({ status: "waiting-for-you", steps: steps("needs-you") });
      const say = jest.fn();
      mockAskProps.controlRef.current = { say, focusReply: jest.fn() };
      return say;
    };
    const type = (t) => {
      let taken = null;
      act(() => {
        taken = mockAskProps.takeReply(t);
      });
      return taken;
    };

    test("“looks good” is Looks good — never a change", async () => {
      const say = await atPreview();
      expect(type("Looks good!")).toBe(true);
      await waitFor(() =>
        expect(window.mainApi.bots.approvePlanStep).toHaveBeenCalledWith(
          "build_1",
          "preview:0",
          {},
        ),
      );
      expect(window.mainApi.bots.revisePlanStep).not.toHaveBeenCalled();
      expect(say).toHaveBeenCalledWith({
        who: "you",
        text: "Looks good!",
        local: true,
      });
    });

    test("“thanks” changes nothing, and says how to keep it", async () => {
      const say = await atPreview();
      expect(type("thanks")).toBe(true);
      expect(window.mainApi.bots.revisePlanStep).not.toHaveBeenCalled();
      expect(window.mainApi.bots.approvePlanStep).not.toHaveBeenCalled();
      expect(say).toHaveBeenCalledWith(
        expect.objectContaining({
          who: "note",
          text: expect.stringMatching(/Nothing sent to the Builder/),
        }),
      );
    });

    test("a change the build refuses is your words and why — not a fix", async () => {
      const say = await atPreview();
      window.mainApi.bots.revisePlanStep.mockResolvedValue({
        error:
          "That's 5 changes — discard it and describe what you want again.",
      });
      type("Smaller text");
      await waitFor(() =>
        expect(say).toHaveBeenCalledWith({
          who: "you",
          text: "Smaller text",
          local: true,
        }),
      );
      expect(say).toHaveBeenCalledWith({
        who: "note",
        text: "Couldn't send that to the Builder: That's 5 changes — discard it and describe what you want again.",
      });
    });

    test("after Looks good, installing isn't called a fix", async () => {
      await atPreview();
      const fixMsg = { who: "you", text: "Smaller text", fix: true };
      act(() => {
        mockAskProps.onMessagesChange([
          you("Plan it"),
          planStep("1:t1", ONE),
          reply,
          fixMsg,
        ]);
      });
      push({ status: "running", steps: steps("done", "done", "running") });
      let node = null;
      act(() => {
        node = mockAskProps.renderAfter(fixMsg, 3, api);
      });
      const c = render(node).container;
      expect(c).not.toHaveTextContent("Sent to the Builder as a fix");
    });
  });

  test("stopped: Carry on building continues the same build in its place", async () => {
    await buildIt();
    push({ ...RUNNING, status: "stopped" });
    window.mainApi.bots.startPlanBuild.mockResolvedValue({
      buildId: "build_2",
      state: null,
    });
    fireEvent.click(
      within(chat()).getByRole("button", { name: "Carry on building" }),
    );
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenLastCalledWith(
        PLAN,
        { resumeFrom: "build_1", recentId: "q_new" },
      ),
    );
    await waitFor(() =>
      expect(window.mainApi.bots.saveCreateRecent).toHaveBeenLastCalledWith({
        id: "q_new",
        conversation: {
          workspacePlan: expect.objectContaining({
            builds: [expect.objectContaining({ buildId: "build_2", at: 2 })],
          }),
        },
      }),
    );
  });

  test("Recents tag a conversation by its build", async () => {
    window.mainApi.bots.listCreateRecent.mockResolvedValue([
      {
        id: "q3",
        kind: "question",
        title: "Plan me a Home dashboard",
        with: "role:dashlead",
        planned: true,
        built: "built",
        updatedAt: "2026-10-28T09:00:00Z",
      },
    ]);
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    const row = await screen.findByText("Plan me a Home dashboard");
    expect(row.closest("[data-testid='workspace-thread']")).toHaveTextContent(
      "Built",
    );
  });
  test("Yes, build it pressed twice starts one build", async () => {
    let finish;
    window.mainApi.bots.startPlanBuild = jest.fn(
      () => new Promise((r) => (finish = r)),
    );
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    askStarter();
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange([you("Plan it"), planStep("1:t1"), reply]);
    });
    const yes = () => {
      let node = null;
      act(() => {
        node = mockAskProps.renderAfter(reply, 2, api);
      });
      const r = render(node);
      const b = within(r.container).queryByRole("button", {
        name: "Yes, build it",
      });
      if (b) fireEvent.click(b);
      return { r, pressed: !!b };
    };
    expect(yes().pressed).toBe(true);
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalledTimes(1),
    );
    // While it starts: no second yes, here or on the right.
    const again = yes();
    expect(again.pressed).toBe(false);
    expect(again.r.container).toHaveTextContent("Starting the build…");
    fireEvent.click(screen.getByTestId("workspace-output-plan"));
    expect(
      within(screen.getByTestId("workspace-plan-output")).queryByRole(
        "button",
        { name: "Yes, build it" },
      ),
    ).toBeNull();
    await act(async () => finish({ buildId: "build_1", state: null }));
    expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalledTimes(1);
  });

  test("switched to another conversation while it started: the build isn't added there", async () => {
    let finish;
    window.mainApi.bots.startPlanBuild = jest.fn(
      () => new Promise((r) => (finish = r)),
    );
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    askStarter();
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange([you("Plan it"), planStep("1:t1"), reply]);
    });
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    const c = render(node);
    fireEvent.click(
      within(c.container).getByRole("button", { name: "Yes, build it" }),
    );
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalled(),
    );
    // Another conversation, then the build comes back.
    fireEvent.click(await screen.findByText("Do I have a clock?"));
    await act(async () => finish({ buildId: "build_1", state: null }));
    expect(window.mainApi.bots.saveCreateRecent).not.toHaveBeenCalledWith(
      expect.objectContaining({
        conversation: {
          workspacePlan: expect.objectContaining({
            builds: [expect.objectContaining({ buildId: "build_1" })],
          }),
        },
      }),
    );
  });

  test("a waiting provider resumes once per change in what's connected, not in a loop", async () => {
    await buildIt();
    const waiting = (finishedAt) => ({
      ...RUNNING,
      status: "waiting-for-providers",
      finishedAt,
      steps: [
        ...RUNNING.steps.map((x) => ({ ...x, status: "done" })),
        s({
          id: "bot:0",
          kind: "bot",
          label: "Save the bot",
          status: "needs-provider",
          waitingFor: ["a way to read cameras"],
        }),
      ],
    });
    push(waiting(at(21, 20)));
    push(waiting(at(21, 21)));
    // Not a provider type: nothing to resume by itself.
    expect(window.mainApi.bots.resumePlanBuild).not.toHaveBeenCalled();
  });

  test("removed: Build it again builds the plan anew", async () => {
    await buildIt();
    push({ ...FAILED, status: "removed" });
    window.mainApi.bots.startPlanBuild.mockResolvedValue({
      buildId: "build_2",
      state: null,
    });
    const c = chat();
    expect(within(c).getByTestId("workspace-build-reply")).toHaveTextContent(
      "I removed what the build made.",
    );
    fireEvent.click(within(c).getByRole("button", { name: "Build it again" }));
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenLastCalledWith(
        PLAN,
        { recentId: "q_new" },
      ),
    );
    await waitFor(() =>
      expect(window.mainApi.bots.saveCreateRecent).toHaveBeenLastCalledWith({
        id: "q_new",
        conversation: {
          workspacePlan: expect.objectContaining({
            builds: [
              expect.objectContaining({ buildId: "build_1" }),
              expect.objectContaining({ buildId: "build_2" }),
            ],
          }),
        },
      }),
    );
  });

  test("reopened: an earlier build shows as it ended, even when the app no longer has it", async () => {
    window.mainApi.bots.getCreateRecent = jest.fn().mockResolvedValue({
      conversation: {
        workspacePlan: {
          stepId: "2:t1",
          plan: PLAN,
          checks: {},
          edits: [],
          builds: [
            {
              buildId: "build_old",
              stepId: "1:t1",
              at: 2,
              kind: "dashboard",
              leftOff: [],
              last: { ...FAILED, status: "stopped" },
            },
          ],
        },
      },
    });
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    fireEvent.click(await screen.findByText("Do I have a clock?"));
    await waitFor(() =>
      expect(window.mainApi.bots.getCreateRecent).toHaveBeenCalledWith("q2"),
    );
    const msgs = [
      you("Plan it"),
      planStep("1:t1"),
      reply,
      you("Bigger"),
      planStep("2:t1"),
      reply,
    ];
    act(() => {
      mockAskProps.onMessagesChange(msgs);
    });
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    const c = render(node).container;
    await waitFor(() =>
      expect(within(c).getByTestId("workspace-build-step")).toHaveTextContent(
        "The build stopped",
      ),
    );
    // An earlier build offers nothing to press.
    expect(within(c).queryByTestId("workspace-build-choices")).toBeNull();
  });

  test("a second plan's build reuses the first one's work, or starts fresh if it can't", async () => {
    await buildIt();
    push({ ...FAILED, dashboard: { id: "12", name: "Home" } });
    const msgs = [
      you("Plan it"),
      planStep("1:t1"),
      reply,
      you("Bigger"),
      planStep("2:t1"),
      reply,
    ];
    act(() => {
      mockAskProps.onMessagesChange(msgs);
    });
    window.mainApi.bots.startPlanBuild = jest
      .fn()
      .mockResolvedValueOnce({
        error: "What the earlier build made was removed.",
      })
      .mockResolvedValueOnce({ buildId: "build_2", state: null });
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 5, api);
    });
    fireEvent.click(
      within(render(node).container).getByRole("button", {
        name: "Yes, build it",
      }),
    );
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalledTimes(2),
    );
    expect(window.mainApi.bots.startPlanBuild.mock.calls[0][1]).toEqual({
      resumeFrom: "build_1",
      recentId: "q_new",
    });
    expect(window.mainApi.bots.startPlanBuild.mock.calls[1][1]).toEqual({
      recentId: "q_new",
    });
  });

  test("unsaved edits on the dashboard it changes: it waits for them", async () => {
    globalThis.__dashboardDirtyId = "7";
    try {
      await (async () => {
        render(
          <LeadWorkspace
            request={{ key: "role:dashlead" }}
            onClose={jest.fn()}
          />,
        );
        askStarter();
        const TARGETED = {
          summary: "Lights on the kitchen dashboard",
          dashboard: { id: "7", name: "Kitchen Sink" },
          pieces: PLAN.pieces.filter((p) => p.kind === "widget"),
        };
        act(() => {
          mockAskProps.onStarted("q_new");
          mockAskProps.onMessagesChange([
            you("Plan it"),
            planStep("1:t1", TARGETED),
            reply,
          ]);
        });
        let node = null;
        act(() => {
          node = mockAskProps.renderAfter(reply, 2, api);
        });
        fireEvent.click(
          within(render(node).container).getByRole("button", {
            name: "Yes, make the changes",
          }),
        );
        await waitFor(() => {
          act(() => {
            node = mockAskProps.renderAfter(reply, 2, api);
          });
          expect(render(node).container).toHaveTextContent(
            "Save or cancel your edits to Kitchen Sink first",
          );
        });
        expect(window.mainApi.bots.startPlanBuild).not.toHaveBeenCalled();
      })();
    } finally {
      delete globalThis.__dashboardDirtyId;
    }
  });
  test("the walk: an install is reviewed first; Skip takes it out of the plan and waits for another yes", async () => {
    const REG = {
      ...PLAN,
      pieces: [
        {
          kind: "widget",
          name: "Weather",
          source: "registry",
          package: "@trops/weather",
        },
        ...PLAN.pieces,
      ],
    };
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    askStarter();
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange([
        you("Plan it"),
        planStep("1:t1", REG),
        reply,
      ]);
    });
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    fireEvent.click(
      within(render(node).container).getByRole("button", {
        name: "Yes, build it",
      }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Skip this piece" }),
    );
    // Weather is out of the plan; nothing was built.
    fireEvent.click(screen.getByTestId("workspace-output-plan"));
    expect(screen.getByTestId("workspace-plan-output")).not.toHaveTextContent(
      "Weather",
    );
    expect(window.mainApi.bots.startPlanBuild).not.toHaveBeenCalled();
  });
});

describe("release 3c: leads bring in the Dash team; Create opens here; changes show before and after", () => {
  const you = (text) => ({ who: "you", text });
  const PLAN = {
    summary: "Weather on Kitchen Sink",
    dashboard: { id: "7", name: "Kitchen Sink" },
    pieces: [
      {
        kind: "widget",
        name: "Weather",
        source: "registry",
        package: "@trops/weather",
      },
    ],
  };
  const dashStep = {
    who: "step",
    id: "1:t1",
    bot: "the Planner",
    label: "Brought in the Dash team · asked the Planner",
    status: "done",
    answer: "Here's a plan.",
    result: "Here's a plan.",
    dashTeam: true,
    plan: PLAN,
  };
  const reply = {
    who: "lead",
    text: "I brought in the Dash team. Want it built?",
  };
  const KITCHEN = {
    id: 7,
    name: "Kitchen Sink",
    layout: [
      {
        id: 1,
        component: "LayoutGridContainer",
        grid: {
          rows: 1,
          cols: 3,
          1.1: { component: 2 },
          1.2: { component: null },
          1.3: { component: null },
        },
      },
      { id: 2, component: "trops.inbox.InboxWatch" },
    ],
  };

  const openLead = () => {
    window.mainApi.workspace = {
      listWorkspacesForApplication: jest.fn().mockResolvedValue([KITCHEN]),
    };
    render(
      <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "What did my bots do today?" }),
    );
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange([you("Add the weather"), dashStep, reply]);
    });
  };

  test("a dashboard lead's change: the sidebar shows what was made, not who (DASH-21)", () => {
    openLead();
    const side = screen.getByTestId("workspace-side");
    expect(within(side).queryByTestId("workspace-team-group")).toBeNull();
    expect(within(side).queryByTestId("workspace-member")).toBeNull();
    // The Planner made the changes: they are the output.
    expect(within(side).getByTestId("workspace-output-plan")).toHaveTextContent(
      "— changes",
    );
  });

  test("a plan for this dashboard shows what changes: now and after, and Yes, make the changes (frame 30)", async () => {
    openLead();
    const side = screen.getByTestId("workspace-side");
    expect(within(side).getByTestId("workspace-output-plan")).toHaveTextContent(
      "Kitchen Sink — changes",
    );
    fireEvent.click(within(side).getByTestId("workspace-output-plan"));
    const out = screen.getByTestId("workspace-plan-output");
    expect(out).toHaveTextContent("Planner · the changes");
    expect(out).toHaveTextContent("Nothing changes until you say yes");
    await waitFor(() =>
      expect(screen.getAllByTestId("workspace-plan-grid")).toHaveLength(2),
    );
    const [now, after] = screen.getAllByTestId("workspace-plan-grid");
    const tiles = (g) =>
      within(g)
        .getAllByTestId("workspace-plan-tile")
        .map((t) => `${t.textContent.trim()}:${t.getAttribute("data-kind")}`);
    // What's added and what's empty is said, not only shown.
    expect(tiles(now)).toEqual([
      "Inbox Watch:keep",
      "empty cell:empty",
      "empty cell:empty",
    ]);
    expect(tiles(after)).toEqual([
      "Inbox Watch:keep",
      "Weather (added):add",
      "empty cell:empty",
    ]);
    expect(
      screen.getByRole("group", { name: "After: the dashboard's cells" }),
    ).toBeInTheDocument();
    expect(out).toHaveTextContent("Weather — added");
    expect(out).toHaveTextContent("Inbox Watch — unchanged");
    expect(
      within(out).getByRole("button", { name: "Yes, make the changes" }),
    ).toBeInTheDocument();
    // The chat shows the whole plan: what it changes.
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(dashStep, 1, {
        busy: false,
        send: jest.fn(),
        focusReply: jest.fn(),
      });
    });
    const inChat = within(render(node).container).getByTestId("chat-plan");
    expect(inChat).toHaveTextContent("Kitchen Sink — changes");
    expect(inChat).toHaveTextContent("Weather");
  });

  test("Open as a plan: the plan carries on as a new Dash Lead conversation", async () => {
    render(
      <LeadWorkspace
        request={{
          key: "role:dashlead",
          seed: {
            plan: PLAN,
            label: "Weather on my kitchen dashboard",
            messages: [
              { who: "you", text: "Weather on my kitchen dashboard" },
              { who: "planner", text: "Here's a plan." },
            ],
          },
        }}
        onClose={jest.fn()}
      />,
    );
    await waitFor(() =>
      expect(window.mainApi.bots.saveCreateRecent).toHaveBeenCalledWith({
        kind: "question",
        prompt: "Weather on my kitchen dashboard",
        conversation: {
          recipient: { role: "dashlead", roleName: "Dash Lead" },
          messages: expect.arrayContaining([
            expect.objectContaining({ who: "step", plan: PLAN }),
          ]),
        },
      }),
    );
    // Opened like any conversation in Recents.
    await waitFor(() => expect(mockAskProps.recentId).toBe("q_new"));
  });

  test("Open as a plan that can't be saved says so, rather than losing it", async () => {
    window.mainApi.bots.saveCreateRecent = jest
      .fn()
      .mockRejectedValue(new Error("disk full"));
    render(
      <LeadWorkspace
        request={{ key: "role:dashlead", seed: { plan: PLAN, messages: [] } }}
        onClose={jest.fn()}
      />,
    );
    expect(await screen.findByTestId("workspace-seed-error")).toHaveTextContent(
      "didn't come over",
    );
  });

  test("once it's built, the changed plan shows no before and after (the dashboard has it now)", async () => {
    window.mainApi.bots.startPlanBuild = jest
      .fn()
      .mockResolvedValue({ buildId: "build_9", state: null });
    window.mainApi.bots.getPlanBuild = jest.fn().mockResolvedValue({
      buildId: "build_9",
      state: {
        status: "done",
        dashboard: { id: "7", name: "Kitchen Sink", targeted: true },
        steps: [],
      },
    });
    window.mainApi.bots.onPlanBuild = jest.fn(() => 9);
    openLead();
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, {
        busy: false,
        send: jest.fn(),
        focusReply: jest.fn(),
      });
    });
    fireEvent.click(
      within(render(node).container).getByRole("button", {
        name: "Yes, make the changes",
      }),
    );
    // The registry widget is reviewed first.
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalled(),
    );
    // Built: its Build log says Done (DASH-21: the plan row says you said yes).
    await waitFor(() =>
      expect(
        within(screen.getByTestId("workspace-side")).getByTestId(
          "workspace-output-buildlog",
        ),
      ).toHaveTextContent("Done"),
    );
    fireEvent.click(
      within(screen.getByTestId("workspace-side")).getByTestId(
        "workspace-output-plan",
      ),
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryAllByTestId("workspace-plan-grid")).toHaveLength(0);
    expect(screen.getByTestId("workspace-plan-output")).toHaveTextContent(
      "Built",
    );
  });
});

test("release 4: opened on one of a lead's conversations (Review in conversation)", () => {
  render(
    <LeadWorkspace
      request={{ key: "lead:lead_7", recentId: "q1" }}
      onClose={jest.fn()}
    />,
  );
  expect(mockAskProps.recentId).toBe("q1");
});

// Release 6a (frames 35, 36): a smaller window folds the columns away.
describe("a smaller window", () => {
  const wideAs = window.innerWidth;
  afterEach(() => {
    window.innerWidth = wideAs;
  });

  it("Or start from › the registry opens in the middle; Outputs stays closed", () => {
    window.innerWidth = 1024;
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^A dashboard from the registry/ }),
    );
    expect(screen.getByTestId("make-way-registry")).toContainElement(
      screen.getByTestId("workspace-registry"),
    );
    expect(screen.getByRole("button", { name: /^Outputs/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("in the Planner rail (DASH-291) it is only the chat even in a wide window: no ☰, no Outputs, no close (DASH-308)", () => {
    window.innerWidth = 1600;
    const onClose = jest.fn();
    const { rerender } = render(
      <LeadWorkspace
        layout="rail"
        request={{ key: "lead:lead_7" }}
        onClose={onClose}
      />,
    );
    expect(screen.getByTestId("lead-workspace")).toHaveAttribute(
      "data-layout",
      "rail",
    );
    // No window around it.
    expect(screen.queryByRole("dialog")).toBeNull();
    // The board: who it's with, then the chat — no bar of switches.
    expect(screen.queryByTestId("workspace-nav")).toBeNull();
    expect(
      screen.queryByRole("complementary", { hidden: true, name: "Outputs" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /^Outputs/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Conversations and leads" }),
    ).toBeNull();
    expect(screen.getByTestId("rail-lead-head")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    // Its full view unfolds them, still without a close (the rail has it).
    rerender(
      <LeadWorkspace
        layout="rail"
        expanded
        request={{ key: "lead:lead_7" }}
        onClose={onClose}
      />,
    );
    expect(screen.getByTestId("workspace-nav")).not.toHaveClass("hidden");
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("in the lead's panel (DASH-330) the chat doesn't name the lead the panel's head already names", () => {
    window.innerWidth = 1600;
    const { rerender } = render(
      <LeadWorkspace layout="rail" request={{ key: "lead:lead_7" }} />,
    );
    const name = screen.getByTestId("rail-lead-head").textContent.slice(2);
    rerender(
      <LeadWorkspace
        layout="rail"
        request={{ key: "lead:lead_7" }}
        panelLead={name}
      />,
    );
    expect(screen.queryByTestId("rail-lead-head")).toBeNull();
    // With someone else (a door asked another lead), it still says who.
    rerender(
      <LeadWorkspace
        layout="rail"
        request={{ key: "lead:lead_7" }}
        panelLead="Probe Lead"
      />,
    );
    expect(screen.getByTestId("rail-lead-head")).toBeInTheDocument();
  });

  it("the left column folds to ☰, Outputs is a button that slides over; a waiting approval puts a dot on it", async () => {
    window.innerWidth = 1024;
    mockApprovals = [
      { id: "a1", request: { botId: "b1", toolName: "gmail_send" } },
    ];
    render(
      <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
    );
    expect(screen.getByTestId("workspace-nav")).toHaveClass("hidden");
    expect(
      screen.getByRole("complementary", { hidden: true, name: "Outputs" }),
    ).toHaveClass("hidden");
    const outputs = screen.getByRole("button", {
      name: "Outputs 0 — something needs you",
    });
    expect(screen.getByTestId("workspace-outputs-dot")).toBeInTheDocument();
    // Outputs slides over the conversation; its × closes it, not the window.
    fireEvent.click(outputs);
    const aside = screen.getByRole("complementary", { name: "Outputs" });
    expect(aside).toHaveClass("absolute");
    expect(screen.queryByRole("button", { name: "Expand" })).toBeNull();
    fireEvent.click(
      within(aside).getByRole("button", { name: "Close outputs" }),
    );
    expect(aside).toHaveClass("hidden");
    // ☰ opens the leads and conversations; picking one closes it.
    fireEvent.click(
      screen.getByRole("button", { name: "Conversations and leads" }),
    );
    const nav = screen.getByTestId("workspace-nav");
    expect(nav).toHaveClass("absolute");
    // The drawer covers ☰: clicking beside it, or Escape, closes it.
    fireEvent.click(screen.getByTestId("workspace-scrim"));
    expect(screen.getByTestId("workspace-nav")).toHaveClass("hidden");
    fireEvent.click(
      screen.getByRole("button", { name: "Conversations and leads" }),
    );
    fireEvent.keyDown(screen.getByTestId("workspace-nav"), { key: "Escape" });
    expect(screen.getByTestId("workspace-nav")).toHaveClass("hidden");
    fireEvent.click(
      screen.getByRole("button", { name: "Conversations and leads" }),
    );
    fireEvent.click(
      await within(screen.getByTestId("workspace-nav")).findByText(
        "Anything urgent?",
      ),
    );
    expect(screen.getByTestId("workspace-nav")).toHaveClass("hidden");
  });

  it("Escape closes a drawer, not the window; the header toggles say they're open; the window's × is in the header", () => {
    window.innerWidth = 1024;
    const onClose = jest.fn();
    render(
      <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={onClose} />,
    );
    const nav = screen.getByRole("button", { name: "Conversations and leads" });
    expect(nav).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(nav);
    expect(nav).toHaveAttribute("aria-expanded", "true");
    // Focus goes into the drawer.
    expect(screen.getByTestId("workspace-nav")).toContainElement(
      document.activeElement,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("workspace-nav")).toHaveClass("hidden");
    expect(onClose).not.toHaveBeenCalled();
    // …and back to the button that opened it.
    expect(document.activeElement).toBe(nav);
    const outs = screen.getByRole("button", { name: /^Outputs \d/ });
    fireEvent.click(outs);
    expect(outs).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.getByRole("complementary", { hidden: true, name: "Outputs" }),
    ).toHaveClass("hidden");
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close", exact: true }));
    expect(onClose).toHaveBeenCalled();
  });

  it("the drawer closes on + New conversation and on switching lead", () => {
    window.innerWidth = 1024;
    render(
      <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Conversations and leads" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "+ New conversation" }));
    expect(screen.getByTestId("workspace-nav")).toHaveClass("hidden");
    fireEvent.click(
      screen.getByRole("button", { name: "Conversations and leads" }),
    );
    fireEvent.click(screen.getByTestId("workspace-switcher"));
    fireEvent.click(
      within(screen.getByTestId("workspace-switcher-menu")).getByText(
        "Dash Lead",
      ),
    );
    expect(screen.getByTestId("workspace-nav")).toHaveClass("hidden");
  });

  it("growing the window brings the columns back", () => {
    window.innerWidth = 1024;
    render(
      <LeadWorkspace request={{ key: "lead:lead_7" }} onClose={jest.fn()} />,
    );
    expect(screen.getByTestId("workspace-nav")).toHaveClass("hidden");
    act(() => {
      window.innerWidth = 1600;
      window.dispatchEvent(new Event("resize"));
    });
    expect(screen.getByTestId("workspace-nav")).not.toHaveClass("hidden");
    expect(
      screen.queryByRole("button", { name: "Conversations and leads" }),
    ).toBeNull();
  });
});

describe("an empty cell (release 6c, frames 38, 39)", () => {
  const CELL = {
    workspaceId: "7",
    gridItemId: 3,
    cellNumber: "2.1",
    pageId: "p1",
    scope: "main",
  };
  const ONE = {
    summary: "A weather widget",
    pieces: [{ kind: "widget", name: "Weather", source: "new" }],
  };
  const you = (text) => ({ who: "you", text });
  const reply = { who: "role", text: "Put it there?" };
  const api = { busy: false, send: jest.fn(), focusReply: jest.fn() };
  const planStep = (plan) => ({
    who: "step",
    id: "1:t1",
    bot: "the Planner",
    label: "Asked the Planner",
    status: "done",
    answer: "Here's a plan.",
    result: "Here's a plan.",
    plan,
  });
  let push = null;
  beforeEach(() => {
    push = null;
    Object.assign(window.mainApi.bots, {
      startPlanBuild: jest
        .fn()
        .mockResolvedValue({ buildId: "build_c", state: null }),
      getPlanBuild: jest.fn().mockResolvedValue(null),
      onPlanBuild: jest.fn((cb) => {
        push = (state) => act(() => cb({ buildId: "build_c", state }));
        return 9;
      }),
      approvePlanStep: jest.fn().mockResolvedValue({ ok: true }),
    });
  });

  test("opens with the dashboard's lead: For: that cell, its greeting and starters", () => {
    render(<LeadWorkspace request={{ cell: CELL }} onClose={jest.fn()} />);
    expect(screen.getByTestId("workspace-about")).toHaveTextContent(
      "For: Kitchen Sink — the empty cell in row 2, column 1",
    );
    const start = screen.getByTestId("workspace-start");
    expect(start).toHaveTextContent("What should go in this cell?");
    expect(start).toHaveTextContent(
      "Kitchen Sink Lead brings in the Dash team",
    );
    expect(
      within(start).getByRole("button", { name: "The weather" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("workspace-switcher")).toHaveTextContent(
      "Kitchen Sink Lead",
    );
    fireEvent.click(within(start).getByRole("button", { name: "The weather" }));
    expect(mockAskProps.recipient).toMatchObject({ botId: "lead_7" });
    expect(mockAskProps.about.label).toBe("For");
    expect(mockAskProps.about.note).toMatch(/Plan exactly one widget/);
    expect(mockAskProps.about.cell).toMatchObject({
      gridItemId: 3,
      cellNumber: "2.1",
      dashboardName: "Kitchen Sink",
    });
  });

  test("a widget you already have: Which one, Settings, Review — nothing picked for you; Yes, preview it", async () => {
    const hour = {
      type: "select",
      defaultValue: "12",
      displayName: "Hour Format",
      options: [
        { displayName: "12-hour", value: "12" },
        { displayName: "24-hour", value: "24" },
      ],
    };
    mockRegistry.map = {
      "trops.clock.DigitalClockWidget": {
        displayName: "Digital Clock",
        package: "Clock",
        userConfig: { hourFormat: hour },
      },
      "trops.clock.FlipClockWidget": {
        displayName: "Flip Clock",
        package: "Clock",
        userConfig: { hourFormat: hour },
      },
    };
    const REUSE = {
      summary: "A clock",
      pieces: [
        {
          kind: "widget",
          name: "Digital Clock",
          source: "yours",
          package: "clock",
          settings: { hourFormat: "12" },
        },
      ],
    };
    render(<LeadWorkspace request={{ cell: CELL }} onClose={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "The weather" }));
    act(() => {
      mockAskProps.onStarted("q_reuse");
      mockAskProps.onMessagesChange([you("A clock"), planStep(REUSE), reply]);
    });
    const step = () => {
      let node = null;
      act(() => {
        node = mockAskProps.renderAfter(reply, 2, api);
      });
      return render(node);
    };
    // Which one: the package's widgets; the suggestion marked, none picked.
    let c = step();
    expect(c.container).toHaveTextContent(
      "You have 2 widgets in Clock. Which one should go in this cell?",
    );
    const tiles = within(c.container).getAllByTestId("reuse-tile");
    expect(tiles).toHaveLength(2);
    expect(tiles[0]).toHaveTextContent("Planner suggests");
    expect(
      within(c.container).getByRole("button", { name: "Next: settings" }),
    ).toBeDisabled();
    expect(
      within(c.container).queryByRole("button", { name: "Yes, build it" }),
    ).toBeNull();
    fireEvent.click(tiles[1]);
    fireEvent.click(
      within(c.container).getByRole("button", { name: "Next: settings" }),
    );
    c.unmount();
    // Settings: its own, the suggestion first.
    c = step();
    expect(c.container).toHaveTextContent("How should Flip Clock be set?");
    fireEvent.click(
      within(c.container).getByRole("radio", { name: "24-hour" }),
    );
    fireEvent.click(
      within(c.container).getByRole("button", { name: "Next: review" }),
    );
    c.unmount();
    // Review: what goes in; earlier steps read as question and answer.
    c = step();
    expect(c.container).toHaveTextContent("Here's Flip Clock. Put it in?");
    expect(c.container).toHaveTextContent("Hour Format: 24-hour");
    expect(c.container).toHaveTextContent(
      "Flip Clock — yours, already installed",
    );
    fireEvent.click(
      within(c.container).getByRole("button", { name: "Yes, preview it" }),
    );
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalled(),
    );
    const sent = JSON.stringify(
      window.mainApi.bots.startPlanBuild.mock.calls[0],
    );
    expect(sent).toContain("trops.clock.FlipClockWidget");
    // Nothing to build: ready at once — listed in Outputs.
    await waitFor(() => expect(push).not.toBeNull());
    push({
      status: "waiting-for-you",
      steps: [
        {
          id: "preview:0",
          kind: "preview",
          piece: 0,
          role: "you",
          label: "Preview Flip Clock",
          status: "needs-you",
        },
      ],
    });
    expect(screen.getByTestId("workspace-output-preview")).toBeInTheDocument();
    expect(sent).toMatch(/\\?"hourFormat\\?":\\?"24\\?"/);
    c.unmount();
    mockRegistry.map = {};
  });

  describe("a widget you already have reads from what it's built for", () => {
    const CAL = {
      summary: "My calendar for today",
      pieces: [
        {
          kind: "widget",
          name: "Calendar Today",
          source: "ai-built",
          package: "@ai-built/calendartoday",
          providers: ["google-calendar"],
        },
      ],
    };
    const open = (providers) => {
      mockRegistry.map = {
        "ai-built.calendartoday.CalendarToday": {
          displayName: "Calendar Today",
          package: "Calendar",
          providers: [{ type: "google-calendar", providerClass: "mcp" }],
          userConfig: {},
        },
      };
      render(
        <AppContext.Provider value={{ providers }}>
          <LeadWorkspace request={{ cell: CELL }} onClose={jest.fn()} />
        </AppContext.Provider>,
      );
      fireEvent.click(screen.getByRole("button", { name: "The weather" }));
      act(() => {
        mockAskProps.onStarted("q_cal");
        mockAskProps.onMessagesChange([
          you("My calendar for today"),
          planStep(CAL),
          reply,
        ]);
      });
    };
    const step = () => {
      let node = null;
      act(() => {
        node = mockAskProps.renderAfter(reply, 2, api);
      });
      return render(node);
    };
    const gcal = (name) => ({
      name,
      type: "google-calendar",
      providerClass: "mcp",
    });
    afterEach(() => {
      mockRegistry.map = {};
    });

    test("no provider question first; several of its kind: chosen in Settings, then it's the one", async () => {
      open({
        "Google Calendar": gcal("Google Calendar"),
        "Work Calendar": gcal("Work Calendar"),
        "Home Assistant MCP": {
          name: "Home Assistant MCP",
          type: "home-assistant-mcp",
          providerClass: "mcp",
        },
      });
      let c = step();
      // Straight to its settings (one widget in the package) — no
      // "where should it read from" first, and only calendars to pick.
      expect(c.container).toHaveTextContent(
        "How should Calendar Today be set?",
      );
      const reads = within(c.container).getByTestId("reuse-reads-from");
      expect(reads).toHaveTextContent("Google Calendar");
      expect(reads).toHaveTextContent("Work Calendar");
      expect(reads).not.toHaveTextContent("Home Assistant MCP");
      expect(
        within(c.container).getByRole("button", { name: "Next: review" }),
      ).toBeDisabled();
      fireEvent.click(
        within(c.container).getByRole("radio", { name: "Work Calendar" }),
      );
      fireEvent.click(
        within(c.container).getByRole("button", { name: "Next: review" }),
      );
      c.unmount();
      c = step();
      const row = within(c.container)
        .getAllByTestId("reuse-review-row")
        .find((r) => r.textContent.includes("Reads from"));
      expect(row).toHaveTextContent("Work Calendar");
      fireEvent.click(
        within(c.container).getByRole("button", { name: "Yes, preview it" }),
      );
      await waitFor(() =>
        expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalled(),
      );
      expect(
        JSON.stringify(window.mainApi.bots.startPlanBuild.mock.calls[0]),
      ).toContain("Work Calendar");
      c.unmount();
    });

    test("none of its kind: Review says what it needs — no Yes", () => {
      open({
        "Home Assistant MCP": {
          name: "Home Assistant MCP",
          type: "home-assistant-mcp",
          providerClass: "mcp",
        },
      });
      let c = step();
      fireEvent.click(
        within(c.container).getByRole("button", { name: "Next: review" }),
      );
      c.unmount();
      c = step();
      expect(c.container).toHaveTextContent(
        "Calendar Today reads from Google Calendar, and you don't have one it can use yet.",
      );
      expect(
        within(c.container).queryByRole("button", { name: "Yes, preview it" }),
      ).toBeNull();
      // Nor does a typed yes (or the side's Yes) start it.
      let taken = null;
      act(() => {
        taken = mockAskProps.takeReply("yes");
      });
      expect(taken).toBe(false);
      expect(window.mainApi.bots.startPlanBuild).not.toHaveBeenCalled();
      c.unmount();
    });
  });

  test("a plan with more than one widget doesn't fit: the check says so, nothing is built", () => {
    render(<LeadWorkspace request={{ cell: CELL }} onClose={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "The weather" }));
    const TWO = {
      summary: "Two",
      pieces: [
        { kind: "widget", name: "Weather", source: "new" },
        { kind: "widget", name: "Clock", source: "new" },
      ],
    };
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange([you("The weather"), planStep(TWO), reply]);
    });
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    const choices = render(node);
    expect(
      within(choices.container).queryByRole("button", { name: "Yes, add it" }),
    ).toBeNull();
    expect(
      within(choices.container).getByRole("button", {
        name: "Ask the Planner to fix it",
      }),
    ).toBeInTheDocument();
    choices.unmount();
    expect(window.mainApi.bots.startPlanBuild).not.toHaveBeenCalled();
  });

  test("New conversation drops the cell: the next plan isn't for it", () => {
    render(<LeadWorkspace request={{ cell: CELL }} onClose={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "+ New conversation" }));
    expect(screen.queryByTestId("workspace-about")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "What did my bots do today?" }),
    );
    expect(mockAskProps.about).toBeNull();
  });

  test("once it's in the cell, it's done: nothing to click, the window closes", async () => {
    const onClose = jest.fn();
    await yesAddIt(onClose);
    const heard = [];
    const listen = (e) => heard.push(e.detail);
    window.addEventListener("dash:place-widget-in-cell", listen);
    push({
      status: "running",
      steps: [{ ...DONE.steps[0], status: "running" }],
    });
    push(DONE);
    act(() => heard[0].onPlaced(true));
    window.removeEventListener("dash:place-widget-in-cell", listen);
    expect(
      within(chat()).getByTestId("workspace-build-reply"),
    ).toHaveTextContent("Weather is in the cell you picked.");
    expect(within(chat()).queryByTestId("workspace-build-choices")).toBeNull();
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 3000 });
  });

  test("a build that ends waiting for a provider is put in too", async () => {
    await yesAddIt();
    const heard = [];
    const listen = (e) => heard.push(e.detail);
    window.addEventListener("dash:place-widget-in-cell", listen);
    push({
      status: "running",
      steps: [{ ...DONE.steps[0], status: "running" }],
    });
    push({ ...DONE, status: "waiting-for-providers" });
    window.removeEventListener("dash:place-widget-in-cell", listen);
    expect(heard).toHaveLength(1);
  });

  test("a dashboard with no lead: the Dash Lead", () => {
    render(
      <LeadWorkspace
        request={{ cell: { ...CELL, workspaceId: "99" } }}
        onClose={jest.fn()}
      />,
    );
    expect(screen.getByTestId("workspace-switcher")).toHaveTextContent(
      "Dash Lead",
    );
    expect(screen.getByTestId("workspace-about")).toHaveTextContent(
      "For: Your dashboard — the empty cell in row 2, column 1",
    );
  });

  const yesAddIt = async (onClose = jest.fn()) => {
    render(<LeadWorkspace request={{ cell: CELL }} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "The weather" }));
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange([you("The weather"), planStep(ONE), reply]);
    });
    throughSteps(reply, 2, api);
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    const choices = render(node);
    fireEvent.click(
      within(choices.container).getByRole("button", { name: "Yes, build it" }),
    );
    choices.unmount();
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalled(),
    );
    await waitFor(() => expect(push).not.toBeNull());
  };
  const chat = () => {
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    return render(node).container;
  };
  const DONE = {
    status: "done",
    made: [
      {
        component: "ai-built.weather.Weather",
        inputs: { settings: { units: "c" } },
      },
    ],
    steps: [
      { id: "build:0", kind: "build", label: "Build Weather", status: "done" },
      {
        id: "install:0",
        kind: "install",
        label: "Install Weather",
        status: "done",
      },
    ],
  };

  test("Yes, build it: built as a cell's, without the dashboard; the editor puts it in", async () => {
    await yesAddIt();
    // Through step 2 with nothing ticked: it only reads, said.
    expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalledWith(
      readsOnly(ONE),
      {
        cell: true,
        recentId: "q_new",
      },
    );
    const heard = [];
    const listen = (e) => heard.push(e.detail);
    window.addEventListener("dash:place-widget-in-cell", listen);
    push({
      status: "running",
      steps: [{ ...DONE.steps[0], status: "running" }],
    });
    push(DONE);
    window.removeEventListener("dash:place-widget-in-cell", listen);
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({
      widgetComponentName: "ai-built.weather.Weather",
      cellNumber: "2.1",
      gridItemId: 3,
      workspaceId: "7",
      pageId: "p1",
      scope: "main",
      userPrefs: { units: "c" },
    });
    expect(
      within(chat()).getByTestId("workspace-build-reply"),
    ).toHaveTextContent("putting it in the cell you picked");
    act(() => heard[0].onPlaced(true));
    const c = chat();
    expect(within(c).getByTestId("workspace-build-reply")).toHaveTextContent(
      "Weather is in the cell you picked. Save Kitchen Sink to keep it.",
    );
    expect(
      within(c).queryByRole("button", { name: "Put it in the cell" }),
    ).toBeNull();
  });

  test("steps 2 and 3 come first; what the user chose is built and placed (does, talks-step frames)", async () => {
    window.mainApi.bots.list = jest.fn().mockResolvedValue([
      {
        id: "bot_recipe",
        ref: "local/recipe-bot",
        name: "Recipe Bot",
        workspaceId: "7",
        publishes: [{ name: "meal", label: "planned meal" }],
      },
    ]);
    window.mainApi.bots.listToolSources = jest.fn().mockResolvedValue([]);
    const SPEC = {
      ...ONE,
      pieces: [
        {
          ...ONE.pieces[0],
          refresh: "every 5 minutes",
          events: ["dayIsRainy"],
          sends: [
            {
              event: "dayIsRainy",
              when: "when rain is coming",
              carries: "the hour it starts",
            },
          ],
        },
      ],
    };
    render(<LeadWorkspace request={{ cell: CELL }} onClose={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "The weather" }));
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange([
        you("The weather"),
        planStep(SPEC),
        reply,
      ]);
    });
    // Step 2: no build yet, anywhere.
    let c = chat();
    expect(c).toHaveTextContent("Step 2 of 5");
    // The Planner asks it, as a question in the chat.
    expect(within(c).getByTestId("wizard-question")).toHaveTextContent(
      "What should it start with?",
    );
    expect(
      within(c).queryByRole("button", { name: "Yes, build it" }),
    ).toBeNull();
    // The sidebar holds outputs only; the steps are in the chat (DASH-21).
    expect(screen.queryByTestId("workspace-review-in-chat")).toBeNull();
    fireEvent.click(within(c).getByRole("radio", { name: "Every hour" }));
    fireEvent.click(within(c).getByRole("button", { name: "Next: talks to" }));
    // Step 3: Dash's three, its own proposed, the dashboard's bot.
    await waitFor(() => expect(window.mainApi.bots.list).toHaveBeenCalled());
    c = chat();
    expect(c).toHaveTextContent("Step 3 of 5");
    // What every widget sends: one folded line, open to see.
    fireEvent.click(within(c).getByRole("button", { name: "Show" }));
    expect(within(c).getAllByTestId("talks-always")).toHaveLength(3);
    fireEvent.click(within(c).getByLabelText("When rain is coming"));
    fireEvent.click(within(c).getByLabelText("Recipe Bot's planned meal"));
    fireEvent.click(within(c).getByRole("button", { name: "Next: looks" }));
    // Step 4: the looks, drawn; pick one, then on.
    c = chat();
    expect(c).toHaveTextContent("Step 4 of 5");
    // The looks across the window: no side strip; the × in the header.
    expect(screen.getByRole("complementary", { name: "Outputs" })).toHaveClass(
      "hidden",
    );
    expect(
      within(screen.getByRole("region", { name: "Conversation" })).getByRole(
        "button",
        { name: "Close" },
      ),
    ).toBeInTheDocument();
    expect(within(c).getAllByTestId("look-idea").length).toBe(3);
    fireEvent.click(within(c).getByRole("button", { name: "Use Cards" }));
    c = chat();
    expect(within(c).getByTestId("wizard-looks-tweak")).toBeInTheDocument();
    fireEvent.click(within(c).getByRole("button", { name: "Next: review" }));
    // Review & build: what was chosen says so; Change goes back to its step.
    c = chat();
    const row = (k) =>
      c.querySelector(`[data-testid="review-row"][data-key="${k}"]`);
    expect(row("updates")).toHaveTextContent("Every hour");
    expect(row("updates")).toHaveTextContent("You chose");
    expect(row("talks")).toHaveTextContent(
      "Sends readComplete, renderComplete, readFailed",
    );
    expect(row("talks")).not.toHaveTextContent("dayIsRainy");
    expect(row("talks")).toHaveTextContent("Listens for: Recipe Bot's meal");
    fireEvent.click(
      within(c).getByRole("button", { name: "Change Talks to others" }),
    );
    c = chat();
    expect(within(c).getByTestId("wizard-talks")).toBeInTheDocument();
    // What was chosen is still ticked.
    expect(within(c).getByLabelText("Recipe Bot's planned meal")).toBeChecked();
    expect(within(c).getByLabelText("When rain is coming")).not.toBeChecked();
    fireEvent.click(within(c).getByRole("button", { name: "Next: looks" }));
    // The look picked stays picked.
    c = chat();
    expect(within(c).getByTestId("wizard-looks-tweak")).toHaveTextContent(
      "Cards · change it",
    );
    fireEvent.click(within(c).getByRole("button", { name: "Next: review" }));
    c = chat();
    fireEvent.click(within(c).getByRole("button", { name: "Yes, build it" }));
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalled(),
    );
    const built = window.mainApi.bots.startPlanBuild.mock.calls[0][0];
    expect(built.pieces[0]).toMatchObject({
      look: { id: "cards" },
      refresh: "Every hour",
      events: [],
      listens: [
        {
          bot: "Recipe Bot",
          botId: "bot_recipe",
          ref: "local/recipe-bot",
          result: "meal",
          handler: "showRecipeBotMeal",
        },
      ],
    });
    // Put in the cell with what it shows from the bot.
    await waitFor(() => expect(push).not.toBeNull());
    const heard = [];
    const listen = (e) => heard.push(e.detail);
    window.addEventListener("dash:place-widget-in-cell", listen);
    push({
      status: "running",
      steps: [{ ...DONE.steps[0], status: "running" }],
    });
    push(DONE);
    window.removeEventListener("dash:place-widget-in-cell", listen);
    expect(heard).toHaveLength(1);
    expect(heard[0].listeners).toEqual({
      showRecipeBotMeal: ["bot:local/recipe-bot[bot_recipe].result.meal"],
    });
  });

  test("not being edited any more: it says so, and Put it in the cell tries again", async () => {
    await yesAddIt();
    const heard = [];
    const listen = (e) => heard.push(e.detail);
    window.addEventListener("dash:place-widget-in-cell", listen);
    push({
      status: "running",
      steps: [{ ...DONE.steps[0], status: "running" }],
    });
    push(DONE);
    act(() => heard[0].onPlaced("preview"));
    const c = chat();
    expect(within(c).getByTestId("workspace-build-reply")).toHaveTextContent(
      "Kitchen Sink isn't being edited any more",
    );
    fireEvent.click(
      within(c).getByRole("button", { name: "Put it in the cell" }),
    );
    window.removeEventListener("dash:place-widget-in-cell", listen);
    expect(heard).toHaveLength(2);
  });

  test("no editor answers: not placed", async () => {
    await yesAddIt();
    jest.useFakeTimers();
    try {
      push({
        status: "running",
        steps: [{ ...DONE.steps[0], status: "running" }],
      });
      push(DONE);
      act(() => jest.advanceTimersByTime(8000));
    } finally {
      jest.useRealTimers();
    }
    expect(
      within(chat()).getByRole("button", { name: "Put it in the cell" }),
    ).toBeInTheDocument();
  });

  test("a finished cell build reopened isn't put in again by itself", async () => {
    await yesAddIt();
    const heard = [];
    const listen = (e) => heard.push(e.detail);
    window.addEventListener("dash:place-widget-in-cell", listen);
    push(DONE);
    window.removeEventListener("dash:place-widget-in-cell", listen);
    expect(heard).toHaveLength(0);
    expect(
      within(chat()).getByRole("button", { name: "Put it in the cell" }),
    ).toBeInTheDocument();
  });
});

describe("Change with AI (release 6c, frame 40)", () => {
  const DOOR = {
    component: "trops.weather.Weather",
    sourcePackage: "@trops/weather",
    itemId: 12,
    workspaceId: "7",
    pageId: "p1",
    scope: "main",
    settings: { units: "f" },
  };
  const TARGET = {
    component: "trops.weather.Weather",
    componentName: "Weather",
    displayName: "Weather",
    package: "@trops/weather",
    config: {
      userConfig: {
        units: { displayName: "Units", defaultValue: "f" },
        days: { displayName: "Forecast", defaultValue: 5 },
      },
    },
  };
  const you = (text) => ({ who: "you", text });
  const reply = { who: "role", text: "Change it?" };
  const api = { busy: false, send: jest.fn(), focusReply: jest.fn() };
  const planStep = (plan) => ({
    who: "step",
    id: "1:t1",
    bot: "the Planner",
    label: "Asked the Planner",
    status: "done",
    answer: "Here's a plan.",
    result: "Here's a plan.",
    plan,
  });
  let push = null;
  beforeEach(() => {
    push = null;
    mockWidgetTarget = {
      status: "ready",
      target: TARGET,
      mode: "new",
      usedOn: ["Kitchen Sink"],
    };
    Object.assign(window.mainApi.bots, {
      startPlanBuild: jest
        .fn()
        .mockResolvedValue({ buildId: "build_w", state: null }),
      getPlanBuild: jest.fn().mockResolvedValue(null),
      onPlanBuild: jest.fn((cb) => {
        push = (state) => act(() => cb({ buildId: "build_w", state }));
        return 9;
      }),
    });
  });
  afterEach(() => {
    mockWidgetTarget = { status: "none", target: null, mode: null, usedOn: [] };
  });

  test("opens with its dashboard's lead: Changing: Weather — on Kitchen Sink", () => {
    render(<LeadWorkspace request={{ widget: DOOR }} onClose={jest.fn()} />);
    expect(screen.getByTestId("workspace-switcher")).toHaveTextContent(
      "Kitchen Sink Lead",
    );
    expect(screen.getByTestId("workspace-about")).toHaveTextContent(
      "Changing: Weather — on Kitchen Sink",
    );
    expect(screen.getByTestId("workspace-start")).toHaveTextContent(
      "What should change in Weather?",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Change its settings" }),
    );
    expect(mockAskProps.recipient).toMatchObject({ botId: "lead_7" });
    expect(mockAskProps.about.widget).toMatchObject({
      component: "trops.weather.Weather",
      itemId: 12,
      mode: "new",
    });
  });

  test("from the Widgets page: the Dash Lead", () => {
    render(
      <LeadWorkspace
        request={{ widget: { ...DOOR, itemId: null, workspaceId: null } }}
        onClose={jest.fn()}
      />,
    );
    expect(screen.getByTestId("workspace-switcher")).toHaveTextContent(
      "Dash Lead",
    );
    expect(screen.getByTestId("workspace-about")).toHaveTextContent(
      "Changing: Weather",
    );
  });

  test("Edit the code yourself: the Widget Builder on it, by hand; the window closes", () => {
    const onClose = jest.fn();
    render(<LeadWorkspace request={{ widget: DOOR }} onClose={onClose} />);
    const heard = [];
    const listen = (e) => heard.push(e.detail);
    window.addEventListener("dash:edit-widget-code", listen);
    fireEvent.click(
      screen.getByRole("button", { name: "Edit the code yourself" }),
    );
    window.removeEventListener("dash:edit-widget-code", listen);
    expect(heard[0]).toMatchObject({
      widgetComponentName: "trops.weather.Weather",
      sourcePackage: "@trops/weather",
      widgetId: 12,
      workspaceId: "7",
      userPrefs: { units: "f" },
    });
    expect(onClose).toHaveBeenCalled();
  });

  test("in place or new, when it can go either way: the plan's switch decides the build", async () => {
    mockWidgetTarget = {
      ...mockWidgetTarget,
      mode: "update",
      canInPlace: true,
    };
    const CODE = {
      summary: "Hourly",
      pieces: [
        {
          kind: "widget",
          name: "Weather",
          source: "update",
          package: "@trops/weather",
        },
      ],
    };
    render(<LeadWorkspace request={{ widget: DOOR }} onClose={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange([you("Show more"), planStep(CODE), reply]);
    });
    fireEvent.click(screen.getByTestId("workspace-output-plan"));
    const sw = within(
      screen.getByTestId("workspace-plan-widget-mode"),
    ).getByRole("switch");
    fireEvent.click(sw);
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    const choices = render(node);
    fireEvent.click(
      within(choices.container).getByRole("button", { name: "Yes, change it" }),
    );
    choices.unmount();
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalled(),
    );
    expect(window.mainApi.bots.startPlanBuild.mock.calls[0][1].edit.mode).toBe(
      "new",
    );
  });

  test("signed out, theirs perhaps: Sign in to change it in place", () => {
    mockWidgetTarget = { ...mockWidgetTarget, mode: "new", canSignIn: true };
    const CODE = {
      summary: "Hourly",
      pieces: [{ kind: "widget", name: "Weather 2", source: "new" }],
    };
    render(<LeadWorkspace request={{ widget: DOOR }} onClose={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange([you("Show more"), planStep(CODE), reply]);
    });
    fireEvent.click(screen.getByTestId("workspace-output-plan"));
    expect(screen.getByTestId("workspace-plan-widget-mode")).toHaveTextContent(
      "Published Weather yourself? Sign in to change it in place.",
    );
  });

  test("a widget that isn't installed any more says so", () => {
    mockWidgetTarget = {
      status: "missing",
      target: null,
      mode: null,
      usedOn: [],
    };
    render(<LeadWorkspace request={{ widget: DOOR }} onClose={jest.fn()} />);
    expect(screen.getByTestId("workspace-start")).toHaveTextContent(
      "That widget isn't installed any more",
    );
  });

  const yesChangeIt = async (plan) => {
    render(<LeadWorkspace request={{ widget: DOOR }} onClose={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    act(() => {
      mockAskProps.onStarted("q_new");
      mockAskProps.onMessagesChange([you("Show more"), planStep(plan), reply]);
    });
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    const choices = render(node);
    fireEvent.click(
      within(choices.container).getByRole("button", { name: "Yes, change it" }),
    );
    choices.unmount();
    await waitFor(() =>
      expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalled(),
    );
    await waitFor(() => expect(push).not.toBeNull());
  };
  const chat = () => {
    let node = null;
    act(() => {
      node = mockAskProps.renderAfter(reply, 2, api);
    });
    return render(node).container;
  };

  test("only its settings: set on that copy, without the Builder", async () => {
    const SETTINGS = {
      summary: "°C",
      pieces: [
        {
          kind: "widget",
          name: "Weather",
          source: "settings",
          settings: { units: "c" },
        },
      ],
    };
    await yesChangeIt(SETTINGS);
    expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalledWith(SETTINGS, {
      settings: {
        workspaceId: "7",
        itemId: 12,
        pageId: "p1",
        scope: "main",
        component: "trops.weather.Weather",
        displayName: "Weather",
      },
      recentId: "q_new",
    });
    push({
      status: "done",
      dashboard: { id: "7", name: "Kitchen Sink", targeted: true },
      steps: [
        {
          id: "settings:0",
          kind: "settings",
          status: "done",
          label: "Change Weather's settings",
          detail: "units",
        },
      ],
    });
    expect(
      within(chat()).getByTestId("workspace-build-reply"),
    ).toHaveTextContent(
      "Weather's settings are changed on Kitchen Sink: Units. Only this copy changed.",
    );
  });

  test("what it does: an edit build; done, the new one goes in its place", async () => {
    const CODE = {
      summary: "Hourly",
      pieces: [{ kind: "widget", name: "Weather Hourly", source: "new" }],
    };
    await yesChangeIt(CODE);
    expect(window.mainApi.bots.startPlanBuild).toHaveBeenCalledWith(CODE, {
      edit: {
        component: "trops.weather.Weather",
        mode: "new",
        displayName: "Weather",
        // Its own (units); days only held the default (DASH-252).
        settings: { units: "f" },
        providers: null,
        workspaceId: "7",
      },
      recentId: "q_new",
    });
    const heard = [];
    const listen = (e) => heard.push(e.detail);
    window.addEventListener("dash:swap-widget-in-cell", listen);
    push({
      status: "running",
      steps: [
        {
          kind: "build",
          status: "running",
          label: "Write the change into a draft",
        },
      ],
    });
    push({
      status: "done",
      made: [{ component: "ai-built.weatherhourly.WeatherHourly" }],
      steps: [
        {
          kind: "build",
          status: "done",
          label: "Write the change into a draft",
        },
        { kind: "save", status: "done", label: "Install Weather Hourly" },
      ],
    });
    window.removeEventListener("dash:swap-widget-in-cell", listen);
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({
      widgetComponentName: "ai-built.weatherhourly.WeatherHourly",
      widgetId: 12,
      workspaceId: "7",
      pageId: "p1",
      scope: "main",
    });
    act(() => heard[0].onPlaced(true));
    expect(
      within(chat()).getByTestId("workspace-build-reply"),
    ).toHaveTextContent(
      "Weather Hourly is in Weather's place on Kitchen Sink. Save Kitchen Sink to keep it.",
    );
  });

  test("in place: done, it's reloaded everywhere; nothing is swapped", async () => {
    mockWidgetTarget = { ...mockWidgetTarget, mode: "update" };
    const CODE = {
      summary: "Hourly",
      pieces: [
        {
          kind: "widget",
          name: "Weather",
          source: "update",
          package: "@trops/weather",
        },
      ],
    };
    await yesChangeIt(CODE);
    const changed = [];
    const swapped = [];
    const onChanged = (e) => changed.push(e.detail);
    const onSwap = (e) => swapped.push(e.detail);
    window.addEventListener("dash:widget-changed", onChanged);
    window.addEventListener("dash:swap-widget-in-cell", onSwap);
    push({
      status: "running",
      steps: [{ kind: "build", status: "running", label: "x" }],
    });
    push({
      status: "done",
      made: [{ component: "trops.weather.Weather" }],
      steps: [{ kind: "save", status: "done", label: "Update Weather" }],
    });
    window.removeEventListener("dash:widget-changed", onChanged);
    window.removeEventListener("dash:swap-widget-in-cell", onSwap);
    expect(changed).toEqual([
      { package: "@trops/weather", component: "trops.weather.Weather" },
    ]);
    expect(swapped).toHaveLength(0);
    expect(
      within(chat()).getByTestId("workspace-build-reply"),
    ).toHaveTextContent(
      "Weather is updated — everywhere it's used shows the change.",
    );
  });
});

describe("unfinished Create plans in the Dash Lead's Recents (release 6c)", () => {
  const OLD_PLAN = {
    summary: "A Home dashboard",
    pieces: [
      { kind: "widget", name: "Weather", source: "new" },
      { kind: "layout", name: "Home", source: "new" },
    ],
  };
  beforeEach(() => {
    window.mainApi.bots.listCreateRecent = jest.fn().mockResolvedValue([
      {
        id: "plan_old",
        kind: "plan",
        title: "Home",
        status: "stopped",
        updatedAt: "2026-10-28T10:00:00Z",
      },
      {
        id: "q2",
        kind: "question",
        title: "Do I have a clock?",
        with: "role:dashlead",
        updatedAt: "2026-10-28T08:00:00Z",
      },
    ]);
  });

  test("listed with what became of it; opening one carries it on, with its build", async () => {
    window.mainApi.bots.getCreateRecent = jest.fn().mockResolvedValue({
      id: "plan_old",
      kind: "plan",
      prompt: "Plan me a Home dashboard",
      conversation: {
        plan: OLD_PLAN,
        checks: { "install:x": "done" },
        messages: [
          { who: "you", text: "Plan me a Home dashboard" },
          { who: "planner", text: "Here's a Home dashboard." },
        ],
      },
      build: {
        buildId: "build_old",
        plan: OLD_PLAN,
        state: { status: "stopped", steps: [] },
      },
    });
    window.mainApi.bots.saveCreateRecent = jest
      .fn()
      .mockResolvedValue({ id: "q_carried" });
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    const row = await screen.findByRole("button", { name: /Home/ });
    expect(row).toHaveTextContent("From Create · Stopped");
    fireEvent.click(row);
    await waitFor(() =>
      expect(window.mainApi.bots.saveCreateRecent).toHaveBeenCalled(),
    );
    const saved = window.mainApi.bots.saveCreateRecent.mock.calls[0][0];
    expect(saved.carryFrom).toBe("plan_old");
    const msgs = saved.conversation.messages;
    expect(msgs[0]).toEqual({ who: "you", text: "Plan me a Home dashboard" });
    expect(msgs[1]).toMatchObject({ who: "step", plan: OLD_PLAN });
    expect(msgs[msgs.length - 1].text).toMatch(/and how its build went/);
    expect(saved.conversation.workspacePlan).toMatchObject({
      stepId: msgs[1].id,
      plan: OLD_PLAN,
      checks: { "install:x": "done" },
      builds: [
        {
          stepId: msgs[1].id,
          buildId: "build_old",
          kind: "dashboard",
          at: msgs.length - 1,
          last: { status: "stopped", steps: [] },
        },
      ],
    });
    await waitFor(() => expect(mockAskProps.recentId).toBe("q_carried"));
  });

  test("a draft asks to build it", async () => {
    window.mainApi.bots.getCreateRecent = jest.fn().mockResolvedValue({
      id: "plan_old",
      kind: "plan",
      conversation: { plan: OLD_PLAN, messages: [] },
      build: null,
    });
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Home/ }));
    await waitFor(() =>
      expect(window.mainApi.bots.saveCreateRecent).toHaveBeenCalled(),
    );
    const saved = window.mainApi.bots.saveCreateRecent.mock.calls[0][0];
    const msgs = saved.conversation.messages;
    expect(msgs[msgs.length - 1].text).toMatch(/Want me to build it\?$/);
    expect(saved.conversation.workspacePlan.builds).toEqual([]);
  });

  test("one closed before it was planned carries what was asked, and offers to plan it", async () => {
    window.mainApi.bots.getCreateRecent = jest.fn().mockResolvedValue({
      id: "plan_old",
      kind: "plan",
      prompt: "A dashboard for my plants",
      conversation: { widget: true },
      build: null,
    });
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Home/ }));
    await waitFor(() =>
      expect(window.mainApi.bots.saveCreateRecent).toHaveBeenCalled(),
    );
    const saved = window.mainApi.bots.saveCreateRecent.mock.calls[0][0];
    expect(saved.conversation.messages[0]).toEqual({
      who: "you",
      text: "A dashboard for my plants",
    });
    expect(saved.conversation.messages[1].text).toMatch(/Want me to plan it\?/);
    expect(saved.conversation.workspacePlan).toBeUndefined();
  });

  test("one that isn't saved any more says so, even from an open conversation", async () => {
    window.mainApi.bots.getCreateRecent = jest.fn().mockResolvedValue(null);
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    // Another conversation open first.
    fireEvent.click(
      await screen.findByRole("button", { name: /Do I have a clock/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Home/ }));
    expect(await screen.findByTestId("workspace-seed-error")).toHaveTextContent(
      "That plan from Create isn't saved any more.",
    );
    expect(window.mainApi.bots.saveCreateRecent).not.toHaveBeenCalled();
  });

  test("a second click while it's carried doesn't carry it twice", async () => {
    let finish;
    window.mainApi.bots.getCreateRecent = jest.fn(
      () =>
        new Promise((r) => {
          finish = () =>
            r({
              id: "plan_old",
              kind: "plan",
              conversation: { plan: OLD_PLAN, messages: [] },
              build: null,
            });
        }),
    );
    window.mainApi.bots.saveCreateRecent = jest
      .fn()
      .mockResolvedValue({ id: "q_carried" });
    render(
      <LeadWorkspace request={{ key: "role:dashlead" }} onClose={jest.fn()} />,
    );
    const row = await screen.findByRole("button", { name: /Home/ });
    fireEvent.click(row);
    fireEvent.click(row);
    await act(async () => finish());
    await waitFor(() => expect(mockAskProps.recentId).toBe("q_carried"));
    // (the opened conversation reads itself too)
    expect(
      window.mainApi.bots.getCreateRecent.mock.calls.filter(
        ([x]) => x === "plan_old",
      ),
    ).toHaveLength(1);
    expect(window.mainApi.bots.saveCreateRecent).toHaveBeenCalledTimes(1);
  });
});

// Making a bot or a dashboard in Create (mockup "Make a bot or dashboard in
// Create"): Ask AI or one other way, each on its own with ← Back.
describe("make it in Create", () => {
  const dashboards = [
    { id: 7, name: "Kitchen Sink" },
    { id: 9, name: "Smart Home" },
  ];
  const lifeDoor = {
    key: "role:dashlead",
    making: {
      kind: "bot",
      from: "dashboard",
      target: { id: "7", name: "Kitchen Sink" },
    },
  };
  const botsPage = {
    key: "role:dashlead",
    making: { kind: "bot", from: "bots" },
  };
  const heard = (type) => {
    const got = [];
    const fn = (e) => got.push(e.detail);
    window.addEventListener(type, fn);
    return { got, stop: () => window.removeEventListener(type, fn) };
  };
  const member = (role, name) => ({
    role,
    embedded: {
      type: "bot",
      name,
      instructions: "Do it.",
      modelSource: "claude-code",
      approvalPolicy: "ask",
      schedules: [],
      providers: [],
    },
  });
  const review = (kind, names) => ({
    previewId: "p1",
    kind,
    source: { package: "trops/x", version: "1.0.0", author: "trops" },
    manifest: {
      name: kind === "bot" ? names[0] : "Inbox Team",
      members: names.map((n, i) => member(`r${i}`, n)),
      wiring: [],
    },
    plan: {
      members: names.map((n, i) => ({
        role: `r${i}`,
        fileApprovalPolicy: "ask",
        needs: [],
      })),
      wiring: [],
    },
  });

  test("a dashboard's Add bot: the ways, no box; Ask AI knows the dashboard", () => {
    render(
      <LeadWorkspace
        request={lifeDoor}
        onClose={jest.fn()}
        dashboards={dashboards}
      />,
    );
    expect(screen.getByTestId("workspace-about")).toHaveTextContent(
      "Making: a bot — for the Kitchen Sink dashboard",
    );
    const ways = screen.getByTestId("make-ways");
    expect(ways).toHaveTextContent("How do you want to make the bot?");
    expect(
      within(ways)
        .getAllByRole("button")
        .map((b) => b.getAttribute("data-testid")),
    ).toEqual([
      "make-way-ai",
      "make-way-registry",
      "make-way-copy",
      "make-way-blank",
      "make-way-file",
    ]);
    expect(screen.queryByRole("textbox", { name: "Ask Dash Lead" })).toBeNull();
    fireEvent.click(screen.getByTestId("make-way-ai"));
    expect(screen.getByTestId("make-goes-on")).toHaveTextContent(
      "Goes on:Kitchen Sink",
    );
    expect(
      screen.getByRole("textbox", { name: "Ask Dash Lead" }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Sum up my email each morning" }),
    );
    expect(mockAskProps.about.note).toBe(
      '(The user wants to make a bot for their "Kitchen Sink" dashboard — plan one bot with "dashboard": {"id": "7", "name": "Kitchen Sink"}; don\'t ask which dashboard.)',
    );
  });

  test("← Back from Ask AI returns to the ways", () => {
    render(
      <LeadWorkspace
        request={lifeDoor}
        onClose={jest.fn()}
        dashboards={dashboards}
      />,
    );
    fireEvent.click(screen.getByTestId("make-way-ai"));
    fireEvent.click(screen.getByRole("button", { name: "← Back" }));
    expect(screen.getByTestId("make-ways")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Ask Dash Lead" })).toBeNull();
  });

  test("the start's bot card opens the bot's ways", () => {
    render(
      <LeadWorkspace
        request={{ key: "role:dashlead" }}
        onClose={jest.fn()}
        dashboards={dashboards}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^A bot\. / }));
    expect(screen.getByTestId("workspace-about")).toHaveTextContent(
      "Making: a bot",
    );
    expect(screen.getByTestId("make-ways")).toHaveTextContent(
      "How do you want to make the bot?",
    );
  });

  test("from the Bots page, a blank bot asks where it goes first — a dashboard or none", () => {
    const onClose = jest.fn();
    render(
      <LeadWorkspace
        request={botsPage}
        onClose={onClose}
        dashboards={dashboards}
      />,
    );
    fireEvent.click(screen.getByTestId("make-way-blank"));
    const where = screen.getByTestId("make-way-where");
    expect(
      within(where)
        .getAllByTestId("make-where-row")
        .map((r) => r.textContent),
    ).toEqual([
      "Kitchen Sink1 bot",
      "Smart HomeNo bots yet",
      "No dashboardRuns on its own; find it on the Bots page",
    ]);
    expect(within(where).queryByText(/new dashboard$/i)).toBeNull();
    const continueBtn = screen.getByRole("button", { name: "Continue" });
    expect(continueBtn).toBeDisabled();
    const sent = heard("dash:new-bot");
    fireEvent.click(within(where).getByText("Kitchen Sink"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    sent.stop();
    expect(sent.got).toEqual([{ workspaceId: "7", initial: null, note: null }]);
    expect(onClose).toHaveBeenCalled();
  });

  test("a blank bot on no dashboard opens the form for none", () => {
    render(
      <LeadWorkspace
        request={botsPage}
        onClose={jest.fn()}
        dashboards={dashboards}
      />,
    );
    fireEvent.click(screen.getByTestId("make-way-blank"));
    const sent = heard("dash:new-bot");
    fireEvent.click(screen.getByText("No dashboard"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    sent.stop();
    expect(sent.got[0].workspaceId).toBe(null);
  });

  test("Copy one of your bots: its own list, no leads; the form opens filled in", () => {
    const onClose = jest.fn();
    render(
      <LeadWorkspace
        request={lifeDoor}
        onClose={onClose}
        dashboards={dashboards}
      />,
    );
    fireEvent.click(screen.getByTestId("make-way-copy"));
    const copy = screen.getByTestId("make-way-copy");
    expect(screen.queryByRole("textbox", { name: "Ask Dash Lead" })).toBeNull();
    const rows = within(copy).getAllByTestId("make-copy-row");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/^Inbox Watch/),
      expect.stringMatching(/^Word Keeper/),
    ]);
    const go = screen.getByRole("button", { name: "Copy and open the form" });
    expect(go).toBeDisabled();
    fireEvent.click(within(copy).getByText("Word Keeper"));
    const sent = heard("dash:new-bot");
    fireEvent.click(
      screen.getByRole("button", { name: "Copy and open the form" }),
    );
    sent.stop();
    expect(sent.got[0]).toMatchObject({
      workspaceId: "7",
      initial: { name: "Word Keeper (Kitchen Sink)", workspaceId: "7" },
    });
    expect(sent.got[0].note).toMatch(/^Copied from Word Keeper:/);
    expect(onClose).toHaveBeenCalled();
  });

  test("Ask AI instead from a way goes to the box", () => {
    render(
      <LeadWorkspace
        request={lifeDoor}
        onClose={jest.fn()}
        dashboards={dashboards}
      />,
    );
    fireEvent.click(screen.getByTestId("make-way-copy"));
    fireEvent.click(screen.getByRole("button", { name: "Ask AI instead" }));
    expect(
      screen.getByRole("textbox", { name: "Ask Dash Lead" }),
    ).toBeInTheDocument();
  });

  test("a bot from the registry: reviewed, installed on the dashboard, then opened", async () => {
    window.mainApi.bots.searchRegistry = jest.fn().mockResolvedValue([
      {
        ref: "trops/morning-briefing",
        displayName: "Morning Briefing",
        type: "bot",
      },
    ]);
    window.mainApi.bots.previewRegistryInstall = jest
      .fn()
      .mockResolvedValue(review("bot", ["Morning Briefing"]));
    window.mainApi.bots.installFromRegistry = jest.fn().mockResolvedValue({
      installed: [{ role: "r0", id: "nb1", name: "Morning Briefing" }],
    });
    const onClose = jest.fn();
    render(
      <LeadWorkspace
        request={lifeDoor}
        onClose={onClose}
        dashboards={dashboards}
      />,
    );
    fireEvent.click(screen.getByTestId("make-way-registry"));
    fireEvent.click(
      await screen.findByRole("button", { name: "Review Morning Briefing" }),
    );
    await waitFor(() =>
      expect(window.mainApi.bots.previewRegistryInstall).toHaveBeenCalledWith(
        "7",
        "trops/morning-briefing",
      ),
    );
    fireEvent.click(await screen.findByText("Install bot"));
    await waitFor(() =>
      expect(window.mainApi.bots.installFromRegistry).toHaveBeenCalledWith(
        "7",
        "p1",
        {},
        null,
      ),
    );
    expect(await screen.findByTestId("make-installed")).toHaveTextContent(
      "Added 1 paused bot.",
    );
    const opened = heard("dash:open-bot");
    fireEvent.click(screen.getByRole("button", { name: "Open it" }));
    opened.stop();
    expect(opened.got).toEqual([{ botId: "nb1", tab: "activity" }]);
    expect(onClose).toHaveBeenCalled();
  });

  test("a registry team on no dashboard: it needs a dashboard", async () => {
    window.mainApi.bots.searchRegistry = jest.fn().mockResolvedValue([
      {
        ref: "trops/inbox-team",
        displayName: "Inbox Team",
        type: "bot-team",
      },
    ]);
    window.mainApi.bots.previewRegistryInstall = jest
      .fn()
      .mockResolvedValue(review("team", ["Sorter", "Drafter"]));
    render(
      <LeadWorkspace
        request={{
          ...botsPage,
          making: { ...botsPage.making, target: { none: true } },
        }}
        onClose={jest.fn()}
        dashboards={dashboards}
      />,
    );
    fireEvent.click(screen.getByTestId("make-way-registry"));
    fireEvent.click(
      await screen.findByRole("button", { name: "Review Inbox Team" }),
    );
    expect(
      await screen.findByTestId("team-needs-dashboard"),
    ).toBeInTheDocument();
    expect(screen.getByText("Install team")).toBeDisabled();
    expect(window.mainApi.bots.previewRegistryInstall).toHaveBeenCalledWith(
      null,
      "trops/inbox-team",
    );
  });

  test("a bot file: the file picker, its review, installed on the dashboard", async () => {
    const preview = { ...review("team", ["Digest"]), previewId: undefined };
    preview.fileName = "Weekly Digest.json";
    window.mainApi.bots.previewTeamImport = jest
      .fn()
      .mockResolvedValue(preview);
    window.mainApi.bots.installTeam = jest.fn().mockResolvedValue({
      installed: [{ role: "r0", id: "nb2", name: "Digest" }],
    });
    render(
      <LeadWorkspace
        request={lifeDoor}
        onClose={jest.fn()}
        dashboards={dashboards}
      />,
    );
    fireEvent.click(screen.getByTestId("make-way-file"));
    await waitFor(() =>
      expect(window.mainApi.bots.previewTeamImport).toHaveBeenCalledWith("7"),
    );
    expect(await screen.findByTestId("make-way-file")).toHaveTextContent(
      "A bot file",
    );
    fireEvent.click(screen.getByText("Install team"));
    await waitFor(() =>
      expect(window.mainApi.bots.installTeam).toHaveBeenCalledWith(
        "7",
        preview.manifest,
        {},
        null,
      ),
    );
    expect(await screen.findByTestId("make-installed")).toBeInTheDocument();
  });

  test("a bot file the user didn't pick: still on the ways", async () => {
    window.mainApi.bots.previewTeamImport = jest
      .fn()
      .mockResolvedValue({ canceled: true });
    render(
      <LeadWorkspace
        request={lifeDoor}
        onClose={jest.fn()}
        dashboards={dashboards}
      />,
    );
    fireEvent.click(screen.getByTestId("make-way-file"));
    await waitFor(() =>
      expect(window.mainApi.bots.previewTeamImport).toHaveBeenCalled(),
    );
    expect(screen.getByTestId("make-ways")).toBeInTheDocument();
  });

  test("Copy one of your dashboards: saved as its own, then opened", async () => {
    const onDuplicateDashboard = jest.fn().mockResolvedValue({ id: 1 });
    const onClose = jest.fn();
    render(
      <LeadWorkspace
        request={{
          key: "role:dashlead",
          making: { kind: "dashboard", from: "dashboards" },
        }}
        onClose={onClose}
        dashboards={dashboards}
        onDuplicateDashboard={onDuplicateDashboard}
      />,
    );
    fireEvent.click(screen.getByTestId("make-way-copy"));
    fireEvent.click(screen.getByText("Smart Home"));
    fireEvent.click(screen.getByRole("button", { name: "Copy and open it" }));
    await waitFor(() =>
      expect(onDuplicateDashboard).toHaveBeenCalledWith(dashboards[1]),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

describe("make it in Create — review fixes", () => {
  const dashboards = [{ id: 7, name: "Kitchen Sink" }];
  const botsPage = {
    key: "role:dashlead",
    making: { kind: "bot", from: "bots" },
  };
  const toFile = () => {
    fireEvent.click(screen.getByTestId("make-way-file"));
    fireEvent.click(screen.getByText("No dashboard"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  };

  test("a bot file picked after Where it goes, then cancelled: back to the ways", async () => {
    window.mainApi.bots.previewTeamImport = jest
      .fn()
      .mockResolvedValue({ canceled: true });
    render(
      <LeadWorkspace
        request={botsPage}
        onClose={jest.fn()}
        dashboards={dashboards}
      />,
    );
    toFile();
    await waitFor(() =>
      expect(window.mainApi.bots.previewTeamImport).toHaveBeenCalledWith(null),
    );
    expect(await screen.findByTestId("make-ways")).toBeInTheDocument();
  });

  test("a bot file that isn't one: back to the ways, saying why", async () => {
    window.mainApi.bots.previewTeamImport = jest
      .fn()
      .mockResolvedValue({ error: "That isn't a Dash team file." });
    render(
      <LeadWorkspace
        request={botsPage}
        onClose={jest.fn()}
        dashboards={dashboards}
      />,
    );
    toFile();
    expect(await screen.findByTestId("make-ways")).toHaveTextContent(
      "That isn't a Dash team file.",
    );
  });

  test("a file that can't be read at all says so too", async () => {
    window.mainApi.bots.previewTeamImport = jest
      .fn()
      .mockRejectedValue(new Error("Disk not ready"));
    render(
      <LeadWorkspace
        request={{
          ...botsPage,
          making: {
            ...botsPage.making,
            target: { id: "7", name: "Kitchen Sink" },
          },
        }}
        onClose={jest.fn()}
        dashboards={dashboards}
      />,
    );
    fireEvent.click(screen.getByTestId("make-way-file"));
    expect(await screen.findByTestId("make-ways")).toHaveTextContent(
      "Disk not ready",
    );
  });

  test("once installed, where it went can't be changed — and what wasn't set up is said", async () => {
    const member = {
      role: "r0",
      embedded: {
        type: "bot",
        name: "Digest",
        instructions: "Do it.",
        modelSource: "claude-code",
        approvalPolicy: "ask",
        schedules: [],
        providers: [],
      },
    };
    window.mainApi.bots.previewTeamImport = jest.fn().mockResolvedValue({
      fileName: "Digest.json",
      manifest: { name: "Digest", members: [member], wiring: [] },
      plan: {
        members: [{ role: "r0", fileApprovalPolicy: "ask", needs: [] }],
        wiring: [],
      },
    });
    window.mainApi.bots.installTeam = jest.fn().mockResolvedValue({
      installed: [{ role: "r0", id: "nb3", name: "Digest" }],
      unwired: ["Digest's results widget (it isn't on the dashboard)"],
    });
    render(
      <LeadWorkspace
        request={botsPage}
        onClose={jest.fn()}
        dashboards={dashboards}
      />,
    );
    toFile();
    fireEvent.click(await screen.findByText("Install team"));
    const done = await screen.findByTestId("make-installed");
    expect(done).toHaveTextContent("Not set up:");
    expect(done).toHaveTextContent("results widget");
    expect(screen.getByTestId("make-goes-on")).toHaveTextContent(
      "Goes on:No dashboard",
    );
    expect(
      within(screen.getByTestId("make-goes-on")).queryByRole("button", {
        name: "Change",
      }),
    ).toBeNull();
  });
});

// The Create window (lead-workspace release 8, mark 64): the lead
// workspace's conversation inside Create — no leads or Recents column, no
// header, the five kinds and nothing else on the start.
describe("layout create (the Create window)", () => {
  test("the start: What should we make?, six equal kind cards, the box; no examples, caption, Or start from, A change, leads or Recents", () => {
    const onPickKind = jest.fn();
    render(
      <LeadWorkspace
        layout="create"
        request={{ key: "role:dashlead" }}
        onClose={jest.fn()}
        onPickKind={onPickKind}
        onBack={jest.fn()}
      />,
    );
    const start = screen.getByTestId("workspace-start");
    expect(start).toHaveTextContent("What should we make?");
    const kinds = within(start).getByTestId("create-kinds");
    expect(
      within(kinds)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual([
      "DashboardWidgets and bots together on one screen",
      "BotWorks on its own: on a schedule, an event or a click",
      "WidgetOne tile that shows or does one thing",
      "ThemeColors for the app or one dashboard",
      "SkillKnow-how your bots load only when they need it",
      // The sixth card (DASH-350, mark 93).
      "CheckMakes sure a step's work is right before the job goes on",
    ]);
    expect(start).not.toHaveTextContent("A change");
    expect(start).not.toHaveTextContent("“");
    expect(screen.queryByTestId("workspace-start-from")).toBeNull();
    expect(screen.queryByTestId("workspace-make-kinds")).toBeNull();
    expect(screen.queryByTestId("workspace-thread-new")).toBeNull();
    expect(screen.queryByText("New conversation")).toBeNull();
    // No Outputs on the kinds.
    expect(screen.queryByRole("complementary", { name: "Outputs" })).toBeNull();
    expect(
      screen.getByRole("textbox", { name: "Ask Dash Lead" }),
    ).toBeInTheDocument();
    fireEvent.click(within(kinds).getByRole("button", { name: /^Bot/ }));
    expect(onPickKind).toHaveBeenCalledWith("bot");
  });

  test("once asked, ← Back asks Leave this? (what was said is kept), then goes back", () => {
    const onBack = jest.fn();
    render(
      <LeadWorkspace
        layout="create"
        request={{ key: "role:dashlead" }}
        onClose={jest.fn()}
        onPickKind={jest.fn()}
        onBack={onBack}
      />,
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Ask Dash Lead" }), {
      target: { value: "A bot that sums up my email" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(mockAskProps).not.toBeNull();
    const bar = screen.getByTestId("create-conversation-back");
    fireEvent.click(within(bar).getByText("← Back"));
    expect(onBack).not.toHaveBeenCalled();
    const ask = screen.getByTestId("confirmation-modal");
    expect(ask).toHaveTextContent("Leave this?");
    expect(ask).toHaveTextContent("What you've said so far is kept.");
    fireEvent.click(within(ask).getByText("Leave"));
    expect(onBack).toHaveBeenCalled();
  });

  test("making a bot opens on Ask AI with ← Back to Create's ways and Outputs on the right; no ways of its own", () => {
    const onBack = jest.fn();
    render(
      <LeadWorkspace
        layout="create"
        request={{
          key: "role:dashlead",
          way: "ai",
          making: { kind: "bot", target: { id: "ws1", name: "Life HQ" } },
        }}
        onClose={jest.fn()}
        onBack={onBack}
      />,
    );
    expect(screen.queryByTestId("make-ways")).toBeNull();
    const start = screen.getByTestId("workspace-start");
    expect(start).toHaveTextContent("What should the bot do?");
    expect(within(start).getByTestId("make-goes-on")).toHaveTextContent(
      "Life HQ",
    );
    expect(
      screen.getByRole("complementary", { name: "Outputs" }),
    ).toBeInTheDocument();
    // Create's title says what's made: no Making: line here.
    expect(screen.queryByTestId("workspace-about")).toBeNull();
    fireEvent.click(within(start).getByText("← Back"));
    expect(onBack).toHaveBeenCalled();
  });
});
