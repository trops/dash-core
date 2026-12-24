/**
 * DASH-349 (the owner's design) — the Workflow's Dry run window: every
 * step in order with a box, what each included bot step needs for this
 * run, the first step's input required, the team's kept answers filled
 * in, and Start dry run calling bots.dryRun with the answers.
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
import { DryRunModal } from "./DryRunModal";
import { lineSteps } from "./workflowModel";
import { dryRunArgs, dryRunRows, stepIdOf } from "./dryRunView";

const triage = {
  id: "triage",
  name: "Triage",
  checks: {
    steps: [{ id: "step_c1", kind: "check", name: "Ticket has a size" }],
  },
};
const coder = {
  id: "coder",
  name: "Coder",
  checks: {
    steps: [
      {
        id: "step_c1",
        kind: "you",
        name: "You approve the plan",
        when: "{approvePlans}",
      },
    ],
  },
};
const reviewer = { id: "reviewer", name: "Reviewer" };
const steps = lineSteps([triage, coder, reviewer]);

const groups = [
  {
    botId: "triage",
    name: "Triage",
    items: [
      {
        key: "tracker:tickets",
        kind: "tracker",
        label: "Tickets: Jira",
        ok: true,
        text: "Jira is connected",
      },
      // Its ticket source's value: the work-on pick, not a value row.
      {
        key: "tracker-value:tickets",
        kind: "setting",
        label: "Tracker",
        ok: true,
        text: "Jira · DASH",
        setting: "tickets",
        type: "tracker",
      },
      {
        key: "setting:workRoot",
        kind: "setting",
        label: "Work folder",
        ok: true,
        text: "~/Code",
        setting: "workRoot",
        type: "folder",
      },
    ],
    fails: 0,
  },
  {
    botId: "coder",
    name: "Coder",
    items: [
      {
        key: "setting:repoUrl",
        kind: "setting",
        label: "Repository URL",
        ok: false,
        text: "Empty",
        setting: "repoUrl",
        type: "url",
      },
    ],
    fails: 1,
  },
  {
    botId: "reviewer",
    name: "Reviewer",
    items: [
      {
        key: "provider:GitHub",
        kind: "provider",
        label: "GitHub",
        ok: false,
        text: "Isn't working",
      },
    ],
    fails: 1,
  },
];
const teamSettings = {
  workflowName: "Fix DASH bugs",
  declared: [
    {
      name: "approvePlans",
      label: "Approve plans",
      type: "boolean",
      default: false,
    },
  ],
  values: { approvePlans: true },
};

const draw = (props = {}) => {
  const onClose = jest.fn();
  render(
    <DryRunModal
      workspace={{ id: 7, name: "Code Factory" }}
      wfName="Fix DASH bugs"
      steps={steps}
      groups={groups}
      teamSettings={teamSettings}
      onClose={onClose}
      {...props}
    />,
  );
  return { onClose };
};
const row = (id) => screen.getByTestId(`dry-run-step-${id}`);
const box = (n, name) =>
  screen.getByRole("checkbox", {
    // Only bots are numbered (AC18).
    name: n ? `Run step ${n}: ${name}` : `Run ${name}`,
  });
const startBtn = () => screen.getByRole("button", { name: "Start dry run" });

beforeEach(() => {
  window.mainApi = {
    bots: {
      dryRun: jest.fn(async () => ({ jobId: "job_1", botId: "triage" })),
    },
  };
});

describe("the Dry run window (DASH-349)", () => {
  it("lists every step in order, all on, with what each bot step needs", () => {
    draw();
    expect(screen.getByText("Dry run · Fix DASH bugs")).toBeInTheDocument();
    expect(
      screen.getByText(/Nothing leaves this computer: comments, pushes, PRs/),
    ).toBeInTheDocument();
    const ids = screen
      .getAllByRole("listitem")
      .map((el) => el.getAttribute("data-testid"));
    expect(ids).toEqual([
      "dry-run-step-triage",
      "dry-run-step-triage:step_c1",
      "dry-run-step-coder",
      "dry-run-step-coder:step_c1",
      "dry-run-step-reviewer",
    ]);
    expect(box(1, "Triage")).toBeChecked();
    expect(box(null, "Ticket has a size")).toBeChecked();
    expect(box(null, "You approve the plan")).toBeChecked();
    // Its bot needs setup a run can't give: it can't be included.
    expect(box(3, "Reviewer")).not.toBeChecked();
    expect(box(3, "Reviewer")).toBeDisabled();
    expect(row("reviewer")).toHaveTextContent("Needs setup");
    // The first bot step: what it works on, a ticket since it has a source.
    const first = within(row("triage"));
    expect(first.getByText("What should it work on?")).toBeInTheDocument();
    expect(first.getByLabelText("What it works on")).toHaveValue("ticket");
    // A value that's set shows read-only.
    expect(
      screen.getByTestId("dry-run-value-triage-workRoot"),
    ).toHaveTextContent("Work folder~/Code");
    // Its ticket source isn't a value: the work-on pick covers it.
    expect(screen.queryByTestId("dry-run-value-triage-tickets")).toBeNull();
    // A later step: the handoff, its empty value, its option.
    const second = within(row("coder"));
    expect(second.getByText("Gets Triage's handoff.")).toBeInTheDocument();
    expect(second.getByLabelText("Repository URL")).toHaveValue("");
    expect(second.getByLabelText("Approve plans")).toHaveValue("on");
    // It turns a stop on: Ask me / Auto-approve.
    expect(
      within(second.getByLabelText("Approve plans"))
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Ask me", "Auto-approve"]);
    expect(
      screen.getByText("4 of 5 steps · your answers are kept for next time"),
    ).toBeInTheDocument();
  });

  it("an unchecked step is skipped; the next bot step becomes the first", () => {
    draw();
    fireEvent.click(box(1, "Triage"));
    expect(row("triage")).toHaveAttribute("data-included", "false");
    expect(row("triage")).toHaveTextContent("skipped");
    // Its check can't run without it.
    expect(box(null, "Ticket has a size")).toBeDisabled();
    expect(row("triage:step_c1")).toHaveTextContent("skipped");
    // Coder now takes the input: no ticket source, so Link or Text.
    const first = within(row("coder"));
    expect(first.getByText("What should it work on?")).toBeInTheDocument();
    expect(first.getByLabelText("What it works on")).toHaveValue("text");
    expect(
      within(first.getByLabelText("What it works on"))
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Link", "Text"]);
    expect(
      screen.getByText("2 of 5 steps · your answers are kept for next time"),
    ).toBeInTheDocument();
    fireEvent.click(box(null, "You approve the plan"));
    expect(row("coder:step_c1")).toHaveTextContent("skipped");
    fireEvent.click(box(1, "Triage"));
    expect(row("triage")).toHaveAttribute("data-included", "true");
  });

  it("Start dry run needs what the first step works on", () => {
    draw();
    expect(startBtn()).toBeDisabled();
    expect(
      screen.getByText("Say what the first step works on."),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("What should it work on?"), {
      target: { value: "DASH-12" },
    });
    expect(startBtn()).not.toBeDisabled();
    // With no bot step left, there's nothing to run.
    fireEvent.click(box(1, "Triage"));
    fireEvent.click(box(2, "Coder"));
    expect(startBtn()).toBeDisabled();
    expect(screen.getByText("Include a bot step.")).toBeInTheDocument();
  });

  it("fills in the team's kept answers", () => {
    draw({
      teamSettings: {
        ...teamSettings,
        dryRun: {
          skip: ["coder:step_c1"],
          input: { kind: "link", text: "https://example.com/t/1" },
          values: { repoUrl: "https://github.com/a/b", approvePlans: false },
        },
      },
    });
    expect(box(null, "You approve the plan")).not.toBeChecked();
    expect(screen.getByLabelText("What it works on")).toHaveValue("link");
    expect(screen.getByLabelText("What should it work on?")).toHaveValue(
      "https://example.com/t/1",
    );
    expect(screen.getByLabelText("Repository URL")).toHaveValue(
      "https://github.com/a/b",
    );
    expect(screen.getByLabelText("Approve plans")).toHaveValue("off");
    expect(startBtn()).not.toBeDisabled();
  });

  it("Start dry run calls bots.dryRun with the answers, closes and opens its job", async () => {
    const opened = jest.fn();
    window.addEventListener("dash:open-page", opened);
    try {
      const { onClose } = draw();
      fireEvent.change(screen.getByLabelText("What should it work on?"), {
        target: { value: " DASH-12 " },
      });
      fireEvent.change(screen.getByLabelText("Repository URL"), {
        target: { value: "https://github.com/a/b" },
      });
      fireEvent.change(screen.getByLabelText("Approve plans"), {
        target: { value: "off" },
      });
      await act(async () => {
        fireEvent.click(startBtn());
      });
      expect(window.mainApi.bots.dryRun).toHaveBeenCalledWith(7, {
        skip: ["reviewer"],
        input: { kind: "ticket", text: "DASH-12" },
        values: { repoUrl: "https://github.com/a/b", approvePlans: false },
      });
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(opened).toHaveBeenCalled();
      expect(opened.mock.calls[0][0].detail).toEqual({
        page: "jobs",
        jobId: "job_1",
      });
    } finally {
      window.removeEventListener("dash:open-page", opened);
    }
  });

  it("an error from the engine stays in the window", async () => {
    window.mainApi.bots.dryRun = jest.fn(async () => ({
      error: "Include a bot step to run.",
    }));
    const { onClose } = draw();
    fireEvent.change(screen.getByLabelText("What should it work on?"), {
      target: { value: "DASH-12" },
    });
    await act(async () => {
      fireEvent.click(startBtn());
    });
    expect(screen.getByText("Include a bot step to run.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Cancel closes without starting", () => {
    const { onClose } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(window.mainApi.bots.dryRun).not.toHaveBeenCalled();
  });
});

describe("dryRunView", () => {
  it("a check's id falls back as the engine's does", () => {
    const b = { id: "x", checks: { steps: [{ kind: "check" }] } };
    expect(stepIdOf(lineSteps([b])[1])).toBe("x:step_c1");
  });

  it("dryRunArgs sends only the empty values of included bots", () => {
    const rows = dryRunRows({ steps, groups, skip: ["coder"], teamSettings });
    expect(
      dryRunArgs(rows, {
        input: { kind: "text", text: "Do it" },
        values: { repoUrl: "https://x", workRoot: "/tmp" },
      }),
    ).toEqual({
      skip: ["coder", "coder:step_c1", "reviewer"],
      input: { kind: "text", text: "Do it" },
      values: {},
    });
  });
});
