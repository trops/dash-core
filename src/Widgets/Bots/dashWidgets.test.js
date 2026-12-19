import React from "react";
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { startChoices, startedJob } from "./StartJobWidget";
import { jobRunTitle, shownJob, stepNodeText } from "./JobRunWidget";
import { talkTarget } from "./TalkToBotWidget";
import { TeamContent } from "./TeamWidget";
import { clockText, faceLetters } from "./dashWidgetParts";

jest.mock("../../Widget", () => ({ Widget: ({ children }) => children }));
jest.mock("../../Components/Bots/useTeamBots", () => ({
  useTeamBots: () => ({}),
}));
jest.mock("../../Components/Bots/BotChat", () => ({ BotChat: () => null }));
jest.mock("../../hooks/useJobs", () => ({ useJobs: () => ({ jobs: [] }) }));
jest.mock("../../hooks/useGoals", () => ({
  useGoal: () => ({ goal: null, refresh: () => {} }),
}));
jest.mock("../../Components/Jobs/NeedsYouCards", () => ({
  goalNeedsYou: () => null,
}));
jest.mock("../../Components/Bots/teamRun", () => ({
  // The team's first bot in work order: the test's first member.
  entryBot: (members) => members[0] || null,
  teamCantStart: async () => ({ text: null }),
}));

const lead = { id: "pl", name: "Planner", role: "lead" };
const triage = { id: "tr", name: "Triage" };
const coder = { id: "co", name: "Coder" };

describe("the DashWidgets board's built-in widgets (DASH-314)", () => {
  test("Start a job starts with the first bot in work order, then the rest, then the lead", () => {
    expect(startChoices({ members: [triage, coder], lead })).toEqual([
      { id: "tr", name: "Triage" },
      { id: "co", name: "Coder" },
      { id: "pl", name: "Planner" },
    ]);
    const at = Date.parse("2026-12-09T10:00:00Z");
    const jobs = [
      { id: "j14", number: 14, createdAt: "2026-12-09T10:00:01Z" },
      { id: "j12", number: 12, createdAt: "2026-12-09T08:00:00Z" },
    ];
    expect(startedJob(jobs, at).id).toBe("j14");
    expect(startedJob(jobs, null)).toBeNull();
  });

  test("Job run shows the job still going, as a pipe of its steps", () => {
    const done = { id: "a", number: 11, status: "done" };
    const going = {
      id: "b",
      number: 12,
      status: "needs-you",
      item: { id: "DASH-251" },
    };
    expect(shownJob([done, going])).toBe(going);
    expect(shownJob([done])).toBe(done);
    expect(jobRunTitle(going)).toBe("Job run · #12 DASH-251");
    expect(jobRunTitle(null)).toBe("Job run");
    expect(stepNodeText({ botName: "Triage", status: "done" })).toBe(
      "Triage ✓",
    );
    expect(stepNodeText({ botName: "Planner", status: "needs-you" })).toBe(
      "Planner · waiting",
    );
    expect(stepNodeText({ botName: "Coder", status: "queued" })).toBe("Coder");
  });

  test("Talk to a bot talks only to the lead (DASH-341); an old picked bot is ignored", () => {
    const team = { bots: [lead, triage], lead };
    expect(talkTarget(team, "tr")).toBe(lead);
    expect(talkTarget(team, "")).toBe(lead);
    expect(talkTarget({ bots: [] }, "")).toBeNull();
  });

  test("Team lists each bot with what it's doing", () => {
    const statusOf = (id) =>
      ({ tr: "Idle", pl: "Needs approval", co: "Running" })[id];
    render(<TeamContent team={{ bots: [triage, lead, coder], statusOf }} />);
    expect(screen.getByText("Team")).toBeInTheDocument();
    const rows = screen.getByTestId("team-widget-rows");
    expect(rows).toHaveTextContent("TrTriageIdle");
    expect(rows).toHaveTextContent("PlPlannerYou");
    expect(rows).toHaveTextContent("CoCoderBusy");
  });

  test("faces and feed times", () => {
    expect(faceLetters("Reviewer")).toBe("Re");
    expect(clockText("not a date")).toBe("");
    expect(clockText("2026-12-09T08:27:00")).toMatch(/^8:27$/);
  });
});
