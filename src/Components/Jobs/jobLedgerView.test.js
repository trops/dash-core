import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { givenView, ledgerJson, ledgerRows, ledgerTitle } from "./ledgerView";
import { JobLedger, StepGiven } from "./JobLedger";

const job = {
  id: "job1",
  number: 7,
  title: "DASH-1",
  steps: [
    {
      id: "s1",
      botId: "t",
      botName: "Ticket Bot",
      status: "done",
      summary: "Took DASH-1.",
      ledger: { read: "ok", handoff: { status: "ok", acceptance: ["A"] } },
    },
    {
      id: "s2",
      botId: "tr",
      botName: "Triage",
      status: "done",
      summary: "Planned.\nMore lines.",
      ledger: { read: "broken", error: "the JSON block is cut off" },
    },
    {
      id: "s3",
      botId: "c",
      botName: "Coder",
      status: "failed",
      summary:
        "Triage finished, but its handoff couldn't be read (the JSON block is cut off), so Coder didn't start.",
      given: {
        prompt: "Triage handed you this job.\n<job_ledger>…</job_ledger>",
      },
    },
  ],
};

describe("the job ledger view (DASH-229)", () => {
  it("one row per bot: its summary, its handoff, or why there's none", () => {
    const rows = ledgerRows(job);
    expect(rows.map((r) => r.botName)).toEqual([
      "Ticket Bot",
      "Triage",
      "Coder",
    ]);
    expect(rows[0].handoff).toEqual({ status: "ok", acceptance: ["A"] });
    expect(rows[1].problem).toBe(
      "Its handoff couldn't be read (the JSON block is cut off).",
    );
    expect(rows[2].handoff).toBeNull();
    expect(ledgerTitle(rows)).toBe("What the bots know (3 bots)");
  });

  it("a later step of the same bot replaces its earlier one", () => {
    const again = {
      ...job,
      steps: [
        ...job.steps,
        {
          id: "s4",
          botId: "tr",
          botName: "Triage",
          status: "done",
          summary: "Planned again.",
          ledger: { read: "ok", handoff: { plan: 1 } },
        },
      ],
    };
    const rows = ledgerRows(again);
    expect(rows.find((r) => r.botId === "tr")).toMatchObject({
      summary: "Planned again.",
      handoff: { plan: 1 },
      problem: null,
    });
  });

  it("saves as ledger.json: the job and every bot's entry", () => {
    const j = JSON.parse(ledgerJson(job));
    expect(j.job).toMatchObject({ id: "job1", number: 7, title: "DASH-1" });
    expect(j.entries.map((e) => e.bot)).toEqual([
      "Ticket Bot",
      "Triage",
      "Coder",
    ]);
    expect(j.entries[1].problem).toMatch(/cut off/);
  });

  it("says what a step's bot was given: a prompt, or a program and its settings", () => {
    expect(givenView(job.steps[2])).toEqual({
      kind: "prompt",
      text: job.steps[2].given.prompt,
    });
    expect(
      givenView({
        given: { program: { use: "repo-check", with: { minLevel: 2 } } },
      }),
    ).toEqual({
      kind: "program",
      use: "repo-check",
      settings: ["minLevel: 2"],
    });
    expect(givenView({})).toBeNull();
  });

  it("JobLedger opens to every bot's entry", () => {
    render(<JobLedger job={job} />);
    expect(screen.queryAllByTestId("job-ledger-entry")).toHaveLength(0);
    fireEvent.click(screen.getByTestId("job-ledger-toggle"));
    expect(screen.getAllByTestId("job-ledger-entry")).toHaveLength(3);
    expect(screen.getByTestId("job-ledger-problem")).toHaveTextContent(
      "cut off",
    );
  });

  it("StepGiven shows the prompt the bot got", () => {
    render(<StepGiven step={job.steps[2]} />);
    fireEvent.click(screen.getByText("What this bot was given"));
    expect(screen.getByTestId("job-step-given-prompt")).toHaveTextContent(
      "Triage handed you this job.",
    );
  });
});
