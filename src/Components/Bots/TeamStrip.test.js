/**
 * DASH-290, DASH-329 — the team bar on the dashboard (the screen map's
 * Dashboard story): faces, "<team> team · N bots", the next run and On /
 * Paused — labels, not buttons (C2) — then Workflow and Jobs with "N
 * running" and "N need you". The run controls moved to the Workflow
 * screen's header (useTeamRunControls.test.js).
 */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";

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

function setup({ t = team(), props = {} } = {}) {
  const handlers = {
    onOpenWorkflow: jest.fn(),
    onOpenJobs: jest.fn(),
  };
  const view = render(
    <TeamStrip workspace={WS} team={t} {...handlers} {...props} />,
  );
  return { handlers, view };
}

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
  it("shows on a dashboard with no bots at all", () => {
    setup({ t: team({ lead: null, members: [], bots: [] }) });
    expect(screen.getByTestId("team-strip")).toBeInTheDocument();
    expect(screen.getByText("Code Factory team · 0 bots")).toBeInTheDocument();
    expect(screen.getByText("Workflow")).toBeInTheDocument();
  });

  it("counts the team, its next run and On, and lists no bots", () => {
    setup();
    expect(screen.getByText("Code Factory team · 6 bots")).toBeInTheDocument();
    const strip = screen.getByTestId("team-strip");
    ["Planner", "Triage", "Coder"].forEach((n) =>
      expect(strip).not.toHaveTextContent(n),
    );
    expect(screen.getByTestId("team-next-run")).toHaveTextContent(
      "Next run every weekday at 9:00 AM",
    );
    expect(screen.getByTestId("team-state")).toHaveTextContent("On");
  });

  it("the name and badges are labels, not buttons (C2)", () => {
    setup({
      t: team({ badge: { count: 1, label: "1 bot's last run failed: Coder" } }),
    });
    expect(screen.getByTestId("team-name").closest("button")).toBeNull();
    expect(screen.getByTestId("team-state").closest("button")).toBeNull();
    expect(screen.getByTestId("team-attention")).toHaveTextContent(
      "1 bot's last run failed: Coder",
    );
    expect(screen.getByTestId("team-attention").closest("button")).toBeNull();
    // Only Workflow and Jobs are buttons.
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Workflow",
      "Jobs",
    ]);
  });

  it("no run controls on the dashboard: they're on the Workflow screen", () => {
    setup();
    for (const name of ["Run now", "Stop", "Test", "+ Add bot", "Setup 5/5"])
      expect(screen.queryByText(name)).toBeNull();
    expect(screen.queryByLabelText("Pause")).toBeNull();
  });

  it("Workflow opens the Workflow screen; Jobs opens its jobs", () => {
    const { handlers } = setup();
    fireEvent.click(screen.getByText("Workflow"));
    expect(handlers.onOpenWorkflow).toHaveBeenCalled();
    fireEvent.click(screen.getByText("Jobs"));
    expect(handlers.onOpenJobs).toHaveBeenCalled();
  });

  it("Jobs shows two badges: N running and N need you", () => {
    setup({ props: { jobsRunning: 1, jobsNeedYou: 2 } });
    expect(screen.getByTestId("team-jobs")).toHaveTextContent(
      "Jobs1 running2 need you",
    );
  });

  it("Jobs with one that needs you, and nothing going on", () => {
    const { view } = setup({ props: { jobsNeedYou: 1 } });
    expect(screen.getByTestId("team-jobs")).toHaveTextContent(
      "Jobs1 needs you",
    );
    view.unmount();
    setup();
    expect(screen.getByTestId("team-jobs")).toHaveTextContent(/^Jobs$/);
  });

  it("a paused team says Paused", () => {
    setup({ t: team({ pausedIds: new Set(["b1", "b2", "b3", "b4", "b5"]) }) });
    expect(screen.getByTestId("team-state")).toHaveTextContent("Paused");
  });

  it("a team that is only its lead: No workflow yet, Off", () => {
    setup({ t: team({ members: [], bots: [lead] }) });
    expect(
      screen.getByText("Code Factory team · just its lead"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("team-next-run")).toHaveTextContent(
      "No workflow yet",
    );
    expect(screen.getByTestId("team-state")).toHaveTextContent("Off");
    expect(screen.getByText("Workflow")).toBeInTheDocument();
  });
});

// TEAM-018: a helper's steps on the line aren't bots of their own.
it("counts a helper once, however many steps it does", () => {
  const helper = { id: "h", name: "Tickets", jobs: [{ id: "move" }] };
  const steps = ["s1", "s2"].map((id) => ({
    id,
    name: "Tickets",
    doesJob: { bot: "h", job: "move" },
  }));
  const bots = [triage, helper, ...steps];
  render(<TeamStrip workspace={WS} team={{ bots, members: bots }} />);
  expect(screen.getByTestId("team-name")).toHaveTextContent("2 bots");
});
