/**
 * jobSequence: a job told top to bottom, like a bot's own run (John's
 * drawing 27, 2026-12-28). The first job is his job #40.
 */
import { partsOf, sequenceOf, startOf } from "./jobSequence";
import { goalInFilter, goalRowWord, jobsAndRuns } from "./jobScreenView";

const at = (m, s = 0) => new Date(2026, 11, 28, 10, m, s).toISOString();
const row = (step) => ({ step, name: step.botName, text: "" });
const told = (job, rows) =>
  sequenceOf(job, rows).map((x) => {
    if (x.kind === "ahead") return `${x.row.name} to come`;
    if (x.kind === "step")
      return `${x.row.name}${x.next ? ` → ${x.next}` : ""}`;
    const s = startOf(job, x);
    return s ? `${s.who}${s.did}` : null;
  });

const lead = {
  id: "l",
  botId: "lead",
  botName: "Lead",
  status: "done",
  why: { kind: "you" },
  startedAt: at(10),
  endedAt: at(11, 36),
};
const lister = {
  id: "s",
  botId: "lister",
  botName: "Succinct Lister",
  status: "done",
  why: { kind: "asked", by: "Lead" },
  startedAt: at(10, 20),
  endedAt: at(11, 22),
};

test("a lead that asked a bot finishes after it", () => {
  const job = { leadId: "lead", startedBy: { kind: "you" } };
  expect(told(job, [row(lead), row(lister)])).toEqual([
    "You asked Lead",
    "Lead asked Succinct Lister",
    "Succinct Lister → Lead",
    "Lead",
  ]);
});

test("a chain: each hands on to the next, then the bots to come", () => {
  const job = { startedBy: { kind: "trigger" } };
  const a = { id: "a", botId: "a", botName: "Triage", status: "done" };
  const b = { ...a, id: "b", botId: "b", botName: "Planner" };
  b.why = { kind: "handon", by: "Triage" };
  expect(told(job, [row(a), row(b), { step: null, name: "Coder" }])).toEqual([
    "An event started Triage",
    "Triage → Planner",
    null,
    "Planner → Coder",
    "Coder to come",
  ]);
});

test("a bot you sent back still got its work from the one before", () => {
  const job = { leadId: "lead", startedBy: { kind: "trigger" } };
  const a = { id: "a", botId: "a", botName: "Triage", status: "done" };
  const b = { id: "b", botId: "b", botName: "Planner", why: { kind: "you" } };
  expect(told(job, [row(a), row(b)])[1]).toBe("Triage → Planner");
  // Two turns with the lead don't hand on to each other.
  expect(told(job, [row(lead), row({ ...lead, id: "l2" })])[1]).toBe("Lead");
});

const goal = (history, task = {}) => ({
  id: "g",
  createdAt: Date.parse(at(10)),
  flow: {
    kind: "bot-checks",
    botId: "lister",
    steps: [
      { id: "step_work", name: "Succinct Lister" },
      { id: "c", kind: "check", name: "Handoff" },
    ],
  },
  tasks: [{ id: "t", status: "done", stepId: "c", history, ...task }],
});
const answer = (s) => ({ stepId: "step_work", status: "passed", at: s });
const check = (status) => ({ stepId: "c", status, summary: "No handoff" });

test("its tries, the check that failed, the one that passed, handed on", () => {
  const parts = partsOf(
    lister,
    goal([answer(1), check("failed"), answer(2), check("passed")]),
  );
  expect(parts.map((p) => p.type)).toEqual([
    "try",
    "failed",
    "try",
    "passed",
    "now",
  ]);
  // Its whole log opens from its latest try.
  expect(parts.map((p) => !!p.log)).toEqual([false, false, true, false, false]);
  expect(parts[4].words).toBe("Passed and handed on");
});

test("redoing its work after your answer: trying again, not checking", () => {
  const g = goal([answer(1)], { status: "new", stepId: "step_work" });
  const row = partsOf({ ...lister, status: "checking" }, g).pop();
  expect(row.words).toBe("is trying again, try 2");
  // What it said before is old: the row doesn't repeat it.
  expect(row).toMatchObject({ type: "work", log: true, again: true });
});

test("a job that ended closes its finished runs: they still passed", () => {
  const g = { ...goal([answer(1), check("passed")]), closed: true };
  expect(partsOf(lister, g).pop().words).toBe("Passed and handed on");
});

test("a run's row says how long it took, from its run's start", () => {
  const g = { ...goal([answer(1)]), status: "done" };
  g.updatedAt = Date.parse(at(12));
  expect(goalRowWord(g)).toBe("Done");
  expect(goalRowWord({ ...g, startedAt: Date.parse(at(10)) })).toBe(
    "Done · 2 min",
  );
});

test("one row opens its log in every state, with or without checks", () => {
  const states = [
    ["running", null],
    ["skipped", null],
    ["failed", null],
    ["needs-you", null],
    ["running", goal([], { status: "claimed", stepId: "step_work" })],
    [
      "running",
      goal([answer(1), check("failed")], {
        status: "claimed",
        stepId: "step_work",
      }),
    ],
    ["checking", goal([answer(1)], { status: "built" })],
    ["needs-you", goal([answer(1)], { status: "ready" })],
    ["needs-you", goal([answer(1), check("failed")], { status: "needs-you" })],
    ["stopped", goal([answer(1)], { status: "built" })],
    ["failed", goal([answer(1), check("failed")], { status: "closed" })],
  ];
  for (const [status, g] of states) {
    const parts = partsOf({ ...lister, status }, g);
    expect([status, parts.filter((p) => p.log).length]).toEqual([status, 1]);
  }
});

test("a bot's own run sits among the jobs by when it started; needs you first", () => {
  const jobs = [
    { id: "j40", status: "done", createdAt: at(10) },
    { id: "j38", status: "needs-you", createdAt: at(1) },
  ];
  const runs = [
    { id: "g1", status: "done", createdAt: Date.parse(at(5)) },
    { id: "g2", status: "done", createdAt: Date.parse(at(20)) },
  ];
  expect(jobsAndRuns(jobs, runs).map((x) => x.id)).toEqual([
    "j38",
    "g2",
    "j40",
    "g1",
  ]);
});

test("Show: Failed has the runs that failed; Done doesn't", () => {
  const failed = {
    ...goal([check("failed"), { status: "close", failed: true, by: "you" }]),
    status: "closed",
  };
  expect(goalInFilter(failed, "failed")).toBe(true);
  expect(goalInFilter(failed, "done")).toBe(false);
});
