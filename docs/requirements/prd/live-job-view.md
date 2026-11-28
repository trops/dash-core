# PRD: Live Job View — See Bots and Checks Working, Live

**Status:** In Progress
**Last Updated:** 2026-11-28
**Owner:** Dash (epic DASH-174)
**Related PRDs:** [bot-checks.md](bot-checks.md), [lead-workspace.md](lead-workspace.md) (the Build log)

---

## Executive Summary

A job on the Jobs page reads like the conversation view's Build log: its bots
as steps, the working one open with a spinner, its start time and time so far,
and a live, time-stamped feed of what it does; its checks listed from the start
of the try, each with the same mark (✓ passed, ✕ failed, spinner running with
its time, ○ waiting); the bots still to come as next. Everything shown live is
kept, so a user can review what every bot did afterwards, and trust that
nothing it shouldn't do ran.

## Problem Statement

A step said "Being checked" with nothing moving, for ten minutes of ci.sh. Its
Checks list showed only the checks already done, without the running one or
the ones after it, and only some rows had a mark (DASH-150). A step showed only
its last 600 characters: what the bot read, changed, ran or was refused was
never shown (DASH-168).

## User Stories

### LJV-001 (DASH-150): Every check, live (P0)

- The step's checks list every check of the try from the start, in order:
  passed, failed (why, what it printed, what it led to), running (spinner and
  "running 1m 52s", its output streaming), next, waiting, "waits for your
  look". Passed checks in a row fold to "9 checks passed".
- Earlier tries' failures fold above, with their output.
- Rows update without a reload (goals:changed and the step's log).

### LJV-002 (DASH-168): A step's activity, live and kept (P0)

- A running step shows its feed: what it was told, files read, edits with
  +/− and the change, commands with their output, refusals in red, its words,
  then each check ("Running check: …", its output, "✓ passed in 4m 12s" /
  "✕ failed: …") and a reviewer's run. It follows live; scrolling up pauses.
  Show everything, Copy log.
- After it ends the same log is there, after a restart, and an earlier try's
  steps keep theirs.
- A run in a bot's Activity history opens its step's whole log.
- Done bots fold to one line with ✓ and their time; the job's top line says
  "Bot 6 of 9 · running for 12m 40s"; bots still to come in the chain show as
  next.

## Implementation Notes

- **Data:** `electron/jobs/jobLog.js` keeps one log per job step,
  `<userData>/jobs/logs/<jobId>/<stepId>.jsonl`, each line a sealed batch of
  events (secretBox), written and broadcast (`bot-job-log`) every 250 ms. Caps:
  8 MB of words and output per step (what happened is always kept), 2 MB of
  output per check run, 16 KB per tool result, 32 KB of what the bot was told;
  secrets in tool inputs are hidden. A job's logs go when it's deleted
  (jobStore.remove).
- **Bot runs:** botController `_run` logs each run of a job step (or, for a
  check's retry or a reviewer, the step whose checks it's in):
  `stepLogEvents.logEventOf` maps the run's stream; the run record gets
  `log: { jobId, stepId }`.
- **Checks:** flowController's `runLoggedCheck` logs each check's start and end;
  `teeSpawn` streams what a command, repo, script or package check prints
  (checkRunner passes `deps.spawn` on).
- **IPC:** `jobs-step-log` and `jobs-ahead` ride in `flowHandlers()` (the app
  already registers that map in a loop, so no dash-electron change);
  preload `bots.jobStepLog`, `bots.jobAhead`, `bots.onJobLog`.
- **UI:** `LeadWorkspace/BuildLogRows.js` holds the Build log's row
  (`BuildLogRow`, `StepMark`, `LogActivity`), used by `BuildLogOutput` and the
  job view (`Jobs/JobBuildLog.js`). `Jobs/JobLog.js`: `ActivityFeed`,
  `CheckList`, `OutputBox`, `RunStepLog`. Pure view: `Jobs/jobLogView.js`.
  Hooks: `useStepLog`, `useJobAhead` (hooks/useJobs.js).
- Known gap: a bot's own shell command shows its output when it finishes (the
  engines don't stream tool output); a check's command streams as it runs.

## Revision History

- 2026-11-28: DASH-150 and DASH-168 built.
