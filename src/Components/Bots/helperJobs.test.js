import {
  choicesOf,
  jobPatch,
  newStepOf,
  othersWith,
  saysPatch,
  swapConnection,
  usesOf,
} from "./helperJobs";
import { editOf, shownBots } from "./teamUtils";
import { botPlaces, lineBots, outsideBots } from "./Workflow/workflowModel";

const after = (id) => ({
  eventType: `bot:local/${id}[${id}].completed`,
  source: { kind: "bot", instanceId: id, event: "completed" },
});
const on = { workspaceId: "1" };
const job = {
  id: "move",
  name: "Move the ticket to…",
  params: [{ key: "status", label: "Status", options: ["Doing", "Done"] }],
  steps: [{ name: "move", tool: "Jira › transition", args: {} }],
};
const tickets = {
  ...{ id: "tickets", name: "Tickets", ref: "local/tickets", ...on },
  jobs: [job],
  mcpServers: ["Jira"],
};
const step = (id, prev, extra = {}) => ({
  ...{ id, name: "Tickets", ref: `local/${id}`, ...on },
  subscriptions: prev ? [after(prev)] : [],
  doesJob: { bot: "tickets", job: "move", with: {}, ...extra },
});
const coder = {
  ...{ id: "coder", name: "Coder", ref: "local/coder", ...on },
  subscriptions: [after("s1")],
  checks: { steps: [{ id: "a", kind: "you", name: "Your OK" }] },
};
const s1 = step("s1");
const s2 = step("s2", "coder", { with: { status: "Done" } });
const spare = step("s3");
const bots = [tickets, s1, coder, s2, spare];
const line = lineBots(bots);

it("the same helper is on the line more than once, and in lists once", () => {
  expect(line.map((b) => b.id)).toEqual(["s1", "coder", "s2"]);
  expect(botPlaces(line, tickets)).toEqual([1, 3]);
  expect(shownBots(bots).map((b) => b.id)).toEqual(["tickets", "coder"]);
  // It can be put on it again; a step taken off isn't a bot to pick.
  expect(outsideBots(bots, line).map((b) => b.id)).toEqual(["tickets"]);
  expect(editOf(s1)).toEqual(["tickets", "does"]);
});

it("says where each job is used", () => {
  expect(usesOf(tickets, bots, "1")).toEqual({
    move: ["first", "after Coder, once you say yes"],
  });
});

it("a step's choices: its own, else the first", () => {
  expect(choicesOf(s1, job)[0].value).toBe("Doing");
  expect(choicesOf(s2, job)[0].value).toBe("Done");
});

it("another job or choice drops the step's own sentence", () => {
  const own = step("x", null, { says: "Mine", ifFails: "continue" });
  expect(jobPatch(own, { choice: { status: "Done" } }).doesJob).toEqual({
    ...{ bot: "tickets", job: "move", ifFails: "continue" },
    with: { status: "Done" },
  });
  expect(jobPatch(own, { job: "other" }).doesJob.says).toBeUndefined();
  expect(saysPatch(s1, "Hi").doesJob.says).toBe("Hi");
  expect(saysPatch(coder, "Hi")).toEqual({ says: "Hi" });
});

it("putting a helper on the line uses the step taken off it before", () => {
  expect(newStepOf(tickets, bots, line, 1)).toMatchObject({
    id: "s3",
    doesJob: { bot: "tickets", job: "move" },
  });
  const none = newStepOf(tickets, [tickets, s1], [s1], 1);
  expect(none.id).toBeUndefined();
  expect(none.name).toBe("Tickets");
});

it("another connection goes into the jobs' steps", () => {
  expect(swapConnection([job], "Jira", "Linear")[0].steps[0].tool).toBe(
    "Linear › transition",
  );
  const other = { ...coder, mcpServers: ["Jira"] };
  expect(othersWith(tickets, [tickets, s1, other], "Jira")).toEqual([other]);
});
