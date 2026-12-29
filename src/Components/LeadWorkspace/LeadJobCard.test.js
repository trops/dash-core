import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import {
  LeadJobCard,
  LeadJobOffer,
  offerTitle,
  picturesForJob,
  stopNumber,
} from "./LeadJobCard";
import { lineSteps } from "../Bots/Workflow/workflowModel";
import { extractJob } from "../../utils/leadJob";

// The LeadJob board (DASH-316): the lead offers a job on the dashboard's
// workflow and the user starts it from the chat. The lead's words need a
// model, so its states are proved here from the engine's shapes: the
// lead's <job> marker (leadJob.js), the team's bots in hand-on order
// (workflowModel) and the job records Run now makes (useJobs, useGoal).

jest.mock("../../ComponentManager", () => ({
  ComponentManager: { config: jest.fn().mockReturnValue(null) },
}));

// Fix DASH bugs: Triage → ✓ size → Planner → ⏸ you approve plan → Coder →
// ✓ lint, tests — each bot handing on to the next.
const handOn = (from) => ({
  eventType: `bot:local/${from}[${from}].completed`,
  source: { kind: "bot", botId: from, event: "completed" },
});
const TRIAGE = {
  id: "t",
  name: "Triage",
  workspaceId: "1",
  checks: { steps: [{ kind: "check", name: "size" }] },
};
const PLANNER = {
  id: "p",
  name: "Planner",
  workspaceId: "1",
  subscriptions: [handOn("t")],
  checks: { steps: [{ kind: "you", name: "you approve plan" }] },
};
const CODER = {
  id: "c",
  name: "Coder",
  workspaceId: "1",
  subscriptions: [handOn("p")],
  checks: { steps: [{ kind: "check", name: "lint, tests" }] },
};
const DOCS = {
  id: "d",
  name: "Docs",
  workspaceId: "1",
  checks: { steps: [{ kind: "check", name: "every link answers" }] },
};
const LEAD = { id: "l", name: "Planner Lead", role: "lead", workspaceId: "1" };
const LINE = [TRIAGE, PLANNER, CODER];
const STEPS = lineSteps(LINE);

const WORK = extractJob(
  '<job>{"kind":"start","task":"Work on DASH-271","title":"DASH-271","summary":"formatBytes rounds 1023 wrong. Bug, size S."}</job>',
);

describe("ask-work: one clear match", () => {
  it("the workflow and the ticket, the summary, the steps, Start job / Skip Triage / Use another workflow", () => {
    render(
      <LeadJobOffer
        job={WORK}
        workflowName="Fix DASH bugs"
        line={LINE}
        steps={STEPS}
        onStart={() => {}}
      />,
    );
    const card = screen.getByTestId("lead-job-offer");
    expect(within(card).getByText("Fix DASH bugs · DASH-271")).toBeVisible();
    expect(
      within(card).getByText("formatBytes rounds 1023 wrong. Bug, size S."),
    ).toBeVisible();
    expect(screen.getByTestId("lead-job-flow").textContent).toBe(
      "Triage→✓ size→Planner→⏸ you approve plan→Coder→✓ lint, tests",
    );
    expect(
      within(card)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Start job", "Skip Triage", "Use another workflow"]);
  });
  it("Start job starts the first bot; Skip Triage the second; the other asks the lead", () => {
    const onStart = jest.fn();
    const onAnother = jest.fn();
    render(
      <LeadJobOffer
        job={WORK}
        workflowName="Fix DASH bugs"
        line={LINE}
        steps={STEPS}
        onStart={onStart}
        onAnother={onAnother}
      />,
    );
    fireEvent.click(screen.getByText("Start job"));
    expect(onStart).toHaveBeenLastCalledWith("t");
    fireEvent.click(screen.getByText("Skip Triage"));
    expect(onStart).toHaveBeenLastCalledWith("p", null, "Triage");
    fireEvent.click(screen.getByText("Use another workflow"));
    expect(onAnother).toHaveBeenCalled();
  });
});

describe("job-started", () => {
  it("the buttons give way to Started · job #N", () => {
    render(
      <LeadJobOffer
        job={WORK}
        workflowName="Fix DASH bugs"
        line={LINE}
        steps={STEPS}
        started={{ text: "Started · job #14" }}
        onStart={() => {}}
      />,
    );
    expect(screen.getByText("Started · job #14")).toBeInTheDocument();
    expect(screen.queryByText("Start job")).toBeNull();
  });
});

describe("ask-review: several ways in", () => {
  it("one row each; a row starts from its bot", () => {
    const onStart = jest.fn();
    const job = extractJob(
      '<job>{"kind":"choose","task":"Can someone look at PR #1094?","choices":[{"label":"Fix DASH bugs"},{"label":"Fix DASH bugs, from Coder on","from":"Coder"}]}</job>',
    );
    render(
      <LeadJobOffer job={job} line={LINE} steps={STEPS} onStart={onStart} />,
    );
    fireEvent.click(screen.getByText("Fix DASH bugs, from Coder on"));
    expect(onStart).toHaveBeenLastCalledWith(
      "c",
      "Fix DASH bugs, from Coder on",
    );
    fireEvent.click(screen.getByText("Fix DASH bugs"));
    expect(onStart).toHaveBeenLastCalledWith("t", "Fix DASH bugs");
  });
});

describe("ask-docs: nothing in the workflow does it", () => {
  it("the bot and its checks, Run it once and Save as workflow", () => {
    const onStart = jest.fn();
    const onSaveWorkflow = jest.fn();
    const job = extractJob(
      '<job>{"kind":"once","task":"Check our docs for broken links","bot":"Docs"}</job>',
    );
    render(
      <LeadJobOffer
        job={job}
        line={LINE}
        steps={STEPS}
        bots={[...LINE, DOCS]}
        onStart={onStart}
        onSaveWorkflow={onSaveWorkflow}
      />,
    );
    expect(screen.getByTestId("lead-job-flow").textContent).toBe(
      "Docs→✓ every link answers",
    );
    fireEvent.click(screen.getByText("Run it once"));
    expect(onStart).toHaveBeenCalledWith("d");
    fireEvent.click(screen.getByText("Save as workflow"));
    expect(onSaveWorkflow).toHaveBeenCalled();
  });
});

describe("LeadJobCard: reads the team and starts the job as Run now does", () => {
  afterEach(() => {
    delete window.mainApi;
  });
  it("Start job runs the workflow's first bot with the task, then shows the job", async () => {
    const created = new Date(Date.now() + 5000).toISOString();
    const run = jest.fn().mockResolvedValue({ status: "done" });
    window.mainApi = {
      bots: {
        list: jest.fn().mockResolvedValue([LEAD, ...LINE, DOCS]),
        getTeamSettings: jest
          .fn()
          .mockResolvedValue({ workflowName: "Fix DASH bugs" }),
        run,
        listJobs: jest.fn().mockResolvedValue([
          {
            id: "j14",
            number: 14,
            status: "running",
            createdAt: created,
            steps: [],
          },
        ]),
      },
    };
    render(
      <LeadJobCard
        job={WORK}
        workspaceId="1"
        dashboardName="Code Factory"
        onSend={() => {}}
      />,
    );
    expect(
      await screen.findByText("Fix DASH bugs · DASH-271"),
    ).toBeInTheDocument();
    fireEvent.click(await screen.findByText("Start job"));
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith("t", "Work on DASH-271"),
    );
    expect(await screen.findByText("Started · job #14")).toBeInTheDocument();
  });
  it("Start job sends the pictures you gave along (LW-PIC-6)", async () => {
    const run = jest.fn();
    const runWithPictures = jest.fn().mockResolvedValue({ status: "done" });
    window.mainApi = {
      bots: {
        list: jest.fn().mockResolvedValue(LINE),
        listJobs: jest.fn().mockResolvedValue([]),
        run,
        runWithPictures,
      },
    };
    render(<LeadJobCard job={WORK} workspaceId="1" pictures={["pic_a"]} />);
    await screen.findByText("Skip Triage"); // its team is read
    fireEvent.click(screen.getByText("Start job"));
    await waitFor(() =>
      expect(runWithPictures).toHaveBeenCalledWith("t", "Work on DASH-271", [
        "pic_a",
      ]),
    );
    expect(run).not.toHaveBeenCalled();
  });
  it("Use another workflow is a reply to the lead", async () => {
    window.mainApi = {
      bots: { list: jest.fn().mockResolvedValue(LINE) },
    };
    const onSend = jest.fn();
    render(<LeadJobCard job={WORK} workspaceId="1" onSend={onSend} />);
    fireEvent.click(await screen.findByText("Use another workflow"));
    expect(onSend).toHaveBeenCalledWith("Use another workflow");
  });
  it("names the workflow after the dashboard when it has no name", async () => {
    window.mainApi = {
      bots: { list: jest.fn().mockResolvedValue(LINE) },
    };
    render(
      <LeadJobCard job={WORK} workspaceId="1" dashboardName="Code Factory" />,
    );
    expect(
      await screen.findByText("Code Factory · DASH-271"),
    ).toBeInTheDocument();
    expect(offerTitle(null, null)).toBe("Workflow");
  });
});

describe("picturesForJob: the ones you gave for that request (LW-PIC-6)", () => {
  const you = (...files) => ({
    who: "you",
    pictures: files.map((file) => ({ file })),
  });
  const offer = (title) => ({ who: "lead", job: { title } });
  it("yours, also from before the lead asked for sizes", () => {
    const talk = [you("a"), { who: "lead" }, you(), you("b"), offer("Hook")];
    expect(picturesForJob(talk, 4)).toEqual(["a", "b"]);
  });
  it("not another request's; the same one offered again keeps them", () => {
    const talk = [
      you("old"),
      offer("Box"),
      you("a"),
      offer("Hook"),
      you(),
      offer("Hook"),
    ];
    expect(picturesForJob(talk, 5)).toEqual(["a"]);
  });
  it("an offer without a title never counts as the same one", () => {
    const talk = [you("a"), offer(), you("b"), offer()];
    expect(picturesForJob(talk, 3)).toEqual(["b"]);
  });
  it("the newest five, none when there's no offer", () => {
    const talk = [you("1", "2", "3"), you("4", "5", "6"), offer("Hook")];
    expect(picturesForJob(talk, 2)).toEqual(["2", "3", "4", "5", "6"]);
    expect(picturesForJob([you("1")], 0)).toEqual([]);
  });
});
