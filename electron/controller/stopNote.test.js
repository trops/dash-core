/**
 * stopNote.test.js — the lead's note when a job stops for your OK
 * (DASH-330): once per stop, in its lead's newest conversation, carrying
 * the stop the chat's approval card answers.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { CreateRecent } = require("../bots/createRecent");
const { postStopNote, stopNoteText } = require("./stopNoteMethods");

function ctlWith({ job, conversations = [] }) {
  let blob = { entries: {} };
  let n = 0;
  let t = Date.parse("2026-12-18T09:00:00Z");
  const recent = new CreateRecent({
    persistence: { read: () => blob, write: (b) => (blob = b) },
    now: () => new Date((t += 1000)).toISOString(),
    newId: () => `plan_${++n}`,
  });
  for (const c of conversations) recent.save(c);
  return {
    _jobs: {
      jobForGoal: (g) => (g === "g1" ? job.id : null),
      get: (id) => (id === job.id ? job : null),
    },
    _store: {
      list: () => [
        {
          id: "cf_lead",
          name: "Code Factory lead",
          role: "lead",
          workspaceId: "1",
        },
        {
          id: "probe_lead",
          name: "Probe lead",
          role: "lead",
          workspaceId: "2",
        },
      ],
    },
    _recent: recent,
  };
}
const job = {
  id: "job_12",
  number: 12,
  workspaceId: "1",
  title: "DASH-251 formatCount",
  steps: [{ id: "s2", botName: "Planner", goalId: "g1", status: "needs-you" }],
};
const goal = {
  tasks: [{ stepId: "c2" }],
  flow: { steps: [{ id: "c2", kind: "you", name: "You approve the plan" }] },
};
const chat = {
  kind: "question",
  prompt: "What's left on DASH-264?",
  conversation: {
    recipient: {
      botId: "cf_lead",
      leadName: "Code Factory lead",
      dashboardId: "1",
    },
    messages: [{ who: "you", text: "What's left on DASH-264?" }],
  },
};

describe("the lead's note for a stop (DASH-330)", () => {
  it("is posted once per stop, in the lead's newest conversation", () => {
    const ctl = ctlWith({ job, conversations: [chat] });
    const saved = postStopNote(ctl, "g1", goal);
    const msgs = saved.conversation.messages;
    assert.equal(msgs.length, 2);
    assert.deepEqual(msgs[1], {
      who: "lead",
      by: "Code Factory lead",
      text: "Planner wrote a plan for Job #12. It needs your OK.",
      stop: { key: "job_12:s2:1", jobId: "job_12", stepId: "s2", goalId: "g1" },
    });
    // Told again (checkJobs says "waiting" more than once): no second note.
    assert.equal(postStopNote(ctl, "g1", goal), null);
    assert.equal(ctl._recent.list().length, 1);
    // Run again: a new try is a new stop.
    const again = postStopNote(
      { ...ctl, _jobs: { ...ctl._jobs, get: () => ({ ...job, try: 2 }) } },
      "g1",
      goal,
    );
    assert.equal(again.conversation.messages.length, 3);
  });

  it("a lead with no conversation gets a new one; no job or lead, no note", () => {
    const ctl = ctlWith({ job });
    const saved = postStopNote(ctl, "g1", goal);
    assert.equal(saved.kind, "question");
    assert.equal(saved.conversation.recipient.botId, "cf_lead");
    assert.equal(saved.conversation.messages.length, 1);
    assert.equal(postStopNote(ctl, "nope", goal), null);
    const noLead = ctlWith({ job: { ...job, workspaceId: "9" } });
    assert.equal(postStopNote(noLead, "g1", goal), null);
  });

  it("says what it approves, or that it needs your OK", () => {
    const step = { botName: "Reviewer" };
    assert.equal(
      stopNoteText(step, { number: 4 }, "You approve opening the PR"),
      "Reviewer on Job #4 is waiting for you: You approve opening the PR.",
    );
    assert.equal(
      stopNoteText(step, { number: 4 }, ""),
      "Reviewer on Job #4 needs your OK.",
    );
  });
});
