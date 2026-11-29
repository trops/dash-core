/**
 * jobStore.js — where jobs are kept (DASH-28, DASH-31): one file per job,
 *
 *   <root>/<jobId>.json
 *
 * sealed at rest like goals and bot runs (secretBox; plain without a
 * keychain), written to a temp file and renamed into place. Jobs are the
 * user's history on their own computer, so nothing here deletes one by
 * itself: only deleteJob, when the user asks.
 *
 * Job numbers (DASH-170): each job has a short number per team (`number`,
 * shown as "#42"), counted up as jobs start and never used twice, even
 * after a job is deleted. The last one given per team is kept in
 *
 *   <root>/numbers.json   { v: 1, last: { [workspaceId | ""]: n } }
 *
 * Jobs kept before numbers existed get theirs on load, by when they
 * started.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const JOB_ID = /^job_[a-z0-9]+$/;
const NUMBERS = "numbers.json";
// Each job's step logs (DASH-168): <root>/logs/<jobId>/<stepId>.jsonl.
const LOGS = "logs";

/** A team's key in the numbers file: its workspaceId, or "" for none. */
const teamKey = (workspaceId) =>
  workspaceId == null ? "" : String(workspaceId);

/**
 * @param {{ root: string, box?: { seal: Function, open: Function } }} p
 */
function createJobStore({ root, box = null }) {
  const jobs = new Map();
  // Sealed by a keychain this session can't open: never shown, never
  // overwritten.
  const unreadable = new Set();

  const fileOf = (id) => path.join(root, `${id}.json`);
  // The last number given per team (DASH-170).
  let last = {};

  function readNumbers() {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(root, NUMBERS), "utf8"));
      const out = {};
      for (const [k, v] of Object.entries((raw && raw.last) || {})) {
        if (Number.isInteger(v) && v > 0) out[k] = v;
      }
      return out;
    } catch (_e) {
      return {};
    }
  }

  function writeNumbers() {
    fs.mkdirSync(root, { recursive: true });
    const file = path.join(root, NUMBERS);
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ v: 1, last }));
    fs.renameSync(tmp, file);
  }

  /** The highest number given to a team: the file's, or its jobs'. */
  function lastOf(key) {
    let n = last[key] || 0;
    for (const j of jobs.values()) {
      if (teamKey(j.workspaceId) === key && Number.isInteger(j.number)) {
        n = Math.max(n, j.number);
      }
    }
    return n;
  }

  /** The next number for a job of this team, kept so it's never reused. */
  function nextNumber(workspaceId) {
    const key = teamKey(workspaceId);
    const n = lastOf(key) + 1;
    last = { ...last, [key]: n };
    try {
      writeNumbers();
    } catch (_e) {
      // Kept in memory; written with the next one.
    }
    return n;
  }

  /** Jobs kept before numbers: theirs by when they started, oldest first. */
  function numberOldJobs() {
    const missing = [...jobs.values()]
      .filter((j) => !Number.isInteger(j.number) || j.number < 1)
      .sort(
        (a, b) =>
          String(a.createdAt || "").localeCompare(String(b.createdAt || "")) ||
          String(a.id).localeCompare(String(b.id)),
      );
    if (!missing.length) return;
    for (const job of missing) {
      job.number = nextNumber(job.workspaceId);
      try {
        save(job);
      } catch (_e) {
        // Numbered in memory; written on its next change.
      }
    }
  }

  function readRecord(file) {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    if (raw && typeof raw.sealed === "string") {
      const opened = box ? box.open(raw.sealed) : raw.sealed;
      if (opened == null) throw new Error("sealed by another keychain");
      return JSON.parse(opened);
    }
    return raw;
  }

  function load() {
    jobs.clear();
    unreadable.clear();
    last = readNumbers();
    let names = [];
    try {
      names = fs.readdirSync(root);
    } catch (_e) {
      return; // No jobs yet.
    }
    for (const name of names) {
      const id = name.replace(/\.json$/, "");
      if (!name.endsWith(".json") || !JOB_ID.test(id)) continue;
      try {
        const job = readRecord(fileOf(id));
        if (job && job.id === id) jobs.set(id, job);
      } catch (_e) {
        unreadable.add(id);
      }
    }
    numberOldJobs();
  }

  function save(job) {
    if (!job || !JOB_ID.test(String(job.id || ""))) return false;
    if (unreadable.has(job.id)) return false;
    fs.mkdirSync(root, { recursive: true });
    const file = fileOf(job.id);
    const json = JSON.stringify(job);
    const tmp = `${file}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ v: 1, sealed: box ? box.seal(json) : json }),
    );
    fs.renameSync(tmp, file);
    jobs.set(job.id, job);
    return true;
  }

  function remove(id) {
    if (!JOB_ID.test(String(id || ""))) return false;
    const had = jobs.delete(id) || unreadable.delete(id);
    try {
      fs.rmSync(fileOf(id), { force: true });
    } catch (_e) {
      // Gone already.
    }
    // Its steps' logs (DASH-168, jobLog.js) go with it.
    try {
      fs.rmSync(path.join(root, LOGS, id), { recursive: true, force: true });
    } catch (_e) {
      // None kept.
    }
    return had;
  }

  load();
  return {
    JOB_ID,
    load,
    save,
    remove,
    nextNumber,
    get: (id) => jobs.get(id) || null,
    /** Every kept job's id, one that can't be read included (DASH-179). */
    ids: () => [...jobs.keys(), ...unreadable],
    /** Every job, newest change first. */
    list: () =>
      [...jobs.values()].sort((a, b) =>
        String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")),
      ),
  };
}

module.exports = { createJobStore, JOB_ID, teamKey, LOGS };
