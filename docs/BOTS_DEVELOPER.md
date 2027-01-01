# Bots and Jobs: Developer Guide

How jobs, checks and their logs are built in dash-core, and how to add to them. What the user sees is in [Bots, Checks and Jobs: User Guide](BOTS_AND_JOBS.md). Every module named here starts with a header comment that is the detailed reference; read it before changing the module.

---

## Where things live

| Path                                           | What                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `electron/controller/botController.js`         | Wires it all: runs bots, holds work for checks, owns the job tracker, `stopJob`, `rerunJob`, closing an ended job's checks                                                                                                                                                                    |
| `electron/controller/flowController.js`        | Runs a bot's checks as a flow (`runLoggedCheck`, `teeSpawn` streams a check's output into the job log)                                                                                                                                                                                        |
| `electron/bots/`                               | Bots: `BotRunner`, `botChecks.js` (a bot's checks, cleaned: `{ steps, onFail, maxTries, handsOn }`), `checkJobs.js` (work held while its checks run), `botHandoff.js` (the built-in Handoff check), `selfTest.js`, `strictMode.js`, `retryPolicy.js` (retrying a run on temporary AI trouble) |
| `electron/jobs/`                               | Jobs: tracker, store, log, context, rerun, open checks (below)                                                                                                                                                                                                                                |
| `electron/checks/`                             | Checks: `checkRunner.js` and `kinds/`, `dashCheck.js` (@trops/dash-check inside Dash), `stepInput.js` (a check's input), `commandRules.js` (always-blocked commands), `workspaceGuard.js`, `teamChecks.js`, `addCheck.js`                                                                     |
| `electron/mcp/`                                | MCP tools (`botTools.js`, `teamTools.js`, `guideTools.js`) and the guides an AI reads (`botsGuide.js`, `checksGuide.js`)                                                                                                                                                                      |
| `src/Components/Jobs/`                         | Job UI: `JobsPage`, `JobsSidePanel`, `JobBuildLog`, `JobLog`, `NeedsYouCards`, `FailureHeader`, `SelfTestSummary`, and pure views (`jobLogView`, `jobsPanelView`, `jobRowView`, `failureView`, `needsYouView`, `selfTestView`, `stepView`)                                                    |
| `src/Components/LeadWorkspace/BuildLogRows.js` | The Build log's rows (`BuildLogRow`, `StepMark`, `LogActivity`), shared by the conversation view and the job view                                                                                                                                                                             |
| `src/hooks/useJobs.js`                         | `useJobs`, `useStepLog`, `useJobAhead`                                                                                                                                                                                                                                                        |

Each pure view (`*View.js`) has no React and no IPC and is where the words and counts are decided; test it there. The components only draw it.

---

## Jobs

### Tracker (`electron/jobs/jobTracker.js`)

A job is one chain of work, from the first run to the last hand-on:

```
job:  { id, number, workspaceId, leadId, leadName, title, startedBy,
        conversationId, status, steps, createdAt, updatedAt, endedAt,
        picks?, item?, workspace?, try?, tries? }
step: { id, botId, botName, status, why, runAt, startedAt, endedAt,
        summary, goalId, conversationId, handoff? }
```

- **Starts**: from a lead's run, or (`chainJobs.js`) from the first run of any bot whose `completed` or `failed` hands on to another bot on its team. Every hand-on, check and retry after it joins the job.
- **Questions** (DASH-370, `src/utils/leadQuestion.isQuestion`): you or an app over MCP asked, and only the lead has a step: a record like any other, but never shown as a job. `listJobs({ work: true })` (`useJobs(id, { work: true })`) leaves them out before `limit` counts; use it for anything that shows or counts jobs. Without it you get every record, as the Inbox, Activity and `useDashboardJobs` (its `talk`) need. A job's `title` is what was typed (`askLead`'s `shown`); its `request` is all the lead was given, for Run again.
- **Trigger actions** (DASH-187, `bots/triggerActions.js`): a subscription's `action` is `handOn` (default), `run`, `pause`, `resume` or `notify`, with optional `note` (instructions), `when` (`key = value` on the source's handoff) and `maxPerHour` (run). `eventMatcher.matchSubscriptions` gives each matching `{ bot, sub }`; `botController.handleEvent` hands on as before and sends the rest to `_triggerAction`. A run starts with no cause, so a new job (queued behind the team's, `_holdForTeam`) with no item; its `why`/`startedBy` kind is `fresh`. Non-hand-on actions are kept on the job (`jobTracker.noteAction` → `job.actions`, shown by `JobBuildLog` via `jobLogView.actionRows`) and fire once per job (`hasAction`). Only hand-ons make a chain (`startsChain`, `chainAfter`) or a work-flow line (`teamFlow.isHandoff`).
- **Step statuses**: `queued`, `running`, `checking` (its checks are trying the work), `needs-you`, `done`, `failed`, `stopped`, `skipped`. A job is running while any step is queued, running or checking (and for `SETTLE_MS` after, since hand-ons start a tick later); then done, failed or stopped from its steps. Needs-you wins over running. When the user answers a bot's question, `checkJobs` tells the job's step once that it is `checking` again (it remembers the last needs-you or waiting it told), so the job and the Needs you list stop showing "waits for you" while the bot runs.
- **One job at a time** per team: a job made while its team has one going is `queued` (no steps) and starts when the one before ends.
- **Number** (DASH-170): given when the job is made, counting up per team, never reused. Kept with the job; a rerun keeps it. Jobs list by start time, newest first.
- **Item and workspace** (`jobContext.js`): `item { id, title?, url?, source? }` and `workspace { dir, branch? }` come from the task or the first handoff that names them. Once set, `item.id` never changes. Dash fills `{item.*}` and `{workspace.*}` into bots' text and gives checks `DASH_ITEM_*`, `DASH_WORKSPACE`, `DASH_BRANCH`.
- **Answers** (`stepAnswer.js`): a finished step keeps its prose (Markdown) as `summary` and the JSON block it ended with as `handoff`, found the one way Dash reads a handoff (`bots/answerJson.js`: the whole answer when it's JSON, else its last fenced block).

### Store (`electron/jobs/jobStore.js`)

```
<userData>/jobs/<jobId>.json          one file per job, sealed at rest (secretBox)
<userData>/jobs/numbers.json          { v: 1, last: { [workspaceId | ""]: n } }
<userData>/jobs/logs/<jobId>/<stepId>.jsonl   each step's log
```

Written to a temp file and renamed into place. Nothing deletes a job by itself; `deleteJob` (the user's) removes it and its logs. A job sealed by a keychain this session can't open is never shown and never overwritten. Jobs from before numbers get theirs on load, by start time.

### Log (`electron/jobs/jobLog.js`)

Each step's log is JSON lines, one sealed batch of events per line, flushed (and broadcast as `bot-job-log`) every 250 ms. Events: `start`, `text`, `tool` (input with secrets hidden), `result`, `refused`, `warning`, `end`, `check`, `check-output`, `check-end`, `cut`. `stepLogEvents.js` maps a bot run's stream events to them; `flowController.runLoggedCheck` logs each check. Caps: 8 MB per step (the events that say what happened are always kept), 2 MB per check run, 16 KB per tool result, 32 KB of what the bot was told. The renderer reads it over `jobs-step-log` and `jobs-ahead` (preload `bots.jobStepLog`, `bots.jobAhead`, `bots.onJobLog`).

Tool inputs in the feed are readable (`Atlassian MCP › getJiraIssue DASH-137`): a key's words and values are shown, and only values that look like secrets are hidden.

### Rerun (`electron/jobs/rerunJob.js`, `botController.rerunJob`)

Only a failed or stopped job runs again. Its steps move to `tries` (the last `MAX_TRIES`), `try` counts up, and the chain restarts from its first bot for the same item. Every bot and check runs again. `rerunNote` tells each bot it's a rerun and what the earlier try did (answers, handoffs, the tools it called, what a self-test skipped), fenced as untrusted data. A team with the standard handoff has its setup checked first, as for a new job. An MCP task follows the new try.

### Repo copies (`electron/jobs/repoCopies.js`, `botController._repoCopiesBefore`)

A team whose settings declare a yes/no `repoCopies` (on), a `repo` table with `url` and `baseBranch` columns and a `workRoot` folder keeps a copy of each row at `<workRoot>/_repos/<key>` (DASH-204). `_run` calls `_repoCopiesBefore` once per try, before the job's first step starts (the job has no steps and no `repoCopies` yet): it notes each row `running` on the job (`jobTracker.noteRepoCopy`), updates them in parallel (`updateRepoCopy`: clone when missing, else `fetch` + `reset --hard origin/<base>` + `worktree prune`; `execFile`, no shell; 5 minutes each; one update per folder at a time), notes each `done` or `failed`, then runs the bot whatever happened. Git is signed in with the first team bot's GitHub token (`gitSignInEnv`); errors are redacted. A job let out of the queue or run again isn't stopped by its pickup timer while a copy is `running`. The Build log shows `job.repoCopies` above the steps (`jobLogView.repoCopyRows`).

### Closing open checks (`electron/jobs/openChecks.js`)

A step that's `checking` or `needs-you` has an open check job (a goal on the ledger). `stopJob` closes them (`openCheckGoals`) so a stopped job's approval doesn't keep saying "1 needs you". When a job ends, `_closeEndedJobChecks` closes every check job it left open (`endedJobGoals`, all tries), and the same sweep runs a moment after the app starts, for ones left open before.

### Needs you

`src/Components/Jobs/jobText.jobsNeedingYou(jobs, approvals)` is the one definition of a job waiting on you. `needsYou()` turns it into `kind: "job"` items, and the right rail's badge, the panel's NEEDS YOU, the Jobs page and the dashboard's Needs you all read those items, so their counts match. Keep it that way: never count needs-you somewhere else.

---

## Checks

### The runner (`electron/checks/checkRunner.js`)

`runCheck(check, input, deps)` runs one check of any kind on a step's standard input (`stepInput.buildInput`) and answers `{ pass, reason, details, output?, kind, ms }`. Kinds: `rules`, `command`, `script`, `tool`, `repo`, `package`, `recipe`, `helper`, and the built-ins `git-on-branch`, `git-committed`, `pr-ci`, `handoff-has`, `merged-prs-done` (`kinds/factory.js`; the last in `kinds/mergedPrs.js`: a read-only tracker search, each ticket's last PR link, its state on GitHub, and `sweepPlan` — merged → done, closed → comment, open → none). A bot's check step wraps one (`{ kind: "check", check }`), next to `reviewer` and `you` steps (`bots/botChecks.js`).

- Every kind only looks. A command runs with `commandRules` refusing the always-blocked commands; a script runs sealed (`kinds/sealedRunner.js`); a tool check calls only tools that can't change anything.
- **Workspace guard** (`workspaceGuard.js`): `command`, `repo`, `package`, `recipe` and `helper` checks (recipes and helpers only when they use a `git.`, `node.` or `files.` helper) fail when the job's workspace is gone, instead of passing on "no changes". `ifNoWorkspace: "run"` opts out (a check that proves the folder was removed runs in the bot's own folder).
- **Repo checks** (`kinds/repo.js`) read `.dash/checks/<name>` from the repo's base branch, not the workspace, so the branch can't change its judge.
- **Helpers and recipes** (`kinds/helper.js`, `kinds/recipe.js`, `dashCheck.js`) run @trops/dash-check in Dash's process. `handoffFrom: "handed"` gives the helper the handoff the bot was handed. They're validated when the bot is saved.
- **Providers it can't reach** (`providerReach.js`, DASH-202): a check's `callTool` (`flows/flowBotHooks.js`) answers `{ isError, text, unreachable: true }` for a Claude connector, a provider not on the Providers page, one that fails to start or isn't connected. `runCheck` then fails with that text and `setup: true`; the flow runner records it as `needs-you` (`setup` on the record), and `checkJobs` leaves it for the user whatever `onFail` is. At save time `checkBot` refuses a check whose `server` is a connector (`ctx.connectors`, from the provider list's `providerClass`).
- **A step's own `onFail`/`maxTries`** (DASH-213): `cleanCheckStep` keeps them on check and reviewer steps and `checksError` refuses a bad value; `checksFlow` adds the fail edge from the step's `onFail || checks.onFail` (only `retry` gets one) and copies them onto the flow step only when set (`flowModel.cleanStep` keeps them); `afterStep` limits rounds by `step.maxTries` first; `checkJobs.onChange` waits only when the step the job is at (`step.onFail || flow.onFail`) is `you`, else closes it as failed.
- **Self-tests**: `pr-ci` passes as skipped; outward tools and commands are skipped or blocked (`bots/selfTest.js`); checks get `DASH_TEST=1`.

### Adding a deterministic check

New deterministic checks for the factory go into **@trops/dash-check** as a helper, not as shell in a bot and not as a new kind here:

1. In the [dash-check](https://github.com/trops/dash-check) repo: add the helper (`defineHelper`, typed params with defaults), its tests, an example, and its row in the README's helper reference. Release it (its CLAUDE.md has the steps).
2. Here: bump `@trops/dash-check` in package.json.
3. To offer it in Bots › Checks, add its id to `FACTORY_HELPERS` in `electron/checks/kinds/helper.js` and, with its label, in `src/Components/Bots/checksView.js`. Any library helper already works in a `helper` or `recipe` step without this.
4. Name it in the helper lists of `electron/mcp/botsGuide.js` and `electron/mcp/checksGuide.js`. `skills/dash-check-authoring/SKILL.md` is the same text as the checks guide (a test keeps them equal): change both.

A repo's own rule that only one repo needs belongs in that repo: a `.dash/checks/<name>.check.json` (or `.check.js`) run by a `repo` step. Repo CI lives in the repo's scripts (`npm run ci`); a bot's check runs the script, never a copy of its commands.

---

### The checks library (`electron/checks/checkLibrary.js`, DASH-350)

- **Store:** `<userData>/check-library.json` (`{ checks, adopted, came }`): the user's checks, `{ id: "chk_…", name, what, kind, check, inputs: [{ key, label, default }], made?, came? }`. `kind` is an engine kind or `"bot"` (a bot's verdict: `check = { botId, judge }`). Package checks (`pkg:@trops/dash-check/<helper>`, `pkg:<starter>`, `pkg:@scope/name`) and built-ins (`builtin:<kind>`) are listed from the package store and dash-check, never copied.
- **Steps:** a bot's check step keeps `libraryId` and its own `values`, plus the check it runs resolved with them (`stepFor`), so `checkRunner` is unchanged. `{key}` in a check of yours is filled from the step's values (or the input's default); other placeholders (`{item.id}`, team settings) are left for the job. Saving a check rewrites every step that uses it (`rewriteSteps`); deleting it takes those steps off.
- **First load:** `adoptBotChecks` turns each bot's existing checks into library entries once (one per distinct check), and points package and built-in steps at their entries.
- **IPC:** `checkLibraryController.js` (`check-library-*`, `mainApi.checkLibrary`: list, save, remove, draft, putOnStep, uninstallPackage), registered from `botSkillMethods.setupSkillIpc`. `draft` runs the Dash Lead with no tools and accepts only rules, script, tool, command or bot.
- **Registry:** `manifestChecks.js` adds `checks` (yours, whole, no secret defaults) and `checkPackages` (registry packages and versions) to a team manifest; install saves them beside any of yours (never over), marks them `came`, and relinks the steps.

## Which AI runs a bot (`electron/bots/aiPick.js`)

`pickAi` decides it for runs, lists and Setup alike: the bot's own, else its job's default (Settings › AI models), else "Run AI with". Its own is either a **provider profile** (`bot.aiProfile`) or its `provider`, `model`, `thinking` and `answerLength`.

- **Provider profiles** (`aiProfiles.js`, DASH-369) are in the bot settings as `ai.profiles`. `withProfile` lays one over a bot or a default; `savedAi` keeps a saved bot to a profile or its own settings, never both. Not to be confused with account profiles (`electron/profile/`).
- **Thinking levels** (`src/utils/thinkingLevels.js`) are per model: `levelsFor` says which there are, or why none; `levelOf` which one a run uses, null for the model's own default. Screens and the main process both read it. An older bot's `style` is read there too.
- **Changing them** (`controller/aiProfileMethods.js`): `setBotSettings({ ai })` takes `saveProfile`, `removeProfile: { id, to }` and `keep`. A change that some bots can't follow is refused unless `keep` is true; `ai-providers:fits` with `{ change }` lists those bots first (`cantFollow`).
- **On screen** (`src/Components/Settings/aiProviders/`): `providerProfiles.js` has the words and the picker values (`profile:<id>` in a list that has models too); `ThinkingField.js` is the only field for thinking and answer length; `useKeepQuestion` asks before a change that some bots can't follow.

## Skills (`electron/skills/`, DASH-267)

A skill is reusable know-how a bot loads only when it needs it: a folder with a `SKILL.md` in the
Agent Skills format (frontmatter `name`, `description`, optional `metadata.version` and
`metadata.dash-needs`; then Markdown).

- `skillFormat.js` reads and checks a SKILL.md (name = folder, description ≤ 1024, body ≤ 8 KB for
  yours, 32 KB for built-ins). Fields that grant things elsewhere (`allowed-tools`, `hooks`, `model`, …)
  are reported as ignored and **never applied**: a skill can't widen what a bot may do.
- `skillLibrary.js`: built-in skills are dash-core's `skills/` folder (shipped in the npm package,
  read-only); yours are `<userData>/skills/<name>/`. A skill of yours can't take a built-in's name.
- `skillTools.js`: a bot's skills are `bot.skills` plus its team's `teams[workspaceId].skills`, by
  name. `botController._resolveTools` adds a short "Skills you can use" list (names and descriptions
  only) to the run's prompt notes and two in-process tools on the virtual `bot-skills` server
  (auto-allowed): `use_skill(name)` (the body, team values filled in, prefixed with its name, version
  and hash so the job log shows what was loaded) and `read_skill_file(name, path)` (fenced to the
  skill's folder). A run keeps the version it loaded first (`skillCache` per run in BotRunner).
- They're plain tools, so every engine gets them the same way. The Claude Agent SDK's own `Skill`
  tool stays off (`claudeAgentEngine.js`), as do the user's `~/.claude` skills.
- A bot with no skills gets exactly the prompt and tools it got before.
- Always load (DASH-274): `bot.alwaysSkills` (its own skills only). `skillsForRun` puts their text
  (team values filled) in a "Skills loaded for you" block and lists only the rest for `use_skill`;
  with none left on demand the run gets only `read_skill_file`. `skillUsage` adds each bot row's
  `recent` loads (last 10 runs) and `suggestAlways` (≥ 70% of ≥ 5 runs) for the form's hint.
- Settings › Skills (DASH-269): `controller/skillController.js` (list with usage from
  `skills/skillUsage.js`, save, remove with detach, import a folder, team skills), its IPC channels in
  `events/skillEvents.js` registered by dash-core itself (`botSkillMethods.setupSkillIpc`, from
  botController.init — no dash-electron change), and `mainApi.skills` (`api/skillsApi.js`). Runs
  record `{ tool: "use_skill", skill }` in `toolCalls` so loads can be counted. UI:
  `AppPages/SkillsPage.js`, `Settings/details/BotSkillsField.js`.
- Save as skill (DASH-272): `skills/sharedText.js` finds paragraphs bots share (normalised exact
  matches; near matches by word 3-gram overlap for longer ones; consecutive paragraphs join one
  group). `skillController.extract` saves the skill, attaches it and removes each bot's own copy
  (`remove`: a string, or paragraphs one by one).
- Suggested skills (DASH-273): `skills/failurePatterns.js` reads bots' runs (no AI): an episode
  is the runs sharing `run.checks.goalId`; a fix run's prompt ends with the failed check and its
  reason (`"<check>" failed: <reason>` … `Fix that, then answer again in full.`, botChecks.js). A
  pattern is the same check (reasons alike, numbers ignored) in ≥3 of the last 10 episodes that
  passed in the end; test runs, leads and Dash team bots are left out. `skills/skillSuggestions.js`
  keeps dismissed/started in `<userData>/skills/.suggestions.json` and, once a started bot has a
  new skill, `outcomeSince` compares before and after. UI: `AppPages/SkillSuggestions.js`.
- Skill in Create (DASH-270): plan pieces `{ kind: "skill", source: "new"|"update", name,
description, instructions, attachTo?, replaces? }` (validated in both `teamPlan.js` copies; a skill
  plan is only skills). `skills/skillPlan.js` makes the build's fixed steps (makeskill, attachskill,
  trimskill) and runs them through `botSkillMethods.planSkillDeps`. The Planner gets `list_skills` and
  `read_bot` (`skills/skillRoleTools.js`) and a built-in skill, `dash-skill-planning`, from its role
  spec (`dashTeam.js` `skills`, added at run time like its instructions).

## MCP

`teamTools.js` and `botTools.js`. A task's view (`get_task_status`, `list_tasks`) has `taskId`, `jobNumber` (the job's `#N`, when it has a job), `task`, `team`, `item`, `status` (`waiting`, `queued` with `position`, `waitingFor` and `waitingForJobNumber`, `running`, `needs`, `done`, `failed`, `expired`), `steps`, `approvals` and, when done, `summary` and `handOns`. `test_team` runs a self-test (`testItem` sets the test item); `check_team_setup` runs Check setup; `list_check_helpers` lists the dash-check palette (with `workspace`, a repo's own helpers too). The switches that offer each tool are in `toolSwitches.js` (bot tools and `answer_approval` are off by default).

---

## UI rules

- **Reuse the Build log.** Job and activity views are built from `LeadWorkspace/BuildLogRows.js` (`BuildLogRow`, `StepMark`, `LogActivity`) and `Jobs/JobLog.js` (`ActivityFeed`, `CheckList`, `OutputBox`). Don't build another log or step list.
- **Theme tokens only.** Aurora roles (`dr-role-*`), `currentTheme[...]` tokens or dash-react components; lint `dash/no-palette-classes` and `dash/no-theme-key-classes` (a theme key such as `text-primary-medium` is not a class: use `${currentTheme["text-primary-medium"]}`).
- Components from `@trops/dash-react` only.

---

## Release

- **dash-core**: `npm run ci:release -- -m "type(scope): message"` is the only release path (`scripts/ci.sh`, resumable; see CLAUDE.md). It waits for PR CI, merges, tags; `release-package.yml` publishes to npm and picks the version.
- **dash-electron**: its `bump-deps` workflow opens `chore(deps): take @trops/dash-core X` on its own. Ship it with `npm run ci:release` on that branch, which bumps the app version. A bump PR made any other way **must bump the app version too** (`npm version <next> --no-git-tag-version`), or the release stops with "Tag v… already exists". A dash-core change that needs dash-electron (a new rail button, say) rides in that bump PR or one like it.
- **@trops/dash-check**: version bump in a PR, then a `v<version>` tag on the merge commit publishes it.
