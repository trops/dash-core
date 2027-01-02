/**
 * PlannerRail (DASH-291, DASH-330): the lead's right sidebar on every
 * screen, and its panel with Lead / Inbox / Running / History in every
 * state; a job opens the Jobs page.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { WorkspaceContext } from "../../Context/WorkspaceContext";
import { PlannerRail } from "./PlannerRail";
import { jobRowName, jobRowWord } from "./PlannerJobs";

const NEEDS = [];
jest.mock("../Bots/BotNotifications/useNeedsYou", () => ({
  useNeedsYou: () => ({
    needs: global.__NEEDS__ || [],
    contacts: {
      approve: jest.fn(async () => ({})),
      running: global.__RUNNING__ || [],
    },
    bots: [{ id: "b9", name: "Bookkeeper", workspaceId: "2" }],
    leads: [
      {
        dashboardId: "1",
        dashboardName: "Code Factory",
        botId: "lead1",
        leadName: "Code Factory lead",
      },
      {
        dashboardId: "2",
        dashboardName: "Probe",
        botId: "lead2",
        leadName: "Pat",
      },
    ],
    recentJobs: [],
  }),
}));

// The Lead conversation itself is LeadWorkspace's (its own tests): here,
// who it's with and how it's laid out.
jest.mock("../LeadWorkspace/LeadWorkspace", () => {
  const React = require("react");
  return {
    LeadWorkspace: (p) =>
      React.createElement(
        "div",
        {
          "data-testid": "lead-stub",
          "data-key": p.request && p.request.key,
          "data-layout": p.layout,
          "data-expanded": String(!!p.expanded),
          "data-sent": p.sendRequest ? p.sendRequest.text : "",
          "data-about": p.aboutJob ? p.aboutJob.text : "",
          "data-asks": p.aboutJob ? p.aboutJob.questions.join("|") : "",
        },
        React.createElement(
          "button",
          { onClick: () => p.aboutJob && p.aboutJob.clear() },
          "stop asking about it",
        ),
        React.createElement(
          "button",
          { onClick: () => p.onActiveChange(true) },
          "start conversation",
        ),
        React.createElement(
          "button",
          { onClick: () => p.onWith({ name: "Dash Lead", botId: "d" }) },
          "with Dash Lead",
        ),
        React.createElement(
          "button",
          { onClick: () => p.onWantsFull(true) },
          "wants room",
        ),
        React.createElement(
          "button",
          { onClick: () => p.onOpenPage && p.onOpenPage("widgets") },
          "open page",
        ),
        React.createElement(
          "button",
          { onClick: () => p.onExpand && p.onExpand() },
          "open output",
        ),
        p.request && p.request.recentId
          ? React.createElement(
              "span",
              { "data-testid": "lead-recent" },
              p.request.recentId,
            )
          : null,
      ),
  };
});
jest.mock("../Jobs/JobsPage", () => {
  const React = require("react");
  return {
    JobDetail: ({ job }) =>
      React.createElement("div", { "data-testid": "job-detail" }, job.title),
  };
});

const iso = (s) => new Date(Date.now() - s * 1000).toISOString();
const JOBS = [
  {
    id: "job_12",
    number: 12,
    workspaceId: "1",
    title: "formatCount(-1200)",
    status: "running",
    createdAt: iso(100),
    steps: [{ id: "s1", botName: "Coder", status: "running" }],
  },
  {
    id: "job_11",
    number: 11,
    workspaceId: "1",
    title: "formatBytes",
    status: "done",
    createdAt: iso(900),
    endedAt: iso(800),
    steps: [],
  },
];

let take = null;
function withApi() {
  take = null;
  window.mainApi = {
    on: jest.fn(() => "g"),
    removeListener: jest.fn(),
    bots: {
      listJobs: jest.fn(async (ws, { open } = {}) =>
        JOBS.filter(
          (j) => !open || !["done", "failed", "stopped"].includes(j.status),
        ),
      ),
      listDashTeam: jest.fn(async () => [
        { id: "dl", name: "Dash Lead", role: "dashlead" },
      ]),
      getJob: jest.fn(async (id) => JOBS.find((j) => j.id === id) || null),
      stopJob: jest.fn(async () => ({ ok: true })),
      getPauseState: jest.fn(async () => ({ global: false })),
      pauseAll: jest.fn(async () => ({ ok: true })),
      resumeAll: jest.fn(async () => ({ ok: true })),
      listApprovals: jest.fn(async () => []),
      listRecentRuns: jest.fn(async () => []),
      onJobsChanged: jest.fn(() => "j"),
      onApprovalsChanged: jest.fn(() => "a"),
      onStream: jest.fn(() => "s"),
      takeOpenRequest: jest.fn(async () => take),
      onOpenRequest: jest.fn(() => "o"),
      removeListener: jest.fn(),
    },
  };
}

beforeEach(() => {
  withApi();
  window.localStorage.clear();
  global.__NEEDS__ = NEEDS;
});
afterEach(() => {
  delete window.mainApi;
  delete global.__NEEDS__;
  delete global.__RUNNING__;
});

const Rail = ({ ws = "1", ...props }) => (
  <WorkspaceContext.Provider
    value={{
      workspaceData: ws ? { id: ws } : null,
      workspaces: [
        { id: "1", name: "Code Factory" },
        { id: "2", name: "Probe" },
      ],
    }}
  >
    <PlannerRail {...props} />
  </WorkspaceContext.Provider>
);

const rail = () => screen.getByTestId("planner-rail");
const tab = (name) =>
  within(screen.getByRole("radiogroup", { name: / views$/ }))
    .getAllByRole("radio")
    .find((b) => b.textContent.startsWith(name));
const dock = () => screen.getByTestId("lead-dock");
const openDock = () =>
  fireEvent.click(within(dock()).getAllByRole("button")[0]);

describe("PlannerRail — the lead's sidebar (DASH-330)", () => {
  it("closed, the sidebar shows the lead's icon, its name and how many need you", async () => {
    global.__NEEDS__ = [
      {
        id: "n1",
        kind: "plan",
        at: 5,
        title: "Plan for job #12 needs your OK",
        open: { key: "lead:lead1" },
      },
      {
        id: "n2",
        kind: "plan",
        at: 1,
        title: "Older",
        open: { key: "lead:lead1" },
      },
    ];
    render(<Rail />);
    expect(rail()).toHaveClass("hidden");
    // The bottom-right launcher is gone (approved removal).
    expect(screen.queryByTestId("planner-launcher")).toBeNull();
    expect(dock()).toHaveAttribute("aria-label", "Team leads");
    expect(dock()).toHaveTextContent("CF");
    expect(screen.getByTestId("lead-dock-count")).toHaveTextContent("2");
    openDock();
    expect(rail()).not.toHaveClass("hidden");
    expect(window.localStorage.getItem("dash:plannerRail:open")).toBe("1");
    // Open: the icon closes it.
    expect(tab("Inbox")).toHaveTextContent("2");
    fireEvent.click(
      within(dock()).getByRole("button", { name: /^Close Code Factory lead/ }),
    );
    expect(rail()).toHaveClass("hidden");
    expect(screen.getByTestId("lead-dock-count")).toHaveTextContent("2");
  });

  it("the panel is titled with the lead's name, never the Planner; ✕ closes it", () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    render(<Rail />);
    expect(rail()).toHaveAttribute("aria-label", "Code Factory lead");
    expect(screen.getByTestId("planner-rail-head")).toHaveTextContent(
      "Code Factory lead",
    );
    expect(rail()).not.toHaveTextContent(/Planner/);
    fireEvent.click(
      within(screen.getByTestId("planner-rail-head")).getByRole("button", {
        name: "Close Code Factory lead",
      }),
    );
    expect(rail()).toHaveClass("hidden");
    expect(dock()).toBeInTheDocument();
  });

  it("no dashboard shown: the Dash Lead's icon", () => {
    render(<Rail ws={null} />);
    expect(within(dock()).getAllByTestId("tooltip")[0]).toHaveAttribute(
      "title",
      "Dash Lead",
    );
    expect(
      within(dock()).getByRole("button", { name: "Open Dash Lead" }),
    ).toBeInTheDocument();
  });

  it("a new dashboard's lead: the same four tabs; Running and History say they're empty", async () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    render(<Rail ws="2" />);
    const tabs = within(
      screen.getByRole("radiogroup", { name: "Pat views" }),
    ).getAllByRole("radio");
    expect(tabs.map((b) => b.textContent)).toEqual([
      "Lead",
      "Inbox",
      "Running",
      "History",
    ]);
    fireEvent.click(tab("Running"));
    // Code Factory's job isn't this lead's.
    const running = await screen.findByTestId("planner-running");
    expect(within(running).getByTestId("planner-jobs-empty")).toHaveTextContent(
      "Nothing running",
    );
    expect(within(running).queryByTestId("planner-job")).toBeNull();
    fireEvent.click(tab("History"));
    const history = await screen.findByTestId("planner-history");
    // The filter stays, with nothing in it.
    expect(
      within(history).getByTestId("planner-history-filter"),
    ).toHaveTextContent("AllDone 0Failed 0Stopped 0Tests");
    expect(within(history).getByTestId("planner-jobs-empty")).toHaveTextContent(
      "No jobs yet",
    );
    await act(async () => {});
  });
});

describe("PlannerRail — Lead", () => {
  it("talks to the shown dashboard's lead in the rail layout, and follows another dashboard", () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    const { rerender } = render(<Rail ws="1" />);
    const lead = screen.getByTestId("lead-stub");
    expect(lead).toHaveAttribute("data-key", "lead:lead1");
    expect(lead).toHaveAttribute("data-layout", "rail");
    rerender(<Rail ws="2" />);
    expect(screen.getByTestId("lead-stub")).toHaveAttribute(
      "data-key",
      "lead:lead2",
    );
    // A page: the Dash Lead.
    rerender(<Rail ws={null} />);
    expect(screen.getByTestId("lead-stub")).toHaveAttribute(
      "data-key",
      "role:dashlead",
    );
  });

  it("a conversation a door opened stays when another dashboard shows", () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    const { rerender } = render(
      <Rail ws="1" request={{ key: "role:dashlead", seq: 7 }} />,
    );
    fireEvent.click(screen.getByText("start conversation"));
    rerender(<Rail ws="2" request={{ key: "role:dashlead", seq: 7 }} />);
    expect(screen.getByTestId("lead-stub")).toHaveAttribute(
      "data-key",
      "role:dashlead",
    );
  });

  it("the Lead opens straight into its lead's newest chat", async () => {
    window.mainApi.bots.listCreateRecent = jest.fn(async () => [
      {
        id: "q1",
        kind: "question",
        with: "lead:lead1",
        title: "What's left on DASH-264?",
        updatedAt: new Date().toISOString(),
      },
    ]);
    window.mainApi.bots.getCreateRecent = jest.fn(async () => ({
      conversation: {
        messages: [
          { who: "you", text: "What's left on DASH-264?" },
          { who: "lead", text: "Nothing started yet." },
        ],
      },
    }));
    render(<Rail />);
    await act(async () => {});
    openDock();
    expect(await screen.findByTestId("lead-recent")).toHaveTextContent("q1");
  });

  it("a door opens the rail on the Lead, with what it asked for", () => {
    const { rerender } = render(<Rail />);
    expect(rail()).toHaveClass("hidden");
    rerender(
      <Rail
        request={{ key: "role:dashlead", seq: 1, making: { kind: "bot" } }}
      />,
    );
    expect(rail()).not.toHaveClass("hidden");
    expect(tab("Lead")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("lead-stub")).toHaveAttribute(
      "data-key",
      "role:dashlead",
    );
  });

  it("no bar or Full view: the Lead asking for room, or an output opened, open it large; Back to the rail", () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    const onOpenPage = jest.fn();
    render(<Rail leadProps={{ onOpenPage }} />);
    // The board's head: the lead's name, Pause all (kept) and ✕ only.
    expect(screen.queryByRole("button", { name: "Full view" })).toBeNull();
    expect(screen.getByTestId("planner-rail-head")).toHaveTextContent(
      "Code Factory lead",
    );
    fireEvent.click(screen.getByText("open output"));
    expect(rail()).toHaveAttribute("data-expanded", "true");
    expect(screen.getByTestId("lead-stub")).toHaveAttribute(
      "data-expanded",
      "true",
    );
    fireEvent.click(
      screen.getAllByRole("button", { name: "Back to the rail" })[0],
    );
    expect(rail()).toHaveAttribute("data-expanded", "false");
    fireEvent.click(screen.getByText("wants room"));
    expect(rail()).toHaveAttribute("data-expanded", "true");
    // A door out of the Lead: back to the rail, so the page shows.
    fireEvent.click(screen.getByText("open page"));
    expect(onOpenPage).toHaveBeenCalledWith("widgets");
    expect(rail()).toHaveAttribute("data-expanded", "false");
  });

  it("in the editor the sidebar stays (every screen); a door there opens the Lead in its full view", () => {
    const { rerender } = render(<Rail editing />);
    expect(rail()).toHaveClass("hidden");
    expect(dock()).toBeInTheDocument();
    openDock();
    expect(rail()).not.toHaveClass("hidden");
    expect(rail()).toHaveAttribute("data-expanded", "false");
    rerender(<Rail editing request={{ key: null, seq: 3, cell: {} }} />);
    expect(rail()).toHaveAttribute("data-expanded", "true");
    fireEvent.click(
      screen.getAllByRole("button", { name: "Back to the rail" })[0],
    );
    expect(rail()).toHaveAttribute("data-expanded", "false");
  });
});

// What the rail asked to open: the Jobs page at a job (dash:open-page).
// Where a job opens: its dashboard's Jobs screen (dash:open-job, DASH-339)
// or, on no dashboard, Settings › Jobs (dash:open-page).
function pagesOpened() {
  const seen = [];
  const onPage = (e) => seen.push(e.detail);
  const onJob = (e) => seen.push({ screen: "jobs", ...e.detail });
  window.addEventListener("dash:open-page", onPage);
  window.addEventListener("dash:open-job", onJob);
  return {
    seen,
    stop: () => {
      window.removeEventListener("dash:open-page", onPage);
      window.removeEventListener("dash:open-job", onJob);
    },
  };
}

describe("PlannerRail — Inbox, Running, History open the dashboard's Jobs screen", () => {
  it("Inbox lists what needs you; a job's opens its dashboard's Jobs screen at its step, no sheet (DASH-339)", async () => {
    const pages = pagesOpened();
    window.localStorage.setItem("dash:plannerRail:open", "1");
    global.__NEEDS__ = [
      {
        id: "n1",
        kind: "job",
        at: 5,
        who: "Planner",
        title: "Plan ready",
        text: "Fix negative numbers",
        job: { id: "job_12", number: 12, stepId: "s1" },
        open: { jobId: "job_12", stepId: "s1", workspaceId: "1" },
      },
    ];
    render(<Rail />);
    expect(tab("Inbox")).toHaveTextContent("1");
    fireEvent.click(tab("Inbox"));
    const inbox = screen.getByTestId("planner-tab-inbox");
    fireEvent.click(
      within(inbox).getAllByRole("button", { name: "Open job #12" })[1],
    );
    expect(pages.seen).toEqual([
      { screen: "jobs", workspaceId: "1", jobId: "job_12", stepId: "s1" },
    ]);
    expect(screen.queryByTestId("job-sheet")).toBeNull();
    pages.stop();
  });

  it("Running shows the live job with Stop; History the ended ones; each opens its dashboard's Jobs screen", async () => {
    const pages = pagesOpened();
    window.localStorage.setItem("dash:plannerRail:open", "1");
    render(<Rail />);
    fireEvent.click(tab("Running"));
    const running = await screen.findByTestId("planner-running");
    // The board's row: "Job #N · title" and its word.
    const open = await within(running).findByRole("button", {
      name: "Open job #12 · formatCount(-1200)",
    });
    expect(open).toHaveTextContent("Job #12 · formatCount(-1200)");
    const row = within(running).getByTestId("planner-job");
    expect(within(row).getByTestId("status-badge")).toHaveTextContent(
      "Coder · step 1 of 1",
    );
    fireEvent.click(within(row).getByRole("button", { name: "Stop" }));
    expect(window.mainApi.bots.stopJob).toHaveBeenCalledWith("job_12");
    fireEvent.click(open);
    expect(pages.seen).toEqual([
      { screen: "jobs", workspaceId: "1", jobId: "job_12" },
    ]);
    pages.seen.length = 0;
    expect(screen.queryByTestId("job-sheet")).toBeNull();
    fireEvent.click(tab("History"));
    const history = await screen.findByTestId("planner-history");
    // The filter, with its counts.
    expect(
      within(history).getByTestId("planner-history-filter"),
    ).toHaveTextContent("AllDone 1Failed 0Stopped 0Tests");
    fireEvent.click(
      await within(history).findByRole("button", {
        name: "Open job #11 · formatBytes",
      }),
    );
    expect(pages.seen).toEqual([
      { screen: "jobs", workspaceId: "1", jobId: "job_11" },
    ]);
    expect(screen.queryByTestId("job-sheet")).toBeNull();
    pages.stop();
  });

  it("History lists past chats first; one opens in a window, not in the rail", async () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    window.mainApi.bots.listCreateRecent = jest.fn(async () => [
      {
        id: "q1",
        kind: "question",
        with: "lead:lead1",
        title: "What did my bots do today?",
        updatedAt: new Date().toISOString(),
      },
    ]);
    render(<Rail />);
    fireEvent.click(tab("History"));
    const list = await screen.findByTestId("planner-chats");
    fireEvent.click(
      await within(list).findByText("What did my bots do today?"),
    );
    const windows = screen
      .getAllByTestId("lead-stub")
      .filter((el) => el.getAttribute("data-layout") === "modal");
    expect(windows).toHaveLength(1);
    expect(windows[0]).toHaveAttribute("data-key", "lead:lead1");
    expect(within(windows[0]).getByTestId("lead-recent")).toHaveTextContent(
      "q1",
    );
  });

  it("a clicked OS notification opens the Inbox", async () => {
    take = { botId: null };
    render(<Rail />);
    await waitFor(() => expect(rail()).not.toHaveClass("hidden"));
    expect(tab("Inbox")).toHaveAttribute("aria-checked", "true");
    await act(async () => {});
  });
});

describe("PlannerRail — review fixes", () => {
  it("an open conversation gives way to the lead of the dashboard you go to", () => {
    // The panel said "Probe lead" while messages went to the lead it was
    // opened with (John, 2026-12-22).
    const { rerender } = render(<Rail ws="1" />);
    openDock();
    expect(screen.getByTestId("lead-stub")).toHaveAttribute(
      "data-key",
      "lead:lead1",
    );
    fireEvent.click(screen.getByText("start conversation"));
    rerender(<Rail ws="2" />);
    expect(screen.getByTestId("lead-stub")).toHaveAttribute(
      "data-key",
      "lead:lead2",
    );
  });

  it("the head names who the chat is with", () => {
    render(<Rail ws="2" request={{ key: "role:dashlead", seq: 4 }} />);
    expect(screen.getByTestId("planner-rail-head")).toHaveTextContent("Pat");
    fireEvent.click(screen.getByText("with Dash Lead"));
    expect(screen.getByTestId("planner-rail-head")).toHaveTextContent(
      "Dash Lead",
    );
  });

  it("words from the home screen's box are sent", () => {
    const request = { key: "role:dashlead", seq: 9, say: "Hello" };
    render(<Rail request={request} />);
    expect(screen.getByTestId("lead-stub")).toHaveAttribute(
      "data-sent",
      "Hello",
    );
  });

  it("the Lead isn't mounted until the rail first opens", () => {
    const { rerender } = render(<Rail />);
    expect(screen.queryByTestId("lead-stub")).toBeNull();
    rerender(<Rail request={{ key: "role:dashlead", seq: 2 }} />);
    expect(screen.getByTestId("lead-stub")).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId("planner-rail-head")).getByRole("button", {
        name: "Close Code Factory lead",
      }),
    );
    // Kept, hidden.
    expect(screen.getByTestId("lead-stub")).toBeInTheDocument();
  });

  it("over the editor, switching tabs keeps the rail over the editor", () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    const { rerender } = render(<Rail editing />);
    rerender(<Rail editing request={{ key: null, seq: 3, cell: {} }} />);
    fireEvent.click(tab("Inbox"));
    expect(rail()).toHaveAttribute("data-expanded", "true");
    fireEvent.click(tab("Running"));
    expect(rail()).toHaveAttribute("data-expanded", "true");
  });

  it("has no Pause all: it's on Settings › Bots & teams (call 4 A, DASH-340)", () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    render(<Rail />);
    expect(screen.queryByRole("button", { name: "Pause all bots" })).toBeNull();
  });

  it("sending from Inbox goes to the Lead with the message", () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    render(<Rail />);
    fireEvent.click(tab("Inbox"));
    const box = screen.getByRole("textbox", {
      name: /Message Code Factory lead/,
    });
    fireEvent.change(box, { target: { value: "Queue DASH-264" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(tab("Lead")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("lead-stub")).toHaveAttribute(
      "data-sent",
      "Queue DASH-264",
    );
  });

  it("Escape closes the full view", async () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    render(<Rail />);
    fireEvent.click(screen.getByText("wants room"));
    expect(rail()).toHaveAttribute("data-expanded", "true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(rail()).toHaveAttribute("data-expanded", "false");
  });

  it("closed, the sidebar's icon pulses for something new — not for what was there", () => {
    global.__NEEDS__ = [
      { id: "old", kind: "plan", at: 1, title: "Old", open: { key: "x" } },
    ];
    const pulse = () => dock().querySelector("[data-pulse]");
    const { rerender } = render(<Rail />);
    expect(pulse()).toHaveAttribute("data-pulse", "false");
    global.__NEEDS__ = [
      ...global.__NEEDS__,
      {
        id: "new",
        kind: "plan",
        at: Date.now() + 1000,
        title: "New one",
        open: { key: "x" },
      },
    ];
    rerender(<Rail ws="1" />);
    expect(pulse()).toHaveAttribute("data-pulse", "true");
  });
});

describe("a job's row in the board's words (DASH-330)", () => {
  const at = (s) => new Date(Date.parse("2026-12-15T10:00:00Z") + s * 1000);
  it("Job #N · its title", () => {
    expect(jobRowName({ number: 12, title: "formatCount(-1200)" })).toBe(
      "Job #12 · formatCount(-1200)",
    );
  });
  it("Needs you · the bot; the bot · step N of M; Done · how long; Failed at", () => {
    const steps = [
      { botName: "Triage", status: "done" },
      { botName: "Planner", status: "needs-you" },
      { botName: "Coder", status: "pending" },
    ];
    expect(jobRowWord({ status: "needs-you", steps })).toBe(
      "Needs you · Planner",
    );
    expect(jobRowWord({ status: "running", steps })).toBe(
      "Planner · step 2 of 3",
    );
    expect(jobRowWord({ status: "queued", steps: [] })).toBe("Queued");
    expect(
      jobRowWord(
        {
          status: "done",
          createdAt: at(0).toISOString(),
          endedAt: at(30).toISOString(),
        },
        [],
        at(60).getTime(),
      ),
    ).toBe("Done · 30 s");
    expect(
      jobRowWord({
        status: "failed",
        steps: [{ botName: "Coder", status: "failed" }],
      }),
    ).toBe("Failed at Coder");
  });
});

describe("PlannerRail — every team's lead in the right sidebar (Release 7c)", () => {
  const names = () =>
    within(dock())
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
  const key = () => screen.getByTestId("lead-stub").getAttribute("data-key");
  const pick = (name) =>
    fireEvent.click(within(dock()).getByRole("button", { name }));

  it("the shown dashboard's lead is first; each says what goes on there", async () => {
    global.__NEEDS__ = [
      { id: "n1", kind: "plan", at: 5, title: "A plan", dashboard: "2" },
      { id: "n2", kind: "plan", at: 5, title: "On no dashboard" },
    ];
    global.__RUNNING__ = [{ botId: "b9" }];
    render(<Rail ws="2" />);
    await waitFor(() =>
      expect(names()).toEqual([
        "Open Pat, Probe’s lead",
        "Open Code Factory lead",
        "Open Dash Lead",
      ]),
    );
    await waitFor(() =>
      expect(screen.getAllByTestId("lead-dock-running")).toHaveLength(2),
    );
    expect(
      screen.getAllByTestId("lead-dock-count").map((c) => c.textContent),
    ).toEqual(["1", "1"]);
  });

  it("no dashboard shown: the Dash Lead, then every lead", async () => {
    render(<Rail ws={null} />);
    await waitFor(() =>
      expect(names()).toEqual([
        "Open Dash Lead",
        "Open Code Factory lead",
        "Open Pat, Probe’s lead",
      ]),
    );
  });

  it("another lead: its chat and jobs, the dashboard stays; the top one goes back", async () => {
    render(<Rail ws="1" />);
    await screen.findByTestId("lead-dock-running");
    pick("Open Pat, Probe’s lead");
    expect(key()).toBe("lead:lead2");
    expect(screen.getByTestId("planner-rail-head")).toHaveTextContent(
      "PatProbe",
    );
    expect(names()[1]).toBe("Close Pat, Probe’s lead");
    expect(names()[0]).toMatch(/^Open Code Factory lead/);
    // Running is Pat's: Code Factory's job isn't there.
    fireEvent.click(tab("Running"));
    expect(screen.queryByText(/formatCount/)).toBeNull();
    pick(/^Open Code Factory lead/);
    expect(key()).toBe("lead:lead1");
    expect(screen.getByTestId("planner-rail-head")).not.toHaveTextContent(
      "Probe",
    );
    pick(/^Close Code Factory lead/);
    expect(rail()).toHaveClass("hidden");
  });

  it("another dashboard ends the pick: the panel is on its lead", () => {
    const { rerender } = render(<Rail ws={null} />);
    pick("Open Pat, Probe’s lead");
    expect(key()).toBe("lead:lead2");
    rerender(<Rail ws="1" />);
    expect(key()).toBe("lead:lead1");
  });

  it("a picked lead wins over a conversation a door opened", () => {
    render(<Rail ws="1" request={{ key: "role:dashlead", seq: 1 }} />);
    expect(key()).toBe("role:dashlead");
    fireEvent.click(screen.getByText("start conversation"));
    pick(/^Open Pat/);
    expect(key()).toBe("lead:lead2");
  });

  it("the Dash Lead is always there to talk to", () => {
    render(<Rail ws="1" />);
    pick("Open Dash Lead");
    expect(key()).toBe("role:dashlead");
    expect(names()[2]).toBe("Close Dash Lead");
    pick(/^Open Code Factory lead/);
    expect(key()).toBe("lead:lead1");
  });
});

describe("Ask the lead about a job (PRD AC10d)", () => {
  const ask = () =>
    act(async () => {
      window.dispatchEvent(
        new CustomEvent("dash:ask-lead-about-job", {
          detail: { jobId: "job_11", workspaceId: "1", job: JOBS[1] },
        }),
      );
    });
  const stub = () => screen.getByTestId("lead-stub");

  it("opens the panel on that dashboard's lead, with the job and its questions; ✕ ends it", async () => {
    render(<Rail ws="1" />);
    await ask();
    expect(screen.getByTestId("planner-rail")).toBeVisible();
    expect(stub()).toHaveAttribute("data-key", "lead:lead1");
    expect(stub()).toHaveAttribute("data-about", "Job #11 · formatBytes");
    expect(stub().getAttribute("data-asks")).toMatch(/^What changed\?/);
    fireEvent.click(screen.getByText("stop asking about it"));
    expect(stub()).toHaveAttribute("data-about", "");
  });

  it("another dashboard ends it", async () => {
    const { rerender } = render(<Rail ws="1" />);
    await ask();
    rerender(<Rail ws="2" />);
    await waitFor(() => expect(stub()).toHaveAttribute("data-about", ""));
  });
});
