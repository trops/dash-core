/**
 * PlannerRail (DASH-291): one rail with Lead / Inbox / Running / History,
 * the launcher when it's closed, and the job sheet.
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

const NEEDS = [];
jest.mock("../Bots/BotNotifications/useNeedsYou", () => ({
  useNeedsYou: () => ({
    needs: global.__NEEDS__ || [],
    contacts: { approve: jest.fn(async () => ({})) },
    bots: [],
    leads: [
      { dashboardId: "1", botId: "lead1", leadName: "Code Factory lead" },
      { dashboardId: "2", botId: "lead2", leadName: "Probe lead" },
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
        },
        React.createElement(
          "button",
          { onClick: () => p.onActiveChange(true) },
          "start conversation",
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
  within(screen.getByRole("radiogroup", { name: "Planner views" }))
    .getAllByRole("radio")
    .find((b) => b.textContent.startsWith(name));

describe("PlannerRail — launcher", () => {
  it("closed, the launcher shows the lead, the newest thing that needs you and how many", async () => {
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
    const launcher = screen.getByTestId("planner-launcher");
    expect(launcher).toHaveTextContent("Code Factory lead");
    expect(screen.getByTestId("planner-launcher-line")).toHaveTextContent(
      "Plan for job #12 needs your OK",
    );
    expect(launcher).toHaveTextContent("2");
    fireEvent.click(within(launcher).getByRole("button"));
    expect(rail()).not.toHaveClass("hidden");
    expect(screen.queryByTestId("planner-launcher")).toBeNull();
    expect(window.localStorage.getItem("dash:plannerRail:open")).toBe("1");
    // Close: the launcher again.
    fireEvent.click(screen.getByRole("button", { name: "Close the Planner" }));
    expect(screen.getByTestId("planner-launcher")).toBeInTheDocument();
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

  it("an open conversation stays when another dashboard shows", () => {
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

  it("Full view, and the Lead asking for room, open it large; Back to the rail", () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    const onOpenPage = jest.fn();
    render(<Rail leadProps={{ onOpenPage }} />);
    fireEvent.click(screen.getByRole("button", { name: "Full view" }));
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

  it("in the editor the rail is hidden; a door there opens the Lead in its full view", () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    const { rerender } = render(<Rail editing />);
    expect(rail()).toHaveClass("hidden");
    expect(screen.queryByTestId("planner-launcher")).toBeNull();
    rerender(<Rail editing request={{ key: null, seq: 3, cell: {} }} />);
    expect(rail()).toHaveAttribute("data-expanded", "true");
    fireEvent.click(
      screen.getAllByRole("button", { name: "Back to the rail" })[0],
    );
    expect(rail()).toHaveClass("hidden");
  });
});

describe("PlannerRail — Inbox, Running, History, the job sheet", () => {
  it("Inbox lists what needs you; a job's opens in the sheet over the dashboard", async () => {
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
        open: { jobId: "job_12", stepId: "s1" },
      },
    ];
    render(<Rail />);
    expect(tab("Inbox")).toHaveTextContent("1");
    fireEvent.click(tab("Inbox"));
    const inbox = screen.getByTestId("planner-tab-inbox");
    fireEvent.click(
      within(inbox).getAllByRole("button", { name: "Open job #12" })[1],
    );
    const sheet = await screen.findByTestId("job-sheet");
    expect(await within(sheet).findByTestId("job-detail")).toHaveTextContent(
      "formatCount(-1200)",
    );
    // The rail stays usable: it's beside the sheet, not under it.
    expect(rail()).not.toHaveClass("hidden");
    fireEvent.click(screen.getByRole("button", { name: "Close job" }));
    expect(screen.queryByTestId("job-sheet")).toBeNull();
  });

  it("Running shows the live job with Stop; History the ended ones; each opens the sheet", async () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    render(<Rail />);
    fireEvent.click(tab("Running"));
    const running = await screen.findByTestId("planner-running");
    await within(running).findByText(/#12 · formatCount/);
    fireEvent.click(
      within(running).getByRole("button", { name: /Stop job #12/ }),
    );
    expect(window.mainApi.bots.stopJob).toHaveBeenCalledWith("job_12");
    fireEvent.click(tab("History"));
    const history = await screen.findByTestId("planner-history");
    fireEvent.click(await within(history).findByText(/#11 · formatBytes/));
    expect(await screen.findByTestId("job-sheet")).toBeInTheDocument();
    expect(window.mainApi.bots.getJob).toHaveBeenCalledWith("job_11");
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
  it("a conversation opened from the launcher stays when another dashboard shows", () => {
    // Launcher → its Lead (the dashboard's lead) → a conversation opened
    // there (a recent) → another dashboard: the same conversation.
    const { rerender } = render(<Rail ws="1" />);
    fireEvent.click(
      within(screen.getByTestId("planner-launcher")).getByRole("button"),
    );
    expect(screen.getByTestId("lead-stub")).toHaveAttribute(
      "data-key",
      "lead:lead1",
    );
    fireEvent.click(screen.getByText("start conversation"));
    rerender(<Rail ws="2" />);
    expect(screen.getByTestId("lead-stub")).toHaveAttribute(
      "data-key",
      "lead:lead1",
    );
  });

  it("the Lead isn't mounted until the rail first opens", () => {
    const { rerender } = render(<Rail />);
    expect(screen.queryByTestId("lead-stub")).toBeNull();
    rerender(<Rail request={{ key: "role:dashlead", seq: 2 }} />);
    expect(screen.getByTestId("lead-stub")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close the Planner" }));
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

  it("Pause all / Resume all", async () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    render(<Rail />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Pause all bots" }),
    );
    expect(window.mainApi.bots.pauseAll).toHaveBeenCalled();
    fireEvent.click(
      await screen.findByRole("button", { name: "Resume all bots" }),
    );
    expect(window.mainApi.bots.resumeAll).toHaveBeenCalled();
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

  it("Escape closes the job sheet first, then the full view", async () => {
    window.localStorage.setItem("dash:plannerRail:open", "1");
    render(<Rail />);
    fireEvent.click(screen.getByRole("button", { name: "Full view" }));
    fireEvent.click(tab("Running"));
    fireEvent.click(await screen.findByText(/#12 · formatCount/));
    expect(await screen.findByTestId("job-sheet")).toBeInTheDocument();
    fireEvent.click(tab("Lead"));
    expect(rail()).toHaveAttribute("data-expanded", "true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("job-sheet")).toBeNull();
    expect(rail()).toHaveAttribute("data-expanded", "true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(rail()).toHaveAttribute("data-expanded", "false");
  });

  it("closed, the launcher pulses for something new — not for what was there", () => {
    global.__NEEDS__ = [
      { id: "old", kind: "plan", at: 1, title: "Old", open: { key: "x" } },
    ];
    const { rerender } = render(<Rail />);
    expect(screen.getByTestId("planner-launcher")).toHaveAttribute(
      "data-pulse",
      "false",
    );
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
    expect(screen.getByTestId("planner-launcher")).toHaveAttribute(
      "data-pulse",
      "true",
    );
  });
});
