/**
 * DASH-329/336 — the team's run controls moved from the dashboard's team
 * strip to the Workflow screen's header: Run now, Pause / Resume (the lead
 * too), Stop, and the command bar's team commands. Drawn here through
 * WorkflowHeader, as the Workflow screen draws them.
 *
 * DASH-337 (the owner's call, 2026-12-15): Setup, always there, says how
 * the setup stands ("Setup · Ready" / "Setup · N to fix") and opens the
 * Setup panel (onSetup); there's no Test and no test job on the Workflow.
 * Resume (was Go live) waits, "Fix setup first", while the setup fails.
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

jest.mock("../useTeamSetup", () => ({
  useTeamSetup: () => ({ ready: true, untested: null }),
}));

import { useTeamRunControls } from "./useTeamRunControls";
import { WorkflowHeader } from "./WorkflowHeader";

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
const lead = { id: "l1", name: "Lead", role: "lead", workspaceId: 7 };

function team(extra = {}) {
  const members = [planner, triage, coder];
  return {
    lead,
    members,
    bots: [lead, ...members],
    running: [],
    pausedIds: new Set(),
    ...extra,
  };
}

// `panel`: the Workflow's Setup panel takes the command bar's Test too.
function Host({
  workspace,
  t,
  jobsRunning,
  empty,
  onSetup,
  panel,
  fails,
  setupState,
}) {
  const controls = useTeamRunControls({
    workspace,
    team: t,
    jobsRunning,
    onSetup: panel ? onSetup : null,
  });
  return (
    <WorkflowHeader
      dashboardName={workspace.name}
      wfName="Fix DASH bugs"
      empty={empty}
      controls={controls}
      jobCounts={{ running: 1, needYou: 2 }}
      onSetup={onSetup}
      setup={setupState}
      setupFails={fails}
      onOpenJobs={jest.fn()}
    />
  );
}

function setup({
  t = team(),
  api = {},
  workspace = WS,
  jobsRunning = 0,
  empty = false,
  panel = true,
  fails = false,
  setupState = { checked: true, checking: false, count: 0 },
} = {}) {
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
  const onSetup = jest.fn();
  const view = render(
    <Host
      workspace={workspace}
      t={t}
      jobsRunning={jobsRunning}
      empty={empty}
      onSetup={onSetup}
      panel={panel}
      fails={fails}
      setupState={setupState}
    />,
  );
  return { bots, onSetup, view };
}

let events;
const listen = (type) => {
  const on = (e) => events.push({ type, detail: e.detail });
  window.addEventListener(type, on);
  return () => window.removeEventListener(type, on);
};

beforeEach(() => {
  events = [];
});
afterEach(() => {
  delete window.mainApi;
});

describe("the Workflow header's run controls", () => {
  it("has the name, its state, the controls, Setup and Jobs with its counts; no Test", () => {
    setup();
    expect(screen.getByText("Fix DASH bugs")).toBeInTheDocument();
    expect(screen.getByTestId("workflow-status")).toHaveTextContent("On");
    for (const name of ["Run now", "Stop"])
      expect(screen.getByText(name)).toBeInTheDocument();
    expect(screen.queryByText("Test")).toBeNull();
    expect(screen.getByTestId("workflow-setup")).toHaveTextContent(
      "Setup · Ready",
    );
    expect(screen.getByTestId("workflow-setup-state")).toHaveAttribute(
      "data-state",
      "success",
    );
    expect(screen.queryByText(/^Setup \d\/\d$/)).toBeNull();
    expect(screen.queryByTestId("team-setup-dot")).toBeNull();
    expect(screen.getByLabelText("Pause the workflow")).toBeInTheDocument();
    expect(screen.getByTestId("workflow-jobs")).toHaveTextContent(
      "Jobs1 running2 need you",
    );
    // One workflow per dashboard: no switcher.
    expect(screen.queryByLabelText("Workflows")).toBeNull();
  });

  it("with no steps: No steps yet, and the controls wait for a step", () => {
    setup({ empty: true });
    expect(screen.getByTestId("workflow-status")).toHaveTextContent(
      "No steps yet",
    );
    const run = screen.getByText("Run now").closest("button");
    expect(run).toBeDisabled();
    expect(screen.getByText("Setup").closest("button")).toBeDisabled();
    expect(screen.getByText("Stop").closest("button")).toBeDisabled();
    expect(screen.getByLabelText("Pause the workflow")).toBeDisabled();
  });

  it("Setup says how many to fix and opens the Setup panel; it starts no self-test", async () => {
    const { bots, onSetup } = setup({
      setupState: { checked: true, checking: false, count: 2 },
    });
    expect(screen.getByTestId("workflow-setup")).toHaveTextContent(
      "Setup · 2 to fix",
    );
    expect(screen.getByTestId("workflow-setup-state")).toHaveAttribute(
      "data-state",
      "warning",
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId("workflow-setup"));
    });
    expect(onSetup).toHaveBeenCalled();
    expect(bots.testTeam).not.toHaveBeenCalled();
  });

  it("the command bar's team commands: controls on screen take them", async () => {
    const rects = jest
      .spyOn(Element.prototype, "getClientRects")
      .mockReturnValue([{}]);
    const { bots, onSetup } = setup();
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
    await waitFor(() => expect(bots.run.mock.calls[0][0]).toBe("b1"));
    expect(await send({ workspaceId: "7", action: "test" })).toBe(true);
    // On the Workflow, the bar's Test opens its Setup panel (DASH-337).
    expect(onSetup).toHaveBeenCalled();
    expect(bots.testTeam).not.toHaveBeenCalled();
    rects.mockRestore();
  });

  it("without a Setup panel, the bar's Test runs the self-test", async () => {
    const rects = jest
      .spyOn(Element.prototype, "getClientRects")
      .mockReturnValue([{}]);
    const { bots } = setup({ panel: false });
    const d = { workspaceId: 7, action: "test", handled: false };
    await act(async () => {
      window.dispatchEvent(new CustomEvent("dash:team-command", { detail: d }));
    });
    expect(d.handled).toBe(true);
    expect(bots.testTeam).toHaveBeenCalledWith(7);
    rects.mockRestore();
  });

  it("controls that aren't on screen leave the command to the bar", async () => {
    const { bots } = setup();
    const d = { workspaceId: 7, action: "run", handled: false };
    await act(async () => {
      window.dispatchEvent(new CustomEvent("dash:team-command", { detail: d }));
    });
    expect(d.handled).toBe(false);
    expect(bots.run).not.toHaveBeenCalled();
  });

  it("Run now on a team that can't take work says why; Finish setup opens Setup", async () => {
    const needs = {
      ...triage,
      settings: [{ name: "workFolder", label: "Work folder", required: true }],
      settingValues: {},
    };
    const members = [planner, needs, coder];
    const { bots, onSetup } = setup({
      t: team({ members, bots: [lead, ...members] }),
      api: {
        getTeamValues: jest.fn(async () => ({ declared: [], values: {} })),
      },
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Run now"));
    });
    expect(bots.run).not.toHaveBeenCalled();
    expect(screen.getByTestId("workflow-run-status")).toHaveTextContent(
      "This team can't take work yet",
    );
    fireEvent.click(screen.getByText("Finish setup ›"));
    expect(onSetup).toHaveBeenCalled();
  });

  it("Run now runs the chain's first bot and says how it went", async () => {
    const { bots } = setup();
    fireEvent.click(screen.getByText("Run now"));
    await waitFor(() => expect(bots.run.mock.calls[0][0]).toBe("b1"));
    expect(await screen.findByTestId("workflow-run-status")).toHaveTextContent(
      "It worked.",
    );
  });

  it("Pause pauses every bot, the lead too; a paused team says so and Resume turns them on", async () => {
    const offPause = listen("dash:bots-pause-changed");
    const { bots } = setup();
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Pause the workflow"));
    });
    offPause();
    expect(bots.pauseBot).toHaveBeenCalledTimes(4);
    expect(bots.pauseBot).toHaveBeenCalledWith("l1");
    expect(bots.pauseBot).toHaveBeenCalledWith("b1");
    expect(events.map((e) => e.type)).toContain("dash:bots-pause-changed");
    const again = setup({
      t: team({ pausedIds: new Set(["l1", "b1", "b2", "b3"]) }),
    });
    expect(screen.getAllByText("Paused").length).toBeGreaterThan(0);
    // Resume replaces Go live (mark 62): a button, not the pause icon.
    const second = within(again.view.container);
    expect(second.queryByLabelText("Pause the workflow")).toBeNull();
    await act(async () => {
      fireEvent.click(second.getByText("Resume").closest("button"));
    });
    expect(again.bots.resumeBot).toHaveBeenCalledWith("l1");
    expect(again.bots.resumeBot).toHaveBeenCalledWith("b1");
  });

  it("a helper's step is paused with its helper", async () => {
    const step = {
      id: "s1",
      name: "Tickets",
      workspaceId: 7,
      doesJob: { bot: "tk", job: "move" },
    };
    const members = [step, coder];
    const { bots } = setup({
      t: team({ members, pausedIds: new Set(["l1", "tk", "b3"]) }),
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Resume").closest("button"));
    });
    expect(bots.resumeBot).toHaveBeenCalledWith("s1");
  });

  it("bots off with the lead on isn't a paused team", () => {
    setup({ t: team({ pausedIds: new Set(["b1", "b2", "b3"]) }) });
    expect(screen.queryByText("Paused")).toBeNull();
    expect(screen.getByLabelText("Pause the workflow")).toBeInTheDocument();
  });

  it("Resume is disabled, Fix setup first, while the setup fails", async () => {
    const { bots } = setup({
      t: team({ pausedIds: new Set(["l1", "b1", "b2", "b3"]) }),
      fails: true,
    });
    const resume = screen.getByText("Resume").closest("button");
    expect(resume).toBeDisabled();
    expect(screen.getByText("Fix setup first")).toBeInTheDocument();
    expect(screen.queryByText("Test must pass first")).toBeNull();
    fireEvent.click(resume);
    expect(bots.resumeBot).not.toHaveBeenCalled();
  });

  it("Stop asks, then stops its jobs and bots; it's off while nothing runs", async () => {
    const { bots, view } = setup({
      t: team({ running: ["b3"] }),
      jobsRunning: 1,
      api: {
        listJobs: jest
          .fn()
          .mockResolvedValue([{ id: "job_9", status: "running" }]),
      },
    });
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
    expect(screen.getByTestId("workflow-run-status")).toHaveTextContent(
      "Stopped 1 job.",
    );
    view.unmount();
    setup();
    expect(screen.getByText("Stop").closest("button")).toBeDisabled();
  });

  it("the bar's self-test (no panel) opens its job, or says why with the way to Setup", async () => {
    const rects = jest
      .spyOn(Element.prototype, "getClientRects")
      .mockReturnValue([{}]);
    const off = listen("dash:open-page");
    const { onSetup } = setup({
      panel: false,
      api: {
        testTeam: jest
          .fn()
          .mockResolvedValueOnce({ jobId: "job_1", item: { id: "T-1" } })
          .mockResolvedValueOnce({ error: "Set the team's test item first." }),
      },
    });
    const send = async () =>
      act(async () => {
        window.dispatchEvent(
          new CustomEvent("dash:team-command", {
            detail: { workspaceId: 7, action: "test" },
          }),
        );
      });
    await send();
    expect(screen.getByTestId("workflow-run-status")).toHaveTextContent(
      "The self-test started on T-1.",
    );
    expect(events).toEqual([
      { type: "dash:open-page", detail: { page: "jobs", jobId: "job_1" } },
    ]);
    off();
    await send();
    expect(screen.getByTestId("workflow-run-status")).toHaveTextContent(
      "Set the team's test item first.",
    );
    fireEvent.click(screen.getByText("Open setup ›"));
    expect(onSetup).toHaveBeenCalled();
    rects.mockRestore();
  });

  // DASH-321: "By hand, or by asking the lead" off.
  it("only its schedule starts it: Run now is disabled, with the reason; Setup still opens its panel", () => {
    const { bots } = setup({
      workspace: { ...WS, workflow: { byHand: false } },
    });
    const runBtn = screen.getByText("Run now").closest("button");
    expect(runBtn).toBeDisabled();
    expect(
      screen.getByTestId("workflow-setup").closest("button"),
    ).not.toBeDisabled();
    expect(screen.getByTestId("workflow-run-status")).toHaveTextContent(
      "This workflow only runs on its schedule",
    );
    fireEvent.click(runBtn);
    expect(bots.run).not.toHaveBeenCalled();
  });
});
