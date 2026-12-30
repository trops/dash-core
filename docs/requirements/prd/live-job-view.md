# PRD: Live Job View — See Bots and Checks Working, Live

**Status:** Implemented
**Last Updated:** 2026-12-15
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

### LJV-003 (DASH-166): Jobs panel on a dashboard, one Needs you (P1)

- _(Was: a Jobs button on the app's right rail, DASH-175. Changed by the screen map, John's call 2 A, 2026-12-11; built DASH-339.)_
  A **Jobs** button on the dashboard (app-navigation NAV-016 AC16), with the count of its jobs running and
  needing you, opens **this dashboard's Jobs screen** in place of the dashboard (**← <dashboard>** back,
  **Workflow** beside it). It lists the dashboard's jobs (Search jobs; Show: All / Needs you / Running / Done /
  Failed) and the bots' own runs in the same list (AC7); a picked job opens beside the list: its state and "Job #12 · <dashboard> ·
  try 1", Open <ticket>, ⋯ (Copy log, Delete job), its steps, what it needs from you (a "You approve" check as **Approve plan** — the
  check's name, "You approve the plan" or "Plan approved" → "Approve plan", else "Approve" — and **Send back…**, which opens the note for
  the bot; a question; a tool approval), Files, What the bots know, Message the team (through its lead), and
  Stop job / Run again from here. The right sidebar holds only the lead's icon; a job picked in the lead's
  Inbox, Running or History opens on this screen at that step.
  - [x] AC1 (DASH-339): the team bar's and the Workflow's **Jobs** open the screen; **← <dashboard>** and
        Escape go back; **Workflow** opens the dashboard's Workflow.
  - [x] AC2 (DASH-339): the screen's header, search, Show, list and job pane are there in every state: a
        dashboard with no jobs shows "No jobs yet · Run the workflow, or Test it first." and "No job picked".
        With jobs, one is always picked (as the board): the jobs waiting on you are listed first, and the first
        job listed is picked on open.
  - [x] AC6 (DASH-339, John 2026-12-16: "Drop them"): nothing under the job's title but its steps: no "Bot 3 of 6 ·
        waiting for you" and no "<who>, from a trigger · <when>" (the job view before it had them; the header's state
        and "Job #N · <dashboard> · try N" say it). A later try still says which try failed and how.
  - [x] AC5 (DASH-339, John's approved board 2026-12-16; told as a sequence since AC8): each bot's **View its
        work** opens its log, in this order: when it started and why (and, when they apply, reused, ran for real, a self-test's skips, a
        refusal), **What it was told** (see what it was told, What this bot was given), **Its activity** (Copy
        log), **What <bot> said**, its **Checks** (each with pass or fail, who judged it, why, its output, earlier
        tries and what happened then), **Its handoff** (every field, Show handoff JSON), **Files it changed**,
        what it needs from you, and See checks / <bot>'s earlier runs. A step waiting on you, failed or working
        opens on its own. There is no Log under the job: earlier tries, repo copies and what fired after its bots
        show with the steps.
  - [x] AC7 (2026-12-28, John: "I couldn't find a job that had run, because it only showed up in the Checked
        Runs way at the bottom"; drawing 27): **one list.** A bot you ran by itself is a row like a job's (its
        title, "Done · 2 min"), among the jobs by when it started; what waits on you comes first, runs too.
        There is no "Checked runs" heading. Search and Show find both (Failed too). Its source, tries and
        checks are on its page, not its row. It opens in the same panel as a job.
        A job's earlier tries aren't listed again: they are on its page ("Try 1", "Show all of try 1"), unless
        one still waits on you.
  - [x] AC8 (2026-12-28, John: "this looks great, but the job runs dont look like this in this sequence";
        drawing 27): **a job reads top to bottom, like a bot's own run**: who asked whom, each bot's tries, the
        check that failed and where it went, what passed, what you did, and who it was handed on to. A lead
        that asked its bots finishes after them. An earlier try's View its work shows its answer; the latest
        try's opens the whole log (AC5). What a bot said (its first line) is under its latest try. Bots still
        to come say "<bot> hasn't started yet".
  - [x] AC9 (2026-12-28, drawing 27): the job's panel keeps the page's padding on every side.
  - [x] AC10 (2026-12-29, John: "there is no indicator of 'working' ... and it auto expands the work which I do
  - [x] AC11 (2026-12-29, the first real ticket; John: "Yes, fix those first"): **A bot doing its work again says so.** After you answer its question, or a check sends it back, its row says "is trying again, try 2" and not "Checking try 1…", and what it said before isn't repeated under it. What a step says it did is the bot's final answer, also when the answer is long or reused in a later try. The approval box's text buttons aren't cut off at the left.
        find a little annoying"): **a bot at work shows a turning spinner on its row and stays folded** until you
        press View its work; what you opened stays open while it works. Only a step that failed opens on its own:
        what a step needs you for is in the bar (lead-workspace AC10a, AC10f).
  - [x] AC3 (DASH-339): a failed job's row has **Retry** (run again from where it stopped).
  - [x] AC4 (DASH-339): **Message the team** sends the text to the job's lead, in its conversation, as
        "About job #N · <title>: <text>". Replaced 2026-12-27 by **Ask the lead** (lead-workspace AC10d).
- The panel: NEEDS YOU first (each "#43 · Triage asks you a question", the
  job's title under it; a click opens job #43 on the Jobs page at that
  step), RUNNING as each job's compact Build log ("Bot 6 of 9 · running for
  12m 40s", the bots done folded to one line with their time, the working
  bot open with its newest activity and its checks, the bots to come on one
  line, Open job #44), then RECENT, one line each ("#42 · DASH-141 · Done").
  Open the Jobs page; Close.
- One source for "needs you": the panel's NEEDS YOU, its toggle's count,
  the Jobs tab's badge and the dashboard's Needs you (bot notifications)
  are all needsYou()'s items. A job that waits on you — a check waiting for
  your look (a "You approve" step such as Triage's plan approval), a
  question, a paused bot — is an item of its own (`kind: "job"`) unless a
  tool approval already names that job. Each names #N and the step, and
  opens it there.

### LJV-004: Widgets show their dashboard's jobs (P1)

A dashboard can be an application around its team's work (the Code Factory, asked for 2026-12-27), so a
widget can read its own dashboard's jobs. Reading only: a widget starts work by sending an event a bot runs
on (team-dashboards TD-005), and only the user approves or stops a job, on the Jobs screen.

- [x] AC1: `useDashboardJobs({ limit })` lists the widget's dashboard's jobs, newest first, live.
- [x] AC2: `useDashboardJob(jobId)` has each step's bot (`botId`, `name`: two steps can share a name), words, handoff and checks, what was sent back, all of the job's `pictures` in order, and the
      bots still to come. Another dashboard's job is null.
- [x] AC3: Neither gives the folder on this computer, what the bots were told, or a way to approve, run or stop.
- [x] AC4: `open(stepId)` shows the job on the dashboard's Jobs screen, at that step.
- [x] AC5: A question to the lead is a job too: `talk` says only the lead has worked on it, so a widget doesn't
      show it as work on the ticket. `step.lead` marks the lead's own step.

### LJV-005: A widget's event says which ticket it's about (P1)

- [x] AC1: An event whose payload has `item: { id, title, url, source }` starts a job about that item from its
      first step, also when the job waits its turn. It's cleaned like any other item.
- [x] AC2: The job is named "DASH-266 Permission prompt…", not after the event.

---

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
- **Jobs panel (DASH-166):** `jobText.jobsNeedingYou(jobs, approvals)` is
  the one definition of a job that waits on you (needsYouStep, ended jobs
  skipped). `needsYou({ jobs })` adds `kind: "job"` items from it; every item
  carries `dashboard`, and an approval's `job` has `stepId`.
  `needsYou.jobNeedsHere(items, workspaceId)` is a dashboard's job items.
  `BotNotifications/useNeedsYou` loads and computes them (used by
  BotNotificationsPanel and DashboardStage). `Jobs/jobsPanelView.js` sorts
  the panel (NEEDS YOU / RUNNING / RECENT, the toggle's line);
  `Jobs/JobsSidePanel.js` draws it from `JobBuildLog compact`
  (`jobLogView.compactRows` folds the done and the to-come bots) and
  JobsPage's `JobNumber`, `JobLogHead`, `JobDot`. `openJob(jobId, stepId)`:
  the Jobs page scrolls to that step (`jobLink.stepId` → JobDetail `goTo`).
- **Right rail (DASH-175):** `Jobs/JobsRailPanel.js` wraps JobsSidePanel
  with the "This dashboard / All" toggle (`jobsPanelView.railJobsView`) and
  reports its badge (`onNeedsChange({ count })`); it stays mounted while
  collapsed so the badge stays live. dash-electron's
  `src/AssistantDock/AssistantDock.js` mounts it with its rail button. The
  dashboard header's Jobs button is gone.
- Known gap: a bot's own shell command shows its output when it finishes (the
  engines don't stream tool output); a check's command streams as it runs.

## Revision History

- 2026-11-28: DASH-150 and DASH-168 built.
- 2026-11-28: DASH-166 built: the Jobs panel, one Needs you.
- 2026-11-28: DASH-175: the Jobs panel moved from the dashboard header to the app's right rail (JobsRailPanel). LJV-003 updated (DASH-176).
- 2026-12-15: DASH-339: LJV-003 is the dashboard's own Jobs screen (the screen map's Jobs story, call 2 A); the lead's Running, History and Inbox open jobs there.
- 2026-12-28: LJV-003: a step and its checks show their pictures in the job, side by side; a click opens them large (bot-checks CHK-009).
- 2026-12-29: LJV-003, LJV-004: a picture opens one at a time, with the rest of the job's; `useDashboardJob` has them all in `pictures` (bot-checks CHK-009 AC11).
