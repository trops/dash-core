/**
 * jobPictures.test.js — the pictures a user gave a team's lead go along with
 * the job it starts (lead workspace LW-PIC-6): shown to its first bot, kept
 * with the job, and there for every later bot and a job run again. Through
 * the real conversation pictures, goals ledger, job tracker and checks.
 */
"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createConversationPictures } = require("../bots/conversationPictures");
const { createCheckJobs } = require("../bots/checkJobs");
const { createGoalStore } = require("../goals/goalStore");
const { createJobStore } = require("../jobs/jobStore");
const { createJobTracker } = require("../jobs/jobTracker");
const goalController = require("./goalController");
const { methods, forget } = require("./pictureMethods");

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const BOTS = {
  first: { id: "first", name: "Researcher", workspaceId: "1" },
  next: { id: "next", name: "Planner", workspaceId: "1" },
  lead: { id: "lead", name: "Lead", role: "lead", workspaceId: "1" },
  prog: { id: "prog", name: "Program", step: { use: "x" } },
};

describe("a job keeps the pictures it was started with (LW-PIC-6)", () => {
  let root;
  let goals;
  let ctl;
  let ran;
  let file;
  let talks; // the saved conversations

  beforeEach((t) => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "job-pics-"));
    goals = createGoalStore({ root: path.join(root, "goals") });
    t.mock.method(goalController, "store", () => goals);
    ran = [];
    talks = {};
    ctl = {
      ...methods,
      _store: { get: (id) => BOTS[id] || null },
      _talkPictures: createConversationPictures({
        dir: path.join(root, "pics"),
      }),
      _jobs: createJobTracker({
        store: createJobStore({ root: path.join(root, "jobs") }),
        onRemove: (_id, job) => forget(ctl, job),
      }),
      _recent: { all: () => talks },
      run: (...args) => ran.push(args),
      askLead: (...args) => ran.push(["askLead", ...args]),
    };
    file = ctl._talkPictures.keep(`data:image/png;base64,${PNG}`).file;
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const startJob = () =>
    ctl._jobs.startJob({ workspaceId: "1", title: "Hook" });
  const given = () => ctl._readTalkPictures([file]);

  /** The first bot answered: its work, and the pictures, are kept. */
  function firstBotDone(jobId, images) {
    const checks = createCheckJobs({
      goals: () => goals,
      getBot: (id) => BOTS[id],
      publisher: { holdRun: () => null, release() {}, fail() {} },
      patchRun() {},
      getRuns: () => [],
      handoffFor: () => ({ handoff: true }),
    });
    const record = { status: "completed", output: "Found three." };
    checks.afterRun({ botId: "first", opts: { images }, record, jobId });
    return record.checks.goalId;
  }
  const onJob = (jobId, goalId) => {
    const job = ctl._jobs.get(jobId);
    job.steps = [{ id: "s1", botId: "first", goalId }];
  };

  it("Start job runs the workflow's bot, not the lead, with the pictures", () => {
    ctl.askWithPictures({
      botId: "first",
      text: "Make a hook",
      pictures: [file],
      start: true,
    });
    assert.deepEqual(ran, [
      [
        "first",
        "Make a hook",
        {},
        [{ mimeType: "image/png", data: PNG, file }],
      ],
    ]);
  });

  it("one that isn't kept any more doesn't start it without", () => {
    const r = ctl.askWithPictures({
      botId: "first",
      text: "x",
      pictures: [file, "pic_gone12345"],
      start: true,
    });
    assert.equal(r.status, "failed");
    assert.deepEqual(ran, []);
  });

  it("copies stay with the first bot's work, and go with the job's", () => {
    const { id } = startJob();
    const goalId = firstBotDone(id, given());
    // The conversation is deleted: the job has its own.
    fs.rmSync(path.join(root, "pics"), { recursive: true });
    onJob(id, goalId);
    const [p, ...more] = ctl._picturesOfJob(id);
    assert.equal(more.length, 0);
    assert.equal(p.label, "Your picture");
    assert.equal(p.by, "the user");
    assert.deepEqual(goals.readPicture(p.goalId, p.file), {
      mimeType: "image/png",
      data: PNG,
    });
    ctl._jobs.remove(id);
    assert.equal(goals.readPicture(p.goalId, p.file), null);
    // Its record and what bots made stay, as before.
    assert.ok(goals.getGoal(goalId));
  });

  it("several are numbered; what isn't a picture is left out", () => {
    const { id } = startJob();
    const [one] = given();
    const goalId = firstBotDone(id, [one, { data: "bm90IG9uZQ==" }, one]);
    onJob(id, goalId);
    assert.deepEqual(
      ctl._picturesOfJob(id).map((p) => p.label),
      ["Your picture", "Your picture 2"],
    );
  });

  it("a later bot is told; the first, a lead and a program aren't", () => {
    const { id } = startJob();
    assert.equal(ctl._picturesNote(id, BOTS.first, given()), "");
    assert.equal(ctl._picturesNote(id, BOTS.next, null), "");
    onJob(id, firstBotDone(id, given()));
    assert.equal(
      ctl._picturesNote(id, BOTS.next, null),
      "The user gave a picture with this job: look at it with your see_pictures tool (its name may start with a prefix, as in mcp__bot-mcp__see_pictures).",
    );
    assert.equal(ctl._picturesNote(id, BOTS.lead, null), "");
    assert.equal(ctl._picturesNote(id, BOTS.prog, null), "");
    assert.equal(ctl._picturesNote(null, BOTS.next, null), "");
  });

  it("run again: the job's copies", () => {
    const { id } = startJob();
    onJob(id, firstBotDone(id, given()));
    fs.rmSync(path.join(root, "pics"), { recursive: true });
    const job = ctl._jobs.get(id);
    assert.deepEqual(ctl._picturesForRerun(job), [
      { mimeType: "image/png", data: PNG },
    ]);
    // Its steps moved to an earlier try.
    const again = { ...job, steps: [], tries: [{ steps: job.steps }] };
    assert.equal(ctl._picturesForRerun(again).length, 1);
  });

  it("run again after its first bot failed: the conversation's", () => {
    const { id } = startJob();
    ctl._picturesNote(id, BOTS.first, given());
    const job = ctl._jobs.get(id);
    assert.deepEqual(job.pictures, [file]);
    assert.equal(ctl._picturesForRerun(job)[0].data, PNG);
  });

  it("a first bot that is a program: noted too, for a run again", () => {
    const { id } = startJob();
    assert.equal(ctl._picturesNote(id, BOTS.prog, given()), "");
    assert.equal(ctl._picturesForRerun(ctl._jobs.get(id))[0].data, PNG);
  });

  it("a deleted conversation leaves them while the job is there", () => {
    const shown = { conversation: { messages: [{ pictures: [{ file }] }] } };
    talks = { a: shown };
    ctl._followPictures();
    const { id } = startJob();
    ctl._picturesNote(id, BOTS.first, given());
    talks = {};
    ctl._followPictures();
    assert.equal(ctl._picturesForRerun(ctl._jobs.get(id))[0].data, PNG);
    ctl._jobs.remove(id);
    assert.equal(ctl._talkPictures.read(file), null);
  });

  it("a deleted job leaves a conversation's own", () => {
    talks = { a: { conversation: { messages: [{ pictures: [{ file }] }] } } };
    const { id } = startJob();
    ctl._picturesNote(id, BOTS.first, given());
    ctl._jobs.remove(id);
    assert.equal(ctl._talkPictures.read(file).data, PNG);
  });

  it("a job without pictures stays without", () => {
    const { id } = startJob();
    onJob(id, firstBotDone(id, undefined));
    assert.deepEqual(ctl._picturesOfJob(id), []);
    assert.equal(ctl._picturesNote(id, BOTS.next, null), "");
    assert.equal(ctl._picturesForRerun(ctl._jobs.get(id)), null);
  });
});
