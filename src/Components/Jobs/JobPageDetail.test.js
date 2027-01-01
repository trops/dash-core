/**
 * Settings › Jobs on the list + flat detail layout (DASH-302): the list's
 * groups and filter, and for each status the header's actions and the
 * detail's sections, every action still reachable.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { JobsPage } from "./JobsPage";
import {
  groupJobs,
  jobBotName,
  jobHeaderActions,
  jobResult,
  jobWhereText,
  stepLines,
} from "./jobDetailView";

const T = "2026-12-08T11:38:00.000Z";
const WORKSPACES = [
  { id: "1", name: "Code Factory" },
  { id: "2", name: "Home" },
];

const job = (over) => ({
  workspaceId: "1",
  leadId: "lead1",
  leadName: "Triage",
  request: "Do the thing",
  startedBy: { kind: "task", label: "slack" },
  createdAt: T,
  updatedAt: T,
  steps: [],
  ...over,
});

const NEEDS = job({
  id: "j_needs",
  title: "Fix tooltip clipping",
  status: "needs-you",
  steps: [
    { id: "s1", botId: "lead1", botName: "Triage", status: "done" },
    {
      id: "s2",
      botId: "plan",
      botName: "Planner",
      status: "needs-you",
      waiting: "paused",
      summary: "Planner is paused, so it hasn't started.",
    },
  ],
});
const RUNNING = job({
  id: "j_run",
  title: "Widgets box full height",
  status: "running",
  steps: [
    { id: "s1", botId: "lead1", botName: "Triage", status: "done" },
    { id: "s2", botId: "coder", botName: "Coder", status: "running" },
  ],
});
const QUEUED = job({
  id: "j_q",
  title: "Cherry side table",
  status: "queued",
  queue: { position: 1 },
});
const DONE = job({
  id: "j_done",
  workspaceId: "2",
  leadId: "brief",
  leadName: "Brief Bot",
  title: "Morning brief",
  request: "Write the brief",
  status: "done",
  steps: [
    {
      id: "s1",
      botId: "brief",
      botName: "Brief Bot",
      status: "done",
      summary:
        'Wrote the brief.\n\n```json\n{"status":"ok","summary":"Opened the PR","pr":12,"prUrl":"https://github.com/o/r/pull/12"}\n```',
    },
  ],
});
const FAILED = job({
  id: "j_fail",
  title: "Add bot stepper",
  status: "failed",
  steps: [
    {
      id: "s1",
      botId: "coder",
      botName: "Coder",
      status: "failed",
      failed: "The validate check failed twice",
    },
  ],
});
const ALL = [NEEDS, RUNNING, QUEUED, DONE, FAILED];

function withApi(jobs = ALL) {
  const calls = { stop: [], del: [], asked: [], resume: [], rerun: [] };
  window.mainApi = {
    shell: { openExternal: jest.fn() },
    bots: {
      listJobs: jest.fn(async () => jobs),
      getJob: jest.fn(async (id) => jobs.find((j) => j.id === id) || null),
      stopJob: jest.fn(async (id) => calls.stop.push(id)),
      deleteJob: jest.fn(async (id) => {
        calls.del.push(id);
        return { ok: true };
      }),
      askLead: jest.fn(async (...a) => calls.asked.push(a)),
      rerunJob: jest.fn(async (...a) => {
        calls.rerun.push(a);
        return { ok: true };
      }),
      resumeBot: jest.fn(async (id) => calls.resume.push(id)),
      jobStepLog: jest.fn(async () => ({
        events: [{ type: "text", text: "Working on it", at: T }],
      })),
      onJobsChanged: jest.fn(() => "1"),
      removeListener: jest.fn(),
    },
  };
  return calls;
}
afterEach(() => {
  delete window.mainApi;
});

async function open(title) {
  await screen.findAllByTestId("job-row");
  fireEvent.click(
    screen.getByRole("button", { name: new RegExp(`^${title}`) }),
  );
  await waitFor(() =>
    expect(screen.getByTestId("job-header")).toHaveTextContent(title),
  );
  return screen.getByTestId("job-detail");
}

const header = () => screen.getByTestId("job-header");
const sections = (detail) =>
  within(detail)
    .getAllByRole("region")
    .map((s) => s.getAttribute("aria-label"));

describe("jobDetailView", () => {
  it("groups jobs in the list's order, stopped with the failed", () => {
    const stopped = job({ id: "x", status: "stopped" });
    const g = groupJobs([DONE, stopped, RUNNING, NEEDS, QUEUED, FAILED]);
    expect(g.map((x) => x.label)).toEqual([
      "Needs you",
      "Running",
      "Queued",
      "Done",
      "Failed",
    ]);
    expect(g[4].jobs.map((j) => j.id)).toEqual(["x", "j_fail"]);
  });

  it("names where a job is: its dashboard and the bot it's at", () => {
    expect(jobBotName(NEEDS)).toBe("Planner");
    expect(jobBotName(DONE)).toBe("Brief Bot");
    expect(jobWhereText(RUNNING, "Code Factory")).toBe("Code Factory · Coder");
    expect(jobWhereText(QUEUED, null)).toBe("Triage");
  });

  it("allows only the actions a state allows", () => {
    expect(jobHeaderActions(NEEDS)).toEqual({
      runAgain: false,
      stop: true,
      unqueue: false,
      remove: false,
    });
    expect(jobHeaderActions(QUEUED)).toMatchObject({
      unqueue: true,
      stop: false,
      remove: false,
    });
    expect(jobHeaderActions(DONE)).toMatchObject({
      runAgain: true,
      remove: true,
      stop: false,
    });
    // Run again needs what was asked, or a failure it can rerun.
    expect(
      jobHeaderActions({ ...FAILED, request: "" }, { failure: null }).runAgain,
    ).toBe(false);
    expect(
      jobHeaderActions({ ...FAILED, request: "" }, { failure: { rerun: true } })
        .runAgain,
    ).toBe(true);
  });

  it("finds the result: a bot's PR, else its work item", () => {
    expect(jobResult(DONE)).toEqual({
      text: "PR #12",
      url: "https://github.com/o/r/pull/12",
    });
    expect(
      jobResult({
        ...RUNNING,
        item: { id: "DASH-9", url: "https://x.atlassian.net/browse/DASH-9" },
      }),
    ).toEqual({
      text: "Open DASH-9",
      url: "https://x.atlassian.net/browse/DASH-9",
    });
    expect(jobResult(FAILED)).toBeNull();
  });

  it("one line per step, then the bots still to come", () => {
    const lines = stepLines(FAILED, [{ botId: "rev", botName: "Reviewer" }]);
    expect(lines.map((l) => [l.who, l.what, l.state])).toEqual([
      // Why it failed has the why: the line stays short.
      ["Coder", "", "Failed"],
      ["Reviewer", "", "Not started"],
    ]);
  });
});

describe("Settings › Jobs list", () => {
  it("has its heading, search and All / This dashboard / Needs you; groups by status", async () => {
    withApi();
    render(<JobsPage workspaces={WORKSPACES} currentWorkspaceId="2" />);
    await screen.findAllByTestId("job-row");
    expect(screen.getByRole("heading", { name: "Jobs" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search jobs")).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual([
      "All",
      "This dashboard",
      "Needs you · 1",
    ]);
    expect(
      screen.getAllByTestId("job-group-label").map((l) => l.textContent),
    ).toEqual(["Needs you", "Running", "Queued", "Done", "Failed"]);
    // Each row: a status dot, its title, "<dashboard> · <bot>".
    const row = screen
      .getAllByTestId("job-row")
      .find((r) => within(r).queryByText("Morning brief"));
    expect(row).toHaveTextContent("Home · Brief Bot");
    // This dashboard: Home's only.
    fireEvent.click(screen.getByRole("radio", { name: "This dashboard" }));
    expect(screen.getAllByTestId("job-row")).toHaveLength(1);
    // Needs you: the one waiting.
    fireEvent.click(screen.getByRole("radio", { name: "Needs you · 1" }));
    const rows = screen.getAllByTestId("job-row");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("Fix tooltip clipping");
  });

  it("with no dashboard in front, has no This dashboard; search finds a dashboard's jobs", async () => {
    withApi();
    render(<JobsPage workspaces={WORKSPACES} />);
    await screen.findAllByTestId("job-row");
    expect(screen.queryByRole("radio", { name: "This dashboard" })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("Search jobs"), {
      target: { value: "home" },
    });
    const rows = screen.getAllByTestId("job-row");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("Morning brief");
  });

  it("puts its note in the Settings footer", async () => {
    const { SettingsFooterSlot } = require("../Settings/SettingsSaveBar");
    const note = document.createElement("div");
    document.body.appendChild(note);
    withApi();
    render(
      <SettingsFooterSlot.Provider value={{ note, actions: null }}>
        <JobsPage workspaces={WORKSPACES} />
      </SettingsFooterSlot.Provider>,
    );
    await screen.findAllByTestId("job-row");
    expect(note).toHaveTextContent(
      "Answer what needs you right here. The job carries on by itself.",
    );
    note.remove();
  });
});

describe("Settings › Jobs detail, by status", () => {
  it("needs you: Stop job only, then Needs you (flat, its action), Steps, Log", async () => {
    const calls = withApi();
    render(<JobsPage workspaces={WORKSPACES} />);
    // The Needs you job is first, so it's open.
    const detail = await screen.findByTestId("job-detail");
    expect(header()).toHaveTextContent("Job · Code Factory · Planner");
    expect(header()).toHaveTextContent("Fix tooltip clipping");
    expect(within(header()).getByTestId("status-badge")).toHaveTextContent(
      "Needs you",
    );
    expect(
      within(header())
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label") || b.textContent),
    ).toEqual(["Stop job"]);
    await waitFor(() =>
      expect(sections(detail)).toEqual(["Needs you", "Steps", "Log"]),
    );
    const needs = screen.getByTestId("job-needs-you-section");
    // Its card is flat: no warning box inside the section.
    const card = within(needs).getByTestId("job-paused");
    expect(card.className).not.toMatch(/border/);
    fireEvent.click(
      within(needs).getByRole("button", { name: "Resume Planner" }),
    );
    await waitFor(() => expect(calls.resume).toEqual(["plan"]));
    // Its card is in Needs you only, not again in the log.
    expect(within(detail).getAllByTestId("job-paused")).toHaveLength(1);
    // Nothing to go to in the log, so no Go to it.
    expect(
      within(needs).queryByRole("button", { name: "Go to it" }),
    ).toBeNull();
    fireEvent.click(within(header()).getByRole("button", { name: "Stop job" }));
    expect(calls.stop).toEqual(["j_needs"]);
  });

  it("running: Stop job only; Steps says each bot and its state", async () => {
    const calls = withApi();
    render(<JobsPage workspaces={WORKSPACES} />);
    const detail = await open("Widgets box full height");
    expect(
      within(header())
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label") || b.textContent),
    ).toEqual(["Stop job"]);
    expect(sections(detail)).toEqual(["Steps", "Log"]);
    const lines = within(detail).getAllByTestId("job-step-line");
    expect(lines.map((l) => l.textContent)).toEqual([
      expect.stringMatching(/^Triage.*Done$/),
      expect.stringMatching(/^Coder.*Running$/),
    ]);
    fireEvent.click(within(header()).getByRole("button", { name: "Stop job" }));
    expect(calls.stop).toEqual(["j_run"]);
  });

  it("queued: Take out of the queue only; where it is in line", async () => {
    const calls = withApi();
    render(<JobsPage workspaces={WORKSPACES} />);
    const detail = await open("Cherry side table");
    expect(
      within(header())
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label") || b.textContent),
    ).toEqual(["Take out of the queue"]);
    expect(sections(detail)).toEqual(["Steps"]);
    expect(within(detail).getByTestId("job-queue")).toHaveTextContent(
      "Waiting its turn: Next in line",
    );
    fireEvent.click(
      within(header()).getByRole("button", { name: "Take out of the queue" }),
    );
    expect(calls.stop).toEqual(["j_q"]);
  });

  it("done: Run again and Delete job; Steps, Result (its PR), Log with Copy log", async () => {
    const calls = withApi();
    render(<JobsPage workspaces={WORKSPACES} />);
    const detail = await open("Morning brief");
    expect(header()).toHaveTextContent("Job · Home · Brief Bot");
    expect(
      within(header())
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label") || b.textContent),
    ).toEqual(["Run again", "Delete job"]);
    expect(sections(detail)).toEqual(["Steps", "Result", "Log"]);
    const result = within(detail).getByTestId("job-result-link");
    fireEvent.click(within(result).getByRole("button", { name: "PR #12" }));
    expect(window.mainApi.shell.openExternal).toHaveBeenCalledWith(
      "https://github.com/o/r/pull/12",
    );
    // Copy log reads each step's log and copies the whole job's.
    const copied = [];
    window.mainApi.clipboard = {
      writeText: jest.fn(async (t) => {
        copied.push(t);
        return true;
      }),
    };
    const log = screen.getByRole("region", { name: "Log" });
    const copy = within(log).getAllByRole("button", { name: "Copy log" })[0];
    fireEvent.click(copy);
    await waitFor(() =>
      expect(window.mainApi.bots.jobStepLog).toHaveBeenCalledWith(
        "j_done",
        "s1",
      ),
    );
    fireEvent.click(
      within(header()).getByRole("button", { name: "Run again" }),
    );
    await waitFor(() =>
      expect(calls.asked).toEqual([
        ["brief", "Write the brief", false, null, null, "Morning brief"],
      ]),
    );
    // Delete asks first.
    fireEvent.click(
      within(header()).getByRole("button", { name: "Delete job" }),
    );
    expect(calls.del).toEqual([]);
    expect(screen.getByText("Delete this job?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(calls.del).toEqual(["j_done"]));
  });

  it("failed: Run again (in this job) and Delete job; Why it failed, flat", async () => {
    const calls = withApi();
    render(<JobsPage workspaces={WORKSPACES} />);
    const detail = await open("Add bot stepper");
    expect(
      within(header())
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label") || b.textContent),
    ).toEqual(["Run again", "Delete job"]);
    expect(sections(detail)).toEqual(["Why it failed", "Steps", "Log"]);
    const why = within(detail).getByTestId("job-failure");
    expect(why.className).not.toMatch(/border/);
    expect(within(why).getByTestId("job-failure-title")).toHaveTextContent(
      "Failed at Coder",
    );
    // Three ways on: the first a button, the rest in ··· (its plain Run
    // the job again is the header's).
    expect(
      within(why)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label") || b.textContent),
    ).toEqual(["Run again with a note", "More ways to fix it"]);
    fireEvent.click(
      within(why).getByRole("button", { name: "More ways to fix it" }),
    );
    expect(
      within(why)
        .getAllByRole("menuitem")
        .map((m) => m.textContent),
    ).toEqual(["Start over", "Go to the step"]);
    // The failure isn't said again on its step's line.
    const line = within(detail).getByTestId("job-step-line");
    expect(line).toHaveTextContent("CoderFailed");
    expect(line).not.toHaveTextContent("validate");
    expect(
      within(why).queryByRole("button", { name: "Run the job again" }),
    ).toBeNull();
    fireEvent.click(
      within(header()).getByRole("button", { name: "Run again" }),
    );
    await waitFor(() => expect(calls.rerun).toHaveLength(1));
    expect(calls.rerun[0][0]).toBe("j_fail");
  });

  it("stopped: Run again and Delete job, under Failed; no Stop", async () => {
    const STOPPED = job({
      id: "j_stop",
      title: "Stopped halfway",
      status: "stopped",
      steps: [
        { id: "s1", botId: "coder", botName: "Coder", status: "stopped" },
      ],
    });
    const calls = withApi([STOPPED]);
    render(<JobsPage workspaces={WORKSPACES} />);
    const detail = await screen.findByTestId("job-detail");
    expect(
      screen.getAllByTestId("job-group-label").map((l) => l.textContent),
    ).toEqual(["Failed"]);
    expect(within(header()).getByTestId("status-badge")).toHaveTextContent(
      "Stopped",
    );
    expect(
      within(header())
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label") || b.textContent),
    ).toEqual(["Run again", "Delete job"]);
    expect(sections(detail)).toEqual(expect.arrayContaining(["Steps", "Log"]));
    expect(within(detail).getByTestId("job-step-line")).toHaveTextContent(
      "CoderStopped",
    );
    fireEvent.click(
      within(header()).getByRole("button", { name: "Run again" }),
    );
    await waitFor(() =>
      expect(calls.asked[0].slice(0, 2)).toEqual(["lead1", "Do the thing"]),
    );
  });
});
