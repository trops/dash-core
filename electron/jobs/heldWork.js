/**
 * heldWork.js — what a bot was about to hand on while its checks wait for
 * you (checkJobs), kept through a restart, so its job goes on when you
 * answer: one file,
 *
 *   <root>/held.json   { v: 1, sealed: { [goalId]: entry } }
 *
 * sealed like the jobs beside it (jobStore). A file this session can't open
 * reads as empty and is left alone until there's new work to keep.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const FILE = "held.json";

/** @param {{ root: string, box?: { seal: Function, open: Function } }} p */
function createHeldWork({ root, box = null }) {
  const file = path.join(root, FILE);

  /** @returns {object} goalId → what goes out when it passes */
  function load() {
    try {
      const { sealed } = JSON.parse(fs.readFileSync(file, "utf8"));
      const json = box ? box.open(sealed) : sealed;
      const all = json ? JSON.parse(json) : null;
      return all && typeof all === "object" && !Array.isArray(all) ? all : {};
    } catch (_e) {
      return {}; // None kept, or not ours to open.
    }
  }

  function save(all) {
    try {
      fs.mkdirSync(root, { recursive: true });
      const json = JSON.stringify(all);
      const tmp = `${file}.tmp`;
      fs.writeFileSync(
        tmp,
        JSON.stringify({ v: 1, sealed: box ? box.seal(json) : json }),
      );
      fs.renameSync(tmp, file);
    } catch (_e) {
      // Still in memory; only a restart would miss it.
    }
  }

  return { load, save };
}

/**
 * After a restart, once the goals ledger is open: a job still waiting for an
 * answer to something that's gone or was closed can't go on, so it stops.
 * @param {{ list: Function, checksMoved: Function }} jobs  the job tracker
 * @param {{ store: () => object|null }} goals
 */
function endGoneWaits(jobs, goals) {
  const ledger = goals.store();
  if (!ledger) return;
  for (const job of jobs.list()) {
    for (const s of job.steps || []) {
      if (s.status !== "needs-you" || !s.goalId || s.waiting) continue;
      const goal = ledger.getGoal(s.goalId);
      if (!goal || goal.closed) jobs.checksMoved(s.goalId, "stopped");
    }
  }
}

/** Held work in the jobs folder, beside the bots'. */
const heldWorkBeside = (botsRoot, box) =>
  createHeldWork({
    root: path.join(path.dirname(botsRoot), "jobs"),
    box: box || null,
  });

/**
 * A moment after start, once the goals ledger is open with the app's own
 * key: jobs that can't go on stop, and ended jobs' open checks close.
 */
function sweepAfterStart(ctl, goals) {
  const sweep = setTimeout(() => {
    endGoneWaits(ctl._jobs, goals);
    for (const job of ctl._jobs.list()) ctl._closeEndedJobChecks(job);
  }, 10000);
  if (typeof sweep.unref === "function") sweep.unref();
}

module.exports = {
  createHeldWork,
  endGoneWaits,
  heldWorkBeside,
  sweepAfterStart,
};
