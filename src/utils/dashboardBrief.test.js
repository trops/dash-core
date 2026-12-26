import {
  briefPrompt,
  briefPromptFor,
  briefText,
  cleanBrief,
} from "./dashboardBrief";

const ASK = "Check my email for important messages.";
// As saved before 2026-12-25 (DASH-316).
const OLD = {
  goal: "Ship Dash bug fixes.",
  rules: "One ticket per pull request.\nNever merge.",
  checks: [
    { id: "ci.green", label: "CI is green", on: true },
    { id: "diff.within-plan", label: "Only planned files", on: false },
  ],
};

describe("cleanBrief", () => {
  it("keeps what you wrote, or null when it says nothing", () => {
    expect(cleanBrief({ goal: `  ${ASK}\n` })).toEqual({ goal: ASK });
    for (const nothing of [null, "x", {}, { goal: "  " }, { checks: [] }])
      expect(cleanBrief(nothing)).toBeNull();
    expect(cleanBrief({ goal: "x".repeat(9000) }).goal).toHaveLength(8000);
  });
  it("an older brief's rules and done checks follow its goal, once", () => {
    const now = cleanBrief(OLD);
    expect(now).toEqual({
      goal: "Ship Dash bug fixes.\n\nOne ticket per pull request.\nNever merge.\n\nWhen it's done:\n- CI is green",
    });
    expect(cleanBrief(now)).toEqual(now);
    expect(briefText({ checks: [{ id: "ci.green" }] })).toBe(
      "When it's done:\n- ci.green",
    );
  });
});

describe("what a bot is told", () => {
  it("your words, fenced", () => {
    const p = briefPrompt("Inbox", { goal: ASK });
    expect(p).toMatch(/^What the user wants from this workflow \("Inbox"\)/);
    expect(p).toContain(`<workflow_brief>\n${ASK}\n</workflow_brief>`);
    expect(briefPromptFor({ name: "Inbox", brief: { goal: ASK } })).toBe(p);
    expect(briefPrompt("Code Factory", OLD)).toContain("Never merge.");
  });
  it("nothing without a brief", () => {
    expect(briefPrompt("Inbox", null)).toBeNull();
    expect(briefPromptFor({ name: "Probe" })).toBeNull();
    expect(briefPromptFor(null)).toBeNull();
  });
});
