/**
 * scheduleOnly.test.js — DASH-321: a workflow with "By hand, or by asking
 * the lead" off only runs on its schedule and triggers. The job start
 * path refuses every other start, with the reason.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { scheduleOnlyRefusal, SCHEDULE_ONLY } = require("./scheduleOnly");
const so = require("../controller/scheduleOnlyMethods");

const OFF = { id: 7, workflow: { byHand: false } };
const ON = { id: 7, workflow: { first: "bot_triage" } };
const triage = { id: "bot_triage", name: "Triage", workspaceId: 7 };
const lead = { id: "bot_lead", name: "Planner", role: "lead", workspaceId: 7 };
const refuse = (p) => scheduleOnlyRefusal({ workspace: OFF, ...p });

describe("a schedule-only workflow refuses every start but its own", () => {
  it("says why: the workflow only runs on its schedule", () => {
    assert.equal(SCHEDULE_ONLY, "This workflow only runs on its schedule");
  });

  it("Run now — the team strip, Workflow screen, command bar, Start a job widget (bots.run: manual)", () => {
    assert.equal(
      refuse({ bot: triage, opts: { trigger: "manual" } }),
      SCHEDULE_ONLY,
    );
    // No trigger said is a manual run.
    assert.equal(refuse({ bot: triage, opts: {} }), SCHEDULE_ONLY);
  });

  it("a reply in the bot's conversation", () => {
    assert.equal(
      refuse({ bot: triage, opts: { trigger: "reply" } }),
      SCHEDULE_ONLY,
    );
  });

  it("Test, Setup & test's self-test, Run a first job (a test job)", () => {
    assert.equal(
      refuse({
        bot: triage,
        opts: { trigger: "you" },
        job: { test: true, startedBy: { kind: "you" } },
      }),
      SCHEDULE_ONLY,
    );
    assert.equal(
      refuse({ bot: { id: null, workspaceId: 7 }, opts: { trigger: "test" } }),
      SCHEDULE_ONLY,
    );
  });

  it("a job run again by you", () => {
    assert.equal(
      refuse({
        bot: triage,
        opts: { trigger: "you" },
        job: { startedBy: { kind: "you" } },
      }),
      SCHEDULE_ONLY,
    );
  });

  it("a bot the lead asks for the user (team_ask_bot), in the lead's job", () => {
    assert.equal(
      refuse({
        bot: triage,
        opts: { trigger: "ask", via: "lead:bot_lead", leadTrigger: "ask" },
        job: { startedBy: { kind: "you" } },
      }),
      SCHEDULE_ONLY,
    );
  });

  it("a task via MCP (give_task: the team, asked)", () => {
    assert.equal(
      refuse({
        bot: { id: null, workspaceId: 7 },
        opts: { trigger: "ask" },
      }),
      SCHEDULE_ONLY,
    );
    assert.equal(
      refuse({
        bot: triage,
        opts: { trigger: "ask", via: "lead:bot_lead" },
        job: { startedBy: { kind: "task" } },
      }),
      SCHEDULE_ONLY,
    );
  });

  it("the lead run by hand (Start a job with the lead)", () => {
    assert.equal(
      refuse({ bot: lead, lead: true, opts: { trigger: "manual" } }),
      SCHEDULE_ONLY,
    );
  });

  it("the lead's own test job", () => {
    assert.equal(
      refuse({
        bot: lead,
        lead: true,
        opts: { trigger: "you" },
        job: { test: true, startedBy: { kind: "you" } },
      }),
      SCHEDULE_ONLY,
    );
  });
});

describe("what still runs", () => {
  it("its schedule, a missed schedule, its triggers and hand-ons, flows", () => {
    for (const trigger of ["schedule", "catch-up", "event", "flow"]) {
      assert.equal(refuse({ bot: triage, opts: { trigger } }), null, trigger);
    }
  });

  it("anything inside a job its schedule or a trigger started (a check's retry)", () => {
    for (const kind of ["schedule", "trigger", "fresh"]) {
      assert.equal(
        refuse({
          bot: triage,
          opts: { trigger: "you" },
          job: { startedBy: { kind } },
        }),
        null,
        kind,
      );
    }
  });

  it("a bot asked by a lead its schedule or a trigger started", () => {
    assert.equal(
      refuse({
        bot: triage,
        opts: { trigger: "ask", via: "lead:bot_lead", leadTrigger: "schedule" },
      }),
      null,
    );
  });

  it("talking to the lead (it answers; what it would start is refused)", () => {
    assert.equal(
      refuse({ bot: lead, lead: true, opts: { trigger: "ask" } }),
      null,
    );
    assert.equal(
      refuse({ bot: lead, lead: true, opts: { trigger: "reply" } }),
      null,
    );
  });

  it("Dash's own team, and every start when the switch is on (the default)", () => {
    assert.equal(
      refuse({ bot: triage, dashTeam: true, opts: { trigger: "manual" } }),
      null,
    );
    assert.equal(
      scheduleOnlyRefusal({
        bot: triage,
        workspace: ON,
        opts: { trigger: "manual" },
      }),
      null,
    );
    assert.equal(
      scheduleOnlyRefusal({ bot: triage, workspace: null, opts: {} }),
      null,
    );
  });
});

describe("the job start path (botController's gate)", () => {
  const ctl = (workspace, jobs = {}) => {
    const broadcasts = [];
    const c = {
      _loadWorkspace: () => workspace,
      _jobs: { get: (id) => jobs[id] || null },
      _broadcast: (ch, msg) => broadcasts.push(msg),
      _gateTeamJob: () => null,
    };
    return { c, broadcasts };
  };

  it("_run's gate skips a refused run, saying why", async () => {
    const { c, broadcasts } = ctl(OFF);
    const held = so.startGate.call(c, triage.id, triage, null, true, {
      trigger: "manual",
    });
    assert.ok(held);
    const r = await held;
    assert.deepEqual(r, {
      botId: "bot_triage",
      skipped: true,
      reason: SCHEDULE_ONLY,
      scheduleOnly: true,
    });
    assert.equal(broadcasts[0].event.type, "skipped");
    assert.equal(broadcasts[0].event.reason, SCHEDULE_ONLY);
  });

  it("_run's gate lets a scheduled run through, and a retry in its job", () => {
    const { c } = ctl(OFF, { j1: { startedBy: { kind: "schedule" } } });
    assert.equal(
      so.startGate.call(c, triage.id, triage, null, true, {
        trigger: "schedule",
      }),
      null,
    );
    assert.equal(
      so.startGate.call(c, triage.id, triage, "j1", true, { trigger: "you" }),
      null,
    );
  });

  it("testTeam (Test, self-test, Run a first job) is refused up front", () => {
    const { c } = ctl(OFF);
    assert.deepEqual(so.testRefused.call(c, 7), {
      error: SCHEDULE_ONLY,
      scheduleOnly: true,
    });
    assert.equal(so.testRefused.call(ctl(ON).c, 7), null);
  });

  it("give_task asks scheduleOnlyReason for the team", () => {
    assert.equal(
      so.scheduleOnlyReason.call(ctl(OFF).c, 7, { opts: { trigger: "ask" } }),
      SCHEDULE_ONLY,
    );
    assert.equal(
      so.scheduleOnlyReason.call(ctl(ON).c, 7, { opts: { trigger: "ask" } }),
      null,
    );
  });

  it("a bot its lead asks carries the lead's trigger", () => {
    const { c } = ctl(OFF);
    assert.deepEqual(
      so.withLeadRun({ trigger: "ask" }, "j2", { trigger: "schedule" }),
      { trigger: "ask", jobId: "j2", leadTrigger: "schedule" },
    );
    assert.deepEqual(so.withLeadRun({ trigger: "ask" }, null, null), {
      trigger: "ask",
    });
  });
});
