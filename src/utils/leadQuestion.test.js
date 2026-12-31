import { isQuestion } from "./leadQuestion";

it("a question to the lead isn't work; anything else is", () => {
  const q = {
    leadId: "l",
    status: "done",
    startedBy: { kind: "you" },
    steps: [{ botId: "l" }],
  };
  expect(isQuestion(q)).toBe(true);
  expect(isQuestion({ ...q, status: "running" })).toBe(true);
  // Still in line: it can only be taken out from Jobs.
  expect(isQuestion({ ...q, status: "queued", steps: [] })).toBe(false);
  expect(isQuestion({ ...q, startedBy: { kind: "mcp" } })).toBe(true);
  expect(isQuestion({ ...q, startedBy: { kind: "schedule" } })).toBe(false);
  expect(isQuestion({ ...q, test: true })).toBe(false);
  expect(isQuestion(null)).toBe(false);
  // Waiting on you, another bot at work, checked, or started by a task.
  expect(isQuestion({ ...q, status: "needs-you" })).toBe(false);
  expect(
    isQuestion({ ...q, steps: [{ botId: "l" }, { botId: "coder" }] }),
  ).toBe(false);
  expect(isQuestion({ ...q, steps: [{ botId: "l", goalId: "g" }] })).toBe(
    false,
  );
  expect(isQuestion({ ...q, startedBy: { kind: "task" } })).toBe(false);
  expect(isQuestion({ ...q, startedBy: { kind: "trigger" } })).toBe(false);
  // No lead: a bot you ran.
  expect(isQuestion({ ...q, leadId: null })).toBe(false);
});
