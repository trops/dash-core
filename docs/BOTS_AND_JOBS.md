# Bots, Checks and Jobs: User Guide

What you see and do in Dash when bots work for you: teams, what a bot may do, the checks that hold its work, and the jobs that record it. For how it's built, see [Bots and Jobs: Developer Guide](BOTS_DEVELOPER.md). An AI building a team over MCP reads the same rules from `get_setup_guide({ topic: "bots" })` and `get_setup_guide({ topic: "checks" })` (`electron/mcp/botsGuide.js`, `electron/mcp/checksGuide.js`).

---

## Teams and bots

A **team** is a dashboard's bots, with one **lead** you talk to. Every dashboard has a **team bar** under its title: the bots' faces, "<dashboard> team · N bots" (the lead counted; "just its lead" for a team that is only its lead), the next run and On / Paused (labels), then **Workflow** and **Jobs** ("N running", "N need you"). Each dashboard has one **workflow**: its **Workflow** button opens it, and "← <dashboard>" goes back. Its header runs it: **Run now**, **Pause / Resume** (every bot of the team, the lead too; Resume waits, "Fix setup first", while the setup fails), **Stop** (asks first), **Setup** and **Jobs**. **Setup** says how the setup stands, **Setup · Ready** or **Setup · N to fix**, and opens the **Setup panel** at the right: a card per step's bot, in workflow order (the lead isn't a step), and under it a row per thing that bot needs to do its step, ✓ or ✗ with what was found: the AI it runs on signed in, each provider it uses, its ticket source connected, each setting it needs (the work folder there on this computer), repo access, the repo checks its steps run, its package commands on. It's all checked on its own when the Workflow opens and whenever the team, its bots or their connections change; there's no test item and no test job (someone who downloads a workflow has none of its publisher's test data). A failing row's fix (**Connect**, **Sign in**, **Set in Team** / **Fill in**, **Go to it**) opens the app's own place to create or edit it, and closing Settings checks again; **Review and turn on** (package commands) is done in the panel. While something fails, the Workflow says **This team can't take work yet**, the first problem ("Coder: connect GitHub."), and **Setup**. With no steps yet, Run now, Pause, Stop and Setup wait, saying "Add a step first". **Dry run** (DASH-349), next to Setup, opens a window to run the steps you pick as a test job: nothing leaves the computer. The line reads top to bottom: **What starts a job** (by hand or by asking the lead, a schedule, a widget event, another workflow finishing; Queue jobs is here too), each bot (◆) with its checks (✓, "↺ <bot>" where a fail goes) and its "you approve" stops (⏸), then **When it ends**. **+** between steps and after the last ("Add the first step" on an empty workflow) adds **A bot does work** (its panel, "Which bot? It lands here, as step N.": **Find a bot: yours or the registry** opens the Add bots window for that step, where **Use here** (a registry bot **Get and use**) moves the bot onto this team and into the step; **+ Make a new bot** opens the Create window on Making a bot; **On this team** lists the team's other bots (never its lead) with **Use here**; ↑ ↓ move the new step and **Remove step** drops it. The checks below the + now check its work), **Check the work** (the bot's checks editor, adding at that place) or **Stop for my OK**. A bot row shows its **Step panel**: a summary (SOUL.md, Skills, Tools, Model), Move up / Move down and Remove step (with Undo), and **Edit bot**, which opens its window over the workflow. A check or stop row opens the checks editor on that step. The Workflow opens with its start picked (**What starts a job**), as the screen map draws it. With nothing picked (clicking the picked block again), the right side is **How it runs**: "Bots pass work in a standard format", **Stop and ask me before** Starting the work and Merging (when the team's package offers them), and **Budget…**. **When it ends › Show the result in** lists this dashboard's widgets that take a bot's result; picking one wires the last bot's result to it, as Dashboard settings › Wiring does. The line is the team's longest chain of hand-ons; bots not on it keep their own starts and are offered under + › A bot does work. Export and Publish team are in Dashboard settings › Bots. **Bots** (left nav) lists your teams.

- **Lead**: talks to you and gives work to its members. A task given over MCP (`give_task`) reaches a team through its lead, and only when the lead's "Takes tasks via MCP" is on.
- **Members** do the work. A bot starts from a schedule, a widget event, its lead, you, or another bot on its team finishing (a subscription to its `completed` or `failed`).
- **What a link does** (a subscription's action, set in a bot's Settings): **Hand on** (the default: the next bot runs in the same job with the answer and the work item), **Run fresh** (a new job with no handoff and no work item, e.g. Reporter › completed → run Ticket Bot (fresh), "Take the next ticket"; it waits behind the team's current job), **Pause it**, **Turn it on**, or **Notify me** (a notice with the bot's summary; "+ Add" › Notify me adds one for the bot itself). Each link can carry **instructions** and an **only when** (`outcome = pr-open`, `status != ok`). The job's page lists what fired. Run fresh doesn't start after "nothing to do" (`status: none`) or more than its limit an hour (6 unless set), and every action but hand on fires once per job.
- **Standard handoff** (always on for every team: there is no switch): every bot ends its answer with one JSON block, the **handoff**, with Dash's own keys (`status`: `ok`, `none`, `ask`, `split` or `failed`; `item`; `workspace`; `summary`; a table pick such as `repo`). Dash checks the block first (the built-in Handoff check), carries the job's work item and workspace to every later bot, and handles the statuses: `none` ends the job quietly, `ask` waits for your answer, `split` ends it saying what it became, `failed` fails the step at once.
- **One job at a time** (on unless you turn it off): a job that starts while the team is busy waits its turn, in order, on the Jobs page. A scheduled run is skipped instead.

### Settings › Bots

**Settings › Bots** lists every team with its bots under it (the lead first, tagged Lead; a dot for each bot's status), with a search and All / Needs you / Running / Paused. Click a **team** for its **Team settings** on the right: Needs you, Set up this team (only while a step is left), **Work** (the values its bots share), How jobs run, Team skills, and its bots with how each runs, its status and this month's spending. Click a **bot** (any bot, the Dash team's included) to open its own settings window. Spending, Activity log and Team leads ("Create team leads automatically") are at the foot of the list.

### Set up this team

While a step is left, a team's settings have a numbered checklist (`TeamSetupChecklist`). With every step done it's hidden: **Check setup and self-test** under How jobs run brings it back.

1. **Bots that need something from you**: each bot with a required setting has a card with its fields. One Save for all. The team's own settings are its Work section. The page has one Save and Discard at its foot for both.
2. **Check setup**: finds a provider that doesn't start, an AI sign-in that expired, a setting with no value, a repo the GitHub token can't read or push to, a repo check missing from its repo. Each problem has "Go to it". Commands that came with an installed package are **off** until you turn them on ("Review and turn on").
3. **Repo checks**: only for a team with repos.
4. **Run self-test** (see [Self-tests](#self-tests)).

### Settings and tables

A bot's own settings are on its Settings tab; values the bots share are the team's settings. Bots use them as `{name}` in their instructions, folders and checks. A setting with no value stops a run that uses it, saying which. A folder made from a setting shows in words until it's set: "the team's work folder (not set yet)".

A team that works on several repos keeps them in a **table**, one row per repo with a key. The Code Factory's **Repos** table has these columns:

| Column        | Used as              | What it is                                                                                                          |
| ------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `url`         | `{repo.url}`         | The repo to clone                                                                                                   |
| `baseBranch`  | `{repo.baseBranch}`  | Where branches start and PRs go; checks compare with it                                                             |
| `setupCmd`    | `{repo.setupCmd}`    | Installs what the repo needs (`npm ci`)                                                                             |
| `ciCmd`       | `{repo.ciCmd}`       | The repo's own CI script (`npm run ci` in the four Dash repos). The Coder runs it to format and validate its change |
| `validateCmd` | `{repo.validateCmd}` | What a Validate check runs                                                                                          |

Each job uses one row: the first bot that knows which (Triage, in the Code Factory) names it in its handoff (`"repo": "dash-core"`), and every later bot and check in the job is filled from that row. A ticket's text only picks a row by its key, so it never becomes a command. `{repo.rows}` lists every row for the bot that picks.

The commands are the repo's own scripts. Keep a repo's CI in the repo (`npm run ci`), not typed into a bot.

**Repo copies** (DASH-204): a team with a `repo` table (`url` and `baseBranch` columns) and a `workRoot` folder setting can have Dash keep a copy of each repo at `<workRoot>/_repos/<row key>`, kept up to date before each job, with no AI. Turn it on with a yes/no team setting named `repoCopies` ("Keep a copy of each repo") set to yes. Before a job's first bot runs (and before each try of a job run again), every row is updated at once: a missing copy is cloned (a full clone of the base branch, made once), one that's there is fetched and reset to `origin/<baseBranch>`, and stale worktrees are pruned (`git worktree prune`). Git runs signed in with a team bot's GitHub provider. The job shows one row per repo above its bots: `Repo copy dash-core up to date (abc1234)`, or what went wrong; a failed update doesn't stop the job (its bots read GitHub instead). Nothing outside `<workRoot>/_repos` is touched, each copy has a 5-minute limit, and two jobs never update the same copy at once. A bot reads the copies (give it Read only built-in tools with `{workRoot}/_repos` as its folder); bots that change files work in a `git worktree` of a copy, never in the copy itself, since each update resets it.

---

## What a bot may do

A bot's window (from its row on the workflow) shows **What it can do**, which says what its setup lets it touch and run (`canDoView.js`):

- **Files and shell**: its built-in tools (None, Read only, All) and the folders they work in, shown readably (`~` for home; a folder made from a team setting by name, or "(not set yet)"). Whatever the setting, a bot can Read a tool result Claude Code saved to a file because it was too big, in parts: only the files of its own run (that session's `tool-results` folder), nothing else.
- **Approvals**: what its approval policy asks you before: `ask`, `ask-every`, `allow` or `unattended`. An unattended bot never waits for anyone, so it needs folders: inside them everything runs, outside them is refused.
- **Runs / Never**: its allowed shell commands (each covers the command and anything after it) and any it never runs. A **strict** bot (on by default with the standard handoff) does only what's listed: its providers' listed tools, its allowed commands, files in its folders. Anything else is refused and the run fails with what was refused, why and the fix; it never asks you to grant it.
- **Providers**: each provider and the tools it may call, by the provider's display name.
- **Always blocked for every bot**: `git push --force`, `git reset --hard`, `rm -rf`, pushing to the main branch, publishing a package (`electron/checks/commandRules.js`). Flags can't hide them (`rm -Rf`, `git -C . push -fu`), and anything the command splitter can't see into (`$(…)`, backticks, redirection, a background `&`) is never allowed without asking.

A refused command or tool shows on the job as "Failed at <bot>: …" with a button to that bot's settings at the right section.

---

## Skills

A skill is a short set of instructions for one kind of work ("open a pull request", "work on a Jira
ticket") that several bots can share. A bot sees only each skill's name and one-line description;
it loads the full instructions when the task needs them, so its prompt stays small.

- **Skills** in the left nav lists every skill: built-in and yours, which bots use it, and how often
  it was loaded in the last 30 days. Make one (New Skill), import a skill folder, edit or delete
  yours, give one to a dashboard's team, and **Try it**: run one of your bots on a task with the
  skill added (a test: nothing is saved or sent) and see whether it loaded it.
- Give a bot skills in its Settings › Skills, or give them to the whole team: every bot on the
  team gets the team's skills (its lead doesn't: it only hands work out).
- Deleting a skill that bots use takes it off them too, after you confirm.
- **Always load** (a bot's Settings › Skills, one box per skill, off by default): the skill's text
  goes in that bot's prompt every run, so it never spends a step loading it. Tick it for a skill
  the bot uses on nearly every run (a PR bot's `git-pr-workflow`); leave the rest unticked so they
  cost one line until needed. A skill the bot loaded in most of its recent runs says so with a hint.
  Only a bot's own skills can be ticked, not its team's.
- **Find shared text** (Skills page) lists paragraphs two or more of your bots carry, exact or
  nearly the same. **Make a skill from it** saves one copy as a skill, gives it to each bot you
  tick and takes that bot's own copy out of its instructions (you see exactly what leaves each
  one before you save). **From a bot…** does the same for paragraphs you tick in one bot. A bot
  whose whole instructions become the skill keeps one line telling it to load the skill.
- **Suggestions** (Skills page): bots that keep failing the same check and then fixing it on a
  later try (3 of their last 10 jobs), with what those tries cost and what the check said. **Make
  a skill with AI** opens Create with that evidence; the Dash team plans the fix — a skill, or
  says when a check, a setting or the bot's own instructions are the better fix — and nothing
  changes until you say yes. Once the bot has the new skill, **Did it help?** compares its first
  tries and tokens per job before and after. **Dismiss** hides one for 30 days.
- **Make with AI** (Skills page) or **Create › A skill**: describe the work, or name bots whose
  instructions repeat the same steps. The Dash team plans the skill — its text, which bots (or the
  whole team) get it, and the exact text it takes out of their instructions — and shows all of it
  before you say yes. Then Dash saves it, gives it out and trims the instructions; text that isn't
  there word for word is left alone and the build says so.
- A run's activity and its job log say "Loaded skill <name>" for each skill it loaded.
- Dash ships some built-in skills (read-only). Your own live in `skills/` in Dash's data folder, one
  folder each with a `SKILL.md`.
- A skill can't give a bot tools, folders or permissions it doesn't already have.
- Each time a bot loads a skill, its job log shows which one, its version and a short hash of its
  text.

## Checks

A bot's **checks** hold its finished work until they pass; only then is it handed on. They're the check and stop rows after it on the workflow; a click opens its checks window on that step. **Add check** offers checks the repo already has, built-in ones and packages, or drafts one from your description; **Try it** runs it on the bot's last run and on a bad sample before you save.

Each step is one of:

| Kind                                                    | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Command** (`command`)                                 | A shell command in the job's workspace (else the bot's first folder). Exit 0 passes; its last line `{"reason": "…"}` says why                                                                                                                                                                                                                                                                                                                                                                                            |
| **Repo check** (`repo`)                                 | `.dash/checks/<name>` from the repo, read from its **base branch**, so a bot's branch can't change the check that judges it. `ifMissing` (`fail`/`skip`) or a `fallback` when the repo hasn't got it                                                                                                                                                                                                                                                                                                                     |
| **Helper** (`helper`)                                   | One [@trops/dash-check](https://github.com/trops/dash-check#helper-reference) helper, no code: the factory checks (only planned files changed, commits scoped, gates untouched, lockfile explained, source has tests, new tests run, no new debug lines, file growth, validate leaves the tree clean, the test script is real) and the plan checks (it searched for done work, nothing left to decide). `handoffFrom: "handed"` judges against the handoff the bot was handed, so a Coder can't widen the Planner's plan |
| **Recipe** (`recipe`)                                   | Several helpers and value checks as JSON, kept on the bot                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Handoff has** (`handoff-has`) and the other built-ins | `handoff-has` (keys present, not empty), `git-on-branch`, `git-committed`, `pr-ci` (the PR's CI passed, waiting with a deadline), `merged-prs-done` (no ticket a tracker search finds, In Progress, has a merged PR: its PR is the last GitHub PR link in its comments)                                                                                                                                                                                                                                                  |
| **Package** (`package`)                                 | A ready-made check: `plan-has-sections`, `node-tests-pass`, `jira-ticket-exists`, `github-issue-exists`, or one from the registry                                                                                                                                                                                                                                                                                                                                                                                        |
| **Script** (`script`)                                   | `function check(input) { return { pass, reason } }`, sealed off, for checks on the answer itself                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Rules** / **Tool**                                    | Ready-made rules on fields, or a read-only provider tool and rules on its answer                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Reviewer**                                            | Another bot on the team judges the work, item by item. Its verdict is **pass**, **fail** or **ask** (it's unsure), with a reason                                                                                                                                                                                                                                                                                                                                                                                         |
| **You**                                                 | Waits for you to approve or send it back ("You approve")                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

- **When a check fails** (`onFail`): `retry` sends the work back to the bot with what failed, up to `maxTries` (3 by default, at most 10), then to you; `you` asks you at once; `stop` ends the step and its `failed` event goes out.
- **A check's own `onFail`** (and `maxTries`): a check or reviewer step can fail its own way (in Bots > Checks, "If it fails"), say `stop` for a CI check on a bot that retries. A step with none uses the bot's `onFail`.
- **A check that can't reach its provider** (an LLM connector, a provider that isn't connected, or one not on the Providers page) is never sent back to the bot: no retry can fix setup. The job waits for you with a plain message, whatever `onFail` says. A check can't use a Claude connector at all (only a bot's AI run reaches one), so saving a bot whose check names one is refused: pick an MCP provider for the check.
- **`when`**: a step that runs only when a team setting says so, such as `"{approvePlans}"` for plan approval.
- **A reviewer's verdict**: Dash tells every reviewer how to answer, so its instructions only say what to judge. It gives the verdict with `write_done` (`passed`, `failed` or `ask`, the summary its reason), or ends its answer with one line: `VERDICT: PASS — why`, `VERDICT: FAIL — what to fix` or `VERDICT: ASK — what you should decide`. **Pass** goes on. **Fail** goes back to the bot (as `onFail` says). **Ask** (a choice the work leaves open, a risky change such as security, a release or deleting data, or code it couldn't read) comes to you whatever `onFail` says, as an approval card with the reviewer's reason: **Approve** goes on, **Send back** returns the work to the bot with your note. An ask isn't a failed try. When a "You approve" step comes right after the reviewer, its ask shows on that step's card, so you decide once.
- **The approval card shows the reviewer's verdict**: a "You approve" card shows what the reviewer before it said (passed, with its reasons, or unsure, with its question), so you can see whether you'd have agreed.
- **Reviewer, and you when it's unsure** (plan approval): Triage's checks have a reviewer step, then "Approve the plan" with `when: "{approvePlans}"`. With **Approve plans first** on, the reviewer runs first and you approve every plan with its verdict on the card. With it off, the "you" step is left out: a plan the reviewer passes goes straight on, and only one it asks about comes to you.
- **Run again** reuses a reviewer's verdict on unchanged work only when it passed, or when it asked and you approved; an ask nobody answered is judged again.
- **A folder that's gone**: a check that works in the job's workspace fails when the folder isn't there ("the workspace is gone"), so it can't pass on "no changes". A check that proves the folder was removed sets `ifNoWorkspace: "run"` and runs in the bot's own folder instead.
- **Off until you turn it on**: a command, repo or package check that came with an installed team doesn't run until you turn it on; until then the work waits for you.
- Every kind only looks: commands run with the always-blocked list refused, a tool check uses only tools that can't change anything.

Writing your own: `get_setup_guide({ topic: "checks" })`, the `dash-check-authoring` skill, or the [dash-check README](https://github.com/trops/dash-check#readme).

---

### Workflow checks (the library)

**Settings › What you build › Workflow checks** keeps every check in one place, like bots, widgets and themes: **Your checks** (made in Create › Check, copied, or that came with a workflow from the registry), **From packages** (`@trops/dash-check`'s factory checks and Dash's starter packages, which ship with Dash, and the check packages you installed) and **Built in**. A check of yours can exist before any workflow uses it. **+ New check** opens Create at Making a check: Describe it (the Dash Lead writes it once, and you read **Here's what it will run** before it's saved), Run a command, A bot's verdict, Write it yourself (Rules, Script or Tool call), A check from the registry, or Copy one you have. A check's detail says what it checks, how it runs and what a run costs, its inputs, and the workflow steps that use it; **Edit ▾** changes it with AI or in place, and a saved change reaches every step from its next job. Deleting one asks first and names the steps that lose it. A package's or a built-in check can't be changed or deleted.

On a Workflow, **+ › Check the work** adds a check step that starts on **Pick a check** (the library, grouped and searchable); **+ New check** in the step's header makes one in Create and puts it on that step. Each step fills in the check's inputs for itself. Its **If it fails** is Send back (to its bot, or another bot of the team), Ask me, **Keep going** (the failure is recorded and the job goes on) or Stop the job. A workflow published to the registry carries its checks; installing it puts them under Your checks or From packages, marked "came with <workflow>". The first time the library opens, each bot's existing checks are listed under Your checks.

## Jobs

A **job** is one chain of work: the first bot's run, every bot it hands on to, their checks and retries, until none is still going.

**A question to a lead isn't a job.** When only the lead answers, it's a conversation: find it in the lead's **History**, and its run (what it did, Run again) in the lead's **Activity**. It becomes a job once the lead puts another bot to work, or while it waits: on you, or in line for a folder another team is using. What a schedule, an event or a task starts is always a job. Job numbers count every record, so a list can skip some.

- **Numbers and order**: each job has a short number in its team, `#42`, counting up and never reused (even after a delete). Jobs list newest first by when they started; nothing that happens in a job moves it. Running it again keeps its number.
- **Where**: a dashboard's **Jobs** button (on its team bar and its Workflow) opens its **Jobs** screen ("← <dashboard>" goes back; **Workflow** opens its Workflow): the list on the left (Search jobs; Show: All, Needs you, Running, Done, Failed), the picked job on the right. A job picked in the lead's **Inbox**, **Running** or **History** opens there too. Every dashboard's jobs are in **Settings › Jobs** (DASH-292).
- **A job's row** says where it is: `Running · Coder · checks`, `Needs you · Triage asks you a question`, `Done on try 2 · 31 min`, `Failed at Coder · command refused`, `Queued · Next in line`.
- **A job's page** reads like the Build log: `#44`, its title and status, "Bot 6 of 9 · running for 12m 40s", and **Stop job** at the top right while it runs. Each bot is a step: a finished one folds to one line with ✓ and its time; the working one is open with its **activity feed** (what it was told, each file it read, each edit, each command and its output, anything refused, then its checks, following live; scroll up to pause; Show everything; Copy) and its **checks** (✓ passed, ✕ failed, a spinner with its time, ○ waiting; the running one's output streams); the bots still to come show as next. A step's answer shows as the bot's message, with its handoff as a card (a URL in it is a link that opens in your browser; "Show handoff JSON" for the raw block). Tool lines show readable inputs (`Atlassian MCP › getJiraIssue DASH-137`); only values that look like secrets are hidden.
- **Needs you**: a step waits on you for a "You approve" check (Approve / Send back with a note), a reviewer that's unsure (the same card, with its reason), a handoff `ask` (answer box), checks that need a look, a tool approval (Allow once / Always allow / Deny), or a paused bot (Resume). The same cards show on the job, in Jobs and in the lead's panel, and every "needs you" count comes from one place, so they match.
- **Stop job**: stops every bot still running and closes the job's open checks, so nothing is left saying it needs you.
- **Failed**: the top says "Failed at <bot>: <reason>" with the one button that fixes it: that bot's settings, Check setup, turn on a package's check, raise its budget, or **Run the job again**.
- **Run the job again** (a failed or stopped job): it goes on from **the step that failed**, for the same work item, in the same job, as its next try. Each finished bot's checks run again on its earlier work: while they pass, the bot isn't run, nor are its fixed steps (only ones that name the job's item or folder). Each bot that runs is told it's a rerun and what the earlier try did, so it reuses what's there (the same ticket, the PR that's open, the comment already posted). Each earlier try folds above to one line ("Try 1 · failed at <bot>", why, and how long); click it to open where it failed and that check's output, and click it again to fold it. Checks that never ran in a failed try aren't listed: one line says how many didn't run. The current try is always open.
- Jobs are your history on this computer: nothing deletes one unless you do.

---

## Self-tests

A **self-test** runs the team's whole chain on a **test item** (a sandbox ticket) with every outward action off:

- a provider tool that could change something (comment, transition, merge, create…) isn't called: it's answered "Skipped in a test" and logged with what it would have sent;
- shell commands that reach out (`git push`, `gh pr create/merge/comment`, `gh issue`, `gh api`, `npm publish`) are blocked;
- the `pr-ci` check passes as skipped.

Start it with **Run self-test** (step 4 of the team's setup) or `test_team` over MCP. The job is marked Self-test; when it ends done, its top says "Self-test passed · N outward actions were skipped" and lists what it would have done ("Open a PR (fix/DASH-97 → main)", "Comment on DASH-97"). A change to a team's bots or settings marks it **Untested change** until a self-test ends done. Checks see `DASH_TEST=1`.

---

## Over MCP

Clients see the team tools under Settings › MCP Server › Tools (bot tools are off by default): `give_task`, `get_task_status`, `list_tasks` (each with `jobNumber`, the job's `#N` in Dash), `test_team`, `check_team_setup`, `list_check_helpers`. See dash-electron's `docs/MCP_DASH_SERVER.md`.

### From another computer

A voice assistant or chat app on another computer at home can ask a team's lead, too. In Settings › MCP Server › **Other computers** (off by default), turn on **Let other computers connect** and add the computer: its name and IP address. Then copy the address and that computer's key into the app there; each computer has its own key. Copy the certificate as well if the app can check one.

Those computers can list your teams, ask a lead a question and see how tasks are going. They can't give tasks or change anything. Dash has to be open. Only computers on your own network can be added, and nothing is reachable from the internet.
