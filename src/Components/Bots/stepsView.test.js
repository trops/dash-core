import { stepTextsOf, readStepTexts, stepFields } from "./stepsView";

describe("a bot's setup, teardown and always in its form (DASH-221)", () => {
  const setup = [{ name: "found", tool: "Jira › searchJiraIssuesUsingJql" }];

  it("shows each list as JSON, blank when there's none", () => {
    const t = stepTextsOf({ setup });
    expect(JSON.parse(t.setup)).toEqual(setup);
    expect(t.teardown).toBe("");
  });

  it("reads the texts back, a blank one as none", () => {
    const r = readStepTexts({ setup: JSON.stringify(setup), teardown: " " });
    expect(r.error).toBeNull();
    expect(r.lists).toEqual({ setup, teardown: null, always: null });
  });

  it("says when a text isn't a list of steps", () => {
    expect(readStepTexts({ setup: "{ nope" }).error).toMatch(
      /Setup isn't valid JSON/,
    );
    expect(readStepTexts({ always: '{"name":"x"}' }).error).toMatch(
      /Always must be a list of steps/,
    );
  });

  it("saves nothing for a bot that never had steps, and keeps them while the text is broken", () => {
    const blank = { setup: "", teardown: "", always: "" };
    expect(stepFields(blank, readStepTexts(blank), {})).toEqual({});
    const broken = { setup: "[", teardown: "", always: "" };
    expect(stepFields(broken, readStepTexts(broken), { setup })).toEqual({
      setup,
      teardown: null,
      always: null,
    });
  });
});
