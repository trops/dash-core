/**
 * The Jobs screen's bottom bar (lead-workspace PRD AC10a, AC10b): it has
 * what the waiting step needs, whichever bot it is; the step itself has
 * what its bot said, before the steps still to come.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { JobScreenDetail } from "./JobScreenDetail";
import { checkList, feedLines } from "./jobLogView";
import { codeParts } from "./CodeText";
import { JobScreenSteps } from "./JobScreenSteps";
import { jobScreenSteps } from "./jobScreenView";

const T = "2026-12-27T14:25:00.000Z";
const flow = {
  kind: "bot-checks",
  botId: "planner",
  steps: [
    { id: "step_work", kind: "bot", name: "Planner", botId: "planner" },
    { id: "step_you", kind: "you", name: "You approve the plan" },
  ],
};
const work = (round = 1) => ({
  stepId: "step_work",
  status: "passed",
  botName: "Planner",
  round,
  at: T,
  output: { answer: "Plan ready\n\n1. Fix it." },
});
const sentBack = {
  by: "you",
  stepId: "step_you",
  status: "send-back",
  round: 1,
  summary: "Add a test",
  at: T,
};
const goalOf = (task) => ({
  id: "g1",
  workspaceId: "1",
  title: "Planner: the plan",
  flow,
  createdAt: T,
  tasks: [
    { id: "t1", round: 1, stepId: "step_you", history: [work()], ...task },
  ],
});
const jobOf = (step) => ({
  id: "j26",
  number: 26,
  workspaceId: "1",
  leadId: "lead",
  title: "DASH-295",
  status: "needs-you",
  startedBy: { kind: "you" },
  createdAt: T,
  updatedAt: T,
  steps: [
    { id: "s1", botId: "triage", botName: "Triage", status: "done" },
    {
      id: "s2",
      botId: "planner",
      botName: "Planner",
      status: "needs-you",
      goalId: "g1",
      startedAt: T,
      summary: `Plan ready\n\n${"A long plan. ".repeat(80)}The end.`,
      ...step,
    },
  ],
});

let calls;
const show = async ({
  step = {},
  goal = goalOf({ status: "ready" }),
  list,
  ahead,
}) => {
  calls = { task: [], approve: [], resume: [] };
  const job = jobOf(step);
  window.mainApi = {
    bots: {
      getJob: jest.fn(async () => job),
      ...(ahead ? { jobAhead: jest.fn(async () => ahead) } : {}),
      listJobs: jest.fn(async () => [job]),
      listApprovals: jest.fn(async () => list || []),
      approve: jest.fn(async (...a) => calls.approve.push(a)),
      resumeBot: jest.fn(async (id) => calls.resume.push(id)),
      jobStepLog: jest.fn(async () => ({ events: [] })),
    },
    goals: {
      get: jest.fn(async () => goal),
      taskAction: jest.fn(async (...a) => {
        calls.task.push(a);
        return { ok: true };
      }),
    },
  };
  await act(async () => {
    render(<JobScreenDetail job={job} dashboardName="Code Factory" />);
  });
};
afterEach(() => {
  delete window.mainApi;
});
const bar = () => within(screen.getByTestId("job-foot"));
const names = () =>
  bar()
    .getAllByRole("button")
    .map((b) => b.textContent.trim());
const press = (name) =>
  act(async () => {
    fireEvent.click(bar().getByRole("button", { name }));
  });

describe("the Jobs screen's bar", () => {
  it("a plan: Send back… (its note) and Approve plan, only in the bar", async () => {
    await show({});
    expect(names()).toEqual([
      "Stop job",
      "Run again from here",
      "Send back…",
      "Approve plan",
    ]);
    expect(
      screen.getAllByRole("button", { name: "Approve plan" }),
    ).toHaveLength(1);
    await press("Send back…");
    fireEvent.change(bar().getByLabelText(/Note for Planner/), {
      target: { value: "Add a test" },
    });
    await press("Send back");
    expect(calls.task).toEqual([
      ["t1", { type: "send-back", reason: "Add a test" }],
    ]);
  });

  it("Approve plan approves it", async () => {
    await show({});
    await press("Approve plan");
    expect(calls.task).toEqual([["t1", "done"]]);
  });

  it("the plan is in Planner's step, folded, in full, before its log; no card after the steps", async () => {
    await show({});
    expect(screen.queryByTestId("job-step-log")).toBeNull();
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "View its work: Planner" }),
      );
    });
    const log = screen.getByTestId("job-step-log");
    const said = within(log).getByTestId("job-step-said");
    expect(said).toHaveTextContent("The end.");
    expect(
      said.compareDocumentPosition(within(log).getByTestId("job-step-told")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      within(log).getByRole("button", { name: "Edit Planner's checks ›" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("job-needs-you-section")).toBeNull();
  });

  it("says what you're asked, what you approve and what each button does (AC10f)", async () => {
    await show({ ahead: [{ botId: "c", botName: "Coder", says: "Makes it" }] });
    const asks = bar().getByTestId("approval-asks");
    expect(asks).toHaveTextContent("You approve the plan");
    expect(asks).toHaveTextContent("The work on DASH-295");
    expect(asks).toHaveTextContent("Planner says: Plan ready");
    expect(asks).toHaveTextContent("If you approveCoder goes next: Makes it.");
    expect(asks).toHaveTextContent(
      "If you send it backPlanner does its work again, with your note.",
    );
    // On the line too.
    expect(
      screen.getByText("Waiting for you: You approve the plan"),
    ).toBeInTheDocument();
  });

  it("the last bot's stop: approving finishes the job; no guess when it isn't known", async () => {
    await show({ ahead: [] });
    expect(bar().getByTestId("approval-asks")).toHaveTextContent(
      "The job is finished.",
    );
    cleanup();
    await show({});
    expect(bar().getByTestId("approval-asks")).not.toHaveTextContent(
      "If you approve",
    );
  });

  it("a question: the question, your answer, Send answer", async () => {
    await show({
      goal: goalOf({
        status: "needs-you",
        stepId: "step_work",
        history: [
          {
            stepId: "step_work",
            status: "needs-you",
            ask: "Keep the button?",
            summary: "Keep the button?",
            round: 1,
            at: T,
          },
        ],
      }),
    });
    expect(bar().getByText("Planner asks you")).toBeInTheDocument();
    expect(bar().getByTestId("job-question")).toHaveTextContent(
      "Keep the button?",
    );
    fireEvent.change(bar().getByLabelText(/Your answer/), {
      target: { value: "Yes" },
    });
    await press("Send answer");
    expect(calls.task).toEqual([["t1", { type: "answer", reason: "Yes" }]]);
  });

  it("two permissions: one at a time; Allow once answers the first", async () => {
    const ask = (id, command) => ({
      id,
      request: { botId: "planner", toolName: "Bash", input: { command } },
    });
    await show({
      step: { status: "running", goalId: null },
      goal: null,
      list: [ask("a1", "npm install"), ask("a2", "npm test")],
    });
    expect(bar().getAllByRole("button", { name: "Allow once" })).toHaveLength(
      1,
    );
    expect(names()).toEqual(expect.arrayContaining(["Deny", "Allow once"]));
    await press("Allow once");
    expect(calls.approve).toEqual([["a1", { allow: true }]]);
  });

  it("a paused bot: Resume", async () => {
    await show({ step: { waiting: "paused", goalId: null }, goal: null });
    await press("Resume Planner");
    expect(calls.resume).toEqual(["planner"]);
  });

  it("a check that came to you: Edit checks, Close, then Send it back", async () => {
    await show({
      goal: goalOf({
        status: "needs-you",
        history: [
          work(),
          {
            stepId: "step_you",
            status: "failed",
            to: "needs-you",
            summary: "1 of 4 tests failed",
            round: 1,
            at: T,
          },
        ],
      }),
    });
    const all = names();
    expect(all.slice(-3)).toEqual([
      "Edit checks",
      "Close it (it fails)",
      expect.stringMatching(/^(Send it back to Planner|Run the check again)$/),
    ]);
  });
});

describe("a plan you sent back (sentBack.js)", () => {
  it("its earlier try says so, with your note", () => {
    const list = checkList(
      goalOf({
        status: "ready",
        round: 2,
        history: [work(), sentBack, work(2)],
      }),
    );
    expect(list.earlier).toEqual([
      expect.objectContaining({
        round: 1,
        sentBack: true,
        reason: "Add a test",
      }),
    ]);
  });

  it("the log says with your note; a failed check still says what failed", () => {
    const line = (told) =>
      feedLines([{ type: "start", role: "retry", who: "Planner", told }])[0]
        .text;
    expect(line("Go.\n\nThe user sent it back: Add a test")).toBe(
      "Planner tried again, with your note",
    );
    expect(line('"Tests pass" failed: 1 failed')).toBe(
      "Planner tried again, told what failed",
    );
  });
});

it("codeParts: code between backticks, the rest as it is", () => {
  expect(codeParts("on `fix/D-1`, not `master")).toEqual([
    "on ",
    { code: "fix/D-1" },
    ", not `master",
  ]);
});

describe("following the work after you answer (AC10c)", () => {
  const step = (id, botName, status) => ({
    id,
    botId: id,
    botName,
    status,
    startedAt: T,
  });
  const jobWith = (planner, ...rest) => ({
    ...jobOf({}),
    steps: [step("p", "Planner", planner), ...rest],
  });
  const el = (job, goTo, needs = null) => (
    <JobScreenSteps
      needsYouStepId={needs}
      job={job}
      steps={jobScreenSteps(job, [], Date.parse(T))}
      now={Date.parse(T)}
      goTo={goTo}
    />
  );
  const opened = () =>
    screen
      .queryAllByRole("button", { name: /^Hide its work: / })
      .map((b) => b.getAttribute("aria-label").replace("Hide its work: ", ""));
  let scrolled;
  beforeEach(() => {
    window.mainApi = {
      bots: { jobStepLog: jest.fn(async () => ({ events: [] })) },
      goals: { get: jest.fn(async () => null) },
    };
    scrolled = [];
    Element.prototype.scrollIntoView = function into() {
      scrolled.push(this.textContent);
    };
  });
  afterEach(() => {
    delete Element.prototype.scrollIntoView;
  });
  // Opened from "See and answer", as John did.
  const answer = { stepId: "p", nonce: 1 };

  it("Planner's step closes, Coder's comes into view, folded, with a turning spinner", async () => {
    let view;
    await act(async () => {
      view = render(el(jobWith("needs-you"), answer));
    });
    expect(opened()).toEqual(["Planner"]);
    await act(async () => view.rerender(el(jobWith("done"), answer)));
    expect(opened()).toEqual([]);
    await act(async () =>
      view.rerender(el(jobWith("done", step("c", "Coder", "running")), answer)),
    );
    expect(opened()).toEqual([]);
    expect(screen.getAllByTestId("row-working")).toHaveLength(1);
    expect(
      screen.getByTestId("row-working").querySelector(".animate-spin"),
    ).not.toBeNull();
    expect(scrolled).toHaveLength(1);
    expect(scrolled[0]).toMatch(/^.*Coder/);
  });

  it("a finished step you open stays open, and you aren't moved", async () => {
    let view;
    const triage = step("t", "Triage", "done");
    await act(async () => {
      view = render(el(jobWith("needs-you", triage)));
    });
    await act(async () => view.rerender(el(jobWith("done", triage))));
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "View its work: Triage" }),
      );
    });
    await act(async () =>
      view.rerender(el(jobWith("done", triage, step("c", "Coder", "running")))),
    );
    expect(opened()).toEqual(["Triage"]);
    expect(scrolled).toEqual([]);
  });

  it("a bot at work that asks you something stays folded, and doesn't look busy", async () => {
    const job = jobWith("done", step("c", "Coder", "running"));
    let view;
    await act(async () => {
      view = render(el(job));
    });
    expect(opened()).toEqual([]);
    await act(async () => view.rerender(el(job, undefined, "c")));
    expect(opened()).toEqual([]);
    expect(screen.queryByTestId("row-working")).toBeNull();
    expect(screen.getByText(/is waiting on you/)).toBeInTheDocument();
  });

  it("work you open stays open while the bot works", async () => {
    const job = jobWith("done", step("c", "Coder", "running"));
    let view;
    await act(async () => {
      view = render(el(job));
    });
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "View its work: Coder" }),
      );
    });
    await act(async () => view.rerender(el({ ...job })));
    expect(opened()).toEqual(["Coder"]);
  });
});
