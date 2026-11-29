/**
 * jobReuseView.test.js — a job run again shows what it reused (DASH-185):
 * a reused step's line, reused steps in a row folded to one, the try's
 * header saying where real work restarted, and the reuse in its log.
 */
import {
  feedLines,
  foldReused,
  jobLogRows,
  reusedText,
  thisTryParts,
} from "./jobLogView";

const reusedStep = (id, botName, o = {}) => ({
  id,
  botId: id,
  botName,
  status: "done",
  summary: "Did it.",
  reused: { fromTry: 1, checks: [{ name: "c", pass: true }] },
  ...o,
});

describe("a job run again (DASH-185)", () => {
  it("a reused step says it's reused, from which try", () => {
    const [row] = jobLogRows({ steps: [reusedStep("tb", "Ticket Bot")] });
    expect(row.sub).toBe("Reused from try 1 · checks passed again");
    expect(row.reused).toBe(1);
    expect(reusedText({ fromTry: 2, noChecks: true })).toBe(
      "Reused from try 2 · no checks, its handoff reused",
    );
    expect(reusedText(null)).toBe("");
  });

  it("reused steps in a row fold to one line; one alone stays its own row", () => {
    const job = {
      status: "running",
      steps: [
        reusedStep("tb", "Ticket Bot"),
        reusedStep("tr", "Triage"),
        reusedStep("pl", "Planner"),
        { id: "pr", botId: "pr", botName: "PR Bot", status: "running" },
        reusedStep("rp", "Reporter"),
      ],
    };
    const rows = foldReused(jobLogRows(job));
    expect(rows.map((r) => r.label)).toEqual([
      "Ticket Bot, Triage, Planner",
      "PR Bot",
      "Reporter",
    ]);
    expect(rows[0]).toMatchObject({
      folded: true,
      state: "done",
      sub: "Reused from try 1 · checks passed again",
    });
    expect(rows[2].step.id).toBe("rp");
  });

  it("the try's header says where real work restarted", () => {
    const job = {
      try: 2,
      tries: [{ try: 1 }],
      restartedAt: "2026-11-29T08:21:00",
      steps: [reusedStep("tb", "Ticket Bot"), reusedStep("tr", "Triage")],
      realFrom: { botName: "PR Bot" },
      rerunNote: "Token fixed",
    };
    expect(thisTryParts(job, { time: () => "08:21" })).toEqual([
      "Try 2",
      "run again at 08:21",
      "real work restarted at PR Bot (2 bots reused before it)",
      'your note: "Token fixed"',
    ]);
    expect(
      thisTryParts({
        ...job,
        realFrom: null,
        rerunNote: "",
        restartedAt: null,
      }),
    ).toEqual(["Try 2", "2 bots reused so far"]);
    expect(thisTryParts({ try: 3, steps: [], startOver: true })).toEqual([
      "Try 3",
      "started over: every bot runs for real",
    ]);
  });

  it("its log says Dash checks the earlier work again, and that it was reused", () => {
    const lines = feedLines([
      { type: "start", role: "recheck", who: "Planner", told: "Plan it" },
      { type: "check", checkId: "c1", name: "Plan names the cause" },
      {
        type: "check-end",
        checkId: "c1",
        name: "Plan names the cause",
        pass: true,
      },
      {
        type: "reuse",
        who: "Planner",
        text: "Reused from try 1 · checks passed again",
      },
    ]);
    expect(lines.map((l) => [l.kind, l.text])).toEqual([
      ["told", "Dash checks Planner's earlier work again"],
      ["check", "Running check: Plan names the cause…"],
      ["check-end", "✓ Plan names the cause passed"],
      ["reuse", "Reused from try 1 · checks passed again"],
    ]);
    expect(lines[3].tone).toBe("ok");
  });
});
