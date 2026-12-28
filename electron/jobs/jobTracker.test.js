/**
 * jobTracker.test.js — a job follows one chain of work through a lead
 * (DASH-28, DASH-31): lead → asked bot → its checks → hand-ons, done only
 * when none is still going. Jobs are kept on disk and never deleted by
 * themselves.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createJobStore } = require("./jobStore");
const { endGoneWaits } = require("./heldWork");
const { createJobTracker, jobStatus } = require("./jobTracker");

let dir;
let clock;
let timers;
let changes;

function make() {
  const store = createJobStore({ root: dir });
  return createJobTracker({
    store,
    now: () => clock,
    onChange: (j) => changes.push(j.status),
    setTimer: (fn) => {
      const t = { fn };
      timers.push(t);
      return t;
    },
    clearTimer: (t) => {
      t.cleared = true;
    },
  });
}
// The settle moment passes.
const settle = () => {
  for (const t of timers.splice(0)) if (!t.cleared) t.fn();
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-jobs-"));
  clock = Date.parse("2026-11-21T11:38:00Z");
  timers = [];
  changes = [];
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const done = (output) => ({ status: "completed", output });

describe("a job through the lead", () => {
  it("lead → Designer → hand-on Drafter: running until the Drafter is done", async () => {
    const t = make();
    const job = t.startJob({
      workspaceId: "ws1",
      leadId: "lead1",
      leadName: "Woodworking Lead",
      title: "Walnut U desk, 60 inches wide",
      startedBy: { kind: "task", label: "Slack", taskId: "task_1" },
    });
    assert.equal(job.status, "running");
    const ended = t.waitForEnd(job.id);

    t.startStep(job.id, {
      botId: "lead1",
      botName: "Woodworking Lead",
      why: { kind: "task" },
    });
    t.startStep(job.id, {
      botId: "des",
      botName: "Designer",
      why: { kind: "asked", by: "Woodworking Lead" },
    });
    t.endStep(job.id, { botId: "lead1", record: done("Asked the Designer.") });
    t.endStep(job.id, { botId: "des", record: done("Designed it.") });
    // The Drafter's hand-on starts a tick later: still running meanwhile.
    assert.equal(t.get(job.id).status, "running");
    t.startStep(job.id, {
      botId: "dra",
      botName: "Drafter",
      why: { kind: "handon", by: "Designer" },
    });
    settle(); // the earlier settle timers were cleared by the new step
    assert.equal(t.get(job.id).status, "running");
    t.endStep(job.id, { botId: "dra", record: done("Drawn: 3 sheets.") });
    assert.equal(t.get(job.id).status, "running");
    settle();
    const final = await ended;
    assert.equal(final.status, "done");
    assert.deepEqual(
      final.steps.map((s) => [s.botName, s.status]),
      [
        ["Woodworking Lead", "done"],
        ["Designer", "done"],
        ["Drafter", "done"],
      ],
    );
    assert.equal(final.steps[2].summary, "Drawn: 3 sheets.");
    assert.ok(final.endedAt);
  });

  it("checks are a stage of the step; a retry joins the same job", () => {
    const t = make();
    const job = t.startJob({ leadId: "lead1", title: "Brief" });
    t.startStep(job.id, { botId: "w", botName: "Writer" });
    t.endStep(job.id, {
      botId: "w",
      record: done("Draft"),
      checking: { goalId: "goal_1" },
    });
    settle();
    assert.equal(t.get(job.id).status, "running");
    assert.equal(t.get(job.id).steps[0].status, "checking");
    assert.equal(t.jobForGoal("goal_1"), job.id);
    t.checksMoved("goal_1", "passed");
    assert.equal(t.get(job.id).status, "running");
    settle();
    assert.equal(t.get(job.id).status, "done");
  });

  it("a check's words on passing never replace what the bot said (DASH-178)", () => {
    const t = make();
    const job = t.startJob({ leadId: null, title: "Ticket" });
    t.startStep(job.id, { botId: "ws", botName: "Workspace Bot" });
    t.endStep(job.id, {
      botId: "ws",
      record: done("Made the worktree at ../repo-DASH-1."),
      checking: { goalId: "goal_ws" },
    });
    t.checksMoved("goal_ws", "passed", "Exists (exit 0); remove it.");
    const step = t.get(job.id).steps[0];
    assert.equal(step.status, "done");
    assert.equal(step.summary, "Made the worktree at ../repo-DASH-1.");
    assert.equal(step.checksSaid, "Exists (exit 0); remove it.");
  });

  it("a step that passed its checks stays done when the reviewer's run ends after", () => {
    const t = make();
    const job = t.startJob({ leadId: null, title: "Ticket" });
    t.startStep(job.id, { botId: "c", botName: "Coder" });
    t.endStep(job.id, {
      botId: "c",
      record: done("Coded"),
      checking: { goalId: "goal_r" },
    });
    t.checksMoved("goal_r", "passed");
    // The reviewer's run is marked "review" when it ends, after the pass.
    t.checksMoved("goal_r", "review");
    settle();
    assert.equal(t.get(job.id).steps[0].status, "done");
    assert.equal(t.get(job.id).status, "done");
  });

  it("a step that failed its checks stays failed when its retry run ends after (stuck job)", () => {
    const t = make();
    const job = t.startJob({ leadId: null, title: "Triage" });
    t.startStep(job.id, { botId: "tr", botName: "Triage" });
    t.endStep(job.id, {
      botId: "tr",
      record: done("No ticket to triage."),
      checking: { goalId: "goal_f" },
    });
    // The bot closed its checks' task while it answered again: the step
    // failed, then its retry run ended and marked the step "checking".
    t.checksMoved("goal_f", "stopped");
    t.checksMoved("goal_f", "failed", "It couldn't finish: no ticket.");
    t.checksMoved("goal_f", "checking");
    settle();
    const step = t.get(job.id).steps[0];
    assert.equal(step.status, "failed");
    assert.match(step.failed, /couldn't finish/);
    assert.equal(t.get(job.id).status, "failed");
  });

  it("a check's retry answer becomes the step's answer and handoff", () => {
    const t = make();
    const job = t.startJob({ leadId: null, title: "Triage" });
    t.startStep(job.id, { botId: "tr", botName: "Triage" });
    const ask =
      'Couldn\'t open it.\n\n```json\n{ "summary": "No site", "status": "ask", "question": "Which site?" }\n```';
    t.endStep(job.id, {
      botId: "tr",
      record: done(ask),
      checking: { goalId: "goal_a" },
    });
    assert.equal(t.get(job.id).steps[0].handoff.status, "ask");
    const triaged =
      'Triaged it.\n\n```json\n{ "summary": "Triaged DASH-1", "status": "ok" }\n```';
    t.checksMoved("goal_a", "checking", null, { answer: done(triaged) });
    const step = t.get(job.id).steps[0];
    assert.match(step.summary, /Triaged it/);
    assert.equal(step.handoff.status, "ok");
    assert.equal(step.handoff.summary, "Triaged DASH-1");
  });

  it("an answer that lands after the step ended doesn't change it", () => {
    const t = make();
    const job = t.startJob({ leadId: null, title: "x" });
    t.startStep(job.id, { botId: "c", botName: "Coder" });
    t.endStep(job.id, {
      botId: "c",
      record: done("First."),
      checking: { goalId: "goal_l" },
    });
    t.checksMoved("goal_l", "failed", "Out of tries.");
    t.checksMoved("goal_l", "checking", null, { answer: done("Late.") });
    const step = t.get(job.id).steps[0];
    assert.equal(step.status, "failed");
    assert.match(step.summary, /First/);
  });

  it("a step waiting on you stays so when the reviewer's run ends after its verdict (DASH-206)", () => {
    const t = make();
    const job = t.startJob({ leadId: null, title: "Ticket" });
    t.startStep(job.id, { botId: "tr", botName: "Triage" });
    t.endStep(job.id, {
      botId: "tr",
      record: done("Planned"),
      checking: { goalId: "goal_a" },
    });
    t.checksMoved("goal_a", "needs-you");
    // The reviewer's run is marked "review" when it ends, after its ask.
    t.checksMoved("goal_a", "review");
    settle();
    assert.equal(t.get(job.id).steps[0].status, "needs-you");
    assert.equal(t.get(job.id).status, "needs-you");
  });

  it("a step waiting on your answer goes back to checking once you answer (DASH-214)", () => {
    const t = make();
    const job = t.startJob({ leadId: null, title: "Ticket" });
    t.startStep(job.id, { botId: "tb", botName: "Ticket Bot" });
    t.endStep(job.id, {
      botId: "tb",
      record: done("Which repo?"),
      checking: { goalId: "goal_q" },
    });
    t.checksMoved("goal_q", "needs-you");
    settle();
    assert.equal(t.get(job.id).steps[0].status, "needs-you");
    assert.equal(t.get(job.id).status, "needs-you");
    t.checksMoved("goal_q", "checking");
    assert.equal(t.get(job.id).steps[0].status, "checking");
    assert.equal(t.get(job.id).status, "running");
  });

  it("a hand-on waiting on a paused bot: needs you, then running once it's on", () => {
    const t = make();
    const job = t.startJob({ leadId: "lead1", title: "Spool shelf" });
    t.startStep(job.id, { botId: "des", botName: "Designer" });
    t.endStep(job.id, { botId: "des", record: done("Designed.") });
    t.waitStep(job.id, {
      botId: "dra",
      botName: "Drafter",
      summary: "Drafter is paused, so it hasn't started.",
    });
    settle();
    assert.equal(t.get(job.id).status, "needs-you");
    t.startStep(job.id, { botId: "dra", botName: "Drafter" });
    const steps = t.get(job.id).steps;
    assert.equal(steps.length, 2, "the waiting step became the run");
    assert.equal(steps[1].status, "running");
    assert.equal(t.get(job.id).status, "running");
  });

  it("a failed step fails the job once nothing else is going", () => {
    const t = make();
    const job = t.startJob({ leadId: "lead1" });
    t.startStep(job.id, { botId: "a", botName: "Inbox Reader" });
    t.endStep(job.id, {
      botId: "a",
      record: { status: "failed", error: "Gmail sign-in expired." },
    });
    settle();
    const j = t.get(job.id);
    assert.equal(j.status, "failed");
    assert.equal(j.steps[0].summary, "Gmail sign-in expired.");
  });

  it("kept on disk; after a restart, what was going is stopped and said so", () => {
    const t = make();
    const job = t.startJob({ leadId: "lead1", title: "Long one" });
    t.startStep(job.id, { botId: "a", botName: "A" });
    const again = make();
    again.interruptLeftovers();
    const j = again.get(job.id);
    assert.equal(j.status, "stopped");
    assert.match(j.steps[0].summary, /Dash closed/);
    // Only the user deletes a job.
    assert.equal(again.list().length, 1);
    assert.equal(again.remove(job.id), true);
    assert.equal(make().list().length, 0);
  });

  it("lists by dashboard, newest started first: a change never moves one (DASH-170)", () => {
    const t = make();
    const a = t.startJob({ workspaceId: "1", leadId: "l" });
    clock += 1000;
    const b = t.startJob({ workspaceId: "2", leadId: "l" });
    clock += 1000;
    t.startStep(a.id, { botId: "x", botName: "X" });
    assert.deepEqual(
      t.list().map((j) => j.id),
      [b.id, a.id],
    );
    assert.deepEqual(
      t.list({ workspaceId: "2" }).map((j) => j.id),
      [b.id],
    );
  });
});

describe("a step's summary (DASH-249)", () => {
  it("is the bot's final answer, not its progress notes", () => {
    const t = make();
    const job = t.startJob({ leadId: "l", title: "A" });
    t.startStep(job.id, { botId: "cod", botName: "Coder" });
    const output = "Tests pass; now committing.\n\nI fixed formatCount.";
    t.endStep(job.id, {
      botId: "cod",
      record: { ...done(output), answerFrom: output.indexOf("I fixed") },
    });
    assert.equal(t.get(job.id).steps[0].summary, "I fixed formatCount.");
  });
});

describe("after the review", () => {
  it("a hand-on whose event was replaced, or whose bot was deleted, is skipped so its job ends", () => {
    const t = make();
    const job = t.startJob({ leadId: "l", title: "A" });
    t.startStep(job.id, { botId: "des", botName: "Designer" });
    t.endStep(job.id, { botId: "des", record: done("ok") });
    t.waitStep(job.id, { botId: "dra", botName: "Drafter", summary: "paused" });
    settle();
    assert.equal(t.get(job.id).status, "needs-you");
    t.releaseWaiting("dra", "Drafter ran a newer event instead of this one.");
    settle();
    const j = t.get(job.id);
    assert.equal(j.steps[1].status, "skipped");
    assert.equal(j.status, "done");
  });

  it("Stop job stops hand-ons that haven't started", () => {
    const t = make();
    const job = t.startJob({ leadId: "l" });
    t.startStep(job.id, { botId: "a", botName: "A" });
    t.endStep(job.id, { botId: "a", record: done("ok") });
    t.waitStep(job.id, { botId: "b", botName: "B", summary: "paused" });
    t.stopWaiting(job.id);
    settle();
    assert.equal(t.get(job.id).status, "stopped");
  });

  it("deleting a job tells whoever waits for it that it stopped", async () => {
    const t = make();
    const job = t.startJob({ leadId: "l" });
    t.startStep(job.id, { botId: "a", botName: "A" });
    const ended = t.waitForEnd(job.id);
    t.remove(job.id);
    assert.equal((await ended).status, "stopped");
  });

  it("waiting for your answer survives a restart; anything else open stops the job", () => {
    const t = make();
    const waits = (title) => {
      const job = t.startJob({ leadId: "l", title });
      t.startStep(job.id, { botId: "w", botName: "Planner" });
      t.endStep(job.id, {
        botId: "w",
        record: done("x"),
        checking: { goalId: `g_${title}` },
      });
      t.checksMoved(`g_${title}`, "waiting");
      return job.id;
    };
    const plan = waits("plan");
    // A step that never ran (skipped) isn't one still going.
    t.skipStep(plan, { botId: "s", botName: "S", why: "it dropped the event" });
    const both = waits("both");
    t.startStep(both, { botId: "other", botName: "Other" });
    const paused = t.startJob({ leadId: "l" }).id;
    t.waitStep(paused, { botId: "p", botName: "P", waiting: "paused" });

    const again = make();
    again.interruptLeftovers();
    assert.equal(again.get(plan).status, "needs-you");
    assert.equal(again.get(plan).steps[0].endedAt || null, null);
    assert.equal(again.get(both).status, "stopped");
    assert.equal(again.get(paused).status, "stopped");
    // Approved: its step is done, and the next bot joins the same job.
    again.checksMoved("g_plan", "passed");
    again.startStep(plan, { botId: "c", botName: "Coder" });
    assert.deepEqual(
      again.get(plan).steps.map((s) => s.status),
      ["done", "skipped", "running"],
    );
  });

  it("one waiting on an approval that's gone or closed stops, once the ledger is open", () => {
    const t = make();
    const ids = ["open", "closed", "gone"].map((g) => {
      const job = t.startJob({ leadId: "l" });
      t.startStep(job.id, { botId: "w", botName: "W" });
      t.endStep(job.id, {
        botId: "w",
        record: done("x"),
        checking: { goalId: g },
      });
      t.checksMoved(g, "waiting");
      return job.id;
    });
    const statuses = () => ids.map((id) => t.get(id).status);
    endGoneWaits(t, { store: () => null });
    assert.deepEqual(statuses(), ["needs-you", "needs-you", "needs-you"]);
    const ledger = { open: {}, closed: { closed: true } };
    endGoneWaits(t, { store: () => ({ getGoal: (g) => ledger[g] || null }) });
    settle();
    assert.deepEqual(statuses(), ["needs-you", "stopped", "stopped"]);
  });

  it("a task's job whose lead never started stops after a restart", () => {
    const t = make();
    const job = t.startJob({ leadId: "l", leadName: "Lead" });
    make().interruptLeftovers();
    const j = make().get(job.id);
    assert.equal(j.status, "stopped");
    assert.match(j.steps[0].summary, /before it started/);
  });

  it("checks waiting on the user make the job need you; the goal index finds it", () => {
    const t = make();
    const job = t.startJob({ leadId: "l" });
    t.startStep(job.id, { botId: "w", botName: "Writer" });
    t.endStep(job.id, {
      botId: "w",
      record: done("x"),
      checking: { goalId: "goal_9" },
    });
    // A fresh tracker builds its index from disk.
    const again = make();
    assert.equal(again.jobForGoal("goal_9"), job.id);
    again.checksMoved("goal_9", "needs-you");
    assert.equal(again.get(job.id).status, "needs-you");
    assert.equal(again.isOpen(job.id), true);
  });
});

describe("jobStatus", () => {
  it("needs you wins; nothing run at all is stopped", () => {
    assert.equal(jobStatus([]), "running");
    assert.equal(
      jobStatus([{ status: "running" }, { status: "needs-you" }]),
      "needs-you",
    );
    assert.equal(jobStatus([{ status: "done" }], true), "running");
    assert.equal(
      jobStatus([{ status: "done" }, { status: "skipped" }]),
      "done",
    );
    assert.equal(jobStatus([{ status: "skipped" }]), "stopped");
  });
});

describe("a refused run on its job (DASH-115)", () => {
  it("the failed step keeps what was refused, why and the fix; a test's own block doesn't", () => {
    const t = make();
    const job = t.startJob({ workspaceId: "ws1", leadId: "l", title: "PR" });
    t.startStep(job.id, { botId: "pr", botName: "PR Bot" });
    const refusal = {
      kind: "command",
      what: "git push -u origin feat/x",
      why: "it isn't in the bot's allowed commands",
      fix: "Add it on the bot's Commands, or give it a provider tool that does this.",
      section: "commands",
      message: "PR Bot can't run `git push -u origin feat/x`: …",
    };
    t.endStep(job.id, {
      botId: "pr",
      record: {
        status: "failed",
        error: refusal.message,
        // As the run keeps them: JSON, sealed at rest.
        refusals: JSON.stringify([
          { ...refusal, what: "ls", test: true },
          refusal,
        ]),
      },
    });
    const step = t.get(job.id).steps[0];
    assert.equal(step.status, "failed");
    assert.deepEqual(step.refusal, refusal);
    t.startStep(job.id, { botId: "pr2", botName: "Other" });
    t.endStep(job.id, {
      botId: "pr2",
      record: { status: "completed", refusals: [{ ...refusal, test: true }] },
    });
    assert.equal(t.get(job.id).steps[1].refusal, undefined);
  });
});

describe("a refusal on a job is sealed at rest (DASH-115)", () => {
  it("the job file holds no plain command", () => {
    const box = {
      seal: (s) => `enc:${Buffer.from(s).toString("base64")}`,
      open: (s) => Buffer.from(String(s).slice(4), "base64").toString(),
    };
    const t = createJobTracker({
      store: createJobStore({ root: dir, box }),
      now: () => clock,
      setTimer: () => ({}),
      clearTimer: () => {},
    });
    const job = t.startJob({ workspaceId: "ws1", leadId: "l", title: "PR" });
    t.startStep(job.id, { botId: "pr", botName: "PR Bot" });
    t.endStep(job.id, {
      botId: "pr",
      record: {
        status: "failed",
        error: "x",
        refusals: JSON.stringify([
          { kind: "command", what: "git push origin secret-branch", why: "w" },
        ]),
      },
    });
    assert.equal(
      t.get(job.id).steps[0].refusal.what,
      "git push origin secret-branch",
    );
    const files = fs.readdirSync(dir);
    const raw = files.map((f) => fs.readFileSync(path.join(dir, f), "utf8"));
    assert.ok(raw.length && raw.every((r) => !r.includes("secret-branch")));
  });
});

describe("a step's answer and handoff (DASH-123)", () => {
  const { splitAnswer, keepHandoff, cleanProse } = require("./stepAnswer");
  const answer = [
    "DASH-97 is first.",
    "",
    "Next I'll move it to **In Progress**.",
    "",
    "```json",
    JSON.stringify(
      {
        status: "ok",
        item: { id: "DASH-97", url: "https://x.test/DASH-97" },
        summary: "Took DASH-97",
        body: "Part of DASH-94\n\nIn code-factory-sandbox…",
      },
      null,
      2,
    ),
    "```",
  ].join("\n");

  it("keeps the prose as Markdown and the handoff apart", () => {
    const t = make();
    const job = t.startJob({ leadId: null, leadName: "Ticket Bot" });
    t.startStep(job.id, { botId: "tb", botName: "Ticket Bot" });
    t.endStep(job.id, { botId: "tb", record: done(answer) });
    const step = t.get(job.id).steps[0];
    assert.equal(
      step.summary,
      "DASH-97 is first.\n\nNext I'll move it to **In Progress**.",
    );
    assert.equal(step.handoff.status, "ok");
    assert.equal(step.handoff.item.id, "DASH-97");
    assert.equal(
      step.handoff.body,
      "Part of DASH-94\n\nIn code-factory-sandbox…",
    );
    // A run again of the step starts it clean.
    t.startStep(job.id, { botId: "tb", botName: "Ticket Bot" });
    t.waitStep(job.id, { botId: "tb", botName: "Ticket Bot", summary: "x" });
    t.startStep(job.id, { botId: "tb", botName: "Ticket Bot" });
    assert.equal(t.get(job.id).steps.at(-1).handoff, undefined);
  });

  it("splits an answer: no block, whole JSON, a bash block, a broken one", () => {
    assert.deepEqual(splitAnswer("Just words."), {
      prose: "Just words.",
      handoff: null,
    });
    assert.deepEqual(splitAnswer('{"status":"none"}'), {
      prose: "",
      handoff: { status: "none" },
    });
    const bash = "Ran it:\n```bash\nnpm test\n```";
    assert.deepEqual(splitAnswer(bash), { prose: bash, handoff: null });
    const broken = 'Done.\n```json\n{"status": "ok",\n```';
    assert.deepEqual(splitAnswer(broken), { prose: broken, handoff: null });
    // Only the last json block is the handoff; an earlier one stays.
    const two = 'A:\n```json\n{"a":1}\n```\nB.\n```json\n{"b":2}\n```';
    assert.deepEqual(splitAnswer(two), {
      prose: 'A:\n```json\n{"a":1}\n```\nB.',
      handoff: { b: 2 },
    });
  });

  it("keeps a big handoff small, and prose readable", () => {
    const big = { status: "ok", summary: "s", log: "x".repeat(20000) };
    const kept = keepHandoff(big);
    assert.equal(kept.status, "ok");
    assert.ok(JSON.stringify(kept).length <= 8000);
    const many = { status: "ok" };
    for (let i = 0; i < 40; i++) many[`k${i}`] = "y".repeat(900);
    assert.deepEqual(Object.keys(keepHandoff(many)), ["status", "clipped"]);
    assert.equal(keepHandoff([1]), null);
    assert.equal(cleanProse("a\r\n\n\n\nb  \nc"), "a\n\nb\nc");
    assert.equal(cleanProse("abcdef", 4), "abc…");
  });
});

describe("a failed job's why and running it again (DASH-122)", () => {
  it("a Setup check step keeps its problems; a later run's end clears them", () => {
    const t = make();
    const job = t.startJob({ workspaceId: "ws1", leadId: "l", title: "x" });
    t.startStep(job.id, { botId: "b1", botName: "Setup check" });
    t.endStep(job.id, {
      botId: "b1",
      record: {
        status: "failed",
        error: "The team's setup has 1 problem",
        problems: [
          {
            kind: "setting",
            bot: "Workspace Bot",
            botId: "b2",
            setting: "workFolder",
            message:
              "Workspace Bot uses Work folder ({workFolder}), which has no value",
            extra: "dropped",
          },
          { kind: "x" },
        ],
      },
    });
    const [step] = t.get(job.id).steps;
    assert.deepEqual(step.problems, [
      {
        kind: "setting",
        bot: "Workspace Bot",
        botId: "b2",
        setting: "workFolder",
        message:
          "Workspace Bot uses Work folder ({workFolder}), which has no value",
      },
    ]);
  });

  it("checks that fail it out fail the step, keeping its answer as its prose", () => {
    const t = make();
    const job = t.startJob({ workspaceId: "ws1", leadId: "l", title: "x" });
    t.startStep(job.id, { botId: "c", botName: "Coder" });
    t.endStep(job.id, {
      botId: "c",
      record: done("Changed formatDate."),
      checking: { goalId: "goal_f" },
    });
    t.checksMoved("goal_f", "stopped");
    t.checksMoved(
      "goal_f",
      "failed",
      'Didn\'t pass "validate" on try 2: 2 tests fail',
    );
    settle();
    const got = t.get(job.id);
    assert.equal(got.status, "failed");
    assert.equal(got.steps[0].status, "failed");
    assert.equal(got.steps[0].summary, "Changed formatDate.");
    assert.match(got.steps[0].failed, /validate/);
  });

  it("restartJob: its steps become try 1, and its status is try 2's (DASH-165)", () => {
    const t = make();
    const job = t.startJob({ workspaceId: "ws1", leadId: "l", title: "x" });
    t.startStep(job.id, { botId: "l", botName: "Lead" });
    t.endStep(job.id, { botId: "l", record: done("Asked Coder.") });
    t.startStep(job.id, { botId: "c", botName: "Coder" });
    t.endStep(job.id, {
      botId: "c",
      record: { status: "failed", error: "boom" },
    });
    settle();
    assert.equal(t.get(job.id).status, "failed");
    const again = t.restartJob(job.id, { firstAsk: "Do x", note: "Use A4." });
    assert.equal(again.try, 2);
    assert.equal(again.status, "running");
    assert.equal(again.endedAt, null);
    assert.deepEqual(again.steps, []);
    assert.equal(again.tries[0].try, 1);
    assert.equal(again.tries[0].status, "failed");
    assert.deepEqual(again.tries[0].failedAt, {
      botName: "Coder",
      summary: "boom",
    });
    assert.equal(again.tries[0].steps.length, 2);
    assert.equal(again.firstAsk, "Do x");
    assert.equal(again.rerunNote, "Use A4.");
    // Only an ended job.
    assert.equal(t.restartJob(job.id), null);
    // The whole chain again: every step new, and done is done.
    t.startStep(job.id, { botId: "l", botName: "Lead" });
    t.endStep(job.id, { botId: "l", record: done("Asked Coder.") });
    t.startStep(job.id, { botId: "c", botName: "Coder" });
    t.endStep(job.id, { botId: "c", record: done("Fixed.") });
    settle();
    const ended = t.get(job.id);
    assert.equal(ended.status, "done");
    assert.equal(ended.steps.length, 2);
    // Try 3 keeps what it was first asked, and a note only if given.
    const third = t.restartJob(job.id, { firstAsk: "something else" });
    assert.equal(third, null, "a done job isn't run again");
  });

  it("restartJob: the workspace goes with the earlier try; the new try names it again", () => {
    const t = make();
    const job = t.startJob({ workspaceId: "ws1", leadId: "l", title: "x" });
    t.startStep(job.id, { botId: "l", botName: "Lead" });
    t.setWorkspace(job.id, { dir: "/tmp/w/DASH-1", branch: "fix/DASH-1" });
    t.endStep(job.id, { botId: "l", record: { status: "failed", error: "x" } });
    settle();
    const again = t.restartJob(job.id);
    assert.equal(again.workspace, undefined);
    assert.equal(t.workspaceOf(job.id), null);
    assert.deepEqual(again.tries[0].workspace, {
      dir: "/tmp/w/DASH-1",
      branch: "fix/DASH-1",
    });
    t.setWorkspace(job.id, { dir: "/tmp/w/DASH-1", branch: "fix/DASH-1b" });
    assert.equal(t.workspaceOf(job.id).branch, "fix/DASH-1b");
  });

  it("restartJob: a try whose first bot never starts is stopped, not left open", () => {
    const t = make();
    const job = t.startJob({ workspaceId: "ws1", leadId: "l", title: "x" });
    t.startStep(job.id, { botId: "l", botName: "Lead" });
    t.endStep(job.id, { botId: "l", record: { status: "failed", error: "x" } });
    settle();
    t.restartJob(job.id);
    assert.equal(t.get(job.id).status, "running");
    settle();
    const got = t.get(job.id);
    assert.equal(got.status, "stopped");
    assert.match(got.steps[0].summary, /first bot didn't start/);
  });
});

describe("job numbers (DASH-170)", () => {
  it("numbers each team's jobs #1, #2… as they start", () => {
    const t = make();
    const a = t.startJob({ workspaceId: "1", leadId: "l" });
    clock += 1000;
    const b = t.startJob({ workspaceId: "1", leadId: "l" });
    const other = t.startJob({ workspaceId: "2", leadId: "l" });
    const none = t.startJob({ leadId: "l" });
    assert.equal(a.number, 1);
    assert.equal(b.number, 2);
    assert.equal(other.number, 1);
    assert.equal(none.number, 1);
  });

  it("never gives a number twice, even after its job is deleted or Dash restarts", () => {
    const t = make();
    t.startJob({ workspaceId: "1", leadId: "l" });
    const b = t.startJob({ workspaceId: "1", leadId: "l" });
    assert.equal(b.number, 2);
    t.remove(b.id);
    const again = make();
    assert.equal(again.startJob({ workspaceId: "1", leadId: "l" }).number, 3);
  });

  it("keeps its number, and its place, when it's run again", () => {
    const t = make();
    const a = t.startJob({ workspaceId: "1", leadId: "l" });
    t.startStep(a.id, { botId: "x", botName: "X" });
    t.endStep(a.id, { botId: "x", record: { status: "failed", error: "no" } });
    settle();
    clock += 1000;
    const b = t.startJob({ workspaceId: "1", leadId: "l" });
    clock += 1000;
    const re = t.restartJob(a.id);
    assert.ok(re);
    assert.equal(re.number, 1);
    assert.equal(re.try, 2);
    assert.deepEqual(
      t.list({ workspaceId: "1" }).map((j) => [j.id, j.number]),
      [
        [b.id, 2],
        [a.id, 1],
      ],
    );
  });

  it("numbers jobs kept before numbers by when they started", () => {
    fs.mkdirSync(dir, { recursive: true });
    const write = (id, ws, createdAt) =>
      fs.writeFileSync(
        path.join(dir, `${id}.json`),
        JSON.stringify({
          v: 1,
          sealed: JSON.stringify({
            id,
            workspaceId: ws,
            title: id,
            status: "done",
            steps: [],
            createdAt,
            updatedAt: "2026-11-21T12:00:00.000Z",
          }),
        }),
      );
    write("job_c", "1", "2026-11-20T10:00:00.000Z");
    write("job_a", "1", "2026-11-18T10:00:00.000Z");
    write("job_b", "1", "2026-11-19T10:00:00.000Z");
    write("job_z", "2", "2026-11-17T10:00:00.000Z");
    const t = make();
    assert.deepEqual(
      t.list({ workspaceId: "1" }).map((j) => [j.id, j.number]),
      [
        ["job_c", 3],
        ["job_b", 2],
        ["job_a", 1],
      ],
    );
    assert.equal(t.get("job_z").number, 1);
    // Written, so they keep them.
    const again = make();
    assert.equal(again.get("job_a").number, 1);
    assert.equal(again.startJob({ workspaceId: "1", leadId: "l" }).number, 4);
  });

  it("names the job a queued one waits for by its number", () => {
    const t = make();
    const a = t.startJob({ workspaceId: "1", leadId: "l" });
    const q = t.startJob({ workspaceId: "1", leadId: "l", queued: true });
    const info = t.queueInfo(q.id);
    assert.equal(info.waitingFor.id, a.id);
    assert.equal(info.waitingFor.number, 1);
  });
});

// A step whose check sent its work back to another bot (DASH-337): it
// ended, but the job didn't fail; the job is as its later steps are.
describe("jobStatus: a step sent back (DASH-337)", () => {
  it("doesn't fail the job; the steps after it decide", () => {
    const { jobStatus } = require("./jobTracker");
    const steps = (...st) => st.map((status) => ({ status }));
    assert.equal(jobStatus(steps("done", "sent-back", "done", "done")), "done");
    assert.equal(jobStatus(steps("done", "sent-back", "running")), "running");
    assert.equal(jobStatus(steps("done", "sent-back", "failed")), "failed");
  });
});
