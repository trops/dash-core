/**
 * TeamSetupSheet (DASH-311): "Set up this team" as the TeamSetup board — a
 * sheet with its five steps, each with its check; it checks the bots when
 * it opens; Start the job starts the self-test; Go live turns the team's
 * paused bots on once steps 1–4 are done; ✕ and Escape close it.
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
import { TeamSetupSheet } from "./TeamSetupSheet";
import { agoText, triggerChips } from "./TeamSetupParts";
import { _resetSetupStore } from "./teamSetupStore";

jest.mock("../PlannerRail/JobSheet", () => ({
  JobSheet: ({ sheet }) => <div data-testid="job-sheet">{sheet.jobId}</div>,
}));

const WS = { id: 7, name: "Code Factory" };
const triage = {
  id: "b1",
  name: "Triage",
  workspaceId: 7,
  mcpServers: ["Jira"],
  schedules: [{ cron: "0 9 * * 1-5" }],
};
const coder = {
  id: "b2",
  name: "Coder",
  workspaceId: 7,
  mcpServers: ["GitHub"],
  subscriptions: [{ eventType: "bot:local/triage[b1].completed" }],
};
const TEAM = {
  declared: [
    { name: "workRoot", label: "Work folder", type: "folder" },
    { name: "approvePlans", label: "Approve plans first", type: "boolean" },
    { name: "mergeWhenGreen", label: "Merge", type: "boolean" },
  ],
  values: { workRoot: "~/f", approvePlans: true, mergeWhenGreen: false },
  testItem: { id: "DASH-234", title: "formatBytes(1024)" },
  lastTest: { at: "2026-12-09T09:00:00Z" },
};

function withApi(over = {}) {
  window.mainApi = {
    bots: {
      getTeamSettings: jest.fn(async () => TEAM),
      getTeamValues: jest.fn(async () => ({
        declared: TEAM.declared,
        values: TEAM.values,
      })),
      checkSetup: jest.fn(async () => ({
        ok: true,
        problems: [],
        off: [],
        at: new Date().toISOString(),
      })),
      listJobs: jest.fn(async () => []),
      reposWithoutChecks: jest.fn(async () => ({ repos: [], withChecks: [] })),
      teamChecks: jest.fn(async () => ({ checks: [] })),
      setTeamValues: jest.fn(async () => ({})),
      setOneJobAtATime: jest.fn(async () => ({})),
      testTeam: jest.fn(async () => ({ jobId: "job_9" })),
      setTestItem: jest.fn(async () => ({})),
      resumeBot: jest.fn(async () => ({})),
      ...over,
    },
  };
  return window.mainApi.bots;
}

async function open(props = {}) {
  const onClose = jest.fn();
  await act(async () => {
    render(
      <TeamSetupSheet
        open
        workspace={WS}
        bots={[triage, coder]}
        botCount={3}
        onClose={onClose}
        onOpenWorkflow={jest.fn()}
        {...props}
      />,
    );
  });
  return { onClose };
}

afterEach(() => {
  delete window.mainApi;
  _resetSetupStore();
});

describe("TeamSetupSheet — words", () => {
  it("says how long ago the bots were checked", () => {
    const now = Date.parse("2026-12-09T10:00:00Z");
    expect(agoText("2026-12-09T09:59:40Z", now)).toBe("just now");
    expect(agoText("2026-12-09T09:58:00Z", now)).toBe("2 min ago");
  });

  it("names what starts a job as the board's chips", () => {
    expect(triggerChips(triage, new Set(["b1", "b2"]))).toEqual([
      "Weekdays 09:00",
    ]);
  });
});

describe("TeamSetupSheet", () => {
  it("is the board's five steps, and checks the bots when it opens", async () => {
    const api = withApi();
    await open();
    expect(screen.getByText("Set up this team")).toBeInTheDocument();
    for (const t of [
      "Connect the tools",
      "Check the bots",
      "How the team runs",
      "Run a first job",
      "Go live",
    ])
      expect(screen.getByText(t)).toBeInTheDocument();
    expect(api.checkSetup).toHaveBeenCalledWith(7);
    expect(screen.getByText("Jira · GitHub")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText(/3 bots · checked just now/)).toBeInTheDocument(),
    );
    expect(screen.getByText("Check again")).toBeInTheDocument();
  });

  it("how the team runs: one job at a time, the stops, what starts a job", async () => {
    const api = withApi();
    await open();
    expect(
      screen.getByRole("switch", { name: "One job at a time" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Stop and ask me before")).toBeInTheDocument();
    const start = screen.getByRole("switch", { name: "Starting the work" });
    const merge = screen.getByRole("switch", { name: "Merging" });
    expect(start).toHaveAttribute("aria-checked", "true");
    // mergeWhenGreen off: it stops before merging.
    expect(merge).toHaveAttribute("aria-checked", "true");
    await act(async () => {
      fireEvent.click(merge);
    });
    expect(api.setTeamValues).toHaveBeenCalledWith(7, {
      values: { mergeWhenGreen: true },
    });
    expect(screen.getByText("Weekdays 09:00")).toBeInTheDocument();
    expect(screen.getByText("+ Add trigger")).toBeInTheDocument();
  });

  it("Start the job starts the self-test and shows its job", async () => {
    const api = withApi();
    await open();
    await act(async () => {
      fireEvent.click(screen.getByText("Start the job"));
    });
    expect(api.testTeam).toHaveBeenCalledWith(7);
    expect(screen.getByText("FIRST JOB")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Open job sheet"));
    expect(screen.getByTestId("job-sheet")).toHaveTextContent("job_9");
  });

  it("Go live turns the paused bots on once steps 1–4 are done", async () => {
    const api = withApi();
    await open({ pausedIds: new Set(["b1"]) });
    const live = await screen.findByText("Go live", { selector: "button" });
    await waitFor(() => expect(live).not.toBeDisabled());
    await act(async () => {
      fireEvent.click(live);
    });
    expect(api.resumeBot).toHaveBeenCalledWith("b1");
    expect(api.resumeBot).toHaveBeenCalledTimes(1);
  });

  it("Go live waits while a step is left", async () => {
    withApi({
      getTeamSettings: jest.fn(async () => ({ ...TEAM, lastTest: null })),
    });
    await open({ pausedIds: new Set(["b1"]) });
    expect(screen.getByText("Go live", { selector: "button" })).toBeDisabled();
  });

  it("✕ and Escape close it", async () => {
    withApi();
    const { onClose } = await open();
    fireEvent.click(screen.getByLabelText("Close setup"));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
