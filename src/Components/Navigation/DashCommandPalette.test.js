/**
 * DashCommandPalette — the command bar, ⌘K (the CommandBar board,
 * DASH-311): "Do it" and "Open", filtered by the words typed, ↑↓ and ↵,
 * Escape. Settings' pages (app-navigation NAV-004 AC3), providers
 * (NAV-007 AC2) and Create… (CRE-001 AC1) are still in it.
 */
import React from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen } from "@testing-library/react";

jest.mock("../../hooks/useJobs", () => ({
  useJobs: () => ({ jobs: mockJobs }),
}));
jest.mock("../PlannerRail/usePlannerOpen", () => ({
  usePauseAll: () => mockPause,
}));
jest.mock("../Bots/teamRun", () => ({
  runTeam: (...a) => mockRunTeam(...a),
  testTeam: (...a) => mockTestTeam(...a),
}));

let mockJobs = [];
let mockPause = { paused: false, can: true, toggle: jest.fn() };
let mockRunTeam;
let mockTestTeam;

import {
  DashCommandPalette,
  commandList,
  matches,
  runTeamCommand,
  teamsOf,
} from "./DashCommandPalette";

const WS = [
  { id: 1, name: "Code Factory" },
  { id: 2, name: "Probe" },
  { id: 3, name: "Algolia merchandising" },
];
// Code Factory and Algolia have teams; Probe only its lead.
const BOTS = [
  { id: "l1", role: "lead", workspaceId: 1 },
  { id: "t", name: "Triage", workspaceId: 1 },
  { id: "l2", role: "lead", workspaceId: 2 },
  { id: "m", name: "Merchandiser", workspaceId: 3 },
];

async function open(props = {}) {
  const setIsOpen = jest.fn();
  const onOpenWorkspace = jest.fn();
  render(
    <DashCommandPalette
      isOpen
      setIsOpen={setIsOpen}
      workspaces={WS}
      currentWorkspaceId={1}
      onOpenWorkspace={onOpenWorkspace}
      onOpenPage={jest.fn()}
      onOpenDashboardSettings={jest.fn()}
      {...props}
    />,
  );
  await screen.findAllByText(/^Run .* team now$/);
  return { setIsOpen, onOpenWorkspace };
}
const rows = () =>
  screen
    .getAllByRole("button")
    .map((b) => b.textContent.replace("↵", "").trim());
const type = (text) =>
  fireEvent.change(screen.getByLabelText("Command"), {
    target: { value: text },
  });

let events;
const listen = (t) => {
  const on = (e) => events.push({ type: t, detail: { ...e.detail } });
  window.addEventListener(t, on);
  return () => window.removeEventListener(t, on);
};

beforeEach(() => {
  events = [];
  mockJobs = [];
  mockPause = { paused: false, can: true, toggle: jest.fn() };
  mockRunTeam = jest.fn(async () => ({ ok: true, text: "It worked." }));
  mockTestTeam = jest.fn(async () => ({
    ok: true,
    text: "The self-test started on T-1.",
    jobId: "job_5",
  }));
  window.mainApi = { bots: { list: jest.fn(async () => BOTS) } };
});
afterEach(() => {
  delete window.mainApi;
});

describe("matches", () => {
  it("every word typed starts a word of the command", () => {
    expect(matches("run", "Run Code Factory team now")).toBe(true);
    expect(matches("run cod", "Run Code Factory team now")).toBe(true);
    expect(matches("un", "Run Code Factory team now")).toBe(false);
    expect(matches("", "anything")).toBe(true);
  });

  it("a team is a dashboard with a bot besides its lead", () => {
    expect(teamsOf(BOTS)).toEqual(["1", "3"]);
  });
});

describe("DashCommandPalette — the board's rows", () => {
  it("every team's Run and Test, the shown dashboard's first, then the rest", async () => {
    mockJobs = [
      { id: "j12", number: 12, item: { id: "DASH-251", title: "formatCount" } },
    ];
    await open();
    const r = rows();
    expect(r.slice(0, 7)).toEqual([
      "Run Code Factory team now",
      "Run Algolia merchandising team now",
      "Test the Code Factory team",
      "Test the Algolia merchandising team",
      "Pause all bots",
      "Dashboard settings › Listeners",
      "Add a bot to Code Factory",
    ]);
    expect(r).not.toContain("Run Probe team now");
    expect(r).toContain("Job #12 · DASH-251 · formatCount");
    expect(r).toContain("Probe");
    expect(r).toContain("Settings › Providers");
    // The dashboard shown isn't in Open.
    expect(r).not.toContain("Code Factory");
    expect(screen.getByText("Do it")).toBeInTheDocument();
    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(screen.getByText("↑↓ move")).toBeInTheDocument();
  });

  it("the shown dashboard's team comes first", async () => {
    await open({ currentWorkspaceId: 3 });
    expect(rows().slice(0, 2)).toEqual([
      "Run Algolia merchandising team now",
      "Run Code Factory team now",
    ]);
  });

  it("with no dashboard shown (over Settings): every team, no dashboard commands", async () => {
    await open({ currentWorkspaceId: null });
    const r = rows();
    expect(r.slice(0, 4)).toEqual([
      "Run Code Factory team now",
      "Run Algolia merchandising team now",
      "Test the Code Factory team",
      "Test the Algolia merchandising team",
    ]);
    expect(r).not.toContain("Dashboard settings › Listeners");
    expect(r).toContain("Code Factory");
  });

  it("filters by the words typed: run, run algolia", async () => {
    // John: "run" is only for running a team, not a job or the self-test.
    mockJobs = [
      { id: "j12", number: 12, item: { id: "DASH-251", title: "formatCount" } },
    ];
    await open();
    type("run");
    expect(rows()).toEqual([
      "Run Code Factory team now",
      "Run Algolia merchandising team now",
    ]);
    type("run algolia");
    expect(rows()).toEqual(["Run Algolia merchandising team now"]);
    type("test alg");
    expect(rows()).toEqual(["Test the Algolia merchandising team"]);
    type("zzz");
    expect(screen.getByText("Nothing matches.")).toBeInTheDocument();
  });

  it("a team whose strip is on screen: the strip takes it, no toast", async () => {
    const take = (e) => {
      e.detail.handled = true;
    };
    window.addEventListener("dash:team-command", take);
    const off = listen("dash:notify");
    const { setIsOpen } = await open();
    const field = screen.getByLabelText("Command");
    await act(async () => {
      fireEvent.keyDown(field, { key: "Enter" });
    });
    off();
    window.removeEventListener("dash:team-command", take);
    expect(mockRunTeam).not.toHaveBeenCalled();
    expect(events).toEqual([]);
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });

  it("another dashboard's team runs without its strip, and a toast says how", async () => {
    const off = listen("dash:notify");
    await open();
    type("run algolia");
    await act(async () => {
      fireEvent.keyDown(screen.getByLabelText("Command"), { key: "Enter" });
    });
    off();
    expect(mockRunTeam).toHaveBeenCalledWith(3, expect.any(Object));
    expect(events.map((e) => e.detail)).toEqual([
      {
        type: "success",
        title: "Algolia merchandising",
        message: "It worked.",
      },
    ]);
  });

  it("Pause all bots pauses them and says so", async () => {
    const off = listen("dash:notify");
    await open();
    await act(async () => {
      fireEvent.click(screen.getByText("Pause all bots"));
    });
    off();
    expect(mockPause.toggle).toHaveBeenCalled();
    expect(events[0].detail.message).toBe("All bots paused.");
  });

  it("Listeners opens the dashboard's settings there; Add a bot its window", async () => {
    const onOpenDashboardSettings = jest.fn();
    await open({ onOpenDashboardSettings });
    fireEvent.click(screen.getByText("Dashboard settings › Listeners"));
    expect(onOpenDashboardSettings).toHaveBeenCalledWith("listeners");
    const off = listen("dash:new-bot");
    fireEvent.click(screen.getByText("Add a bot to Code Factory"));
    off();
    expect(events[0].detail).toEqual({ workspaceId: 1 });
  });

  it("Escape closes it", async () => {
    const { setIsOpen } = await open();
    fireEvent.keyDown(screen.getByLabelText("Command"), { key: "Escape" });
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });
});

describe("runTeamCommand — a team with no strip on screen", () => {
  const algolia = WS[2];

  it("can't start: the toast says why and opens that dashboard", async () => {
    mockRunTeam = jest.fn(async () => ({
      ok: false,
      text: "This team can't take work yet: Merchandiser needs “Index” filled in.",
      fix: { botId: "m", name: "Merchandiser" },
    }));
    const onOpenWorkspace = jest.fn();
    const off = listen("dash:notify");
    await runTeamCommand(algolia, "run", { onOpenWorkspace });
    off();
    const toast = events[0].detail;
    expect(toast).toMatchObject({
      type: "warning",
      title: "Algolia merchandising",
      message:
        "This team can't take work yet: Merchandiser needs “Index” filled in.",
    });
    expect(toast.action.label).toBe("Open Algolia merchandising");
    toast.action.run();
    expect(onOpenWorkspace).toHaveBeenCalledWith(algolia);
  });

  it("Running…: a toast as it starts, then how it went", async () => {
    mockRunTeam = jest.fn(async (id, { onStart }) => {
      onStart("Running…");
      return { ok: false, text: "The run failed: no details.", fix: null };
    });
    const off = listen("dash:notify");
    await runTeamCommand(algolia, "run", { onOpenWorkspace: jest.fn() });
    off();
    expect(events.map((e) => e.detail.message)).toEqual([
      "Running the Algolia merchandising team…",
      "The run failed: no details.",
    ]);
    // Not a setup problem: no Open.
    expect(events[1].detail.action).toBeUndefined();
  });

  it("the self-test starts and opens its job, as the strip's Test does", async () => {
    const off = listen("dash:open-page");
    const offN = listen("dash:notify");
    await runTeamCommand(algolia, "test");
    off();
    offN();
    expect(mockTestTeam).toHaveBeenCalledWith(3);
    expect(
      events.find((e) => e.type === "dash:open-page").detail,
    ).toMatchObject({ page: "jobs", jobId: "job_5" });
    expect(events.find((e) => e.type === "dash:notify").detail.message).toBe(
      "The self-test started on T-1.",
    );
  });

  it("no test item: the toast says why, with Open", async () => {
    mockTestTeam = jest.fn(async () => ({
      ok: false,
      text: "Set the team's test item first.",
      fix: true,
    }));
    const off = listen("dash:notify");
    await runTeamCommand(algolia, "test", { onOpenWorkspace: jest.fn() });
    off();
    expect(events[0].detail).toMatchObject({
      type: "warning",
      message: "Set the team's test item first.",
      action: { label: "Open Algolia merchandising" },
    });
  });
});

describe("DashCommandPalette — kept commands", () => {
  it("Settings' pages open the chosen one", async () => {
    const onOpenPage = jest.fn();
    await open({ onOpenPage });
    fireEvent.click(screen.getByText("Settings › Providers"));
    expect(onOpenPage).toHaveBeenCalledWith("providers");
  });

  it("a provider opens on the Providers page (NAV-007 AC2)", async () => {
    const onOpenProviderDetail = jest.fn();
    await open({ providers: { Gong: { type: "gong" } }, onOpenProviderDetail });
    fireEvent.click(screen.getByText("Settings › Providers › Gong"));
    expect(onOpenProviderDetail).toHaveBeenCalledWith("Gong");
  });

  it("Create… shows ⌘N and opens Create (CRE-001 AC1)", async () => {
    const onCreate = jest.fn();
    await open({ onCreate, onCreateNewWorkspace: jest.fn() });
    expect(screen.getByText("⌘N")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Create…"));
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Dashboard Wizard")).toBeNull();
  });

  it("a command without its callback isn't listed", () => {
    const list = commandList({ workspaces: WS, currentWorkspaceId: 1 });
    expect(list.map((c) => c.key)).toEqual([]);
  });
});

// DASH-321: a workflow that only runs on its schedule — its Run and Test
// commands are listed, disabled, saying so.
describe("commandList — schedule-only workflows", () => {
  it("Run and Test are disabled with the reason; others aren't", () => {
    const list = commandList({
      workspaces: [
        { id: 1, name: "Code Factory", workflow: { byHand: false } },
        { id: 2, name: "Probe" },
      ],
      currentWorkspaceId: 1,
      teams: [1, 2],
      on: { teamCommand: jest.fn() },
    });
    const by = (k) => list.find((c) => c.key === k);
    for (const k of ["team-run-1", "team-test-1"]) {
      expect(by(k).disabled).toBe(true);
      expect(by(k).hint).toBe("This workflow only runs on its schedule");
    }
    expect(by("team-run-2").disabled).toBeUndefined();
  });
});
