import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { DashboardBrief } from "./DashboardBrief";
import { WorkflowComplete } from "./WorkflowComplete";
import {
  briefBots,
  findBots,
  firstShown,
  skillsLine,
  soulLine,
  stepText,
  taskLine,
} from "./briefModel";
import { lineSteps } from "./workflowModel";

jest.mock("../../../ComponentManager", () => ({
  ComponentManager: { config: jest.fn().mockReturnValue(null) },
}));

// The DashboardBrief board (DASH-316): "Code Factory brief", the workflow
// Fix DASH bugs with Triage (1) → check → Planner (3) → you approve →
// Coder (5) → check → Reviewer (7).
const bot = (id, name, extra = {}) => ({
  id,
  name,
  instructions: `# ${name}\n\nWorks.`,
  ...extra,
});
const TRIAGE = bot("t", "Triage", {
  instructions: "Labels, sizes and routes new tickets.",
  skills: ["ticket-sizing"],
  checks: { steps: [{ kind: "check", name: "size" }] },
});
const PLANNER = bot("p", "Planner", {
  checks: { steps: [{ kind: "you", name: "You approve the plan" }] },
});
const CODER = bot("c", "Coder", {
  checks: { steps: [{ kind: "check", name: "Lint passes" }] },
});
const REVIEWER = bot("r", "Reviewer", {
  instructions: "Reviews pull requests and approves or asks for changes.",
  skills: ["code-review-checklist"],
});
const STEPS = lineSteps([TRIAGE, PLANNER, CODER, REVIEWER]);
const BRIEF = {
  goal: "Ship Dash bug fixes.",
  rules: "One ticket per pull request.\nNever merge.",
  checks: [
    { id: "ci.green", label: "CI is green", on: true },
    {
      id: "pr.no-open-threads",
      label: "No unresolved review comments",
      on: false,
    },
  ],
};
const WS = { id: 1, name: "Code Factory", brief: BRIEF };

function renderBrief(over = {}) {
  const onSave = over.onSave || jest.fn().mockResolvedValue({});
  const onClose = jest.fn();
  render(
    <DashboardBrief
      workspace={over.workspace || WS}
      steps={STEPS}
      workflowName="Fix DASH bugs"
      onSave={onSave}
      onClose={onClose}
    />,
  );
  return { onSave, onClose };
}

describe("briefModel", () => {
  it("the workflow's bots with their step numbers", () => {
    expect(briefBots(STEPS).map((b) => [b.name, b.step, b.av])).toEqual([
      ["Triage", 1, "Tr"],
      ["Planner", 2, "Pl"],
      ["Coder", 3, "Co"],
      ["Reviewer", 4, "Re"],
    ]);
    const bots = briefBots(STEPS);
    expect(stepText(bots[3], "Fix DASH bugs")).toBe("step 4 of Fix DASH bugs");
    expect(firstShown(bots)).toBe("r");
    expect(findBots(bots, "plan").map((b) => b.name)).toEqual(["Planner"]);
  });
  it("the layers: SOUL.md's first line, the task, the skills", () => {
    const bots = briefBots(STEPS);
    expect(soulLine(REVIEWER)).toBe(
      "Reviews pull requests and approves or asks for changes.",
    );
    expect(soulLine(PLANNER)).toBe("Planner");
    expect(soulLine({})).toBe("No SOUL.md yet.");
    expect(taskLine(bots[0], bots)).toMatch(/^The job's task/);
    expect(taskLine(bots[3], bots)).toBe("What Coder hands on when it's done.");
    expect(skillsLine(REVIEWER)).toBe("code-review-checklist");
    expect(skillsLine(PLANNER)).toBe("None");
  });
});

describe("the brief window (sections)", () => {
  it("is titled with the dashboard, with Sections | As a file and Close", () => {
    const { onClose } = renderBrief();
    expect(screen.getByText("Code Factory brief")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Sections" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(
      screen.getByRole("radio", { name: "As a file" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("Close"));
    expect(onClose).toHaveBeenCalled();
  });
  it("Goal, House rules and the done checks, each on or off", () => {
    renderBrief();
    expect(screen.getByLabelText("Goal")).toHaveValue("Ship Dash bug fixes.");
    expect(screen.getByLabelText("House rules")).toHaveValue(
      "One ticket per pull request.\nNever merge.",
    );
    const checks = screen.getByTestId("brief-checks");
    expect(within(checks).getByLabelText("CI is green")).toBeChecked();
    expect(
      within(checks).getByLabelText("No unresolved review comments"),
    ).not.toBeChecked();
    expect(within(checks).getByText("ci.green")).toBeInTheDocument();
    expect(screen.getByText("+ Add check")).toBeInTheDocument();
  });
  it("Goal and House rules have no placeholder text (the board has none)", () => {
    renderBrief({ workspace: { id: 2, name: "Probe" } });
    expect(screen.getByLabelText("Goal")).not.toHaveAttribute("placeholder");
    expect(screen.getByLabelText("House rules")).not.toHaveAttribute(
      "placeholder",
    );
  });
  it("Save brief saves what changed; Discard puts it back", async () => {
    const { onSave, onClose } = renderBrief();
    expect(screen.getByText("Save brief")).toBeDisabled();
    fireEvent.click(
      within(screen.getByTestId("brief-checks")).getByLabelText(
        "No unresolved review comments",
      ),
    );
    fireEvent.click(screen.getByText("Discard"));
    expect(screen.getByText("Save brief")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Goal"), {
      target: { value: "Ship small fixes." },
    });
    fireEvent.click(screen.getByText("+ Add check"));
    fireEvent.change(screen.getByLabelText("What it checks"), {
      target: { value: "PR links its ticket" },
    });
    fireEvent.change(screen.getByLabelText("dash-check id"), {
      target: { value: "pr.links-ticket" },
    });
    fireEvent.click(screen.getByText("Add"));
    fireEvent.click(screen.getByText("Save brief"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledWith({
      goal: "Ship small fixes.",
      rules: "One ticket per pull request.\nNever merge.",
      checks: [
        ...BRIEF.checks,
        { id: "pr.links-ticket", label: "PR links its ticket", on: true },
      ],
    });
  });
  it("a save that fails stays open and says why", async () => {
    const { onClose } = renderBrief({
      onSave: jest.fn().mockResolvedValue({ error: "Couldn't save." }),
    });
    fireEvent.change(screen.getByLabelText("Goal"), {
      target: { value: "x" },
    });
    fireEvent.click(screen.getByText("Save brief"));
    expect(await screen.findByText("Couldn't save.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("the brief window (as-a-file)", () => {
  it("shows the brief as the file a bot gets", () => {
    renderBrief();
    fireEvent.click(screen.getByRole("radio", { name: "As a file" }));
    expect(screen.getByTestId("brief-file").textContent).toBe(
      "# Code Factory\n\n## Goal\nShip Dash bug fixes.\n\n## House rules\n- One ticket per pull request.\n- Never merge.\n\n## Done when (dash-check)\n- [x] ci.green",
    );
    expect(screen.queryByLabelText("Goal")).toBeNull();
  });
});

describe("What a bot sees when a job starts (bot-menu)", () => {
  it("the line's last bot first, with its four layers", () => {
    renderBrief();
    expect(
      screen.getByText("What a bot sees when a job starts"),
    ).toBeInTheDocument();
    const pick = screen.getByTestId("brief-bot-pick");
    // The board's `.bbtn`: one button, the name and its step on one line
    // (one span), ▾ inside the box after it.
    expect(pick.tagName).toBe("BUTTON");
    expect(screen.getByTestId("brief-bot-pick-line").textContent).toBe(
      "Reviewer · step 4 of Fix DASH bugs",
    );
    expect(pick.textContent).toBe("ReReviewer · step 4 of Fix DASH bugs▾");
    expect(pick.lastElementChild.textContent).toBe("▾");
    const layers = screen.getAllByTestId("brief-layer");
    expect(layers.map((l) => l.textContent)).toEqual([
      "1 · Its SOUL.mdReviews pull requests and approves or asks for changes.",
      "2 · This brief~40 tokensGoal and house rules.",
      "3 · The taskWhat Coder hands on when it's done.",
      "Skillscode-review-checklist",
    ]);
  });
  it("its menu: Find a bot and the workflow's bots; picking one shows it", () => {
    renderBrief();
    fireEvent.click(screen.getByTestId("brief-bot-pick"));
    const menu = screen.getByTestId("brief-bot-menu");
    expect(within(menu).getByLabelText("Find a bot")).toBeInTheDocument();
    expect(
      within(menu)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["TrTriage", "PlPlanner", "CoCoder", "ReReviewer"]);
    fireEvent.change(within(menu).getByLabelText("Find a bot"), {
      target: { value: "tri" },
    });
    fireEvent.click(within(menu).getByText("Triage"));
    expect(screen.queryByTestId("brief-bot-menu")).toBeNull();
    expect(screen.getByTestId("brief-bot-pick-line").textContent).toBe(
      "Triage · step 1 of Fix DASH bugs",
    );
    expect(screen.getAllByTestId("brief-layer")[2].textContent).toMatch(
      /The job's task/,
    );
  });
});

describe("Workflow › Workflow complete: the brief's done checks", () => {
  it("lists the checks that are on, with Change in the brief", () => {
    const onOpenBrief = jest.fn();
    render(
      <WorkflowComplete
        workspace={WS}
        onAddActivity={() => {}}
        onOpenBrief={onOpenBrief}
      />,
    );
    expect(screen.getByText("Done when these pass")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("workflow-done"))
        .getAllByTestId("status-badge")
        .map((b) => b.textContent),
    ).toEqual(["CI is green"]);
    fireEvent.click(screen.getByText("Change in the brief"));
    expect(onOpenBrief).toHaveBeenCalled();
  });
  it("no brief link where the brief can't be saved", () => {
    render(<WorkflowComplete workspace={WS} onAddActivity={() => {}} />);
    expect(screen.queryByText("Change in the brief")).toBeNull();
  });
});
