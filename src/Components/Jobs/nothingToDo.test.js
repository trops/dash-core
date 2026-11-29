/**
 * A job that ended "nothing to do" (DASH-179): said as such, neutral, with
 * the bot's reason, in the list, the header, the rail and a self-test's
 * summary; and the Jobs page never shows another job in place of one that
 * was removed.
 */
import React from "react";
import "@testing-library/jest-dom";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { JobsPage } from "./JobsPage";
import {
  JOB_STATUS,
  REMOVED_TEXT,
  nothingToDo,
  pickShownJob,
  shownStatus,
  statusTone,
} from "./jobText";
import { rowStatusText } from "./jobRowView";
import { jobLogHead } from "./jobLogView";
import { selfTestSummary } from "./selfTestView";

const T0 = "2026-11-29T08:00:00.000Z";
const T1 = "2026-11-29T08:00:20.000Z";

const selfTest = {
  id: "job_19",
  number: 19,
  workspaceId: "1",
  title: "Self-test on DASH-145",
  test: true,
  skippedInTest: [],
  item: { id: "DASH-145" },
  status: "done",
  createdAt: T0,
  endedAt: T1,
  startedBy: { kind: "you" },
  steps: [
    {
      id: "s1",
      botId: "t",
      botName: "Ticket Bot",
      status: "done",
      startedAt: T0,
      endedAt: T1,
      nothing: { reason: "DASH-145 is already Done" },
    },
  ],
};

const older = {
  id: "job_17",
  number: 17,
  workspaceId: "1",
  title: "DASH-141",
  item: { id: "DASH-141" },
  status: "done",
  createdAt: "2026-11-28T08:00:00.000Z",
  endedAt: "2026-11-28T08:10:00.000Z",
  startedBy: { kind: "you" },
  steps: [
    {
      id: "s1",
      botId: "t",
      botName: "Ticket Bot",
      status: "done",
      startedAt: "2026-11-28T08:00:00.000Z",
      endedAt: "2026-11-28T08:10:00.000Z",
    },
  ],
};

describe("nothing to do, in words (DASH-179)", () => {
  it("reads the last bot's reason off a done job", () => {
    expect(nothingToDo(selfTest)).toEqual({
      botName: "Ticket Bot",
      reason: "DASH-145 is already Done",
    });
    expect(nothingToDo(older)).toBeNull();
    expect(nothingToDo({ ...selfTest, status: "failed" })).toBeNull();
  });

  it("is shown as its own status: Nothing to do, neutral", () => {
    expect(shownStatus(selfTest)).toBe("nothing");
    expect(shownStatus(older)).toBe("done");
    expect(JOB_STATUS.nothing).toBe("Nothing to do");
    expect(statusTone("nothing")).toBeNull();
  });

  it("the Jobs list and rail row say it, with why", () => {
    expect(rowStatusText(selfTest)).toBe(
      "Nothing to do · DASH-145 is already Done",
    );
  });

  it("the header says it, neutral, with why", () => {
    const head = jobLogHead(selfTest);
    expect(head.lead).toBe("Nothing to do");
    expect(head.rest).toMatch(/^DASH-145 is already Done/);
    expect(head.tone).toBe("");
  });

  it("a self-test's summary says where it ended and why", () => {
    const view = selfTestSummary(selfTest);
    expect(view.passed).toBe(false);
    expect(view.nothing).toBe(true);
    expect(view.title).toBe(
      "Self-test ended at Ticket Bot: nothing to do · DASH-145 is already Done",
    );
  });
});

describe("pickShownJob (DASH-179)", () => {
  it("never shows another job for a picked one that's gone", () => {
    expect(
      pickShownJob({ selectedId: "job_19", linkedGone: true, jobs: [older] }),
    ).toEqual({ job: null, removed: true });
    // Still being read: nothing yet, not the newest.
    expect(pickShownJob({ selectedId: "job_19", jobs: [older] })).toEqual({
      job: null,
      removed: false,
    });
  });

  it("the picked one, read alone or listed; with none picked, the newest", () => {
    expect(
      pickShownJob({ selectedId: "job_19", linked: selfTest, jobs: [older] })
        .job,
    ).toBe(selfTest);
    expect(pickShownJob({ selectedId: "job_17", listed: older }).job).toBe(
      older,
    );
    expect(pickShownJob({ jobs: [older] }).job).toBe(older);
  });
});

describe("JobsPage: a followed job that's removed (DASH-179)", () => {
  afterEach(() => {
    delete window.mainApi;
  });

  it("says it was removed, and doesn't switch to an older job", async () => {
    const state = { jobs: [selfTest, older] };
    const fns = [];
    window.mainApi = {
      on: jest.fn(() => "1"),
      removeListener: jest.fn(),
      goals: { get: jest.fn(async () => null) },
      bots: {
        listJobs: jest.fn(async () => state.jobs),
        getJob: jest.fn(
          async (id) => state.jobs.find((j) => j.id === id) || null,
        ),
        listApprovals: jest.fn(async () => []),
        onJobsChanged: jest.fn((fn) => {
          fns.push(fn);
          return "j";
        }),
        onApprovalsChanged: jest.fn(() => "a"),
        removeListener: jest.fn(),
      },
    };
    render(
      <JobsPage
        workspaces={[{ id: 1, name: "Code" }]}
        jobLink={{ jobId: "job_19", nonce: 1 }}
      />,
    );
    const detail = await screen.findByTestId("job-detail");
    // Its badge: Nothing to do, neutral (not failed); its head says why.
    const badge = within(detail).getAllByTestId("status-badge")[0];
    expect(badge).toHaveTextContent("Nothing to do");
    expect(badge).toHaveAttribute("data-state", "neutral");
    expect(await within(detail).findByTestId("job-log-head")).toHaveTextContent(
      "Nothing to do · DASH-145 is already Done",
    );
    expect(within(detail).getByTestId("job-self-test-title")).toHaveTextContent(
      "Self-test ended at Ticket Bot: nothing to do · DASH-145 is already Done",
    );
    await act(async () => {
      state.jobs = [older];
      fns.forEach((fn) => fn({ jobId: "job_19", status: "deleted" }));
    });
    expect(await screen.findByTestId("job-removed")).toHaveTextContent(
      REMOVED_TEXT,
    );
    await waitFor(() =>
      expect(screen.queryByTestId("job-detail")).not.toBeInTheDocument(),
    );
  });
});
