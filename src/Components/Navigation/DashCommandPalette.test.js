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

let mockJobs = [];
let mockPause = { paused: false, can: true, toggle: jest.fn() };

import { DashCommandPalette, commandList, matches } from "./DashCommandPalette";

const WS = [
  { id: 1, name: "Code Factory" },
  { id: 2, name: "Probe" },
];

function open(props = {}) {
  const setIsOpen = jest.fn();
  render(
    <DashCommandPalette
      isOpen
      setIsOpen={setIsOpen}
      workspaces={WS}
      currentWorkspaceId={1}
      hasTeam
      onOpenWorkspace={jest.fn()}
      onOpenPage={jest.fn()}
      onOpenDashboardSettings={jest.fn()}
      {...props}
    />,
  );
  return { setIsOpen };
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
  const on = (e) => events.push({ type: t, detail: e.detail });
  window.addEventListener(t, on);
  return () => window.removeEventListener(t, on);
};

beforeEach(() => {
  events = [];
  mockJobs = [];
  mockPause = { paused: false, can: true, toggle: jest.fn() };
});

describe("matches", () => {
  it("every word typed starts a word of the command", () => {
    expect(matches("run", "Run Code Factory team now")).toBe(true);
    expect(matches("run cod", "Run Code Factory team now")).toBe(true);
    expect(matches("un", "Run Code Factory team now")).toBe(false);
    expect(matches("", "anything")).toBe(true);
  });
});

describe("DashCommandPalette — the board's rows", () => {
  it("lists Do it, then Open, in the board's order", () => {
    mockJobs = [
      { id: "j12", number: 12, item: { id: "DASH-251", title: "formatCount" } },
    ];
    open();
    const r = rows();
    expect(r.slice(0, 5)).toEqual([
      "Run Code Factory team now",
      "Test the Code Factory team",
      "Pause all bots",
      "Dashboard settings › Listeners",
      "Add a bot to Code Factory",
    ]);
    expect(r).toContain("Job #12 · DASH-251 · formatCount");
    expect(r).toContain("Probe");
    expect(r).toContain("Settings › Providers");
    // The dashboard shown isn't in Open.
    expect(r).not.toContain("Code Factory");
    expect(screen.getByText("Do it")).toBeInTheDocument();
    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(screen.getByText("↑↓ move")).toBeInTheDocument();
  });

  it("no team: no team commands", () => {
    open({ hasTeam: false });
    expect(screen.queryByText("Run Code Factory team now")).toBeNull();
  });

  it("filters by the words typed", () => {
    // John: "run" is only for running the team, not a job or the self-test.
    mockJobs = [
      { id: "j12", number: 12, item: { id: "DASH-251", title: "formatCount" } },
    ];
    open();
    expect(rows()).toContain("Job #12 · DASH-251 · formatCount");
    type("run");
    expect(rows()).toEqual(["Run Code Factory team now"]);
    type("zzz");
    expect(screen.getByText("Nothing matches.")).toBeInTheDocument();
  });

  it("↓ then ↵ runs the next one: the team's self-test, via its strip", () => {
    const off = listen("dash:team-command");
    const { setIsOpen } = open();
    const field = screen.getByLabelText("Command");
    fireEvent.keyDown(field, { key: "ArrowDown" });
    fireEvent.keyDown(field, { key: "Enter" });
    off();
    expect(events).toEqual([
      {
        type: "dash:team-command",
        detail: { workspaceId: 1, action: "test" },
      },
    ]);
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });

  it("Pause all bots pauses them and says so", async () => {
    const off = listen("dash:notify");
    open();
    await act(async () => {
      fireEvent.click(screen.getByText("Pause all bots"));
    });
    off();
    expect(mockPause.toggle).toHaveBeenCalled();
    expect(events[0].detail.message).toBe("All bots paused.");
  });

  it("Listeners opens the dashboard's settings there; Add a bot its window", () => {
    const onOpenDashboardSettings = jest.fn();
    open({ onOpenDashboardSettings });
    fireEvent.click(screen.getByText("Dashboard settings › Listeners"));
    expect(onOpenDashboardSettings).toHaveBeenCalledWith("listeners");
    const off = listen("dash:new-bot");
    fireEvent.click(screen.getByText("Add a bot to Code Factory"));
    off();
    expect(events[0].detail).toEqual({ workspaceId: 1 });
  });

  it("Escape closes it", () => {
    const { setIsOpen } = open();
    fireEvent.keyDown(screen.getByLabelText("Command"), { key: "Escape" });
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });
});

describe("DashCommandPalette — kept commands", () => {
  it("Settings' pages open the chosen one", () => {
    const onOpenPage = jest.fn();
    open({ onOpenPage });
    fireEvent.click(screen.getByText("Settings › Providers"));
    expect(onOpenPage).toHaveBeenCalledWith("providers");
  });

  it("a provider opens on the Providers page (NAV-007 AC2)", () => {
    const onOpenProviderDetail = jest.fn();
    open({ providers: { Gong: { type: "gong" } }, onOpenProviderDetail });
    fireEvent.click(screen.getByText("Settings › Providers › Gong"));
    expect(onOpenProviderDetail).toHaveBeenCalledWith("Gong");
  });

  it("Create… shows ⌘N and opens Create (CRE-001 AC1)", () => {
    const onCreate = jest.fn();
    open({ onCreate, onCreateNewWorkspace: jest.fn() });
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
