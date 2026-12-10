/**
 * DASH-290 — the team strip on the dashboard, drawn as the approved Main
 * board (DASH-308): faces (plain), "<team> · N bots" (opens the team),
 * next run, what it's doing, Run now / Pause / Stop / Test / ● Setup N/5 /
 * + Add bot (DASH-311: the count is the Team setup board's steps). No ⋯
 * menu. The command bar's team commands run through it.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

let mockSetup;
let mockSteps;
jest.mock("./useTeamSetup", () => ({
  useTeamSetup: () => mockSetup,
  useSetupSteps: () => mockSteps,
}));
// Setup opens over the dashboard; its sheet is tested on its own.
jest.mock("./TeamSetupSheet", () => ({
  TeamSetupSheet: ({ open, workspace }) =>
    open ? <div data-testid="team-setup-sheet">{workspace.name}</div> : null,
}));

import { TeamStrip, entryBot, initialsOf, nextRunText } from "./TeamStrip";

const WS = { id: 7, name: "Code Factory" };
const triage = {
  id: "b1",
  name: "Triage",
  workspaceId: 7,
  schedules: [{ cron: "0 9 * * 1-5" }],
};
const planner = {
  id: "b2",
  name: "Planner",
  workspaceId: 7,
  subscriptions: [{ eventType: "bot:local/triage[b1].completed" }],
};
const coder = { id: "b3", name: "Coder", workspaceId: 7 };
const reviewer = { id: "b4", name: "Reviewer", workspaceId: 7 };
const qa = { id: "b5", name: "QA", workspaceId: 7 };
const lead = { id: "l1", name: "Lead", role: "lead", workspaceId: 7 };

function team(extra = {}) {
  const members = [planner, triage, coder, reviewer, qa];
  return {
    lead,
    members,
    bots: [lead, ...members],
    running: [],
    pausedIds: new Set(),
    badge: { count: 0 },
    ...extra,
  };
}

function setup({ t = team(), api = {}, props = {} } = {}) {
  mockSetup = mockSetup || { ready: true, untested: null };
  const bots = {
    run: jest.fn().mockResolvedValue({ status: "completed" }),
    testTeam: jest
      .fn()
      .mockResolvedValue({ jobId: "job_1", item: { id: "T-1" } }),
    listJobs: jest.fn().mockResolvedValue([]),
    stopJob: jest.fn().mockResolvedValue({}),
    stop: jest.fn().mockResolvedValue({}),
    pauseBot: jest.fn().mockResolvedValue({}),
    resumeBot: jest.fn().mockResolvedValue({}),
    ...api,
  };
  window.mainApi = { bots };
  const handlers = {
    onOpenTeam: jest.fn(),
    onOpenJobs: jest.fn(),
    onOpenAttention: jest.fn(),
  };
  const view = render(
    <TeamStrip workspace={WS} team={t} {...handlers} {...props} />,
  );
  return { bots, handlers, view };
}

let events;
const listen = (type) => {
  const on = (e) => events.push({ type, detail: e.detail });
  window.addEventListener(type, on);
  return () => window.removeEventListener(type, on);
};

beforeEach(() => {
  events = [];
  mockSetup = { ready: true, untested: null };
  mockSteps = { done: 5, total: 5 };
});
afterEach(() => {
  delete window.mainApi;
});

describe("TeamStrip — pure parts", () => {
  it("faces are a bot's first two letters", () => {
    expect(initialsOf({ name: "Triage" })).toBe("Tr");
    expect(initialsOf({ name: "plan reviewer" })).toBe("Pl");
  });

  it("Run now starts the chain's first bot (work order), else the first", () => {
    expect(entryBot([planner, triage, coder]).id).toBe("b1");
    expect(entryBot([coder, reviewer]).id).toBe("b3");
    expect(entryBot([])).toBeNull();
  });

  it("the next run is its schedule in words", () => {
    expect(nextRunText([planner, triage], triage)).toBe(
      "Next run every weekday at 9:00 AM",
    );
    expect(nextRunText([coder], coder)).toBe(
      "No schedule · runs when you start it",
    );
  });
});

describe("TeamStrip", () => {
  it("shows nothing for a dashboard with no bots at all", () => {
    setup({ t: team({ lead: null, members: [], bots: [] }) });
    expect(screen.queryByTestId("team-strip")).toBeNull();
  });

  it("shows four faces (the lead first) and +N, every bot counted, and its next run", () => {
    setup();
    expect(screen.getByText("Code Factory team · 6 bots")).toBeInTheDocument();
    const faces = screen.getByTestId("team-faces");
    expect(faces).toHaveTextContent("LePlTrCo+2");
    expect(faces).toHaveAttribute("aria-hidden", "true");
    // The board's faces are plain: no buttons.
    expect(faces.querySelector("button")).toBeNull();
    expect(screen.getByTestId("team-next-run")).toHaveTextContent(
      "Next run every weekday at 9:00 AM",
    );
  });

  it("the team's name opens the team; there is no ⋯ menu", () => {
    const { handlers } = setup();
    fireEvent.click(screen.getByText("Code Factory team · 6 bots"));
    expect(handlers.onOpenTeam).toHaveBeenCalled();
    expect(screen.queryByLabelText("More team views")).toBeNull();
  });

  it("Setup carries the board's dot and how many of its 5 steps are done", () => {
    setup();
    expect(screen.getByTestId("team-setup-dot")).toHaveTextContent("●");
    expect(screen.getByText("Setup 5/5")).toBeInTheDocument();
    expect(screen.getByTestId("team-setup-dot")).toHaveStyle({
      color: "var(--st-done)",
    });
  });

  it("a step left shows in the count, the dot amber", () => {
    mockSteps = { done: 3, total: 5 };
    setup();
    expect(screen.getByText("Setup 3/5")).toBeInTheDocument();
    expect(screen.getByTestId("team-setup-dot")).toHaveStyle({
      color: "var(--st-wait)",
    });
  });

  it("the command bar's team commands: a strip on screen takes them", async () => {
    // jsdom lays nothing out: the strip counts as on screen here.
    const rects = jest
      .spyOn(Element.prototype, "getClientRects")
      .mockReturnValue([{}]);
    const { bots } = setup();
    const send = async (detail) => {
      const d = { ...detail, handled: false };
      await act(async () => {
        window.dispatchEvent(
          new CustomEvent("dash:team-command", { detail: d }),
        );
      });
      return d.handled;
    };
    expect(await send({ workspaceId: 8, action: "run" })).toBe(false);
    expect(bots.run).not.toHaveBeenCalled();
    expect(await send({ workspaceId: 7, action: "run" })).toBe(true);
    await waitFor(() => expect(bots.run).toHaveBeenCalledWith("b1"));
    expect(await send({ workspaceId: "7", action: "test" })).toBe(true);
    expect(bots.testTeam).toHaveBeenCalledWith(7);
    rects.mockRestore();
  });

  it("a strip that isn't on screen leaves the command to the bar", async () => {
    const { bots } = setup();
    const d = { workspaceId: 7, action: "run", handled: false };
    await act(async () => {
      window.dispatchEvent(new CustomEvent("dash:team-command", { detail: d }));
    });
    expect(d.handled).toBe(false);
    expect(bots.run).not.toHaveBeenCalled();
  });

  it("Run now on a team that can't take work says why, with Finish setup", async () => {
    const needs = {
      ...triage,
      settings: [{ name: "workFolder", label: "Work folder", required: true }],
      settingValues: {},
    };
    const members = [planner, needs, coder, reviewer, qa];
    const { bots } = setup({
      t: team({ members, bots: [lead, ...members] }),
      api: {
        getTeamValues: jest.fn(async () => ({ declared: [], values: {} })),
      },
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Run now"));
    });
    expect(bots.run).not.toHaveBeenCalled();
    expect(screen.getByTestId("team-strip-status")).toHaveTextContent(
      "This team can't take work yet",
    );
    expect(screen.getByText("Finish setup ›")).toBeInTheDocument();
  });

  it("Run now runs the chain's first bot and says how it went", async () => {
    const { bots } = setup();
    fireEvent.click(screen.getByText("Run now"));
    await waitFor(() => expect(bots.run).toHaveBeenCalledWith("b1"));
    expect(await screen.findByTestId("team-strip-status")).toHaveTextContent(
      "It worked.",
    );
  });

  it("a run stopped before it finished says so", async () => {
    setup({ api: { run: jest.fn().mockResolvedValue({ status: "stopped" }) } });
    fireEvent.click(screen.getByText("Run now"));
    expect(await screen.findByTestId("team-strip-status")).toHaveTextContent(
      "It was stopped before it finished.",
    );
  });

  it("Pause pauses every bot; a paused team says so and Resume turns them on", async () => {
    const offPause = listen("dash:bots-pause-changed");
    const { bots } = setup();
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Pause"));
    });
    offPause();
    expect(bots.pauseBot).toHaveBeenCalledTimes(5);
    expect(bots.pauseBot).toHaveBeenCalledWith("b1");
    expect(events.map((e) => e.type)).toContain("dash:bots-pause-changed");
    // Paused (as useTeamBots has it).
    const again = setup({
      t: team({ pausedIds: new Set(["b1", "b2", "b3", "b4", "b5"]) }),
    });
    expect(screen.getAllByText("Paused").length).toBeGreaterThan(0);
    await act(async () => {
      fireEvent.click(screen.getAllByLabelText("Resume")[0]);
    });
    expect(again.bots.resumeBot).toHaveBeenCalledWith("b1");
  });

  it("running: the badge says so and opens its jobs; Stop asks, then stops its jobs and bots", async () => {
    const { bots, handlers } = setup({
      t: team({ running: ["b3"] }),
      props: { jobsRunning: 1 },
      api: {
        listJobs: jest
          .fn()
          .mockResolvedValue([{ id: "job_9", status: "running" }]),
      },
    });
    fireEvent.click(screen.getByTestId("team-running"));
    expect(handlers.onOpenJobs).toHaveBeenCalled();
    expect(screen.getByTestId("team-running")).toHaveTextContent(
      "1 job running",
    );
    fireEvent.click(screen.getByText("Stop"));
    expect(screen.getByTestId("confirmation-modal")).toHaveTextContent(
      "Stop the team's work?",
    );
    await act(async () => {
      fireEvent.click(screen.getAllByText("Stop").pop());
    });
    expect(bots.listJobs).toHaveBeenCalledWith(7, { open: true });
    expect(bots.stopJob).toHaveBeenCalledWith("job_9");
    expect(bots.stop).toHaveBeenCalledWith("b3");
    expect(screen.getByTestId("team-strip-status")).toHaveTextContent(
      "Stopped 1 job.",
    );
  });

  it("Stop is off while nothing runs", () => {
    setup();
    expect(screen.getByText("Stop").closest("button")).toBeDisabled();
  });

  it("Test starts the team's self-test and opens its job", async () => {
    const off = listen("dash:open-page");
    const { bots } = setup();
    await act(async () => {
      fireEvent.click(screen.getByText("Test"));
    });
    off();
    expect(bots.testTeam).toHaveBeenCalledWith(7);
    expect(screen.getByTestId("team-strip-status")).toHaveTextContent(
      "The self-test started on T-1.",
    );
    expect(events).toEqual([
      { type: "dash:open-page", detail: { page: "jobs", jobId: "job_1" } },
    ]);
  });

  it("a self-test that can't start says why, with the way to its setup", async () => {
    const off = listen("dash:open-page");
    setup({
      api: {
        testTeam: jest
          .fn()
          .mockResolvedValue({ error: "Set the team's test item first." }),
      },
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Test"));
    });
    expect(screen.getByTestId("team-strip-status")).toHaveTextContent(
      "Set the team's test item first.",
    );
    fireEvent.click(screen.getByText("Open setup ›"));
    off();
    // In place, over the dashboard: not Manage › Bots.
    expect(events).toEqual([]);
    expect(screen.getByTestId("team-setup-sheet")).toBeInTheDocument();
  });

  it("Setup opens the team's setup sheet in place", () => {
    mockSteps = { done: 2, total: 5 };
    const off = listen("dash:open-page");
    setup();
    fireEvent.click(screen.getByText("Setup 2/5"));
    off();
    expect(events).toEqual([]);
    expect(screen.getByTestId("team-setup-sheet")).toHaveTextContent(
      "Code Factory",
    );
  });

  it("+ Add bot opens the Add bot window joined to this team", () => {
    const off = listen("dash:new-bot");
    setup();
    fireEvent.click(screen.getByText("+ Add bot"));
    off();
    expect(events).toEqual([
      { type: "dash:new-bot", detail: { workspaceId: 7 } },
    ]);
  });

  it("N jobs running opens its jobs", () => {
    const { handlers } = setup({ props: { jobsRunning: 1 } });
    expect(screen.getByTestId("team-running")).toHaveTextContent(
      "1 job running",
    );
    fireEvent.click(screen.getByTestId("team-running"));
    expect(handlers.onOpenJobs).toHaveBeenCalled();
  });

  it("what needs attention shows, and opens what it's about", () => {
    const target = { botId: "b3", tab: "activity" };
    const { handlers } = setup({
      t: team({
        badge: { count: 1, label: "1 bot's last run failed: Coder", target },
      }),
    });
    fireEvent.click(screen.getByTestId("team-attention"));
    expect(handlers.onOpenAttention).toHaveBeenCalledWith(target);
    // What needs you is in the Planner rail's Inbox, not on the strip.
    expect(screen.queryByTestId("team-needs-you")).toBeNull();
  });

  it("a bot running outside a job: the badge opens the team, not Jobs", () => {
    const { handlers } = setup({ t: team({ running: ["b3"] }) });
    expect(screen.getByTestId("team-running")).toHaveTextContent(
      "1 bot running",
    );
    fireEvent.click(screen.getByTestId("team-running"));
    expect(handlers.onOpenTeam).toHaveBeenCalled();
    expect(handlers.onOpenJobs).not.toHaveBeenCalled();
  });

  it("a team that is only its lead: its face, attention and + Add bot", () => {
    const target = { botId: "l1", tab: "activity" };
    const { handlers } = setup({
      t: team({
        members: [],
        bots: [lead],
        badge: { count: 1, label: "1 approval waits: Lead", target },
      }),
    });
    expect(screen.getByText("Code Factory team · 1 bot")).toBeInTheDocument();
    expect(screen.getByTestId("team-faces")).toHaveTextContent("Le");
    expect(screen.getByText("+ Add bot")).toBeInTheDocument();
    expect(screen.queryByText("Run now")).toBeNull();
    expect(screen.queryByText("Test")).toBeNull();
    fireEvent.click(screen.getByTestId("team-attention"));
    expect(handlers.onOpenAttention).toHaveBeenCalledWith(target);
  });
});

// DASH-321: "By hand, or by asking the lead" off — Run now and Test show
// disabled, saying the workflow only runs on its schedule.
describe("TeamStrip — a workflow that only runs on its schedule", () => {
  it("Run now and Test are disabled, with the reason", () => {
    const { bots } = setup({
      props: { workspace: { ...WS, workflow: { byHand: false } } },
    });
    const runBtn = screen.getByRole("button", { name: /Run now/ });
    const testBtn = screen.getByRole("button", { name: /Test/ });
    expect(runBtn).toBeDisabled();
    expect(testBtn).toBeDisabled();
    expect(screen.getByTestId("team-strip-status")).toHaveTextContent(
      "This workflow only runs on its schedule",
    );
    fireEvent.click(runBtn);
    expect(bots.run).not.toHaveBeenCalled();
  });

  it("on (the default): they work as before", () => {
    setup();
    expect(screen.getByRole("button", { name: /Run now/ })).toBeEnabled();
    expect(
      screen.queryByText("This workflow only runs on its schedule"),
    ).toBeNull();
  });
});
