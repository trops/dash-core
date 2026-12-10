import {
  botNamed,
  extractJob,
  flowFrom,
  startBots,
  withoutJob,
} from "./leadJob";

// The lead's job offers (DASH-316, the LeadJob board): what its answer's
// <job> marker says, read the way AskStep reads it.

const answer = (json, before = "Fix DASH bugs fits this.") =>
  `${before}\n<job>${JSON.stringify(json)}</job>`;

describe("extractJob", () => {
  it("one clear match (ask-work): start, with its task, title and summary", () => {
    expect(
      extractJob(
        answer({
          kind: "start",
          task: "Work on DASH-271",
          title: "DASH-271",
          summary: "formatBytes rounds 1023 wrong. Bug, size S.",
        }),
      ),
    ).toEqual({
      kind: "start",
      task: "Work on DASH-271",
      title: "DASH-271",
      summary: "formatBytes rounds 1023 wrong. Bug, size S.",
    });
  });
  it("several ways in (ask-review): choose, each from a bot or the start", () => {
    expect(
      extractJob(
        answer({
          kind: "choose",
          task: "Look at PR #1094",
          choices: [
            { label: "Fix DASH bugs" },
            { label: "Fix DASH bugs, from Reviewer on", from: "Reviewer" },
            { label: "" },
          ],
        }),
      ).choices,
    ).toEqual([
      { label: "Fix DASH bugs" },
      { label: "Fix DASH bugs, from Reviewer on", from: "Reviewer" },
    ]);
  });
  it("nothing fits (ask-docs): once, with one bot", () => {
    expect(
      extractJob(
        answer({
          kind: "once",
          task: "Check our docs for broken links",
          bot: "Docs",
        }),
      ),
    ).toEqual({
      kind: "once",
      task: "Check our docs for broken links",
      bot: "Docs",
    });
  });
  it("reads a fenced marker too", () => {
    expect(
      extractJob(
        '<job>```json\n{"kind":"start","task":"Work on DASH-271"}\n```</job>',
      ),
    ).toEqual({ kind: "start", task: "Work on DASH-271" });
  });
  it("nothing for a broken or empty offer", () => {
    expect(extractJob("No job here.")).toBeNull();
    expect(extractJob("<job>{not json}</job>")).toBeNull();
    expect(extractJob(answer({ kind: "start" }))).toBeNull();
    expect(extractJob(answer({ kind: "run", task: "x" }))).toBeNull();
    expect(extractJob(answer({ kind: "once", task: "x" }))).toBeNull();
    expect(
      extractJob(answer({ kind: "choose", task: "x", choices: [] })),
    ).toBeNull();
  });
});

describe("withoutJob", () => {
  it("never shows the marker, finished or mid-stream", () => {
    expect(withoutJob(answer({ kind: "start", task: "x" }))).toBe(
      "Fix DASH bugs fits this.",
    );
    expect(withoutJob('Fits.\n<job>{"kind": "st')).toBe("Fits.");
    expect(withoutJob("Fits.\n<jo")).toBe("Fits.");
  });
});

// The fixture's workflow: Triage → ✓ size → Planner → ⏸ you approve plan →
// Coder → ✓ lint (workflowModel.lineSteps' shape).
const TRIAGE = { id: "t", name: "Triage" };
const PLANNER = { id: "p", name: "Planner" };
const CODER = { id: "c", name: "Coder" };
const LINE = [TRIAGE, PLANNER, CODER];
const STEPS = [
  { k: "bot", name: "Triage", botId: "t" },
  { k: "check", name: "size", botId: "t" },
  { k: "bot", name: "Planner", botId: "p" },
  { k: "stop", name: "you approve plan", botId: "p" },
  { k: "bot", name: "Coder", botId: "c" },
  { k: "check", name: "lint", botId: "c" },
];

describe("the workflow on the card", () => {
  it("its steps; from a later bot, the ones before it skipped", () => {
    expect(flowFrom(STEPS).every((s) => !s.skipped)).toBe(true);
    expect(flowFrom(STEPS, "p").map((s) => s.skipped)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });
  it("Start job starts at the first bot (or the one named); Skip starts at the second", () => {
    expect(startBots(LINE, { kind: "start", task: "x" })).toEqual({
      start: TRIAGE,
      skip: PLANNER,
      first: TRIAGE,
    });
    expect(
      startBots(LINE, { kind: "start", task: "x", from: "coder" }).start,
    ).toBe(CODER);
    expect(startBots([TRIAGE], null).skip).toBeNull();
  });
  it("finds a bot by name, any case", () => {
    expect(botNamed(LINE, "PLANNER")).toBe(PLANNER);
    expect(botNamed(LINE, "Docs")).toBeNull();
  });
});
