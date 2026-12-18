/**
 * Needs you and Activity (lead-workspace release 4, frames 27–29) — the
 * sections the Planner rail's Inbox and History show (DASH-291): Needs you
 * from every dashboard, answered here or opened in its conversation;
 * Activity for this dashboard or all. Mounted as the rail does (the old
 * right-rail BotNotificationsPanel that wrapped them went in DASH-292).
 */
import React, { useContext, useEffect, useMemo } from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { WorkspaceContext } from "../../../Context/WorkspaceContext";
import { useNeedsYou } from "./useNeedsYou";
import { useNeedsList } from "./useNeedsList";
import { useRecentRuns } from "./useRecentRuns";
import { NeedsYouSection } from "./NeedsYouSection";
import { ActivitySection } from "./ActivitySection";
import { dashboardNames, useSeenAt } from "./seenAt";
import { jobIndex } from "../../Jobs/jobText";

// The sections, wired as the Planner rail wires them.
function Sections({ onNeedsChange }) {
  const { workspaceData = null, workspaces = [] } =
    useContext(WorkspaceContext) || {};
  const runs = useRecentRuns();
  const seenAt = useSeenAt(false);
  const current =
    workspaceData && workspaceData.id != null ? String(workspaceData.id) : null;
  const dashboards = useMemo(() => dashboardNames(workspaces), [workspaces]);
  const {
    needs: allNeeds,
    contacts,
    bots,
    recentJobs,
  } = useNeedsYou({ current, dashboards, seenAt });
  const jobsBy = useMemo(() => jobIndex(recentJobs), [recentJobs]);
  const list = useNeedsList(allNeeds);
  const { needs, newestAt } = list;
  useEffect(() => {
    if (onNeedsChange) onNeedsChange({ count: needs.length, newestAt });
  }, [needs.length, newestAt, onNeedsChange]);
  return (
    <>
      <NeedsYouSection list={list} contacts={contacts} bots={bots} />
      <ActivitySection
        runs={runs}
        bots={bots}
        dashboards={dashboards}
        current={current}
        jobsBy={jobsBy}
      />
    </>
  );
}

const NOW = Date.now();
const iso = (minsAgo) => new Date(NOW - minsAgo * 60000).toISOString();

const BOTS = [
  { id: "inbox", name: "Inbox Watch", workspaceId: 7, mcpServers: ["Gmail"] },
  { id: "index", name: "Index Watch", workspaceId: 9 },
  { id: "lead_7", name: "Kitchen Sink Lead", role: "lead", workspaceId: 7 },
];

function setup({
  approvals = [],
  lastRuns = {},
  recents = [],
  runs = [],
  jobs = null,
  botChanges = null,
} = {}) {
  window.localStorage.removeItem("dash:botNotifications:seenAt");
  window.localStorage.removeItem("dash:botNotifications:dismissed");
  window.mainApi = {
    bots: {
      list: jest.fn().mockResolvedValue(BOTS),
      listApprovals: jest.fn().mockResolvedValue(approvals),
      listRunning: jest.fn().mockResolvedValue([]),
      listRecentRuns: jest.fn().mockResolvedValue(runs),
      lastRuns: jest.fn().mockResolvedValue(lastRuns),
      getPauseState: jest.fn().mockResolvedValue({ bots: [] }),
      budgetStatus: jest.fn().mockResolvedValue({}),
      listDashTeam: jest.fn().mockResolvedValue([]),
      listLeads: jest.fn().mockResolvedValue([
        {
          botId: "lead_7",
          leadName: "Kitchen Sink Lead",
          dashboardId: 7,
          dashboardName: "Kitchen Sink",
        },
        {
          botId: "lead_9",
          leadName: "Algolia Search Lead",
          dashboardId: 9,
          dashboardName: "Algolia Search",
        },
      ]),
      listCreateRecent: jest.fn().mockResolvedValue(recents),
      ...(jobs
        ? {
            listJobs: jest.fn().mockResolvedValue(jobs),
            onJobsChanged: jest.fn(() => "j"),
          }
        : {}),
      ...(botChanges
        ? {
            listWaitingBotChanges: jest.fn().mockResolvedValue(botChanges),
            onWaitingBotChanges: jest.fn(() => "w"),
            answerWaitingBotChange: jest
              .fn()
              .mockResolvedValue({ status: "changed" }),
          }
        : {}),
      approve: jest.fn().mockResolvedValue({}),
      run: jest.fn().mockResolvedValue({ status: "completed" }),
      removeListener: jest.fn(),
    },
  };
  const onNeedsChange = jest.fn();
  const utils = render(
    <WorkspaceContext.Provider
      value={{
        workspaceData: { id: 7, name: "Kitchen Sink" },
        workspaces: [
          { id: 7, name: "Kitchen Sink" },
          { id: 9, name: "Algolia Search" },
        ],
      }}
    >
      <Sections onNeedsChange={onNeedsChange} />
    </WorkspaceContext.Provider>,
  );
  return { ...utils, onNeedsChange };
}
afterEach(() => {
  delete window.mainApi;
});

test("nothing needs you: just the log (frame 28)", async () => {
  const { onNeedsChange } = setup();
  expect(
    await screen.findByTestId("bot-notifications-quiet"),
  ).toHaveTextContent("Nothing needs you right now.");
  await waitFor(() =>
    expect(onNeedsChange).toHaveBeenLastCalledWith({ count: 0, newestAt: 0 }),
  );
});

test("an approval shows the exact command it asks to run", async () => {
  setup({
    approvals: [
      {
        id: "a1",
        createdAt: iso(5),
        request: {
          botId: "inbox",
          toolName: "Bash",
          input: { command: "date +%Y-%m-%d", description: "Get the date" },
        },
      },
    ],
  });
  const [item] = await screen.findAllByTestId("bot-notifications-item");
  expect(within(item).getByTestId("approval-preview")).toHaveTextContent(
    "Command · Get the date",
  );
  expect(within(item).getByText("date +%Y-%m-%d")).toBeInTheDocument();
});

test("an approval is answered here: Allow once / Deny", async () => {
  const { onNeedsChange } = setup({
    approvals: [
      {
        id: "a1",
        createdAt: iso(5),
        request: { botId: "inbox", toolName: "gmail_send", input: {} },
      },
      {
        id: "a2",
        createdAt: iso(3),
        request: { botId: "index", toolName: "algolia_reindex", input: {} },
      },
    ],
  });
  const items = await screen.findAllByTestId("bot-notifications-item");
  expect(items).toHaveLength(2);
  // Another dashboard's is tagged with it.
  expect(items[0]).toHaveTextContent("Index Watch · Algolia Search");
  expect(within(items[0]).getByText("Algolia Search")).toBeInTheDocument();
  // No heading without something to clear (DASH-330): the tab counts.
  expect(screen.queryByText("Needs you · 2")).toBeNull();
  await waitFor(() =>
    expect(onNeedsChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ count: 2 }),
    ),
  );
  fireEvent.click(within(items[1]).getByRole("button", { name: "Allow once" }));
  await waitFor(() =>
    expect(window.mainApi.bots.approve).toHaveBeenCalledWith("a1", {
      allow: true,
    }),
  );
  fireEvent.click(within(items[0]).getByRole("button", { name: "Deny" }));
  await waitFor(() =>
    expect(window.mainApi.bots.approve).toHaveBeenCalledWith("a2", {
      allow: false,
    }),
  );
  await waitFor(() =>
    expect(screen.queryAllByTestId("bot-notifications-item")).toHaveLength(0),
  );
});

test("a failed bot: Retry runs it; a connection problem opens the Providers page", async () => {
  const pages = jest.fn();
  window.addEventListener("dash:open-page", pages);
  setup({
    lastRuns: {
      inbox: {
        at: iso(30),
        status: "failed",
        error: "Request failed: 401 Unauthorized",
      },
      index: { at: iso(20), status: "failed", error: "It timed out." },
    },
  });
  const items = await screen.findAllByTestId("bot-notifications-item");
  fireEvent.click(within(items[0]).getByRole("button", { name: "Retry" }));
  await waitFor(() =>
    expect(window.mainApi.bots.run).toHaveBeenCalledWith("index"),
  );
  fireEvent.click(
    within(items[1]).getByRole("button", { name: "Reconnect Gmail" }),
  );
  window.removeEventListener("dash:open-page", pages);
  expect(pages.mock.calls[0][0].detail).toEqual({
    page: "providers",
    providerName: "Gmail",
  });
});

test("a plan waiting for a yes opens its own conversation", async () => {
  const opened = jest.fn();
  window.addEventListener("dash:open-workspace", opened);
  setup({
    recents: [
      {
        id: "q1",
        kind: "question",
        planned: true,
        with: "lead:lead_7",
        title: "Add an AWS bill widget",
        updatedAt: iso(10),
      },
    ],
  });
  const [item] = await screen.findAllByTestId("bot-notifications-item");
  expect(item).toHaveTextContent("A plan is ready: Add an AWS bill widget");
  expect(item).toHaveTextContent("In your conversation with Kitchen Sink Lead");
  fireEvent.click(
    within(item).getByRole("button", { name: "Review in conversation" }),
  );
  window.removeEventListener("dash:open-workspace", opened);
  expect(opened.mock.calls[0][0].detail).toEqual({
    key: "lead:lead_7",
    recentId: "q1",
  });
});

test("Activity: this dashboard, or All with each tagged (frame 29)", async () => {
  setup({
    runs: [
      {
        botId: "inbox",
        botName: "Inbox Watch",
        workspaceId: 7,
        run: {
          status: "completed",
          endedAt: iso(15),
          output: "Checked 41 emails",
        },
      },
      {
        botId: "index",
        botName: "Index Watch",
        workspaceId: 9,
        run: {
          status: "completed",
          endedAt: iso(25),
          output: "Logged 1,204 searches",
        },
      },
    ],
  });
  await waitFor(() =>
    expect(screen.getAllByTestId("bot-notifications-log")).toHaveLength(1),
  );
  expect(screen.getByTestId("bot-notifications-log")).toHaveTextContent(
    "Inbox Watch Checked 41 emails",
  );
  fireEvent.click(screen.getByRole("radio", { name: "All" }));
  const rows = screen.getAllByTestId("bot-notifications-log");
  expect(rows).toHaveLength(2);
  expect(rows[1]).toHaveTextContent(
    "Index Watch Logged 1,204 searches · Algolia Search",
  );
});

describe("Always allow in Needs you (always-allow frames 1–3)", () => {
  const gmailAsk = {
    id: "a1",
    createdAt: iso(5),
    request: {
      botId: "inbox",
      serverName: "Gmail",
      toolName: "search_messages",
      input: { query: "newer_than:1d" },
    },
  };
  const fetchAsk = {
    id: "a2",
    createdAt: iso(4),
    request: {
      botId: "inbox",
      toolName: "WebFetch",
      input: { url: "https://news.example.com/today", prompt: "headlines" },
    },
  };

  test("a provider tool: Allow once, Always allow, Deny — and what Always allow means", async () => {
    setup({ approvals: [gmailAsk] });
    const [item] = await screen.findAllByTestId("bot-notifications-item");
    for (const name of ["Allow once", "Always allow", "Deny"]) {
      expect(within(item).getByRole("button", { name })).toBeInTheDocument();
    }
    expect(item).toHaveTextContent(
      "Always allow: this bot uses Search messages on Gmail without asking, every run.",
    );
  });

  test("a shell command can't be always allowed", async () => {
    setup({
      approvals: [
        {
          id: "a3",
          createdAt: iso(5),
          request: {
            botId: "inbox",
            toolName: "Bash",
            input: { command: "ls" },
          },
        },
      ],
    });
    const [item] = await screen.findAllByTestId("bot-notifications-item");
    expect(
      within(item).queryByRole("button", { name: "Always allow" }),
    ).toBeNull();
    expect(item).not.toHaveTextContent("Always allow:");
  });

  test("Always allow saves it; the card says what, with Undo", async () => {
    setup({ approvals: [gmailAsk] });
    window.mainApi.bots.approve.mockResolvedValue({
      ok: true,
      remembered: true,
    });
    const [item] = await screen.findAllByTestId("bot-notifications-item");
    fireEvent.click(within(item).getByRole("button", { name: "Always allow" }));
    await waitFor(() =>
      expect(window.mainApi.bots.approve).toHaveBeenCalledWith("a1", {
        allow: true,
        remember: true,
      }),
    );
    const card = await screen.findByTestId("bot-notifications-saved");
    expect(card).toHaveTextContent("Always allowed");
    expect(card).toHaveTextContent(
      "Inbox Watch uses Search messages on Gmail without asking, from now on.",
    );
    expect(screen.queryByTestId("bot-notifications-quiet")).toBeNull();

    const opened = jest.fn();
    window.addEventListener("dash:open-bot", opened);
    fireEvent.click(
      within(card).getByRole("button", {
        name: "See what it may do without asking ›",
      }),
    );
    window.removeEventListener("dash:open-bot", opened);
    expect(opened.mock.calls[0][0].detail).toEqual({
      botId: "inbox",
      tab: "settings",
    });

    fireEvent.click(within(card).getByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(window.mainApi.bots.approve).toHaveBeenCalledWith("a1", {
        undo: true,
      }),
    );
    expect(screen.queryByTestId("bot-notifications-saved")).toBeNull();
  });

  test("not saved: the card says it was allowed once, with no Undo", async () => {
    setup({ approvals: [gmailAsk] });
    window.mainApi.bots.approve.mockResolvedValue({ ok: true });
    const [item] = await screen.findAllByTestId("bot-notifications-item");
    fireEvent.click(within(item).getByRole("button", { name: "Always allow" }));
    const card = await screen.findByTestId("bot-notifications-saved");
    expect(card).toHaveTextContent("Allowed this once");
    expect(card).toHaveTextContent("couldn't save Always allow");
    expect(within(card).queryByRole("button", { name: "Undo" })).toBeNull();
  });

  test("an Undo that didn't work keeps the card and says what to do", async () => {
    setup({ approvals: [gmailAsk] });
    window.mainApi.bots.approve.mockImplementation((id, d) =>
      Promise.resolve(
        d && d.undo ? { ok: false } : { ok: true, remembered: true },
      ),
    );
    const [item] = await screen.findAllByTestId("bot-notifications-item");
    fireEvent.click(within(item).getByRole("button", { name: "Always allow" }));
    const card = await screen.findByTestId("bot-notifications-saved");
    fireEvent.click(within(card).getByRole("button", { name: "Undo" }));
    await waitFor(() =>
      expect(card).toHaveTextContent(
        "couldn't undo this — use Ask again in the bot's settings",
      ),
    );
  });

  test("a web fetch: choose the whole site or only this page", async () => {
    setup({ approvals: [fetchAsk] });
    window.mainApi.bots.approve.mockResolvedValue({
      ok: true,
      remembered: true,
    });
    const [item] = await screen.findAllByTestId("bot-notifications-item");
    expect(item).toHaveTextContent("Always allow covers");
    expect(item).toHaveTextContent("Pages on news.example.com");
    expect(item).toHaveTextContent(
      "news.example.com/today — and any page on this site it redirects to",
    );
    expect(item).toHaveTextContent(
      "reads pages on news.example.com without asking",
    );
    fireEvent.click(within(item).getByLabelText(/Only this page/));
    expect(item).toHaveTextContent(
      "reads news.example.com/today without asking",
    );
    fireEvent.click(within(item).getByRole("button", { name: "Always allow" }));
    await waitFor(() =>
      expect(window.mainApi.bots.approve).toHaveBeenCalledWith("a2", {
        allow: true,
        remember: true,
        scope: "page",
      }),
    );
    expect(
      await screen.findByTestId("bot-notifications-saved"),
    ).toHaveTextContent(
      "Inbox Watch reads news.example.com/today without asking, from now on.",
    );
  });
});

describe("taking cards off Needs you (conversation cleanup, frames 2.1–2.3)", () => {
  const PLANS = [
    {
      id: "q1",
      kind: "question",
      planned: true,
      title: "My calendar for today",
      updatedAt: iso(16),
    },
    {
      id: "q2",
      kind: "question",
      planned: true,
      title: "A clock",
      updatedAt: iso(60 * 48),
    },
  ];

  test("× takes a plan off the list, says it's still in Recents, and Undo brings it back", async () => {
    setup({ recents: PLANS });
    const items = await screen.findAllByTestId("bot-notifications-item");
    expect(items).toHaveLength(2);
    expect(screen.getByText("Needs you · 2")).toBeInTheDocument();
    fireEvent.click(within(items[0]).getByRole("button", { name: "Dismiss" }));
    expect(screen.getAllByTestId("bot-notifications-item")).toHaveLength(1);
    expect(screen.getByTestId("bot-notifications-undo")).toHaveTextContent(
      "Dismissed “My calendar for today”. It's still in Recents.",
    );
    // Nothing is deleted.
    expect(window.mainApi.bots.removeCreateRecent).toBeUndefined();
    // Remembered for next time.
    expect(
      JSON.parse(
        window.localStorage.getItem("dash:botNotifications:dismissed"),
      ),
    ).toHaveProperty("plan:q1");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getAllByTestId("bot-notifications-item")).toHaveLength(2);
    expect(screen.queryByTestId("bot-notifications-undo")).toBeNull();
  });

  test("Clear all takes every plan and failed run off; nothing needs you", async () => {
    setup({
      recents: PLANS,
      lastRuns: {
        index: { at: iso(20), status: "failed", error: "Timed out." },
      },
    });
    await screen.findAllByTestId("bot-notifications-item");
    fireEvent.click(screen.getByTestId("bot-notifications-clear"));
    expect(screen.queryAllByTestId("bot-notifications-item")).toHaveLength(0);
    expect(screen.getByTestId("bot-notifications-undo")).toHaveTextContent(
      "Cleared 3. Plans are still in Recents, runs in Activity.",
    );
    expect(screen.getByTestId("bot-notifications-quiet")).toBeInTheDocument();
    expect(screen.queryByTestId("bot-notifications-clear")).toBeNull();
  });

  test("an ask for permission has no ×, and Clear all leaves it", async () => {
    setup({
      recents: [PLANS[0]],
      approvals: [
        {
          id: "a1",
          createdAt: iso(5),
          request: {
            botId: "inbox",
            kind: "tool",
            tool: "send_email",
            server: "Gmail",
          },
        },
      ],
    });
    const items = await screen.findAllByTestId("bot-notifications-item");
    const ask = items.find((i) => i.getAttribute("data-kind") === "approval");
    expect(within(ask).queryByRole("button", { name: "Dismiss" })).toBeNull();
    fireEvent.click(screen.getByTestId("bot-notifications-clear"));
    const left = screen.getAllByTestId("bot-notifications-item");
    expect(left).toHaveLength(1);
    expect(left[0].getAttribute("data-kind")).toBe("approval");
  });
});

test("a job waiting on you is listed and opens #N at its step (DASH-166)", async () => {
  const opened = jest.fn();
  window.addEventListener("dash:open-page", opened);
  const { onNeedsChange } = setup({
    jobs: [
      {
        id: "job_43",
        number: 43,
        workspaceId: 7,
        title: "Plan the fix",
        item: { id: "DASH-137", title: "channel-agnostic or a provider?" },
        status: "needs-you",
        createdAt: iso(5),
        updatedAt: iso(3),
        // Triage's plan waits for your look (a "You approve" check).
        steps: [
          {
            id: "s2",
            botId: "tri",
            botName: "Triage",
            status: "needs-you",
            goalId: "g43",
          },
        ],
      },
    ],
  });
  const item = await screen.findByTestId("bot-notifications-item");
  expect(item.dataset.kind).toBe("job");
  expect(item).toHaveTextContent("#43");
  expect(item).toHaveTextContent("Triage is waiting for you");
  expect(item).toHaveTextContent("DASH-137 · channel-agnostic or a provider?");
  await waitFor(() =>
    expect(onNeedsChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ count: 1 }),
    ),
  );
  fireEvent.click(within(item).getByText("Open job #43"));
  window.removeEventListener("dash:open-page", opened);
  expect(opened.mock.calls[0][0].detail).toEqual({
    page: "jobs",
    jobId: "job_43",
    stepId: "s2",
  });
});

// DASH-42/43: a bot change an app asked for over MCP is confirmed here, with
// no passphrase.
const waitingChange = (over = {}) => ({
  id: "botreq_1",
  kind: "update",
  botId: "inbox",
  name: "Inbox Watch",
  teamId: "9",
  from: "claude-code",
  summary: 'Change "Inbox Watch" on Algolia Search:\n- Instructions: … → …',
  createdAt: iso(1),
  expiresAt: new Date(NOW + 9 * 60000).toISOString(),
  ...over,
});

test("a waiting bot change: its summary, Confirm saves it", async () => {
  setup({ botChanges: [waitingChange()] });
  const [item] = await screen.findAllByTestId("bot-notifications-item");
  expect(item).toHaveAttribute("data-kind", "botchange");
  expect(item).toHaveTextContent("claude-code · over MCP · Algolia Search");
  expect(item).toHaveTextContent("Change “Inbox Watch”?");
  expect(item).toHaveTextContent("- Instructions: … → …");
  expect(item).toHaveTextContent("Nothing is saved until you confirm.");
  // Not dismissable: it waits on the user.
  expect(
    within(item).queryByTestId("bot-notifications-dismiss"),
  ).not.toBeInTheDocument();
  fireEvent.click(within(item).getByRole("button", { name: "Confirm" }));
  await waitFor(() =>
    expect(window.mainApi.bots.answerWaitingBotChange).toHaveBeenCalledWith(
      "botreq_1",
      true,
    ),
  );
  await waitFor(() =>
    expect(screen.queryAllByTestId("bot-notifications-item")).toHaveLength(0),
  );
});

test("Deny drops it; a Confirm that couldn't save says why", async () => {
  setup({
    botChanges: [
      waitingChange(),
      waitingChange({
        id: "botreq_2",
        kind: "create",
        botId: null,
        name: "Digest",
        createdAt: iso(2),
      }),
    ],
  });
  const items = await screen.findAllByTestId("bot-notifications-item");
  expect(items[1]).toHaveTextContent("Create “Digest”?");
  fireEvent.click(within(items[0]).getByRole("button", { name: "Deny" }));
  await waitFor(() =>
    expect(window.mainApi.bots.answerWaitingBotChange).toHaveBeenCalledWith(
      "botreq_1",
      false,
    ),
  );
  window.mainApi.bots.answerWaitingBotChange.mockResolvedValue({
    status: "failed",
    error: true,
    message: "MCP server is not running",
  });
  fireEvent.click(within(items[1]).getByRole("button", { name: "Confirm" }));
  expect(
    await screen.findByTestId("bot-notifications-change-failed"),
  ).toHaveTextContent(
    "Create “Digest” wasn't saved: MCP server is not running",
  );
});
