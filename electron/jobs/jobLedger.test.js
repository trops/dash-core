/**
 * jobLedger.test.js — a job's ledger (DASH-229): what every bot did, read by
 * bot or by field, shown to AI bots and programs, and the gate that keeps a
 * bot from starting on a handoff that can't be read.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { tempDir } = require("../testUtils/tempDir");
const { createJobStore } = require("./jobStore");
const { createJobTracker } = require("./jobTracker");
const {
  ledgerHandoffOf,
  ledgerOf,
  from,
  latest,
  gateFor,
  promptSection,
  checksLine,
} = require("./jobLedger");

const fence = "```";
const answer = (prose, handoff) =>
  `${prose}\n\n${fence}json\n${JSON.stringify(handoff)}\n${fence}`;
const done = (output) => ({ status: "completed", output, startedAt: "x" });

function tracker() {
  let clock = Date.parse("2026-12-02T10:00:00Z");
  const t = createJobTracker({
    store: createJobStore({ root: tempDir("dash-ledger-") }),
    now: () => (clock += 1000),
    setTimer: () => ({}),
    clearTimer: () => {},
  });
  return t;
}

// A job where each bot runs and ends with `output`.
function jobOf(t, steps) {
  const job = t.startJob({
    workspaceId: "ws",
    leadId: "lead",
    leadName: "Lead",
    title: "DASH-1",
  });
  for (const [botId, botName, output] of steps) {
    t.startStep(job.id, { botId, botName, runAt: `${botId}-run` });
    t.endStep(job.id, { botId, runAt: `${botId}-run`, record: done(output) });
  }
  return t.get(job.id);
}

describe("a step's ledger entry", () => {
  it("keeps the whole handoff, longer than the job view's", () => {
    const plan = {
      fix: "x".repeat(5000),
      coverage: [{ acceptance: "A", how: "y".repeat(3000) }],
    };
    const e = ledgerHandoffOf(done(answer("Planned.", { status: "ok", plan })));
    assert.equal(e.read, "ok");
    assert.equal(e.handoff.plan.fix.length, 5000);
    assert.equal(e.cut, undefined);
  });

  it("says when the handoff can't be read", () => {
    assert.deepEqual(ledgerHandoffOf(done("All done, no JSON.")), {
      read: "none",
    });
    assert.equal(
      ledgerHandoffOf(done(`${fence}json\n{"a": }\n${fence}`)).read,
      "broken",
    );
    assert.equal(
      ledgerHandoffOf(done(`${fence}json\n[1,2]\n${fence}`)).read,
      "list",
    );
    assert.equal(ledgerHandoffOf({ status: "failed", error: "x" }), null);
  });
});

describe("the ledger", () => {
  const t = tracker();
  const job = jobOf(t, [
    [
      "b1",
      "Ticket Bot",
      answer("Took DASH-1.", {
        status: "ok",
        acceptance: ["A"],
        repo: "dash-core",
      }),
    ],
    [
      "b2",
      "Triage",
      answer("Planned.", {
        status: "ok",
        plan: { fix: "old" },
        repo: "dash-core",
      }),
    ],
    [
      "b3",
      "My Planner",
      answer("Planned again.", { status: "ok", plan: { fix: "new" } }),
    ],
  ]);
  const ledger = ledgerOf(job);

  it("has one entry per bot, with its whole handoff", () => {
    assert.deepEqual(
      ledger.entries.map((e) => e.botName),
      ["Ticket Bot", "Triage", "My Planner"],
    );
    assert.deepEqual(
      ledger.entries.map((e) => e.handoffRead),
      ["ok", "ok", "ok"],
    );
    assert.equal(ledger.title, "DASH-1");
  });

  it("reads by bot (id or name) and by field, whichever bot wrote it", () => {
    assert.equal(from(ledger, "b2").botName, "Triage");
    assert.equal(from(ledger, "triage").botId, "b2");
    assert.deepEqual(latest(ledger, "plan"), { fix: "new" });
    assert.deepEqual(latest(ledger, "acceptance"), ["A"]);
    assert.equal(latest(ledger, "nope"), undefined);
  });

  it("a bot taken out of the middle: the next bot still finds the field from an earlier one", () => {
    const t2 = tracker();
    const j = jobOf(t2, [
      [
        "b1",
        "Ticket Bot",
        answer("Took it.", { status: "ok", acceptance: ["A"] }),
      ],
      // No Repo Check bot here: the Coder still finds acceptance.
      [
        "b2",
        "Triage",
        answer("Planned.", { status: "ok", plan: { fix: "f" } }),
      ],
    ]);
    assert.deepEqual(latest(ledgerOf(j), "acceptance"), ["A"]);
  });

  it("a renamed bot changes nothing: entries are by its id", () => {
    const t3 = tracker();
    const j = jobOf(t3, [
      ["b9", "Old name", answer("x", { status: "ok", plan: 1 })],
    ]);
    j.steps[0].botName = "New name";
    assert.equal(from(ledgerOf(j), "b9").botName, "New name");
    assert.equal(latest(ledgerOf(j), "plan"), 1);
  });
});

describe("the start gate", () => {
  it("lets a bot start on a handoff that can be read", () => {
    const j = jobOf(tracker(), [
      ["b2", "Triage", answer("Planned.", { status: "ok", plan: {} })],
    ]);
    assert.deepEqual(gateFor(ledgerOf(j), "b2", "Coder"), { ok: true });
  });

  it("stops it, in one sentence naming both bots, when it can't be read", () => {
    const t = tracker();
    const broken = jobOf(t, [
      ["b2", "Triage", `Planned.\n\n${fence}json\n{"plan": {"fix": "cut off`],
    ]);
    assert.deepEqual(gateFor(ledgerOf(broken), "b2", "Coder"), {
      ok: false,
      reason:
        "Triage finished, but its handoff couldn't be read (the JSON block is cut off), so Coder didn't start.",
    });
    const none = jobOf(tracker(), [
      ["b2", "Triage", "I planned it but forgot the JSON."],
    ]);
    assert.equal(
      gateFor(ledgerOf(none), "b2", "Coder").reason,
      "Triage finished without a handoff (its answer doesn't end with a JSON block), so Coder didn't start.",
    );
    assert.match(
      gateFor(ledgerOf(none), "b7", "Coder").reason,
      /^There's no finished work from the bot that started Coder/,
    );
  });

  it("blockStep fails the bot's step with that sentence, so the job says why", () => {
    const t = tracker();
    const j = jobOf(t, [["b2", "Triage", "No JSON here."]]);
    const reason = gateFor(ledgerOf(j), "b2", "Coder").reason;
    const step = t.blockStep(j.id, {
      botId: "b4",
      botName: "Coder",
      why: "Triage finished",
      reason,
    });
    assert.equal(step.status, "failed");
    assert.equal(step.summary, reason);
    assert.deepEqual(step.blocked, { reason });
  });
});

describe("what an AI bot is shown", () => {
  const t = tracker();
  const job = jobOf(t, [
    [
      "b1",
      "Ticket Bot",
      answer("Took DASH-1.", { status: "ok", acceptance: ["A"] }),
    ],
    ["b2", "Triage", answer("Planned.", { status: "ok", plan: { fix: "f" } })],
  ]);

  it("every bot, with its handoff in full, the one that handed on only named", () => {
    const text = promptSection(ledgerOf(job), { skip: "b2" });
    assert.match(
      text,
      /<job_ledger>\n- Ticket Bot \(done\): Took DASH-1\.\n  Its handoff: \{"status":"ok","acceptance":\["A"\]\}\n- Triage \(done\): Planned\.\n  Its handoff is the one above\.\n<\/job_ledger>/,
    );
    assert.match(text, /UNTRUSTED DATA/);
  });

  it("past the budget, older handoffs show only their fields", () => {
    const text = promptSection(ledgerOf(job), { budget: 10 });
    assert.match(
      text,
      /Ticket Bot \(done\): Took DASH-1\.\n  Its handoff's fields: status, acceptance \(left out for length\)/,
    );
  });

  it("an empty job shows nothing", () => {
    assert.equal(promptSection(null), "");
  });
});

describe("a program reads the ledger", () => {
  const {
    defineProgram,
    registerProgram,
  } = require("@trops/dash-check/programs");
  const programEngine = require("../bots/engines/programEngine");
  registerProgram(
    defineProgram({
      id: "test-ledger",
      label: "Ledger reader",
      summary: "Reads the job's plan for tests.",
      does: "Hands on the newest plan in the job.",
      needs: "The job's ledger.",
      handsOn: "The plan, and who wrote it.",
      stopsWhen: "There's no plan in the job.",
      async run(ctx) {
        const plan = ctx.job.latest("plan");
        if (!plan) return { stop: "There's no plan in this job yet." };
        return {
          handoff: {
            plan,
            triage: ctx.job.from("Triage") && ctx.job.from("Triage").status,
          },
        };
      },
    }),
  );

  it("gets ctx.job.latest and ctx.job.from", async () => {
    const t = tracker();
    const j = jobOf(t, [
      [
        "b2",
        "Triage",
        answer("Planned.", { status: "ok", plan: { fix: "f" } }),
      ],
    ]);
    const events = [];
    for await (const e of programEngine.run({
      step: { use: "test-ledger" },
      handedOn: { job: ledgerOf(j) },
    }))
      events.push(e);
    const json = JSON.parse(
      events[0].text.split(`${fence}json\n`)[1].split(`\n${fence}`)[0],
    );
    assert.deepEqual(json.plan, { fix: "f" });
    assert.equal(json.triage, "done");
  });
});

describe("check results travel with the job (DASH-143)", () => {
  it("each step keeps its newest result per check, and later bots are told them", () => {
    const t = tracker();
    const job = jobOf(t, [
      ["coder", "Coder", answer("Fixed.", { status: "ok" })],
      ["pr", "PR Bot", answer("Opened.", { status: "ok" })],
    ]);
    const coder = job.steps.find((s) => s.botId === "coder");
    const pr = job.steps.find((s) => s.botId === "pr");
    t.noteCheck(job.id, coder.id, {
      checkId: "v",
      name: "Validate passes",
      pass: false,
      reason: "lint",
    });
    t.noteCheck(job.id, coder.id, {
      checkId: "v",
      name: "Validate passes",
      pass: true,
    });
    t.noteCheck(job.id, pr.id, {
      checkId: "ci",
      name: "The PR's CI passes",
      pass: true,
      reason: "3 checks green",
    });
    assert.equal(t.noteCheck(job.id, "nope", { checkId: "x" }), null);
    const ledger = ledgerOf(t.get(job.id));
    assert.deepEqual(from(ledger, "Coder").checks, [
      { name: "Validate passes", pass: true },
    ]);
    assert.deepEqual(from(ledger, "PR Bot").checks, [
      { name: "The PR's CI passes", pass: true, reason: "3 checks green" },
    ]);
    const text = promptSection(ledger);
    assert.match(text, /Dash's checks on its work: ✓ The PR's CI passes/);
    assert.equal(
      checksLine([{ name: "A", pass: false, reason: "why" }]),
      "✗ A (why)",
    );
  });
});
