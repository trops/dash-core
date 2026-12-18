/**
 * folderWait.test.js — a job that would start in the folder another team's
 * running job works in waits (DASH-330, W3): Wait for it starts it when
 * that job ends; Start anyway starts it now.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createJobStore } = require("./jobStore");
const { createJobTracker } = require("./jobTracker");
const fw = require("../controller/folderWaitMethods");

let dir;
let clock;
let timers;

function make() {
  return createJobTracker({
    store: createJobStore({ root: dir }),
    now: () => clock,
    setTimer: (fn, ms = 0) => {
      const t = { fn, ms };
      timers.push(t);
      return t;
    },
    clearTimer: (t) => {
      t.cleared = true;
    },
  });
}
const tick = (ms = 2000, rounds = 5) => {
  for (let i = 0; i < rounds; i++) {
    const due = timers.filter((t) => !t.cleared && !t.ran && t.ms <= ms);
    if (!due.length) return;
    for (const t of due) {
      t.ran = true;
      t.fn();
    }
  }
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-folder-"));
  clock = Date.parse("2026-12-18T12:00:00Z");
  timers = [];
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const done = (output) => ({ status: "completed", output });
const FOLDER = "/home/me/Code/dash";
const SETTINGS = {
  probe: {
    declared: [{ name: "workRoot", type: "folder", label: "Work folder" }],
    values: { workRoot: FOLDER },
  },
  cf: {
    declared: [{ name: "workRoot", type: "folder", label: "Work folder" }],
    values: { workRoot: `${FOLDER}/` },
  },
  other: {
    declared: [{ name: "workRoot", type: "folder", label: "Work folder" }],
    values: { workRoot: "/home/me/Code/elsewhere" },
  },
};

/** A controller with just what folderGate reads. */
function controller(jobs) {
  const runs = [];
  return {
    _jobs: jobs,
    _store: { getTeamSettings: (ws) => SETTINGS[ws] || {} },
    _run: (botId, opts) => {
      runs.push({ botId, jobId: opts.jobId });
      return Promise.resolve({ botId });
    },
    runs,
  };
}
const lead = (ws) => ({
  id: `${ws}_lead`,
  name: `${ws} lead`,
  role: "lead",
  workspaceId: ws,
});

/** Probe's job going in the folder. */
function probeRunning(t) {
  clock += 1000;
  const p = t.startJob({
    workspaceId: "probe",
    leadId: "probe_lead",
    leadName: "Probe lead",
    title: "Probe the branch",
  });
  t.startStep(p.id, { botId: "probe_lead", botName: "Probe lead" });
  return p;
}

describe("a job waiting for a folder (W3)", () => {
  it("waits, queued, naming the job in that folder; another folder doesn't", () => {
    const t = make();
    const ctl = controller(t);
    const p = probeRunning(t);
    assert.equal(
      fw.folderGate.call(ctl, "other_lead", lead("other"), { prompt: "x" }),
      null,
    );
    const held = fw.folderGate.call(ctl, "cf_lead", lead("cf"), {
      prompt: "Fix DASH-251",
    });
    assert.ok(held, "held");
    const waiting = t.folderWaits();
    assert.equal(waiting.length, 1);
    assert.equal(waiting[0].status, "queued");
    assert.equal(waiting[0].workspaceId, "cf");
    assert.equal(waiting[0].waitsFor.jobId, p.id);
    assert.equal(waiting[0].waitsFor.workspaceId, "probe");
    assert.equal(waiting[0].waitsFor.folder, FOLDER);
    assert.equal(ctl.runs.length, 0);
  });

  it("Wait for it: it starts when the job in its folder ends", async () => {
    const t = make();
    const ctl = controller(t);
    const p = probeRunning(t);
    const held = fw.folderGate.call(ctl, "cf_lead", lead("cf"), {
      prompt: "Fix DASH-251",
    });
    const id = t.folderWaits()[0].id;
    assert.deepEqual(fw.waitForFolder.call(ctl, id), { ok: true });
    assert.equal(t.get(id).waitsFor.chosen, "wait");
    assert.equal(t.get(id).queued, true, "still waiting");
    t.endStep(p.id, { botId: "probe_lead", record: done("Probed.") });
    tick();
    await held;
    assert.equal(t.get(id).queued, false);
    assert.deepEqual(ctl.runs, [{ botId: "cf_lead", jobId: id }]);
  });

  it("Start anyway: it starts now, the other job still going", async () => {
    const t = make();
    const ctl = controller(t);
    const p = probeRunning(t);
    const held = fw.folderGate.call(ctl, "cf_lead", lead("cf"), {
      prompt: "Fix DASH-251",
    });
    const id = t.folderWaits()[0].id;
    assert.deepEqual(fw.startAnyway.call(ctl, id), { ok: true });
    await held;
    assert.equal(t.get(id).queued, false);
    assert.notEqual(t.get(p.id).status, "done");
    assert.deepEqual(ctl.runs, [{ botId: "cf_lead", jobId: id }]);
    assert.deepEqual(fw.startAnyway.call(ctl, id), {
      error: "That job isn't waiting any more.",
    });
  });

  it("its own team's next job doesn't let it out while the folder is busy", () => {
    const t = make();
    const ctl = controller(t);
    probeRunning(t);
    fw.folderGate.call(ctl, "cf_lead", lead("cf"), { prompt: "Fix DASH-251" });
    const id = t.folderWaits()[0].id;
    t.startNext("cf");
    assert.equal(t.get(id).queued, true);
  });
});
