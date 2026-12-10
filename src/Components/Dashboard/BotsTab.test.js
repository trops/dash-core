import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BotsTab } from "./BotsTab";
import { STATUS_DOT } from "../Bots/teamUtils";

// The team's actions open the same windows the Workflow screen's ⋯ did
// (DASH-322): stand-ins that show what they were opened with.
jest.mock("../Bots/TeamBudgetDialog", () => ({
  TeamBudgetDialog: ({ open, workspace }) =>
    open ? (
      <div data-testid="team-budget-dialog">{`budget:${workspace.id}`}</div>
    ) : null,
}));
jest.mock("../Bots/PublishBotDialog", () => ({
  PublishBotDialog: ({ preview }) => (
    <div data-testid="publish-dialog">{`publish:${preview.title}`}</div>
  ),
}));
// The bot window the Workflow screen opens (DASH-323): a stand-in that
// shows which bot and tab it was opened on, and its ✕.
jest.mock("../Bots/BotPageModal", () => ({
  BotPageModal: ({ request, onClose, workspaces }) =>
    request ? (
      <div data-testid="bot-page-modal">
        {`bot:${request.botId} tab:${request.tab} dashboards:${workspaces.length}`}
        <button onClick={onClose}>Close bot window</button>
      </div>
    ) : null,
}));
// The registry sign-in: a stand-in that is in the page only while open, as
// a closed dash-react Modal still counts as a dialog nested in Dashboard
// settings and hides the dashboard behind it (headlessui 1.4).
let mockGateOpen = false;
jest.mock("../../hooks/useRegistryAuthGate", () => ({
  useRegistryAuthGate: () => ({
    ensureAuthed: jest.fn(async () => true),
    authGate: <div data-testid="registry-auth-gate" />,
    isAuthGateOpen: mockGateOpen,
  }),
}));

const workspace = { id: 7, name: "Kitchen Sink", layout: [] };
const workspaces = [workspace, { id: 9, name: "Sales", layout: [] }];

const lead = {
  id: "lead_7",
  name: "Kitchen Sink Lead",
  role: "lead",
  workspaceId: "7",
};
const allBots = [
  {
    id: "b1",
    name: "Inbox Watch",
    instructions: "x",
    workspaceId: "7",
    schedules: [{ cron: "0 7 * * *" }],
    subscriptions: [{ eventType: "e" }],
  },
  { id: "b2", name: "Notifier", instructions: "x", workspaceId: 7 },
  { id: "b3", name: "Sales Bot", instructions: "x", workspaceId: "9" },
  { id: "b4", name: "Loose", instructions: "x", workspaceId: null },
];

function setup({
  bots = allBots,
  running = [],
  paused = [],
  approvals = [],
  onOpenBotsView = jest.fn(),
} = {}) {
  const api = {
    list: jest.fn().mockResolvedValue(bots),
    listRunning: jest.fn().mockResolvedValue(running),
    getPauseState: jest.fn().mockResolvedValue({ global: false, bots: paused }),
    listApprovals: jest.fn().mockResolvedValue(approvals),
    getRuns: jest.fn().mockResolvedValue([]),
    onRunActive: jest.fn(() => "l1"),
    onApprovalPending: jest.fn(() => "l2"),
    onStream: jest.fn(() => "l3"),
    removeListener: jest.fn(),
    exportTeam: jest.fn().mockResolvedValue({
      saved: true,
      filePath: "/tmp/Kitchen Sink.dashteam.json",
      members: 2,
      notIncluded: [],
    }),
    previewPublish: jest.fn().mockResolvedValue({ title: "Kitchen Sink" }),
    publish: jest.fn(),
  };
  window.mainApi = { bots: api };
  render(
    <BotsTab
      workspace={workspace}
      workspaces={workspaces}
      onOpenBotsView={onOpenBotsView}
    />,
  );
  return { api, onOpenBotsView };
}

afterEach(() => {
  delete window.mainApi;
  mockGateOpen = false;
});

describe("BotsTab — registry sign-in (DASH-238)", () => {
  // Mounted while closed, the sign-in Modal made Dashboard settings hide
  // the whole dashboard behind it (aria-hidden + inert on the app root).
  it("is not in the page while closed", async () => {
    setup();
    await screen.findByText("Inbox Watch");
    expect(screen.queryByTestId("registry-auth-gate")).toBeNull();
  });

  it("is in the page while it asks to sign in", async () => {
    mockGateOpen = true;
    setup();
    await screen.findByText("Inbox Watch");
    expect(screen.getByTestId("registry-auth-gate")).toBeInTheDocument();
  });
});

describe("BotsTab — summary (TEAM-011)", () => {
  it("lists only this dashboard's bots (ids compared as strings)", async () => {
    setup();
    expect(await screen.findByText("Inbox Watch")).toBeInTheDocument();
    expect(screen.getByText("Notifier")).toBeInTheDocument();
    expect(screen.queryByText("Sales Bot")).toBeNull();
    expect(screen.queryByText("Loose")).toBeNull();
  });

  it("shows each bot's status and how it starts", async () => {
    setup({ running: [{ id: "b1", name: "Inbox Watch" }], paused: ["b2"] });
    expect(await screen.findByText("Running")).toBeInTheDocument();
    expect(screen.getByText("Paused")).toBeInTheDocument();
    expect(screen.getByText("On a schedule · on 1 event")).toBeInTheDocument();
    expect(screen.getByText("Runs manually")).toBeInTheDocument();
  });

  it("names the lead and counts the team", async () => {
    setup({ bots: [...allBots, lead] });
    expect(await screen.findByText("Kitchen Sink Lead")).toBeInTheDocument();
    expect(screen.getByText(/2 bots/)).toBeInTheDocument();
  });

  it("says what needs attention", async () => {
    setup({
      approvals: [{ id: "a1", request: { botId: "b1" } }],
    });
    expect(await screen.findByText(/1 needs? attention/)).toBeInTheDocument();
  });

  it("Open workflow hands off to the Workflow screen, with no bot (DASH-323)", async () => {
    const { onOpenBotsView } = setup();
    await screen.findByText("Inbox Watch");
    expect(screen.queryByText("Open in Bots view")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open workflow" }));
    expect(onOpenBotsView).toHaveBeenCalledTimes(1);
    // Called bare: no bot id or tab rides along to focus a bot.
    expect(onOpenBotsView.mock.calls[0]).toHaveLength(0);
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
  });

  it("is read-only — no per-bot editing here", async () => {
    setup();
    await screen.findByText("Inbox Watch");
    expect(screen.queryByLabelText("Edit Inbox Watch")).toBeNull();
    expect(screen.queryByLabelText("Remove Notifier from team")).toBeNull();
  });

  it("shows status as a Bots-view dot + text, not a grey tag", async () => {
    setup({ running: [{ id: "b1", name: "Inbox Watch" }], paused: ["b2"] });
    const running = await screen.findByText("Running");
    expect(running.closest("[data-testid='bot-status']")).not.toBeNull();
    const dots = screen.getAllByTestId("bot-status-dot");
    expect(dots[0]).toHaveClass("rounded-full", STATUS_DOT.Running);
    expect(dots[1]).toHaveClass(STATUS_DOT.Paused);
    expect(screen.queryAllByTestId("tag")).toHaveLength(0);
  });

  it("marks the lead's row with a Lead label (DASH-289: a caption, not a tag)", async () => {
    setup({ bots: [...allBots, lead] });
    await screen.findByText("Kitchen Sink Lead");
    expect(screen.getByText("Lead")).toBeInTheDocument();
    expect(screen.queryAllByTestId("tag")).toHaveLength(0);
  });

  it("empty team points to the Bots view", async () => {
    setup({ bots: [] });
    expect(
      await screen.findByText(/No bots on this dashboard yet/),
    ).toBeInTheDocument();
    expect(screen.getByText("Open workflow")).toBeInTheDocument();
  });
});

describe("BotsTab — a row opens the bot's window (DASH-323)", () => {
  it("a click on a bot's row opens that bot's window, on its settings", async () => {
    setup();
    await screen.findByText("Inbox Watch");
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
    fireEvent.click(screen.getByText("Notifier"));
    expect(screen.getByTestId("bot-page-modal")).toHaveTextContent(
      "bot:b2 tab:settings dashboards:2",
    );
  });

  it("the lead's row opens the lead's window", async () => {
    setup({ bots: [...allBots, lead] });
    fireEvent.click(await screen.findByText("Kitchen Sink Lead"));
    expect(screen.getByTestId("bot-page-modal")).toHaveTextContent(
      "bot:lead_7 tab:settings",
    );
  });

  it("Enter on a focused row opens it too", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Inbox Watch");
    const rowButton = screen.getByText("Inbox Watch").closest("button");
    expect(rowButton).not.toBeNull();
    rowButton.focus();
    expect(rowButton).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("bot-page-modal")).toHaveTextContent(
      "bot:b1 tab:settings",
    );
  });

  it("closing the window returns to the list, refreshed", async () => {
    const { api } = setup();
    await screen.findByText("Inbox Watch");
    fireEvent.click(screen.getByText("Inbox Watch"));
    const before = api.list.mock.calls.length;
    await act(async () => {
      fireEvent.click(screen.getByText("Close bot window"));
    });
    expect(screen.queryByTestId("bot-page-modal")).toBeNull();
    expect(api.list.mock.calls.length).toBeGreaterThan(before);
    expect(screen.getByText("Inbox Watch")).toBeInTheDocument();
  });
});

describe("BotsTab — the team's actions (DASH-322)", () => {
  it("sit in the page header beside Open workflow", async () => {
    setup();
    await screen.findByText("Inbox Watch");
    const header = screen.getByText("Open workflow").parentElement;
    expect(header).toHaveTextContent(
      "Team budget…Export teamPublish team…Open workflow",
    );
  });

  it("Team budget… opens the Team budget window for this dashboard", async () => {
    setup();
    await screen.findByText("Inbox Watch");
    expect(screen.queryByTestId("team-budget-dialog")).toBeNull();
    fireEvent.click(screen.getByText("Team budget…"));
    expect(screen.getByTestId("team-budget-dialog")).toHaveTextContent(
      "budget:7",
    );
  });

  it("Export team saves the team's file and says so", async () => {
    const { api } = setup();
    await screen.findByText("Inbox Watch");
    fireEvent.click(screen.getByText("Export team"));
    expect(
      await screen.findByText("Saved Kitchen Sink.dashteam.json (2 bots)."),
    ).toBeInTheDocument();
    expect(api.exportTeam).toHaveBeenCalledWith(7, { name: "Kitchen Sink" });
  });

  it("Publish team… opens the publish dialog for the team", async () => {
    const { api } = setup();
    await screen.findByText("Inbox Watch");
    fireEvent.click(screen.getByText("Publish team…"));
    expect(await screen.findByTestId("publish-dialog")).toHaveTextContent(
      "publish:Kitchen Sink",
    );
    expect(api.previewPublish).toHaveBeenCalledWith({
      kind: "team",
      workspaceId: 7,
      name: "Kitchen Sink",
    });
  });

  it("are there for an empty team too, as the Workflow ⋯ was", async () => {
    setup({ bots: [] });
    await screen.findByText(/No bots on this dashboard yet/);
    for (const name of ["Team budget…", "Export team", "Publish team…"]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
  });
});
