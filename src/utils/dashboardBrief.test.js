import {
  briefChanged,
  briefMarkdown,
  briefPrompt,
  briefPromptFor,
  briefToEdit,
  briefTokens,
  checksOn,
  cleanBrief,
  ruleLines,
} from "./dashboardBrief";

// The DashboardBrief board's brief (DASH-316).
const BOARD = {
  goal: "Ship Dash bug fixes from the DASH backlog: small, tested pull requests that John reviews and merges.",
  rules:
    "One ticket per pull request, branch fix/DASH-123-short-name.\nBugs go under epic DASH-238.\nNever merge or release: John does that.\nEvery UI change carries a screenshot from Dash Test.",
  checks: [
    { id: "ci.green", label: "CI is green", on: true },
    { id: "pr.links-ticket", label: "PR links its ticket", on: true },
    { id: "jira.status = Review", label: "Ticket is in Review", on: true },
    {
      id: "pr.no-open-threads",
      label: "No unresolved review comments",
      on: false,
    },
    {
      id: "diff.within-plan",
      label: "Only files the plan named changed",
      on: false,
    },
  ],
};

describe("cleanBrief", () => {
  it("keeps the goal, rules and checks", () => {
    expect(cleanBrief(BOARD)).toEqual(BOARD);
  });
  it("is null when the brief says nothing", () => {
    expect(cleanBrief(null)).toBeNull();
    expect(cleanBrief({ goal: "  ", rules: "", checks: [] })).toBeNull();
  });
  it("drops empty and repeated checks; a check is on unless turned off", () => {
    expect(
      cleanBrief({
        checks: [
          { id: "ci.green", label: "CI is green" },
          { id: "ci.green", label: "again" },
          {},
          { label: "Only a label" },
        ],
      }).checks,
    ).toEqual([
      { id: "ci.green", label: "CI is green", on: true },
      { id: "Only a label", label: "Only a label", on: true },
    ]);
  });
  it("caps what's kept", () => {
    const b = cleanBrief({ goal: "x".repeat(5000) });
    expect(b.goal.length).toBe(2000);
  });
});

describe("the brief as a file (As a file)", () => {
  it("is the board's Markdown: Goal, House rules, Done when (dash-check), checks that are on", () => {
    expect(briefMarkdown("Code Factory", BOARD)).toBe(
      [
        "# Code Factory",
        "",
        "## Goal",
        BOARD.goal,
        "",
        "## House rules",
        "- One ticket per pull request, branch fix/DASH-123-short-name.",
        "- Bugs go under epic DASH-238.",
        "- Never merge or release: John does that.",
        "- Every UI change carries a screenshot from Dash Test.",
        "",
        "## Done when (dash-check)",
        "- [x] ci.green",
        "- [x] pr.links-ticket",
        "- [x] jira.status = Review",
      ].join("\n"),
    );
  });
  it("leaves out empty sections", () => {
    expect(briefMarkdown("Probe", { goal: "Look around." })).toBe(
      "# Probe\n\n## Goal\nLook around.",
    );
  });
  it("reads rules typed as a list", () => {
    expect(ruleLines("- a\n\n* b\n• c\nd")).toEqual(["a", "b", "c", "d"]);
  });
  it("counts the checks that are on", () => {
    expect(checksOn(BOARD).map((c) => c.id)).toEqual([
      "ci.green",
      "pr.links-ticket",
      "jira.status = Review",
    ]);
  });
});

describe("what a bot is told", () => {
  it("the brief in its prompt, fenced, with the file", () => {
    const p = briefPrompt("Code Factory", BOARD);
    expect(p).toMatch(
      /^This dashboard's brief\. Every bot on its team reads it/,
    );
    expect(p).toContain(
      `<dashboard_brief>\n${briefMarkdown("Code Factory", BOARD)}\n</dashboard_brief>`,
    );
  });
  it("nothing without a brief", () => {
    expect(briefPrompt("Code Factory", null)).toBeNull();
    expect(briefPromptFor({ name: "Probe" })).toBeNull();
    expect(briefPromptFor(null)).toBeNull();
  });
  it("from a dashboard: its name and brief", () => {
    expect(briefPromptFor({ name: "Code Factory", brief: BOARD })).toBe(
      briefPrompt("Code Factory", BOARD),
    );
  });
  it("about how many tokens it takes", () => {
    expect(briefTokens("x".repeat(1400))).toBe("~350 tokens");
    expect(briefTokens("short")).toBe("~10 tokens");
  });
});

describe("editing", () => {
  it("starts from what's kept, or empty", () => {
    expect(briefToEdit(undefined)).toEqual({ goal: "", rules: "", checks: [] });
    const e = briefToEdit(BOARD);
    e.checks[0].on = false;
    expect(BOARD.checks[0].on).toBe(true);
  });
  it("knows when it changed", () => {
    expect(briefChanged(briefToEdit(BOARD), BOARD)).toBe(false);
    expect(briefChanged({ ...BOARD, goal: "New" }, BOARD)).toBe(true);
    expect(briefChanged({ goal: "", rules: "", checks: [] }, null)).toBe(false);
  });
});
