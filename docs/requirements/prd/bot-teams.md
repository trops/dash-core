# PRD: Bot Teams — Dashboard Teams, Team Leads, and Installable Teams

**Status:** In Progress
**Last Updated:** 2026-12-19 (DASH-341: leads are mandatory, TEAM-002 AC7–AC10). Before: 2026-10-22 (consolidation Phase 5: reconciled with the code after Phases 1–4 — the AI Assistant panel, Settings › Bots, the lead's drafts and the old team components are gone; see "Where things are now" below)
**Owner:** John Giatropoulos
**Location:** dash-core (framework feature; team UI consumed by dash-electron)
**Related PRDs:** [bot-factory.md](./bot-factory.md) (bots, events, memory, templates, access review), [dashboard-marketplace.md](./dashboard-marketplace.md), [mcp-providers.md](./mcp-providers.md), dash-electron `docs/requirements/prd/ai-assistant.md`

---

## Executive Summary

Bot Teams turns the bots on a dashboard into a **team** the user can talk to, grow, and share. Every dashboard gets a **team lead**: a built-in bot that acts as the team's liaison. It knows what the team's bots are, what they did, and what they found, and the user can ask it questions in plain language (in the Bots panel, the Bots view or the bot's page; outside apps through Dash's MCP server). Asked to **add a bot** — or a widget, or a layout change — the lead hands the request to the **Dash team** in Create, which plans and builds it; the user reviews and approves, because a lead can never grant access on its own. Teams are also a **registry asset**: a `.team.json` manifest lists the member bots by **role** and how they're wired together, so a user can install a complete working team (for example "Project Management Team") in one step instead of assembling each bot and its triggers by hand. Every member stays its own bot, with its own grants, approvals, and budget. Teams coordinate the way Bot Factory already decided they should: through the dashboard event bus and shared memory, not a central orchestrator.

### Where things are now (2026-10-22)

The consolidation roadmap (Phases 1–4, 2026-10-16 → 2026-10-21) moved several doors this PRD was written around. Older text below is kept, marked where it no longer holds.

| Written as                                                 | Now                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The AI Assistant panel is the front door                   | Retired (create-entry 5e-2c). **Create** is the one door for making things, and the **Dash team** (Planner, Scout, Builder, Checker) answers questions on its own page (TEAM-015 AC9). Outside apps reach leads through Dash's MCP server (`list_teams`, `ask_team_lead`). |
| Settings › Bots                                            | The **Bots** page in the left nav (`AppPages/BotsPage.js`): all bots grouped by team, plus **Create team leads automatically**. A bot opens its **bot page** (app-navigation NAV-016).                                                                                     |
| `BotEditorModal`, `AskLead`, `TeamLeadSection`             | Removed (consolidation Phase 2a). Bots are edited in `BotDetail` (the bot page, the Bots view); a lead is talked to in `BotChat`.                                                                                                                                          |
| The lead drafts bots (`propose_bot`, Drafts, Review draft) | Removed (Phase 2c-2). The lead hands the request to the Dash team: **Plan this with the Dash team** opens Create with it (TEAM-005).                                                                                                                                       |
| Create's Ask box with a "To:" picker (TEAM-013 in Create)  | Removed (Phase 4a). Ask a lead in its chat (the Bots panel, the Bots view, its bot page); ask the Dash team on its page.                                                                                                                                                   |

---

> **2026-10-28 — new direction:** teams are talked to only through their lead, in a conversation workspace; the Dash team gets a Dash Lead; Create folds into it; the right-edge rail becomes one notifications panel; the Bots page becomes management only. See [lead-workspace.md](./lead-workspace.md). Where this PRD says otherwise, lead-workspace.md wins.

## Context & Background

### Problem Statement

**What problem are we solving?**

Bots are individuals today. A user can build several bots and wire them together with events (one bot runs when another finishes or uses a tool), but nothing ties them into a group. There's no single place to see a dashboard's bots, nobody to ask "what has this team done today?", and building a multi-bot workflow means creating every bot, choosing every provider and tool, and wiring every trigger yourself. That's realistic for a maker-developer and out of reach for a business user.

Sharing has the same gap. Bot Factory lets a single bot be published as a template (US-026), and lets bots ride along inside a dashboard package (US-027). But a team that doesn't need a dashboard, such as a project-management team that watches Jira and Slack and reports in a chat, has no way to be packaged. A user who finds a good team has to rebuild it bot by bot.

Finally, the AI Assistant, the user's main conversational entry point, can't see bots at all. It can build dashboards and widgets, but it can't answer "what did my bots find this morning?" or "set up a bot that watches my inbox for client emails". _(Historical: the Assistant panel was retired in create-entry 5e-2c; Create and the Dash team now play this role — see "Where things are now".)_

**Who experiences this problem?**

- Primary: Business users (project managers, SEs, team leads) who want automation outcomes without configuring each bot
- Secondary: Maker-developers who build multi-bot workflows and want to share them

**What happens if we don't solve it?**

Bots stay a power-user feature. Multi-bot workflows remain hand-assembled and unshareable, and the registry can only distribute single bots or whole dashboards, missing the most natural unit of automation: a team.

### Current State

**What existed when this PRD was written** (shipped through dash-core v0.1.641 / dash-electron v0.0.836 — a snapshot; Settings › Bots, the Bot Activity panel and the AI Assistant have since been replaced, see "Where things are now")

- **Bots** with providers, per-tool selection, schedules, approvals, and remembered approvals ("Always allow") — Settings › Bots, Bot Activity panel
- **Event triggers** — a bot runs on a widget's declared event (Dashboard › Widget › Event) or on another bot's event (`bot:<ref>[<botId>].completed | failed | tool.<providerType>.<tool>`), with dashboard scoping, a chain/depth loop guard, and untrusted-payload fencing
- **Stable bot identity** — every bot has an immutable `ref` (`local/<slug>` or a template's registry id)
- **Scoped memory** — `memory_*` tools with workspace scope
- **`bot.workspaceId`** — exists in the schema but is empty for bots created in Settings
- **AI Assistant** — talks to the Dash MCP server (dashboard, widget, theme, provider, layout tools in `electron/mcp/*Tools.js`)

**Limitations:**

- No team object: a dashboard's bots aren't grouped or managed together
- No one to ask: run results are scattered across the Activity feed
- Bots are created only in Settings, never from the dashboard they serve
- The AI Assistant has no bot or team tools
- Multi-bot setups can't be packaged on their own; templates are single-bot

---

## Goals & Success Metrics

### Primary Goals

1. **Every dashboard has a team you can talk to** — The user can ask a dashboard's lead what the team did and get an answer grounded in real runs and memory.
2. **Build a team by asking** — The user can describe a bot they need and get it planned and built for review, without knowing how bots are configured. _(Through the Dash team in Create; a lead hands such requests on — TEAM-005.)_
3. **Install a team in one step** — A published team installs with one review screen, one grouped access review, and its wiring intact.
4. **Stay in control** — No lead grants access, installs servers, or runs members beyond what the user approved; every team action is visible.
5. **Cost-safe by default** — Leads cost nothing until the user engages them.

### Success Metrics

| Metric                                                      | Target                                 | How Measured                       |
| ----------------------------------------------------------- | -------------------------------------- | ---------------------------------- |
| Time from "install team" to first successful team run       | < 5 minutes (excluding provider setup) | Manual QA timing, E2E test         |
| Lead answers grounded in team data (runs/memory cited)      | ≥ 90% of answers on a QA question set  | Eval set over seeded team activity |
| Access granted by a lead or an install without user consent | 0                                      | Permission tests, audit log review |
| Model spend by idle leads (never engaged)                   | $0                                     | Usage records per lead bot         |
| "Add a bot for me" bots kept without manual edits           | ≥ 60% in dogfood                       | Planned-vs-saved diff (Create)     |
| Team installs with all wiring resolved                      | 100% when all members install          | Install integration test           |

### Non-Goals

- **A central orchestrator** — Teams coordinate through events and memory (Bot Factory decision 2026-09-27). The lead is a liaison, not a scheduler that drives members (decided 2026-10-01; TEAM-010 stays exploratory).
- **Leads acting outside their dashboard** — A lead sees and acts only on its own dashboard's team.
- **Self-granting** — No lead, template, or manifest can grant tools; only the user can.
- **Multi-user or cloud teams** — Teams are local to one user's Dash, like bots.
- **Being the front door** — A lead is its team's liaison, not the place to make things. _(Originally "the AI Assistant stays the front door; leads are what it talks to about teams" — superseded by Create and the Dash team (2026-10-22).)_

---

## User Personas

### Team Owner (business user)

**Role:** Project manager / SE / team lead who owns outcomes, not tooling

**Goals:**

- Get a working automation team without configuring each bot
- Ask simple questions ("what's blocked?", "what did the bots find?") and get straight answers

**Pain Points:**

- Bot setup (providers, tools, triggers) is too technical
- Results are scattered across runs and feeds

**Technical Level:** Beginner–Intermediate

**Success Scenario:** Installs "Project Management Team" from the registry, fills in the Jira project and Slack channel once, approves each bot's access on one screen, and the next morning asks the Assistant "what did my PM team find overnight?"

### Maker-Developer

**Role:** Builds MCP servers and multi-bot workflows (see bot-factory.md)

**Goals:**

- Package a proven multi-bot workflow so others can install it
- Grow a team quickly by describing new bots to the lead

**Pain Points:**

- Teams can only be shared inside a dashboard package today
- Rewiring triggers by hand after every install

**Technical Level:** Advanced

**Success Scenario:** Publishes "Engineering Review Team" as a `.team.json`; installers get the reviewer, notifier, and lead with their wiring intact.

---

## User Stories

### Must-Have (P0)

**TEAM-001: A dashboard has a team**

> As a team owner,
> I want each dashboard's bots grouped as that dashboard's team, and managed from the dashboard itself,
> so that I can see and change the automation for a dashboard where I'm working.

**Priority:** P0
**Status:** Implemented

**Acceptance Criteria:**

- [x] AC1: A dashboard's team is the set of bots whose `workspaceId` is that dashboard. Bots with no `workspaceId` stay **unassigned** (global) and keep working as today. _(DASH-347, 2026-12-15: a bot can be on several teams — `bot.teams` is the list and `workspaceId` its first team; see "DASH-347: a bot on several teams".)_
- [x] AC2: Dashboard Config gains a **Bots** tab listing the team: the lead pinned first, then members with status (idle, running, needs setup, paused), last run, and trigger summary. _(Slice 1: members with status and trigger summary. The pinned lead arrives with TEAM-002; "last run" waits for a run-history API.)_ _(2026-12-11: the team is listed in Dashboard settings › **Team**, NAV-016 AC18.)_
- [x] AC3: **+ Add bot** in the Bots tab opens the existing bot form with `workspaceId` preset; the event picker opens on this dashboard's widgets. _(2026-12-11: no Add bot here. A bot joins a team only at the Workflow's + › A bot does work, TEAM-018 AC5.)_
- [x] AC4: An unassigned bot can be **moved into** a team (sets `workspaceId`), and a member can be moved out. Moving warns that event subscriptions scoped to another dashboard won't fire from this one.
- [~] AC5: The Bot Activity panel gains **+ New bot** (scoped to the current dashboard) and can filter/group its feed by team. _(Partial, 2026-10-14: the Bots panel groups bots by team (contacts list, TEAM-015); its "+ New bot" went with the old panel — new bots start from Create or the Bots view)_
- [x] AC6: Settings › Bots stays the all-bots view, grouped by team (dashboard) with an Unassigned group. _(Now the **Bots** page in the left nav, `AppPages/BotsPage.js`; Settings › Bots was removed when the Manage pages replaced it — app-navigation.)_ _(2026-12-11: Settings › **Bots & teams** is a directory, NAV-016 AC19.)_

**Edge Cases:**

- Dashboard deleted → its team's bots become unassigned and paused (never deleted silently); the lead is deleted. _(DASH-347: a bot still on another team only leaves this one and isn't paused.)_
- Dashboard duplicated → its bots come along as copies, the lead included (John, 2026-12-28: Duplicate brings what publishing would). Settings › Dashboards › ⋯ has **Duplicate** and, when the dashboard has bots, **Duplicate without bots** (its own idle lead, an empty team). Create's "Copy one of yours" makes the same copy (`utils/dashboardTeamCopy.js`). A bot is copied whole (folders, fixed steps, checks, skills, permission level, what it does after); its hand-ons, widget triggers and checks point at the copy. The dashboard is saved before those are set (Dash refuses a trigger from a widget that isn't on a saved dashboard); if any of it fails, the copy and its bots are taken away again. The team's settings and spending limits come too (`electron/bots/teamCopy.js`). Not copied: conversations, runs, memory, Always allow permissions, the registry package it came from, and taking work from other apps. Copied bots start off, like every new bot; the lead doesn't. If anything can't be saved, no copied bots are left behind.

**Implementation notes (slice 1, 2026-10-01):**

- **Membership:** `bot.workspaceId` (ids compared as strings) — `electron/bots/teams.js` (main) and `src/Components/Bots/teamUtils.js` (renderer). The event matcher already scoped a team bot to its own dashboard's events; it now compares ids as strings.
- **One bot editor everywhere:** `BotEditorModal` (exported from dash-core) wraps `BotDetail`; used by Dashboard Config › Bots and dash-electron's Bot Activity panel. Settings › Bots keeps its inline form. _(Superseded: `BotEditorModal` was removed in consolidation Phase 2a; `BotDetail` is edited in the Bots view and on the bot page (NAV-016), and Dashboard Config › Bots is a read-only summary with **Open in Bots view** (TEAM-011).)_ `BotDetail` gained a **Team** field (Unassigned + dashboards, same-named ones numbered), `defaultWorkspaceId`, the picker preselect, and the off-team warning.
- **Bots tab** (`src/Components/Dashboard/BotsTab.js`): saves immediately (unlike the other staged tabs) and says so; **Remove from team** only unassigns.
- **Current dashboard for the dock:** `DashboardStage` wraps the dock (then the assistant, now Create and the Bots panel) in `WorkspaceContext` (`workspaceData` = current dashboard, `workspaces` = all).
- **Dashboard delete:** `workspaceController.deleteWorkspaceForApplication` emits `workspaceEvents.emitWorkspaceDeleted` (covers the app and the MCP `delete_dashboard` tool); `botController` unassigns + pauses that team (`teams.unassignTeam`).

**Definition of Done:**

- [x] Code implemented and reviewed
- [ ] Unit tests pass
- [ ] Integration tests pass
- [ ] Acceptance criteria verified
- [ ] Documentation updated

---

**TEAM-002: Every dashboard has its lead**

> As a team owner,
> I want each dashboard to come with a team lead that introduces itself,
> so that I always have someone to ask and a natural place to start building a team.

_(2026-12-11, John, screen map 27–28: "Every dashboard has its lead. It's created with the dashboard and can't be turned off or deleted." 2026-12-19, John: **Turn off lead stays** on Dashboard settings › Team's lead tile (DASH-337 D8c) and the Workflow's bot menu, so a lead **can't be deleted** but can still be turned off and on. AC7–AC10 below; the engine side is DASH-341, the UI side (no switch, no Team leads page, a lead's window with no Duplicate, Remove from team, Turn off lead or Delete bot) DASH-340.)_

**Priority:** P0
**Status:** Implemented (slice 2a); AC7–AC10 in progress (DASH-341). _(Its "`propose_bot` follows with TEAM-005" is moot: TEAM-005's drafts were superseded by the lead's hand-off to the Dash team, 2026-10-20.)_

**Acceptance Criteria:**

- [x] AC1: When a dashboard is created (or first opened, for existing dashboards), Dash creates its **lead**: a bot with `role: "lead"`, named "<Dashboard> Lead", in that dashboard's team.
- [x] AC2: The lead is **idle by default**: no schedule, no subscriptions, and no model calls until the user (or an outside app, through Dash's MCP server) asks it something. An untouched lead costs $0. _(2026-12-27, John: it may listen to a widget's event the user picks for it, TEAM-019. Bots' events still never start it.)_
- [~] AC3: The lead introduces itself once, non-blockingly, in the Bots tab and the Activity panel: what it is, what it can do ("Ask me what the team is doing, or ask me to add a bot"), and how to turn it off. _(The "add a bot" line arrives with TEAM-005. Consolidation Phase 2c-2: asked to add a bot — or a widget, or a layout change — the lead hands it to the Dash team; see TEAM-005.)_ _(2026-10-22: the intro card lived in `TeamLeadSection`, removed in consolidation Phase 2a; nothing shows it now — `bots.dismissLeadIntro` is still in the API, unused. Turn off/on is in the Bots view.)_
- [x] AC4: The lead's tools are **read-only team tools** served in-process (like `memory_*`): `team_list_bots`, `team_get_bot`, `team_recent_runs` (summaries, statuses, errors), `team_memory_read`, plus `team_providers` and `find_providers` (`propose_bot`, TEAM-005, was removed in consolidation Phase 2c-2). It has no provider (MCP) tools unless the user explicitly adds them. _(2026-12-22, John: a connection the user gives a lead now works. It uses its tools itself, with the same approvals and tool limits as any bot; asked from outside Dash (`via: "mcp"`) it can't. Before, they were ignored. Still no engine built-ins and no memory writes.)_
- [x] AC5: The user can rename the lead, change its model, or **turn it off**. Turning it off removes the lead from that dashboard and stops auto-creating it there; it can be turned back on from the Bots tab. _(Now the Bots view: "Team lead is off" with turn on.)_ _(2026-12-19: turning it off stays, from the Team page's lead tile (DASH-337 D8c); "stops auto-creating it there" still holds. The Bots tab is gone: Turn off lead turns it back on there. Renaming it and changing its model stay.)_
- [x] AC6: A dashboard has at most one lead.
- [x] AC7 (DASH-341): **The lead is made with its dashboard.** Saving a new dashboard makes its lead, however the dashboard was made (the app, Create, the Dash MCP `create_dashboard`): `workspaceController` emits `workspaceEvents.emitWorkspaceSaved`, and botController's `_onDashboardSaved` calls `ensureLead`. Opening a dashboard still calls it too.
- [x] AC8 (DASH-341; John, 2026-12-19): **A lead can't be deleted** through any API: `delete` of a lead throws, and a save can't take a lead's role, move it off its team or make a second lead on a team (a copy of a lead is an ordinary bot). A lead goes only when its dashboard is deleted (`unassignTeam` deletes it with `withDashboard`), or when the user turns it off (AC5, `setLeadEnabled`, which keeps a lead with their instructions as a team bot, DASH-320). Pausing its work is the Workflow's Pause (TEAM-018 AC2).
- [x] AC9 (DASH-341, the migration): **Every dashboard without a lead gets one** when Dash starts and after a profile switch (`ensureEveryLead`), and when it's saved or opened. The global `autoLeads: false` is ignored. A lead the user turned off (`leadEnabled: false`) stays off until it's turned on; turning it on gives a former lead kept as a team bot (`formerLead`, DASH-320) its role back, with its instructions, conversations and settings. Nothing a user relied on is removed.
- [x] AC10 (DASH-341, screen map 29): **A lead passes build requests to the Dash Lead.** Asked to make or change a widget, bot, skill or theme (or this dashboard's layout), the lead calls `team_ask_dash_team` with the user's words in full; it goes to the **Dash Lead**, which decides who on the Dash team plans and builds it. A lead's built-in instructions keep none of the Dash team's know-how (no Planner, Scout, Builder or Checker). See lead-workspace.md "DASH-341".
- [x] AC11 (2026-12-27, John: "the lead also has access to the team settings (workspace folders) the jobs, the workflow, the bot team ... it may not need to ask another bot about a job it should know that"): **A lead knows its own dashboard.** It looks up its jobs (`team_jobs`: the list with what waits for the user, or one job in full: what each bot said, checks, errors, files, branch), its workflow (`team_workflow`: the bots in order, what starts it, the folders each works in and the commands it may run (also in `team_get_bot`), checks, where the user approves, who is paused or not in it) and its team settings (`team_settings`: work folder, repos, tracker, shared values) itself, read-only, for its own dashboard only (`electron/bots/teamKnowledge.js`). Its built-in instructions say to look there before answering, never to ask a bot about a job, and never to guess. Questions to the lead aren't listed as jobs.
- [x] AC12 (2026-12-28, John: "its job cannot be altered ... like the dashboards butler so to speak or concierge"; drawing 21): **A lead's job is built in.** The user changes its name, avatar, model and spending cap. Its window has Activity, Spending, Used in, Log, SOUL.md, Skills and Model; SOUL.md says **What it does** (read-only) with the Built-in instructions button. Gone from a lead's window only: Tools and permissions, Commands, Results it reports, Setup and teardown, Its own settings, Your instructions, and ticking your own skills. A save can't give a lead connections, skills, folders, commands, results, settings of its own or setup steps (`leadWorkRefusal`). _(Replaces AC4's 2026-12-22 note: connections go on the bots.)_ **A lead from an older Dash that has connections or skills** (John, 2026-12-28: "we could just make a bot to replace that functionality from the lead"): when Dash starts, it makes one bot on that dashboard, "<Dashboard> Helper", with them (and the tools picked for them), and takes them off the lead, which passes that work to it. The bot asks for its own approvals, is in no workflow and starts only when asked. If it can't be made, the lead keeps them and Dash tries again at its next start.
- [x] AC13 (2026-12-28, John: "any skills that it might need as well are built in"): **Every lead has the same built-in skills**: `explain-a-job`, `pick-the-right-bot`, `find-your-way-in-dash` (`electron/bots/leadBuiltIn.js`), added at run time and listed read-only on its Skills page.
- [x] AC14 (2026-12-28, John: "we can add the keep answers short"): **A lead remembers how the user likes answers.** Told "keep answers short", it saves that with `team_preferences`; asked what it remembers, it lists them; told to forget one, it removes it. Only from the user's own conversation in Dash, not for an outside app or a schedule. At most 20, one short sentence each, kept as the lead's own `instructions`, so every run gets them.

**Edge Cases:**

- No AI provider configured → the lead exists but shows "Add a model source to talk to your lead", with a link to the provider setup.
- Lead deleted (the Bots page, formerly Settings › Bots) → treated as turned off for that dashboard. _(Since DASH-341: refused; a lead goes with its dashboard, or is turned off.)_
- Global setting "Create team leads automatically" (default on) → off means leads are created only on demand from the Bots tab. _(Since DASH-341: the switch is gone and a saved "off" is ignored; `getSettings().autoLeads` is always true.)_

**Definition of Done:**

- [ ] Code implemented and reviewed
- [ ] Unit tests pass
- [ ] Integration tests pass
- [ ] Acceptance criteria verified
- [ ] Documentation updated

---

**TEAM-003: Ask the team lead**

> As a team owner,
> I want to ask my dashboard's lead questions and keep the conversation going,
> so that I can find out what the team did and why without digging through runs.

**Priority:** P0
**Status:** Implemented (slice 2a)

**Acceptance Criteria:**

- [x] AC1: The Bots tab and the Activity panel offer **Ask the lead**: _(now the lead's chat, `BotChat`, in the Bots panel, the Bots view and its bot page)_ a chat with the lead that continues across messages (the lead's engine session is resumed for follow-ups and reset on "New conversation").
- [x] AC2: Answers are grounded in team data from the team tools (runs, outputs, memory). The lead cites what it used ("From Inbox Watch's 9:02 run…") and says so when it doesn't know.
- [x] AC3: Data the lead reads from runs and memory is presented to its model as **untrusted data**, using the same fencing as event payloads (bot-factory US-011 AC4), because it can contain email or web text.
- [x] AC4: Every question and answer is logged in the Activity feed as a lead run (trigger "ask").

**Implementation notes (slice 2a, TEAM-002 + TEAM-003, 2026-10-02):**

- **Lead creation:** `DashboardStage` calls `bots.ensureLead(id, name)` when a dashboard opens; `electron/bots/teamLeads.js` decides (`planEnsureLead`: one per dashboard, never when turned off or auto-create is off unless forced). Leads default to the user's default AI provider, else Claude Code. Deleting a lead in Settings counts as turning it off.
- **Read-only by construction:** `botController._resolveTools` gives a lead only `TEAM_TOOLS` (`electron/bots/teamTools.js`, served under the internal `bot-team` server, scoped to the lead's dashboard, results fenced in `<team_data>`); the runner sets `builtinTools: "none"`, which the Claude Agent engine maps to the SDK's `tools: []` with a deny backstop in `canUseTool`. Lead answers don't go on the event bus.
- **Run answers:** `BotRunner` keeps each run's final text (last 8 KB) on the run record — what `team_recent_runs` reads — and `BotStore` **seals it at rest** with the OS keychain (`secretBox.js` over Electron `safeStorage`, injected by `host.js`; plain-text fallback where unavailable; undecryptable answers read as unavailable).
- **UI:** `AskLead` (chat; follow-ups resume the session) and `TeamLeadSection` (lead, one-time intro, Turn off/on) in Dashboard Config › Bots and the Bot Activity panel; **Create team leads automatically** in Settings › Bots. _(Superseded 2026-10-22: `AskLead` and `TeamLeadSection` were removed in consolidation Phase 2a — the lead is talked to in `BotChat`, turned off/on in the Bots view; **Create team leads automatically** is on the Bots page.)_
- **Edge-case deviation:** with no AI provider configured, the lead uses Claude Code (no API key needed) rather than showing "Add a model source".

**Example Scenario:**

```
User (Sales dashboard → Bots → Ask the lead): "Anything urgent today?"
Lead: "Inbox Watch flagged 2 client emails at 9:02 (Acme renewal, Globex
pricing question). CRM Sync failed at 10:15 — the Salesforce token expired.
Want the Dash team to plan a bot that follows up on renewals?"
```

_(The closing offer was "Want me to draft a bot…" before TEAM-005's drafts were superseded by the hand-off.)_

**Definition of Done:**

- [ ] Code implemented and reviewed
- [ ] Unit tests pass
- [ ] Integration tests pass
- [ ] Acceptance criteria verified
- [ ] Documentation updated

---

**TEAM-004: The AI Assistant talks to team leads**

> **Update (create-entry 5e-2c, 2026-10-14):** the AI Assistant panel is retired. `list_teams` / `ask_team_lead` stay on Dash's MCP server for outside apps; their lead runs are recorded as `via: "mcp"` and the Bots view says "Asked through Dash's MCP server" (older runs keep "Asked via the AI Assistant"). In the app, a lead is asked in its own chat (`BotChat`); Create's Ask box and its "To:" picker were removed in consolidation Phase 4a (TEAM-013 note below). This story now stands for the MCP tools only.

> As a team owner,
> I want to ask the AI Assistant about any of my teams,
> so that I have one place to ask questions instead of opening each dashboard.

**Priority:** P0
**Status:** Implemented (slice 2b)

**Acceptance Criteria:**

- [x] AC1: The Dash MCP server gains team tools (new `electron/mcp/teamTools.js`): `list_teams` (dashboards with a lead or members: name, member count, last activity) and `ask_team_lead(dashboard, question)`, which runs that dashboard's lead with the question and returns its answer.
- [x] AC2: The Assistant relays the lead's answer and names which team it came from. Questions spanning teams ("what did all my teams do today?") fan out to each lead, with a cap on how many are asked per question (default 5).
- [x] AC3: `ask_team_lead` obeys the lead's approval policy and budget like any run; a paused or over-budget lead returns that status instead of an answer.
- [x] AC4: Assistant-originated lead runs are labelled "via Assistant" in the Activity feed. _(Now `via: "mcp"`, "Asked through Dash's MCP server", in the lead's conversation.)_

**Edge Cases:**

- Dashboard has no lead (turned off) → `ask_team_lead` returns "This dashboard has no team lead" with how to turn it on.
- Ambiguous dashboard name (duplicates) → the Assistant asks which one, listing the disambiguated names (as in the event picker).

**Implementation notes (slice 2b, 2026-10-02):**

- `electron/mcp/teamTools.js` registers `list_teams` and `ask_team_lead` on the Dash MCP server (the in-app Assistant reaches them as `mcp__dash__…`). Pure helpers in `electron/bots/teamDirectory.js`: `summarizeTeams`, `resolveDashboard` (id → exact name → unique partial; duplicates are returned so the Assistant asks which), `AskCap` (5 leads per 2 minutes).
- `ask_team_lead` checks `botController.leadAvailability` first — pause and budgets only block tool calls, so a paused/over-budget lead would otherwise "answer" with its tools refused — then runs `askLead(…, { via: "assistant" })`. Answers come back as "Team: <name> (lead: <lead>)\n\n<answer>"; failures and a busy lead are relayed as text.
- Runs record `via: "assistant"`; the Bots view shows "Asked via the AI Assistant" above the question.
- The fan-out cap is enforced by the tool (rolling window), and the tool description tells the Assistant to ask each relevant lead once.

**Definition of Done:**

- [x] Code implemented and reviewed
- [x] Unit tests pass
- [ ] Integration tests pass
- [x] Acceptance criteria verified
- [ ] Documentation updated

---

### Should-Have (P1)

**TEAM-005: The lead adds bots for you**

> As a team owner,
> I want to describe a bot I need and have the lead draft it for me,
> so that I can grow my team without knowing how bots are configured.

**Priority:** P1
**Status:** Superseded (consolidation Phase 2c-2, 2026-10-20) — the lead no longer drafts bots. Asked to make a bot, a widget or a layout change, it says the Dash team will plan it and ends its answer with a hand-off (`<handoff>{"type","request","note"}</handoff>`, `electron/bots/handoff.js` + its renderer copy). Wherever you talk to a lead — its chat (`BotChat`) on the bot page, in the Bots view, the Bots page or opened from the Bots panel — the answer shows **Plan this with the Dash team**, which opens Create with the request and that dashboard (a bot → Create › Bot, Where = that dashboard; a widget or layout → a plan that changes it). Create shows and passes on the lead's note and what Dash itself knows there (its widgets, and each bot: what it does, when it runs, what it sends — `Create/teamContext.js`) to the Scout and the Planner, so they build on the team's bots instead of duplicating them. Dash's MCP `ask_team_lead` says the same in words. Removed: `propose_bot`, the Builder's `draft_bot`, the drafts store, its events/API/IPC, the Bots view's Drafts section and Review draft, `DraftBanner`, `DraftGaps` and the bot form's draft-only parts. `buildDraft` stays (plan builds save planned bots through it). Leads with the generated instructions upgrade on next start; edited ones are left alone. _(2026-10-22: Create's Ask box was removed in consolidation Phase 4a. Its component, `AskStep`, now runs the Dash team page's Conversation; reopening an older question that was asked of a lead still talks to that lead, and its hand-off answer still shows **Plan this with the Dash team** there — see TEAM-013.)_
_(Was: Implemented (5a + 5b).)_

**Acceptance Criteria:** retired with the draft flow. The original ACs (draft via `propose_bot`, prefilled form, pending suggestions, missing providers, Assistant-triggered drafts) and the 5a/5b implementation notes are in **Appendix: history › TEAM-005 drafts**. What holds now is the hand-off in the Status above.

**Definition of Done:**

- [x] Code implemented and reviewed
- [x] Unit tests pass
- [ ] Integration tests pass
- [x] Acceptance criteria verified
- [ ] Documentation updated

---

**TEAM-006: Publish a team (`.team.json`)**

> As a maker-developer,
> I want to publish a dashboard's team to the registry,
> so that others can install the whole team instead of rebuilding it.

**Priority:** P1
**Status:** In Progress

**Acceptance Criteria:**

- [~] AC1: A `.team.json` manifest schema is defined (see Team Manifest Schema): metadata, shared install variables, the lead's brief, members by **role**, wiring between roles, memory keys, and a suggested budget. _(Partial, 2026-10-14: validateTeamManifest covers metadata, members by role and wiring; no variables, lead brief, memory keys, budget or shareable)_
- [~] AC2: Members are referenced as registry bot templates (`{ ref, version }`, bot-factory US-026) or embedded templates. Roles are team-local names (`planner`, `tracker`, `reporter`) and are the only way members refer to each other. _(Partial, 2026-10-14: members are embedded and named by role; registry {ref, version} members aren't supported)_
- [x] AC3: Wiring is expressed between roles and portable events: `{ role: "tracker", on: { role: "planner", event: "completed" } }`, `{ on: { role: "watcher", event: "tool.gmail.search_emails" } }`, or a widget event by package and widget name. It never contains bot ids, dashboard ids, or provider names.
- [~] AC4: **Export team** in the Bots tab builds the manifest from the current team, converting each member to a template (bot-factory US-026) and each bot-event subscription between members into role wiring, using the `source.ref` and `source.event` the event picker already stores. Install variables are suggested for values like project keys and channels. _(Partial, 2026-10-14: Export team exists; no install-variable suggestions)_
- [~] AC5: Teams publish with `type: "bot-team"` through the existing publish workflow, gated by `shareable`. Publishing validates the manifest and flags high-risk combinations per member (bot-factory US-026 AC5). _(Partial, 2026-10-14: publishes as bot-team; no shareable gate or high-risk flags)_
- [ ] AC6: A manifest never contains credentials, sessions, memory values, run history, grants, or local ids.

**Definition of Done:**

- [ ] Code implemented and reviewed
- [ ] Unit tests pass
- [ ] Integration tests pass
- [ ] Acceptance criteria verified
- [ ] Documentation updated

---

**TEAM-007: Install a team**

> As a team owner,
> I want to install a published team in one step and approve everything on one screen,
> so that I get a working team without configuring each bot.

**Priority:** P1
**Status:** In Progress

**Acceptance Criteria:**

- [~] AC1: Installing a team targets a dashboard: an existing one, or a new empty dashboard named after the team. _(Partial, 2026-10-14: installs into the open dashboard; no "new dashboard named after the team")_
- [~] AC2: One **review screen** shows the team: each role with its bot's instructions, tier, schedules and triggers, the wiring as a simple diagram ("Planner → Tracker → Reporter"), providers needed, and estimated monthly cost. _(Partial, 2026-10-14: TeamImportReview shows instructions, schedules, wiring and providers; no tier or monthly cost estimate)_
- [ ] AC3: Shared install variables are asked **once** for the whole team and substituted into every member.
- [ ] AC4: One **access review**, grouped by member (bot-factory US-029): the user checks tools per bot, and grants stay per bot. Unchecking a required tool marks that member Limited or not runnable without blocking the rest.
- [x] AC5 (create-entry 5a-1, dash-core teamManifest `triggers`/`listeners` + `wireWidgets`, botController `_installTeamPlan`): On install, each role becomes a **new, unique bot** (new id; `ref` = the member template's registry id) in the dashboard's team, **in setup state**. Wiring is resolved from roles to the new bots' event names (`bot:<ref>[<newBotId>].<event>`) and to this dashboard's widget instances. Widget triggers and result listeners travel by layout widget id (kept on import) and are re-pointed to the new dashboard; a widget that isn't there is reported as not wired.
- [ ] AC6: The team's lead brief is applied to the dashboard's lead (created if needed). An installed team never replaces an existing lead's settings without asking.
- [~] AC7: A setup checklist (bot-factory US-027 AC5) completes setup. Members activate individually or all at once. _(Partial, 2026-10-14: bots install paused with a "Resume them when you're ready" notice; no setup checklist or "activate all")_
- [x] AC8: The installed team records its source (`teamRef`, version) and which bot fills which role.

**Edge Cases:**

- A member template fails to resolve → the review shows it as unavailable; the team installs without that role and its wiring is reported as dropped.
- Installing into a dashboard that already has members → new members join the team; no existing bot is changed.
- Same team installed into two dashboards → two independent teams; nothing is shared.

**Example Scenario:**

```
User installs "Project Management Team" (lead + Planner, Tracker, Reporter)
into a new "PM" dashboard. Variables: jiraProject = "WEB", slackChannel =
"#web-standup". Access review: Tracker gets Jira read; Reporter gets Slack
send (external effect, approval required). After setup, Planner runs at 9am;
when it completes, Tracker runs; Reporter posts a standup draft awaiting
approval. User asks the Assistant: "How's the PM team doing?" → the PM lead
answers from today's runs.
```

**Definition of Done:**

- [ ] Code implemented and reviewed
- [ ] Unit tests pass
- [ ] Integration tests pass
- [ ] Acceptance criteria verified
- [ ] Documentation updated

---

**Implementation notes (TEAM-006/007 slice 1 — local export/import, 2026-10-05):**

- `electron/bots/teamManifest.js` (pure): `buildTeamManifest` (members by role, providers by **type** with the member's tool choices, role wiring from bot→bot subscriptions incl. `tool.<type>.<tool>` events; the lead is left out), `validateTeamManifest` (schema v1, limits, roles, wiring only between known roles; returns a clean copy — unknown fields such as ids or grants are dropped), `planTeamInstall` (a new bot definition per role on the target dashboard; providers matched by type — the only one of a type is pre-picked, several ask, none is reported missing), `wireTeam` (role wiring → the new bots' subscriptions, the event picker's shape).
- Members are **embedded** (registry templates, US-026, don't exist yet). Install variables (AC3), the grouped access review (AC4), the lead brief (AC6) and the team source record (AC8) are deferred.
- Imported bots always start on **"Ask before external actions"** whatever the file says (decided 2026-10-05: a shared file can't switch prompts off); the review shows what the file said. They are installed **paused** and with no grants.
- _(Replaced by DASH-348, below.)_ Their AI model is kept when it's Claude Code or an AI provider type the user has; otherwise it follows the user's default.
- **DASH-348 (2026-12-15, John's call): a package carries no model, only the bot's effort.** Which models a user has depends on their own AI, so a bot from the registry can't bring its publisher's. `buildTeamManifest` (team export, a dashboard's team, Publish team / Publish bot, a profile's private bot packages) leaves out `modelSource` and `model` and writes the bot's answer **style** (`brief` / `normal` / `thorough`, the effort it puts in — `aiDefaults.js` STYLES) when the bot has one of its own. `validateTeamManifest` ignores an older package's `modelSource` / `model` (malformed or not) and drops a style it doesn't know. `planTeamInstall` always installs with `provider: null`, `model: null` — the user's Settings › AI default — and the package's style when it has one. An update in place (`botUpdatePatch`) takes the new version's style and keeps the model the bot runs on here. Everything else in a package (including `engine`) is unchanged. Only the bot's own style travels; a bot that follows its publisher's Settings › AI style carries none and follows the installer's.
- Export can't carry widget triggers (wired to a dashboard's widget instances) or providers of unknown type — it lists them as "Not included".
- **What packing Code Factory showed (2026-12-29, John: "Yes, set it up")**: a bot's folder `{workspace.dir}` (the job's own) travels; the bot a check sends work back to travels by its role (`backTo: "role:coder"`) and becomes the new team's bot, or the step's own bot when it isn't there; what the user typed in a widget's settings stays behind on every page (`widgetConfig.userPrefs` too). `electron/bots/teamCarry.js`.
- UI: Bots view team list → **Export team** / **Import team**; `TeamImportReview` shows members, wiring ("Agenda completes → Inbox runs"), provider picks and the policy note. IPC: `bots-export-team`, `bots-preview-team-import`, `bots-install-team` (install re-validates the manifest in the main process).

**Implementation notes (slices 2 + 3a — registry types and publish, 2026-10-05):**

- dash-registry 1.6.0 accepts `type: "bot"` and `"bot-team"` (no widgets required): the publish manifest carries `providerTypes` and a display summary — `team: { members: [{ role, name }], wiring }` or `bot: { name }` — validated and stored; the zip carries `team.json` / `bot.json`. Search covers bot names, team member names and provider types; Bots / Teams filters, cards and package pages.
- Single bots are first-class (decided 2026-10-05): a user who wants one bot from a team installs just that bot (3b: per-bot checkboxes on the review), and a publisher can publish any bot on its own. Members are **not** auto-published as separate packages.
- `electron/bots/botPackage.js` (pure): `buildBotPackage` (one bot embedded like a team member), `validateBotPackage`, `toTeamManifest` (a bot installs as a one-bot team), `registryManifestFor`, `publishFiles`, `toPackageName`, `nextVersion`, `checkPublishMeta`.
- Publish: Bots view → **Publish team…** / bot **…** → **Publish bot…** (never a lead) → sign-in check (`useRegistryAuthGate`) → `PublishBotDialog` shows every bot's full instructions, wiring and "Not included", with name / package name / version / description / visibility. **Private by default** (decided 2026-10-05: instructions can hold personal details). The main process rebuilds the package, publishes under the signed-in username via `publishToRegistry` (signed, like themes), and remembers `published { name, version, visibility }` (team settings / the bot) so the next publish bumps the patch.

**Moved to Create (2026-11-10, lead-workspace "Make it in Create"):** a dashboard's **+ Add bot** opens Create, making a bot for that dashboard. **Find in registry** and **Import team** moved there too, as "A bot from the registry" and "A bot file" — the same `RegistryBrowse` and `TeamImportReview` — so the Bots view keeps Team budget, Export team, Show team activity and Publish team. A single bot can be installed on **no dashboard**; more than one bot (a team) needs a dashboard (`TeamImportReview` `noDashboard`). The main process never required a dashboard for an install; only the Bots view did.

**Implementation notes (slice 3b — find and install from the registry, 2026-10-05):**

- Bots view → **Find in registry** (`RegistryBrowse`): search over bot names, team member names, providers, author and description (`botPackage.findBotPackages` on the app's registry index), All / Bots / Teams.
- Picking one: `botRegistryInstall.downloadBotPackage` — the theme-install path (lookup → /download → storage URL), **`verifyDownloadedPackage` before the zip is opened**, 5 MB cap — then `botPackage.readPackageFiles` (`team.json` or `bot.json`, validated; a bot becomes a one-bot team). The main process keeps the checked copy under a preview id; `installFromRegistry` installs from it, never from a manifest the renderer sends.
- Review (`TeamImportReview`): "From the registry: scope/name vX by author"; a **checkbox per bot** (a single bot has none). `planTeamInstall({ roles })` installs only the picked bots, wires only between them, and reports `droppedWiring` and `sharedMemory`; the review warns "X normally runs when Y completes — that trigger won't be set up" and "X may rely on team memory its teammates write".
- Each registry-installed bot records `installedFrom { package, version, role }` (AC8), shown as "From scope/name vX" under its name. Local imports get the same checkboxes.
- Trigger notes (TEAM-014 slice 2) travel with the team (2026-10-09): a wiring entry may carry `note` (text, ≤ 2000 characters, checked on import); export, install planning and `wireTeam` keep it, so an installed bot's trigger has the same note in its prompt. A trigger without a note stays without one.

---

**TEAM-008: Team controls**

> As a team owner,
> I want to pause, budget, and remove a team as a unit,
> so that I can manage it without touching each bot.

**Priority:** P1
**Status:** In Progress

**Acceptance Criteria:**

- [x] AC1: The Workflow's **Pause / Resume** pauses or resumes every bot of the team and its lead, at the permission gate. It's the team's only pause: the dashboard and the lead's panel have none. _(DASH-336: `Workflow/useTeamRunControls.js`; the dashboard's team bar has no pause. Was: "**Pause team / Resume team** pauses or resumes every member and the lead (enforced at the permission gate, like per-bot pause)." The lead's panel's Pause all is call 4, not changed here.)_
- [x] AC2: An optional **team budget** caps the combined monthly spend of the team's bots, on top of per-bot and global budgets; reaching it auto-pauses the team. _(Built, 2026-10-14: dashboard (workspace) budget — BudgetController, Team budget… in the Bots view)_ _(Set in Dashboard settings › Team › Budget since DASH-322; it was "Team budget…" in the Bots view. DASH-336, call 1 B: also **Budget…** in the Workflow's How it runs.)_
  - _(2026-12-15, DASH-334, screen map mark 54: the team budget is set in Dashboard settings › **Team** › Budget: an amount and **Day / Week / Month** (the cap's period, DASH-324), saved with the window's Save; NAV-016 AC18.)_
- [x] AC6 (John, 2026-12-16, DASH-337): **The budget is the workflow's.** "It needs to be per workflow, and in future we may have multiple workflows, so keep budget in the workflow setup." **Budget…** stays in the Workflow's How it runs. The limit is stored per workflow, keyed `workflow:<workspaceId>/<workflow>` (`BudgetController` scope `"workflow"`); today every team has one workflow, `main`, so a team's runs count toward `workflow:<id>/main` (and still toward the team's own `workspace:<id>` spend, which the Spending page's dashboard row shows). A second workflow of the same team gets its own budget (`setBudget("workflow", "<id>/<workflow>", …)`; `status(bot, workspace, workflow)`). Setting a `"workspace"` budget sets its team's workflow's. **Migration:** a saved `workspace:<id>` limit moves to `workflow:<id>/main`, and the team's spend so far (month and day buckets) starts that workflow's buckets, since each team has had one workflow; it happens on read and is saved with the next write. An over-budget reason says "the workflow's $N a month cap". Unit tests: `BudgetController.test.js` (migration, a second workflow's own budget), `spending.test.js`, `contactsList.test.js`, `auditText.test.js`.
- [ ] AC3: **Remove team** offers: remove the installed members (and their grants and remembered approvals), or keep them as ordinary bots on the dashboard.
- [~] AC4: The Activity feed groups runs by team and can show one team's chain of events ("Planner completed → Tracker ran → Reporter awaiting approval"). _(Partial, 2026-10-14: the contacts list groups bots by team and conversations show trigger chains; no per-team chain view)_
- [ ] AC5 (2026-12-15, DASH-334, screen map mark 54): **Each bot this period.** Under the team's budget, a collapsible list of the team's bots (the lead too) and what each spent in the picked period — today, this week (from Monday) or this month, local time. The engine reads it from the same buckets the caps use (`BudgetController.spentInPeriod`, built on `_spentIn`): `bots.spendingForPeriod(teamId, period)` → `{ period, team: { usd }, bots: [{ id, name, usd }] }` (controller → `api/botApi.js` → `events/botEvents.js` `bots-spending-for-period`, like the other bot APIs). An unknown period counts as a month. Runs a Claude plan covers count $0, as they do against budgets.

**Definition of Done:**

- [ ] Code implemented and reviewed
- [ ] Unit tests pass
- [ ] Integration tests pass
- [ ] Acceptance criteria verified
- [ ] Documentation updated

---

**TEAM-011: Bots view — a dashboard's team, full screen**

> As a team owner,
> I want to switch a dashboard into a Bots view where I can see its whole team, pick a bot, talk to it, see what it did, and change it,
> so that working with bots has room to breathe instead of being squeezed into a modal tab or a side panel.

**Priority:** P1 (next after slice 2a; supersedes the slice 1–2a Bots tab and the side panel's chat)
**Status:** Superseded (2026-12-11) by TEAM-018. The Workflow is the team's screen. The Bots view, its team list, its diagram and the Dashboard | Bots switch are gone. _(Was: Implemented (B1–B3 + gaps; two small follow-ups noted below).)_ _(2026-10-22: the selected bot is now its **bot page** — Conversation, Activity, Log, Spending, Settings — app-navigation NAV-016 AC6; the side panel of AC9 is the Bots contacts panel, TEAM-015.)_
**Design:** clickable mockup — https://claude.ai/artifact/DmugteBVtFYEUBrAuo5KCE (Aurora look from `docs/design/dark-shell.html`)

**Acceptance Criteria:**

- [x] AC1: **Switch.** The dashboard header has a **Dashboard | Bots** segmented control next to the title. Bots replaces the whole stage (page tabs and widgets hidden) without leaving the dashboard; Dashboard brings them back. The Bots side shows a count of items that need the user (pending approvals, failed last runs). Not shown in popped-out widget windows.
- [x] AC2: **Team list (left).** The lead pinned first (marked "Lead"), then members — each with name, a one-line summary (providers · how it starts), and a status dot with a text label for screen readers (Idle, Running, Paused, Needs approval, Failed). **+ Add bot** opens a new bot in the selected-bot pane's Settings tab (inline, not a modal), already on this dashboard's team. A turned-off lead shows as "Team lead is off · Turn on".
- [x] AC3: **Selected bot (right).** A header with name, status chip, and a detail line, plus actions: **Run now** (not for the lead), **Pause / Resume**, and a ⋯ menu (lead: Turn off; members: Remove from team, Delete). Three tabs: **Conversation** (titled **Ask the lead** for the lead), **Activity**, **Settings**.
- [x] AC4: **Conversation tab.** The lead: Ask the lead (TEAM-003). Other bots: start a run with a prompt, then **reply to continue** it (the run's session is resumed — the reply-to-continue capability). Messages show compact tool-call rows (tool · provider · ok/failed), errors with a next step ("Reconnect Salesforce", "Run again"), the "triggered by …" chain, and **approvals inline** (Allow once · Always allow · Deny). Answers are plain text, never rendered as HTML.
- [x] AC5: **Composer and scrolling.** The input is pinned to the bottom of the pane; the conversation scrolls above it, newest at the bottom. It jumps to the newest message on send and on a new reply, unless the user has scrolled up — then a **"↓ New messages"** pill appears. Enter sends; Shift+Enter adds a line.
- [x] AC6: **Activity tab.** The bot's runs, newest first: when, trigger, status, and the answer's first line; opening a run shows the full answer, its tool calls, approvals, and any error. Answers stored with a key this app can't read show as unavailable.
- [x] AC7: **Settings tab.** The full bot form (the existing `BotDetail`) inline, with Save / Discard. Switching bots or views with unsaved changes asks first.
- [x] AC8: **Live.** Statuses, the conversation, and the Activity tab update as runs stream and approvals arrive — no manual refresh.
- [x] AC9: **Bot Activity side panel → global monitor.** The panel keeps: **Needs you** (approvals across all dashboards, each labelled with its dashboard), **Running now**, and **Recent** results, with **Open in Bots view** (switches that dashboard to Bots with the bot selected). The lead chat and the "Run a bot" form move out of the panel into the Bots view. _(Superseded 2026-10-14 by TEAM-015: the panel is now a contacts list of bots you can chat with; Needs you stays at its top.)_
- [x] AC10: **Dashboard Config › Bots** becomes a short summary of the team with **Open in Bots view**.
- [x] AC11: **Narrow windows.** Below ~900 px the team list collapses into a bot picker above the selected bot.

**Edge Cases:**

- A dashboard with no members → the lead plus an empty state with **+ Add bot**.
- An unassigned bot isn't listed; the empty state links to moving one onto the team (its Team setting).
- A bot deleted elsewhere while selected → the selection falls back to the lead.
- Several approvals pending for one bot → shown in order in its conversation; the switch's count includes them all.

**Technical Notes:**

- Renderer components in dash-core (`src/Components/Bots/`): `BotsView`, `TeamList`, `BotConversation`, `BotRunHistory`; reuse `AskLead`, `BotDetail`, and the approval card. _(`AskLead` was removed in consolidation Phase 2a; the conversation is `BotChat`.)_ `DashboardStage` holds the Dashboard | Bots mode per dashboard.
- **Run history API:** `bots.getRuns(botId, { limit })` — decrypted run records (the store already seals answers at rest).
- **Conversations for non-lead bots** need more than the answer on each run record: the run's prompt and a compact tool-call summary (tool, provider, ok/failed — never raw results), both sealed at rest like answers. Reply-to-continue reuses `continueSession`.
- Design: list-left / detail-right, hairline glass cards, underline tabs, one primary action per view. The same design is planned for Dashboard Config later (out of scope here).

**Implementation notes (B2, Bots view UI, 2026-10-02):**

- `useTeamBots(workspaceId)` loads the team (lead + members), running, pause state, approvals and each bot's last run, and keeps them live from `onRunActive` / `onApprovalPending` / `onStream`. `DashboardStage` calls it once and feeds both the header badge and `BotsView`; `BotsTab` (Dashboard Config) uses it for its summary.
- The header's **Bots** count (`botsBadge.js`, pure; `useTeamBots().badge`, `attention` = its count) is the team's asks waiting for an OK plus bots whose last run failed (not running now, within 7 days). Its tooltip/label says which and for whom ("1 bot's last run failed: Coder", "1 ask waits for your OK: Reviewer (answer Allow or Deny)"); clicking it opens that bot's Activity. A failure dismissed in Bot notifications (×) leaves the count until the bot fails again (`dismissedNeeds` sends `dash:bot-needs-dismissed`); asks can't be dismissed and stay until answered. It doesn't count the team's setup status (that is the "Setup ·" badge).
- Mode is per dashboard and only applies in preview: entering edit mode returns to Dashboard; popouts never offer it. Dashboard Config's **Open in Bots view** closes the modal and leaves edit mode through the existing unsaved-edits guard.
- Components shipped as `BotsView` (team list + selected bot), `BotChat` (conversation; named to avoid clashing with `botConversation.js` on case-insensitive filesystems) and `BotRunHistory`. The team list is inline in `BotsView` rather than a separate `TeamList`.
- `BotDetail` gained `onDirtyChange` for the Settings tab's unsaved-changes guard.
- Existing leads' generated instructions are upgraded in place (to point at the Bots view) by `ensureLead`; instructions the user edited are left alone.
- Gaps closed in the follow-up below.

**Implementation notes (B3, Bot monitor, 2026-10-02):**

- The Bot Activity panel is now a frame around dash-core's `BotMonitor` + `useBotMonitor`: **Needs you** (approvals on every dashboard, labelled "Bot · Dashboard"), **Running now** (with how long, and Stop), **Recent** (the last 10 runs across all bots, from the new `bots.listRecentRuns` IPC). The "Run a bot" form, live feed and lead chat were removed from the panel.
- **Open in Bots view** switches in place when it's the dashboard you're viewing; otherwise it opens that dashboard as a **popout** in the Bots view on the bot (Recent → Activity tab; Needs you / Running → Conversation). An already-open popout is focused and re-targeted. So the dashboard you're on — and any unsaved edits — is never touched. Bots on no dashboard offer **Open in Settings** instead.
- Popouts now offer the Dashboard | Bots switch and load team data; the lead is still only ensured in the main window. Popout options are validated in the main process (view, bot id, tab) before reaching the window URL.
- `BotsView` takes a `focus` request (`{ botId, tab, seq }`), applied once the team loads and through the unsaved-changes guard.
- Seen while testing (pre-existing, not B3): closing any dashboard popout drops MCP connections the main window's widgets share ("Connection closed").

**Implementation notes (gaps, 2026-10-02):**

- **Triggered by:** event runs record `source` ({ eventType, label, originBotId, chain }) — the label is the bot's own subscription label; the conversation and Activity show "Triggered by Gmail › new email" (and "· A → B" for a bot chain, with names). Runs from before this show the old "Triggered by an event".
- **Approvals per run:** the runner wraps its single approval channel (used by both the permission gate and the agent engine) and records each decision as `{ tool, provider, decision: allowed | allowed-always | denied }` — names only, never inputs. Remembered grants don't prompt, so they aren't listed. Note: the Agent SDK auto-approves read-only shell commands (e.g. `echo`) without asking, even under "ask".
- **Next steps on failures:** Run again (Ask again for a lead; a fresh run with the same prompt) always; **Open Settings › Providers** when the error points at a provider (an MCP server that couldn't start, an AI provider's key/credit/auth). This generalises AC4's "Reconnect <provider>".
- **Discard + leave guard:** the inline form has **Discard changes**; leaving the Bots view (header Dashboard switch or the edit button) with unsaved bot edits asks first.
- **Live Activity:** reloads when the bot's run finishes.
- **Follow-ups:** (1) ~~the team list doesn't refresh when a bot is created/deleted elsewhere~~ — fixed: the store announces definition changes and the main process broadcasts `bot-list-changed` (coalesced), so team lists, the monitor and the Bots view reload; (2) ~~switching/closing dashboard tabs with unsaved bot edits isn't guarded~~ — fixed: switching to another tab, closing the current tab, and opening another dashboard from the sidebar/recents/Settings ask first (the Assistant's open/close commands stay unguarded, like layout edits).
- **Dashboard Config in the same design (2026-10-03):** slice 1 restyles the modal's frame (title with the dashboard's name under it, amber dot + text for unresolved providers, the Bots view's tab strip with `role="tab"`) and its list tabs — Providers, Listeners, Widgets — with the Bots view's team-list rows (`ConfigListRow` / `useConfigTokens` in `Dashboard/ConfigListRow.js`), dash-react's `SectionLabel` for list headings, and theme tokens instead of bare greys/indigo/red; a missing required provider is a calm row with an amber **Required** label instead of a red block. Behaviour unchanged. Note: the modal renders in the **app** theme (outside `DashboardThemeProvider`, like other modals) while the Bots view renders in the dashboard's theme, so the same token can look different between them on a dashboard with its own theme. Slice 2 (2026-10-03) does the card tabs: Notifications, Permissions, Dependencies and Bots use one thin-bordered `rounded-lg` card with muted package ids and quiet `Button3` actions; the dashboard-wide **Revoke all** in Permissions now asks first; the Bots tab shows each bot's status as the Bots view's dot + text (`STATUS_DOT`, now in `Bots/teamUtils.js`) and the lead with a muted **LEAD** label instead of grey tags. `WidgetGrantRow` (shared with Settings › Privacy & Security and the widget package detail) gets the same card, so those Settings screens change too.

**Definition of Done:**

- [ ] Code implemented and reviewed
- [x] Unit tests pass
- [ ] Integration tests pass
- [x] Acceptance criteria verified
- [ ] Documentation updated

---

**TEAM-012: Bot results on the dashboard**

> As a team owner,
> I want my bots' results shown on the dashboard they work for,
> so that I see what they found without opening the Bots view.

**Priority:** P1
**Status:** In Progress

**Acceptance Criteria:**

- [x] AC1: A built-in **Bot results** widget (`dash.bots.BotResults`) shows one bot's status, when it last ran and what triggered it, its latest answer as plain text (a failed run's readable error), approvals waiting, **Run now** (not for a lead) and **Open in Bots view**; it updates live. The bot is the widget's `showResult` listener on the bot's "completed" (DASH-332; was the `botId` setting, moved on launch), set in its Settings › Shows, Dashboard settings › Wiring or the widget's own picker; unlinked — or linked to a bot no longer on the team — it offers this dashboard's bots.
- [x] AC2: A built-in **Bot activity** widget (`dash.bots.BotActivity`) lists the latest runs of **this dashboard's** bots only (decided 2026-10-05), newest first, with approvals waiting on top; a row opens its bot in the Bots view.
- [x] AC3: **Show on dashboard** (a bot's … menu) and **Show team activity** (team list) place the widget in the grid's next empty cell — adding a row when the grid is full — and the open dashboard reloads.
- [x] AC4: The New bot form (in a dashboard's Bots view) has **Show results on this dashboard**, ticked by default (decided 2026-10-05).
- [~] AC5 (next): structured results — a bot can return items (title, subtitle, link) the widget renders as a list. _(Partial, 2026-10-14: bots send items with send_result (team-dashboards TD-001); the Bot results widget doesn't list them)_
- [x] AC6: One **"Runs when…"** picker on the bot form replaces From › Dashboard › Widget › Event (decided 2026-10-05): grouped "Widgets on <dashboard>" (`Upcoming Events › eventSelected`) and "Bots on this team" (`Agenda › Completed`, `Inbox › uses search_emails (Gmail 3)`); a team bot is only offered what can fire for it (its dashboard's widgets, its teammates); an unassigned bot gets every dashboard and bot. Triggers already added are left out; copies of a widget are numbered; Add trigger reminds to Save. Uses dash-react `SelectInput` option groups (dash-react 1.0.61).
- [x] AC7: **Widgets can listen to bots** — Dashboard Config › Listeners lists this dashboard's bots as sources (Completed, Failed, tool events); a wired handler stores `bot:<ref>[<botId>].<event>`, which the runtime already delivers (bots publish on `widget-event:broadcast`). Bot sources are never pruned on load; a bot that's gone shows "The bot was deleted or moved to another dashboard." A widget's own **Configure › Listeners** lists the same sources under "Bots on this dashboard" (shared `useBotEmitters` hook), and shows bot listeners wired from either place (2026-10-08).

**Implementation notes (slice 1):** widgets in `src/Widgets/Bots/` (registered by dash-core's index; content components tested apart from the `Widget` frame), reusing `useTeamBots`, `botStatus`/`STATUS_DOT`, `readableError`, `toPlainText`, `triggerLabel`. Placement: `electron/utils/placeWidget.js` (pure; mirrors the Assistant's `add_widget` plus the full-grid row). `botController.addBotWidget` / `bindBotWidget` load, place / link (team-scoped), save and broadcast `workspace:saved`. "Open in Bots view" dispatches `dash:open-bots-view`, handled by DashboardStage's `openBotsView`.

---

**TEAM-013: Message a team lead directly from the AI Assistant**

> As a team owner,
> I want to pick a team lead from a list in the AI Assistant and send my message straight to it,
> so that I can talk to any team without remembering lead names or which dashboard they belong to.

**Priority:** P1
**Status:** Retired (create-entry 5e-2c removed the AI Assistant panel; asking a lead then moved to Create's Ask box with To:, 5e-2a). _(2026-10-22: Create's Ask box and its "To:" picker were removed too, in consolidation Phase 4a. A lead is asked in its own chat on its bot page — from the Bots panel (pinned for the open dashboard, TEAM-015 AC9), the Bots view or the Bots page; the Dash team is asked on its page. Only Create's entry point went: the Ask box's component, `AskStep`, now runs the Dash team page's Conversation (`Bots/DashTeamPage.js`) and still imports `askTeamLead` and `useTeamLeads` (from `RecipientPicker`). The page lists older questions asked of a lead ("asked <lead>"); reopening one still sends follow-ups to that lead, and a lead's answer that offers a hand-off still shows **Plan this with the Dash team**. The `RecipientPicker` dropdown shows only when ChatCore's `enableLeadRecipients` is on, and nothing in the app turns it on.)_

**Context:** TEAM-004 already lets the Assistant reach leads, but only through the model: the user names a dashboard in prose, the Assistant calls `list_teams` / `ask_team_lead`, rewords the question, and relays (summarises) the answer. TEAM-013 adds an explicit recipient: messages to a selected lead go **directly** to the lead (decided 2026-10-06), as the Bots view's lead chat already does.

**Acceptance Criteria:**

- [ ] AC1: A **"To:"** recipient picker sits beside the Assistant's message box. Options: **Assistant** (default) and a **Team leads** group with one entry per dashboard that has a lead, labelled `<lead name> · <dashboard>` with a status dot (idle / running / paused / over budget). Dashboards without a lead are not listed.
- [x] AC2: The list comes from a new main-process **team directory** call (`mainApi.bots.listLeads()` → `[{ botId, leadName, dashboardId, dashboardName, dashboardLabel, running, paused, overBudget }]`), built from the saved dashboards plus lead ids, `leadAvailability` and running state. It refreshes on `bot-list-changed` and run start/finish.
- [ ] AC3: With a lead selected, **Send** calls `askLead(botId, text, { continueConversation, via: "assistant" })` directly — the Assistant model is **not** called. The user's bubble reads "You → `<lead>` · `<dashboard>`"; the lead's answer streams (`bot-stream` for that bot) into a **lead bubble** labelled `<lead> · <dashboard>`, joined with `appendAnswerText` like the Bots view.
- [x] AC4: Follow-ups to a lead continue its session (`continueConversation: true` once that lead has answered in this chat) — including after switching to another recipient and back (changed 2026-10-06: keeping the lead's context is more useful than restarting it). **New chat** starts every lead fresh.
- [x] AC5: The selected recipient shows in the "To:" picker above the message box (the picker is the chip), persists with the conversation, and resets to **Assistant** on **New chat**.
- [x] AC6: Typing **@** at the start of an empty message box opens the same list (Assistant + leads), filtered by the text after "@" (lead or dashboard name); ↑/↓ move, Enter/Tab pick, Esc closes and keeps the text; choosing sets the recipient and clears the box. Only where lead recipients are on — in widget chats, and anywhere later in a message (Slack-style @mentions, emails), "@" stays plain text.
- [ ] AC7: A paused, over-budget or busy (already running) lead is not run: an inline notice says why (e.g. "Daily Brief Lead is paused — resume it in the Bots view") and the typed text stays in the box. A failed run shows its readable error in the lead bubble.
- [ ] AC8: Lead exchanges are labelled "Asked via the AI Assistant" in the Bots view (as TEAM-004 runs are), and appear in the lead's conversation there.
- [x] AC9: While a lead is answering, **Stop** stops the lead's run (`bots.stop`) and keeps any partial answer, marked "(stopped)".
- [x] AC10: When the user next messages the **Assistant**, earlier direct lead exchanges in the thread are included in its history as labelled context ("You asked Daily Brief Lead (Daily Brief): …" / "Daily Brief Lead answered: …"), so "summarise what the lead said" works (decided 2026-10-06).

**Edge Cases:**

- No dashboards have a lead → the picker shows only Assistant, with a hint "Turn on a team lead in a dashboard's Bots view".
- The selected lead is deleted or turned off mid-conversation → the recipient resets to Assistant with a notice; earlier lead bubbles stay.
- A dashboard is renamed → labels update on the next directory refresh; earlier bubbles keep the name they were sent with.
- Two dashboards with the same name → entries are disambiguated (as in the event picker).
- Long answers (no run timeout exists) → the lead bubble shows "working… Ns" until done; Stop is available.

**Technical Notes:**

- **dash-core electron:** new `botController.listLeads()` + `BOTS_LIST_LEADS` channel and `botApi.listLeads`. The renderer currently has no team directory: `summarizeTeams` / `leadAvailability` are main-only.
- **dash-electron:** register the `bots-list-leads` handler in `public/electron.js`; make the existing `bots-ask-lead` handler pass `via` through (it currently drops it).
- **ChatCore:** messages gain an optional `from: { type: "lead", botId, leadName, dashboardName }`; `MessageBubble` renders lead bubbles (any other role currently renders nothing); `handleSend` routes lead-addressed text to `askLead` (not the LLM) and, when the Assistant is next addressed, folds earlier lead exchanges into its history as labelled user-role context (AC10); ChatInput gains the recipient picker.
- The Assistant panel in dash-electron uses dash-core's `ChatCore`, so the UI change lands in dash-core; dash-electron only needs the IPC wiring and a dash-core bump.
- **Create's Ask box (create-entry 5e-2a, 2026-10-14):** the dock's Ask box has the same "To:" picker (`RecipientPicker` with `defaultLabel="Dash team"`, shown only when there are leads). A question to a lead goes straight to it (`utils/leadAsk.js` `askTeamLead` → `askLead(…, via: "create")`), stays with that lead for follow-ups, and is kept in Create's Recent with its recipient (`Answered · <lead>`). The Bots view labels these runs "Asked from Create".
- **The AI Assistant panel is retired (create-entry 5e-2c, 2026-10-14):** Create's Ask box is now the one place to message a lead. _(Until consolidation Phase 4a removed the Ask box from Create; `AskStep` lives on in the Dash team page — see Status.)_ ChatCore keeps its lead-recipient support (`enableLeadRecipients`) as public API, unused in the app.
- `ask_team_lead`'s fan-out cap (5 per 2 minutes) does not apply here: each direct message is one explicit user action.

**Implementation notes (slice 1, 2026-10-06):**

- **Directory:** `summarizeLeads` in `electron/bots/teamDirectory.js` (pure, node-tested) — one entry per dashboard with a lead, numbered labels for same-named dashboards, tolerant of failing availability/running lookups. `botController.listLeads()` feeds it the saved dashboards (`workspaceController`, as `_loadWorkspace` does), `leadAvailability` and the runner's active set. `botApi.listLeads` / `BOTS_LIST_LEADS`; `botApi.askLead` gains a 4th `via` argument.
- **Opt-in:** `ChatCore` takes `enableLeadRecipients` (default false) — only the dash-electron AI Assistant panel turns it on, so the widget builder chat and the Chat sample widget are unchanged (no picker, no `listLeads` IPC, history built exactly as before). _(With the Assistant panel retired, nothing in the app turns it on now.)_
- **Renderer:** `components/RecipientPicker.js` (`useTeamLeads` refreshes on `bot-list-changed` + `bot-run-active`; dash-react `SelectInput` with a "Team leads" option group). `leadMessages.js` (pure, jest-tested): `buildLlmHistory` folds lead exchanges into labelled user-role context and merges consecutive user entries; `availabilityNotice`; `hasLeadSession`. User messages to a lead carry `to: lead`; answers are `role: "lead"` with `from: lead`, streamed into a placeholder that keeps its id when it finishes (no remount). `ChatInput`'s `onSend` may return `false` to keep the text (refused send).
- **dash-electron:** the `bots-ask-lead` handler forwards `via` only when it is `"assistant"`; new `bots-list-leads` handler.
  **Implementation notes (slice 2, 2026-10-06):** `filterRecipients` + `ASSISTANT_RECIPIENT` in `leadMessages.js`; `components/LeadMentionMenu.js` is a listbox (focus stays in the textarea; options pick on mousedown); `ChatInput` takes optional `leads` / `onPickRecipient` — without `onPickRecipient` the shortcut is off. Verified in the app: `@dai` → Daily Brief (test) Lead, Enter sets the To: picker and clears the box (light + dark).

- **Verified in the app (2026-10-06):** 12 real leads listed; "Daily Brief (test) Lead" answered a direct question in a labelled bubble; its run recorded `trigger: "ask", via: "assistant"`.

**Example Scenario:**

```
User opens the Assistant, clicks "To: Assistant ▾" and picks "Daily Brief Lead · Daily Brief (test)".
Types "What did the inbox bot flag today?" and presses Enter.
Expected: a "You → Daily Brief Lead · Daily Brief (test)" bubble, then a lead bubble streams the
lead's answer; the Bots view for Daily Brief shows the exchange labelled "Asked via the AI Assistant".
User asks "Any of those urgent?" — the lead answers with the previous context (same session).
```

**Definition of Done:**

- [ ] Code implemented and reviewed
- [ ] Unit tests pass (directory, routing, bubble rendering, availability notices)
- [ ] Verified in the app (pick a lead, ask, follow up, paused lead, New chat)
- [ ] Documentation updated

---

**TEAM-019: A widget can message the lead**

> As someone using a dashboard,
> I want to click something in a widget and have the lead take it from there,
> so that I can say "Work on DASH-123" by clicking the ticket.

**Priority:** P1
**Status:** In Progress (John, 2026-12-27: "if the widget publishes an event (with message) a bot can subscribe to that event and handle it accordingly (like a conversation) but only to the lead")

**Acceptance Criteria:**

- [x] AC1: When the lead listens to a widget's event, the event's `message` arrives as a conversation with the lead, as if the user had typed it, and the lead answers there. With no `message`, the `item` it names is used.
- [x] AC2: The `item` it names (a ticket) is the job's from the start (live-job-view LJV-005).
- [x] AC3: Clicks aren't lost: messages sent quickly, or while the lead is busy, are answered in order (at most 20 waiting).
- [x] AC4: Only widgets' events. A bot's event never starts the lead's conversation, and a remembered event sent again when a widget opens isn't a message.
- [x] AC5: Text from outside in the payload (a ticket's words) is given as data, not instructions. The lead's tools ask for approval as always.
- [x] AC6: The user picks what the lead listens to on Dashboard settings › Wiring: a widget's event, then **Lead › Message <lead>** under "Tell these", saved with the rest (drawing approved by John, 2026-12-27). An event's "N wired" counts the lead and the workflow. A lead that is turned off isn't offered.

**TEAM-014: Team diagram — see and wire how a team's bots trigger each other**

> As a team owner,
> I want to see my dashboard's bots as an org chart with lines showing which bot runs after which, and drag from one bot to another to add a trigger,
> so that I can understand and build a team's flow without opening each bot's settings.

**Priority:** P1
**Status:** Superseded (2026-12-11) by TEAM-018. The Workflow is the team's screen; the diagram is gone. Subscriptions and their actions (AC12–AC16) stay in the engine; where a link's action is set is Conflict C3. _(Was: Implemented — slices 1 and 2 (2026-10-08). Mockup: `docs/design/bot-team-diagram.html`)_

**Context:** bots already trigger each other: every run publishes `completed` / `failed` and `tool.<providerType>.<tool>` events (`bot:<ref>[<botId>].<event>`, botEvents.js), and a bot listens through `subscriptions: [{ eventType, label, source }]`. Today those links are only visible inside each bot's Settings. The diagram draws them and makes adding one a drag. Bots only for now — widgets as event sources are a later story (decided 2026-10-08).

**Acceptance Criteria:**

_Slice 1 — the diagram (read-only wiring) and the list icons_

- [x] AC1: The Bots view list shows each bot's avatar (the robot on its colour), the same as the Bots page — one shared `BotAvatar`.
- [x] AC2: The Bots view gets a **Diagram / List** switch (remembered per user). Diagram shows the lead on top and the team's bots in a row underneath, joined by thin grey "team" lines; cards show avatar, name (up to two lines), trigger summary and status dot. When the space is too narrow, the bots wrap onto more rows instead of shrinking.
- [x] AC3: Lines go from a bot to each team bot that subscribes to one of its events, labelled with the event (`completed`, `failed`, `tool · <provider>.<tool>`). After-completed / tool lines are solid; after-failed lines are dashed red. The lead is never a line end (it isn't triggered by events).
- [x] AC4: Clicking a bot selects it: its lines are highlighted (others fade), and the side panel shows its summary — last run, providers, **Runs after** and **Then triggers** lists — plus **Conversation** (or **Ask the lead**), **Activity**, **Settings** and **Run now** (not for the lead).
- [x] AC5: Conversation / Activity / Settings open the bot's existing detail (today's tabs, unchanged) **beside** the diagram, replacing the summary; clicking another bot switches the detail to that bot on the same tab; × returns to the summary. Hovering a card shows the same three as small icon buttons.
- [x] AC6: A bot with a pending approval shows a **Needs approval** badge on its card; clicking it opens its Activity.

_Slice 2 — drag to wire_

- [x] AC7: Each team bot (not the lead) has a handle at the bottom of its card. Dragging from it draws a line that follows the pointer; valid drop targets highlight, and the source bot and the lead are shown as not droppable.
- [x] AC8: Dropping on a bot opens a popover: **When <source bot>…** with one choice per event it can publish — Completed, Failed, and **Used <tool>** for each tool it's allowed (from its providers' tool selections) — and an optional **Then ask it to** note. **Add trigger** saves a subscription on the target bot (`eventType`, `label`, `source.workspaceId`, `note`) through the normal bot save; the line appears.
- [x] AC9: Clicking a line (or its label) opens the same popover to change the event or note, or **Remove** the trigger.
- [x] AC10: The **note** is added to the triggered run's prompt as the owner's instruction, outside the untrusted payload fence ("When this happens: <note>"). Runs without a note are unchanged.
- [x] AC11: A trigger that would make a loop is still allowed to be drawn but is shown with a warning on the line ("loops stop after 5 runs"), because the runtime's chain guard (MAX_CHAIN_DEPTH) already stops it.

_Slice 3 — what a link does (DASH-187, 2026-11-29)_

- [x] AC12: Each subscription has an **action** for the bot it's on: **hand on** (the default, and every subscription saved before: same job, handed the answer and the work item), **run fresh** (a new job, no handoff and no work item, asked the link's instructions; queued behind the team's current job), **pause**, **turn on**, or **notify** (a notice with the source bot's summary). A bot may subscribe to its own event for any action but hand on ("Notify me").
- [x] AC13: A link may carry **instructions** (the note, back in the side panel) and an optional **only when** condition on the handoff (`outcome = pr-open`, `status != ok`; `event` and `status` are known for a failure). The side panel's On Complete / On Failure rows show each link's action, instructions and condition, changed in place with the row's pen; "+ Add a bot or widget…" also offers **Notify me**.
- [x] AC14: The diagram draws a run / pause / turn-on link dashed with its words ("→ run Ticket Bot (fresh)") and keeps it out of the work order; the job's page lists the actions that fired after its bots, skipped ones included; Settings › Run on events says a link's action.
- [x] AC15: Guards: run fresh doesn't start when the source ended `status: none`, nor past `maxPerHour` fresh runs of that bot in an hour (default 6, notified when hit). Every action but hand on fires once per job (a failure action once per failed job, not per try).
- [x] AC16: MCP `create_bot` / `update_bot` subscriptions take `{ bot, event, action?, prompt?, when?, maxPerHour? }`; `list_bots` shows each one's action.
- Implementation: `electron/bots/triggerActions.js` (pure rules), `eventMatcher.matchSubscriptions`, `botController.handleEvent` / `_triggerAction`, `jobTracker.noteAction` / `hasAction`, `chainJobs` (only hand-ons make a chain), `src/Components/Bots/triggerActionView.js`, `TeamConnectionsPanel`, `teamFlow`, `teamDiagram`. Not done: a widget-event action (a widget listening to the bot's event already gets its handoff); notify is an OS notice and a line on the job, not a Needs you card.
- [x] AC12: The bot's Settings shows the same triggers as the lines (one source of truth: `subscriptions`); editing either updates the other.

**Edge Cases:**

- A bot subscribes to a bot on **another** dashboard → no line; the side panel lists it under Runs after as "<bot> (other dashboard)".
- A subscription to a deleted bot → no line; Settings shows it as broken (as today).
- Two triggers between the same pair (e.g. completed and failed) → two lines with separate labels.
- A team with only the lead → the diagram shows the lead and "No bots yet — + New bot".
- Many bots (> 8) → more rows; the canvas scrolls vertically.

**Technical Notes:**

- **Drawing:** hand-built SVG lines over absolutely-positioned cards — no new dependency (decided 2026-10-08; revisit React Flow if teams grow past ~15 bots). Layout is computed from the container width (rows of cards), not stored.
- **Lines** come from `subscriptions` whose `eventType` starts with `bot:` and whose `[<botId>]` is a team member (`botEventType` / `botRef` in botEvents.js).
- **Tool events offered** = the source bot's `toolSelections` per provider, as `tool.<providerType>.<tool>`.
- **Note (AC10):** `composeEventPrompt(event, note)` in botEvents.js; `sourceFromEvent` already carries the subscription's label.
- Reuse: `BotDetail` tabs, the Bots page avatar (`avatarColor`), theme tokens via `useConfigTokens`; dash-react for controls (Modal / popover, Button3, Checkbox, RadioGroup).

**Definition of Done:**

- [ ] Code implemented and reviewed
- [x] Unit tests: line derivation from subscriptions, layout (rows), event list per bot, subscription add/edit/remove, prompt note
- [x] Verified in the app (wire two bots, run the first, the second runs with the note; light and dark)
- [ ] Documentation updated

**Implementation notes (slice 1, 2026-10-08):**

- `Bots/teamDiagram.js` (pure): `parseBotEventType`, `diagramEdges` (team bot → team bot; the lead, other dashboards, deleted bots and self-subscriptions draw no line), `runsAfter` (includes other-dashboard / deleted sources for the summary), `thenTriggers`, `diagramLayout` (rows from the measured width; cards 200–240 px, wrapping instead of shrinking).
- `Bots/TeamChart.js`: cards and labels are absolutely positioned with inline styles (the prebuilt CSS has no arbitrary sizes or negative offsets); lines are SVG paths with `stroke="currentColor"` and colour classes. Selecting a bot that has lines highlights them and fades the rest; selecting the lead (or a bot with no lines) fades nothing. Named TeamChart because `teamDiagram.js` holds the helpers and macOS file names ignore case.
- `Bots/BotFlowSummary.js`: status instead of "last run" (the Bots view has no last-run data without another call); providers, Runs after (other dashboards marked), Then triggers, Conversation / Activity / Settings / Run now.
- `Bots/BotAvatar.js`: shared by the Bots page, the Bots view list and the diagram (AC1).
- `BotsView`: Diagram is the default; the choice is remembered in `localStorage` (`dash:botsView:mode`, wrapped in try/catch). In Diagram mode the bot's tabs open in a half-width panel beside the diagram (× back to the summary); + Add bot and drafts open their form there (drafts were removed in Phase 2c-2); a focus request (Open in Bots view) opens the tabs. Narrow windows keep the bot picker.
- Verified live on the Algolia Data Enrichment team with a temporary trigger (Record Reader runs after Schema Planner completes): line + label drawn, summary lists it, Activity opens beside the diagram (bots wrap to two rows), light and dark.

**Implementation notes (slice 2, 2026-10-08):**

- A trigger is a subscription on the target bot, built with the Settings picker's own `botSubscription` (`eventType`, `source: { kind: "bot", ref, instanceId, event }`, `label`) plus `note`; `addTrigger` / `updateTrigger` / `removeTrigger` (teamDiagram.js) and the bot's normal save. A bot without a saved `ref` uses `local/<slug>`, as the runtime does.
- Event choices come from `buildBotEventCatalog` (the bot's providers' tools, narrowed by its tool selection; tool sources from `bots.listToolSources`). Bots can have dozens of tools, so the popover offers **Completed / Failed / Uses a tool…** and the tool is picked from a dropdown.
- `TeamChart`: handles at the bottom of team bots' cards; a pointer drag draws a dashed line that follows the pointer; the drop is the target card's `pointerup`; the lead and the source are dimmed and not droppable. Line labels are buttons that open the popover in edit mode. `loopEdges` marks lines that are part of a loop ("· loop", amber outline); the popover warns before a trigger that closes one. An open popover makes the chart taller so it never clips.
- Wiring is off while a bot's Settings tab is open beside the diagram (a diagram save would overwrite that form's unsaved edits).
- Note: `composeEventPrompt(event, note)` appends "For this trigger, your owner asks: …" after the untrusted payload fence (fence tags in the note are neutralised); `botController` passes the matching subscription's note. `botSchema` validates `note` (text, ≤ 2000 chars). Bot Settings shows the note under the trigger (read-only).
- Verified live: dragged Schema Planner onto Record Reader (Completed + note) → ran Schema Planner (needed one approval) → Record Reader was triggered by the event with the note after the fence (its own run then failed: its Anthropic API key had no credit) → edited, then removed the trigger from the popover.
- Team export carries trigger notes since 2026-10-09 (see TEAM-006/007 notes).

**Implementation notes (resizable bot panel, 2026-10-09):**

- The bot panel beside the diagram has a drag handle on its left edge (dash-react `ResizeHandle` + `useResizableWidth`, ≥ 1.0.65). It starts at half the view; the diagram keeps ≥ 320px and the panel ≥ 360px; the width is remembered per viewer (`dash:botsView:panelWidth`); double-click resets to half; ← / → step it when focused. Narrow windows and the List view are unchanged.
- The AI Assistant side panel uses the same handle (it had its own; now its width is remembered too). _(That panel was retired in create-entry 5e-2c.)_

**Implementation notes (readable diagram + connections panel, DASH-139, 2026-11-27):**

Approved mockups: epic DASH-117 screens 1 (nothing selected) and 1b (a bot selected). This replaces the org-chart grid, the line labels, the drag handles and the summary panel of slices 1–2 (AC2–AC5, AC7–AC9 and AC11 as drawn there); triggers are still subscriptions on the target bot, saved the same way.

- **Layout** (`Bots/teamFlow.js`, pure and tested): `workOrder` puts the bots in columns, left to right, by their handoffs (any line that isn't a failure). Chains start at bots nothing hands work to; bots with no lines come next; bots that only get failures (a reporter) or only get work in a loop come last. When a bot hands on to several, they are stacked in the next column (`{ main, ids }`); the flow carries on from the main one (the one whose work goes on). A bot already placed stays put. `flowRows` wraps the columns into rows of at most 4 (`perRowFor` the measured width); cards share the row width (a short last row keeps the same widths). `neighbourArrows` gives the short arrow between neighbouring columns (a fork into a stack, none at a wrap or when they don't hand on).
- **Lines** (`lineSet`): the header's Lines toggle — **Selected bot** (default), **Work flow**, **All, with widgets** — remembered per viewer (`dash:botsView:lines`). Neighbour arrows always show. Other handoffs (back along a row, across a wrap, to a bot already placed) are drawn only for the selected bot, or always on Work flow / All. Widgets are hidden unless All, with widgets (a lane under the flow, with their lines); the header counts them. Failure routes are never drawn: each card says "If it fails → <bots>", and the bot getting them "Gets failures from N bots" ("Gets <selected>'s failures" when its sender is selected). No line has a label.
- **Cards**: name, when it runs (`cardText`: "After <bot>" when it has one source, else its trigger summary), "Needs setup" when the host's `setupFor(id)` says so (DASH-119/136 wire it), its checks (ChecksSection: names on up to two lines with the full name on hover and a kind mark, `TONE[].short`: R rule, ›\_ command, AI reviewer, You), the failure line, and Needs approval. The lead sits on top with "You give it tasks · it can ask any bot" and no arrow. **Helpers** (`helperIds`: bots only used as a reviewer in another bot's checks, with no handoff of their own) get their own lane, with "Used by <bot> · "<check>"".
- **Selecting**: a click selects a bot (a click on it again or ✕ closes); its links light up (the bots it's wired to, the bots getting its failures in red, its helpers and widgets) and the rest dim to 40%. Nothing is selected when the view opens. The selected bot itself is drawn strongest (DASH-139 follow-up, `cardState` in teamFlow.js, styles in `Bots/TeamChartLegend.js`): a 2px accent border (theme `border-primary-medium`) with a ring, an accent-tinted card (accentSoft role) and a "Selected" marker, which the panel heading repeats; linked bots get a 1px accent border, failure listeners a dashed red one, the rest dim. A small key beside the Lines toggle explains them (Selected · Linked · Gets its failures · Dimmed). It used to share the list rows' neutral border and surface, so it read as unhighlighted while its links were outlined. The diagram and the connections panel scroll on their own (TeamChart `fill`, used by the Bots view): side by side each is its own scroll container as tall as the view (`overscroll-behavior: contain`, so the wheel over the panel never moves the diagram or the page), with the host's banners (`before`) scrolling with the diagram; below 780px the panel goes under the diagram and they scroll as one. With the bot's page open beside the diagram, a click switches the page to that bot (as before).
- **Connections panel** (`Bots/TeamConnectionsPanel.js`, data from `botConnections`): the bot's name, an expand icon ("Open full page" — its page beside the diagram, which takes the panel's place; × on the page comes back to the panel) and ✕; **Open conversation** for the lead only; **Gets work from**; **What it can do** (`Bots/WhatItCanDo.js`, an empty slot DASH-126 fills); **Its checks** with a rough cost (`checkCost`; DASH-127 refines it) and **Edit checks** (the checks window); **On Complete / On Failure / On Result · <name>** — one box per event the bot publishes, listing the bots and widgets listening (`handsOnTargets`), each with ✕, and one "+ Add a bot or widget…" dropdown; **Tool events** collapsed (a box per tool event); **Helpers it uses**. Adding a bot saves a subscription on it (`onSaveTrigger`); adding a Bot results widget on complete shows the bot there; a widget with one listener connects straight away; any other widget opens the existing WidgetWirePopover (pick a listener, or ask the Dash team to change it). Removing goes through `onRemoveTrigger` / `onRemoveWidgetLine` / `onShowHere(null)`. Editing is off while the panel can't save (`canWire`).
- Lines are SVG paths measured from the rendered cards (`data-node`), with `elbowBetween` / `curveBetween` for the geometry; card positions are plain flex layout.
- `BotFlowSummary` is no longer used by the Bots view (the panel replaced it); it is kept for now.
- **What it can do** (DASH-126, 2026-11-27; `Bots/WhatItCanDo.js`, data from `canDoView` in `Bots/canDoView.js`, pure and tested): only what this bot's own setup says, each label above its value — **Files and shell** (None / Read only / All, then the folders it works in as chips, readably: `~` for the home folder, `<name>` for a team setting such as `{repo.key}`, "not limited to a folder" when it has none), **Asks you before** (its approval policy in plain words), **Commands** ("Runs" and "Never" chips from its allowed / blocked commands; "None" when its built-ins can't run commands; "No list" when nothing is allowed), **Providers** (each provider with its allowed tools as chips; no `toolSelections` entry → "every tool it offers"; an empty list → "no tools"), then the always-blocked list once (`ALWAYS_BLOCKED`, tested against `electron/checks/commandRules.js`). It mirrors what a run uses (BotRunner / strictMode): a lead has no built-in tools; a bot without `builtinTools` has all. Its **Edit** button shows when the panel passes `onEdit` (opens the bot's Settings).

---

### Nice-to-Have (P2)

**TEAM-009: Team updates**

> As a team owner,
> I want to update an installed team when its publisher ships a new version,
> so that I get improvements without reinstalling.

**Priority:** P2
**Status:** Backlog

**Acceptance Criteria:**

- [ ] AC1: An update shows a per-role diff: added or removed roles, instruction changes, new wiring, and newly requested tools.
- [ ] AC2: Newly requested tools need consent (bot-factory US-029 AC9); local edits are preserved or shown as conflicts.
- [ ] AC3: Member template versions are pinned by the manifest, so a member template's own update never changes the team silently.

---

**TEAM-015: The Bots dock — your bots as a contacts list**

**Status:** Implemented

> As someone with bots on several dashboards,
> I want to pick any bot from a list, like a chat app's contacts, and talk to it right there,
> so that I don't have to open a dashboard's Bots view to ask a bot something or see what it did.

**Priority:** P1 · **Status:** Implemented (slices 1–2, 2026-10-14)

- [x] AC1: **Contacts.** The right-hand dock's robot panel is called **Bots** and lists every bot you made (not the Dash team's): its avatar with a status dot, its name, a **Lead** tag, what it last did (or "Needs approval · tool", "Running now…", "Paused", "Failed · why", "Hasn't run yet") and how long ago.
- [x] AC2: **Grouped and sorted.** Grouped under each dashboard's name (bots on no dashboard last, under "No dashboard"), or one list with **By team** off. **Recent** (default) puts bots waiting on you first, then the newest activity; **A–Z** sorts teams and bots by name. Search by name. Sort and grouping are remembered.
- [x] AC3: **Chat from the list.** Picking a bot opens its conversation in the panel (BotChat): send a message (a lead is asked), see the reply stream in, approve or deny its tool requests in the thread. **Back** returns to the list. _(Superseded by app-navigation NAV-016 AC5: picking a bot opens its **bot page** in a large modal (`BotPageModal`, `dash:open-bot`), on the Conversation tab — the same BotChat, with its other tabs.)_
- [x] AC4: **Conversation / Activity.** A switch shows the bot's runs instead (BotRunHistory), with **Run now** and **Pause / Resume**. _(Superseded by the bot page's tabs, NAV-016.)_
- [x] AC5: **Open in Bots view.** An icon opens the bot in its dashboard's Bots view on the same tab (Open in Settings for a bot on no dashboard). **Stop** shows while it runs. _(Superseded by the bot page, NAV-016.)_
- [x] AC6: **Needs you.** Approvals waiting on you stay at the top of the list ("Inbox Sorter needs you · Wants to use gmail.send" › Review opens that bot's chat), each waiting bot's row says how many, and the rail button keeps its count — the approvals inbox (bot-factory US-014 AC3) lives on here.
- [x] AC7: **Nothing silently dropped.** A paused bot says so in its chat with **Resume**, and the message box waits. A message the runner skips (paused, busy with another run) goes back into the box with why. (Also in the Bots view's conversation.)
- [x] AC8 (slice 2): bot chats use the shared chat components (ChatMessage / ChatToolCall / ChatComposer), so they look like Create's: replies labelled with the bot and its model · tokens, run labels as centered dividers, and Stop in the box while the bot answers. Approval and error cards, Review draft (in the reply footer), the paused note and New conversation stay. _(Review draft went with the drafts in Phase 2c-2; a lead's reply now ends with **Plan this with the Dash team** when it hands something off — TEAM-005.)_

- [x] AC9 (consolidation Phase 4a, 2026-10-21): **Pinned.** Under Needs you, a **Pinned** section holds the open dashboard's lead ("This dashboard · what it last did"; the host's `WorkspaceContext` says which dashboard — none on a Manage page) and **Dash team** ("Ask about anything, or plan something new"), which opens the Dash team's page (app-navigation NAV-016 AC7, `dash:open-dash-team`). The pinned lead isn't repeated below; Pinned stays with By team off (the rest is then one list labelled "All bots"); search filters the pinned rows too. With no bots of your own: "Your bots show up here. Ask the Dash team to make one."

**Notes (slice 1):** dash-core `Bots/BotContacts.js` (panel), `useBotContacts.js` (useBotMonitor + latest runs + pause state), `contactsList.js` (pure: rows, groups, sort, search); `bots.lastRuns()` (`BOTS_LAST_RUNS`, `electron/bots/recentRuns.js` `lastRuns`) gives each user bot's latest run — `listRecentRuns` only covers the newest 50 across all bots, so quiet bots had no activity. `BotChat` gains `paused` / `onResume` and keeps a skipped message (`skipNotice`). Known gap: an over-budget bot that isn't a lead can't be told apart yet (its tools are refused during the run).

**TEAM-010: Lead coordination (exploratory)**

> As a team owner,
> I want the lead to hand work to the right member when I ask for something,
> so that I can treat the team as one assistant.

**Priority:** P2
**Status:** Backlog

**Acceptance Criteria:**

- [ ] AC1: With the user's opt-in per team, the lead may **ask a member to run** (`team_run_bot(role, prompt)`), which goes through the member's own grants, approvals, budget, and the chain/depth loop guard.
- [x] AC2: The lead can never change a member's settings or grants; it can only propose changes (TEAM-005). _(Built, 2026-10-14: a lead has only read-only team tools plus propose_bot. Since Phase 2c-2 (2026-10-20) it has only read-only team tools — `team_list_bots`, `team_get_bot`, `team_recent_runs`, `team_memory_read`, `team_providers`, `find_providers` — and hands changes to the Dash team.)_

---

## Feature Requirements

### Functional Requirements

**FR-T01: Team model**

- **Description:** A team is a dashboard's bots (`bot.workspaceId`) plus an optional team record for metadata: lead, roles, installed source, budget.
- **Priority:** P0
- **Validation:** Unit tests for membership, moving bots in and out, dashboard delete and duplicate handling.

**FR-T02: Team lead**

- **Description:** Auto-created, idle-by-default lead bot per dashboard with read-only in-process team tools; at most one per dashboard; can be turned off.
- **Priority:** P0
- **Validation:** Unit tests for creation rules and tool scoping; integration test proving a never-engaged lead makes zero model calls.

**FR-T03: Team tools**

- **Description:** `team_list_bots`, `team_get_bot`, `team_recent_runs`, `team_memory_read`, `team_providers`, `find_providers` served in-process to leads (`electron/bots/teamTools.js`), scoped to the lead's own dashboard; returned data fenced as untrusted. _(`propose_bot` was removed in consolidation Phase 2c-2; superseded by the lead's hand-off, TEAM-005.)_
- **Priority:** P0
- **Validation:** Unit tests for scoping (a lead can't read another team) and fencing.

**FR-T04: Assistant ↔ lead bridge** _(now: outside apps ↔ lead, through Dash's MCP server — the in-app Assistant was retired)_

- **Description:** Dash MCP tools `list_teams` and `ask_team_lead` (`electron/mcp/teamTools.js`); runs are recorded `via: "mcp"`.
- **Priority:** P0
- **Validation:** Tool handler tests; E2E: an MCP client answers a team question from a seeded run.

**FR-T05: Team manifest, export, and publish**

- **Description:** `.team.json` v1 schema and validation, Export team, registry `type: "bot-team"`.
- **Priority:** P1
- **Validation:** Schema tests; export round-trip (export → install → identical wiring by role).

**FR-T06: Team install**

- **Description:** Review screen, shared variables, grouped access review, role → bot resolution, wiring rewrite, setup state, checklist.
- **Priority:** P1
- **Validation:** Integration test installing a 3-role team end to end; wiring resolves to the new bots' event names.

**FR-T07: Team controls**

- **Description:** Team pause/resume, team budget, remove team, Activity grouping and chain view.
- **Priority:** P1
- **Validation:** Unit and integration tests mirroring bot-level pause and budget tests.

### Non-Functional Requirements

**NFR-T01: Consent**

- No lead, manifest, or install path writes grants the user didn't check. Remembered approvals ("Always allow") remain per bot.

**NFR-T02: Cost**

- Idle leads make zero model calls. `ask_team_lead` fan-out to leads is capped (5 per 2 minutes).

**NFR-T03: Untrusted data**

- Everything a lead reads from runs, memory, and events is fenced as untrusted data.

**NFR-T04: Portability**

- Team logic in dash-core does not import Electron (bot-factory NFR-006), so teams work in the future headless runner.

---

## User Workflows

### Workflow 1: Install a team and ask about it

**Trigger:** User finds "Project Management Team" in the registry

**Steps:**

1. User clicks Install and chooses "New dashboard".
2. Review screen shows the lead and the Planner, Tracker, and Reporter roles, the wiring, and the cost estimate.
3. User fills in the shared variables once and checks tools per bot in the access review.
4. The team installs in setup state; the user completes the checklist and activates all members.
5. Next morning, the user asks the PM lead "what did the team do?" — in the Bots panel (the lead is pinned while the dashboard is open) or the Bots view — and it answers from the team's runs. _(Was: asked the AI Assistant, which relayed the lead's answer; the Assistant panel was retired.)_

**Success State:** Team runs on schedule and wiring; the lead answers from real runs.

**Error Scenarios:**

- A member's provider isn't configured → that member stays in setup; the others activate.
- Reporter's Slack send is unchecked → Reporter is not runnable; the lead mentions it when asked.

### Workflow 2: Grow a team by asking

**Trigger:** User asks the Sales lead "add a bot that follows up on renewal emails"

**Steps:**

1. The lead checks the team's providers and answers that the Dash team will plan it, ending with a hand-off; the reply shows **Plan this with the Dash team**.
2. That opens Create › Bot with the request, Where = the Sales dashboard, and the lead's note and the team's bots passed to the Scout and the Planner.
3. The Dash team plans the bot (Gmail search + read, triggered by Inbox Watch); the user reviews and builds it, and the bot is saved through the same save check as every bot.

**Success State:** New member on the Sales team, wired to Inbox Watch, with only the tools the user approved.

_(Was, until Phase 2c-2: the lead drafted the bot with `propose_bot`, the bot form opened prefilled with pending suggestions, and the user accepted and saved — see Appendix: history.)_

---

## Design Considerations

### UI/UX Requirements

- **Dashboard Config › Bots** is the team's home: lead pinned first, then members, with **+ Add bot**, **Ask the lead**, **Export team**, **Pause team**. _(Now the Bots view is the team's home (TEAM-011); Dashboard Config › Bots is a read-only summary with Open in Bots view.)_
- **Bot Activity panel**: **+ New bot** for the current dashboard, team grouping and filter, **Ask the lead**. _(Now the Bots contacts panel, TEAM-015: grouped by team, the open dashboard's lead and the Dash team pinned; new bots start in Create.)_
- **Settings › Bots**: all bots grouped by team, plus Unassigned. _(Now the Bots page in the left nav.)_
- The lead's introduction is a dismissible card, never a modal. _(The card was removed with `TeamLeadSection`; see TEAM-002 AC3.)_
- Everything uses `@trops/dash-react` primitives and the current design.

### Architecture Requirements

**Team record (v1)** — stored with bots; one per dashboard that has a lead or an installed team.

```json
{
  "id": "team_01J...",
  "workspaceId": "1774291410862",
  "leadBotId": "bot_...",
  "leadEnabled": true,
  "roles": {
    "planner": "bot_...",
    "tracker": "bot_...",
    "reporter": "bot_..."
  },
  "source": {
    "teamRef": "@trops/pm-team/ProjectManagementTeam",
    "version": "1.0.0"
  },
  "budget": { "monthly": 25 }
}
```

**Team Manifest Schema (`.team.json`, v1)**

```json
{
  "schemaVersion": 1,
  "type": "bot-team",
  "name": "Project Management Team",
  "version": "1.0.0",
  "author": "trops",
  "description": "Plans the day, tracks Jira, and posts a standup draft.",
  "tags": ["project-management", "jira", "slack"],
  "shareable": true,
  "variables": [
    { "key": "jiraProject", "label": "Jira project key", "type": "string" },
    { "key": "slackChannel", "label": "Standup channel", "type": "string" }
  ],
  "lead": {
    "brief": "You lead a PM team for {jiraProject}. Members: Planner, Tracker, Reporter."
  },
  "members": [
    {
      "role": "planner",
      "template": { "ref": "@trops/pm-bots/Planner", "version": "^1.0.0" }
    },
    {
      "role": "tracker",
      "template": { "ref": "@trops/pm-bots/JiraTracker", "version": "^1.2.0" }
    },
    {
      "role": "reporter",
      "embedded": {
        "type": "bot",
        "name": "Standup Reporter",
        "...": "bot template (bot-factory)"
      }
    }
  ],
  "wiring": [
    {
      "role": "tracker",
      "on": { "role": "planner", "event": "completed" },
      "prompt": "Update tracking for today's plan."
    },
    {
      "role": "reporter",
      "on": { "role": "tracker", "event": "completed" },
      "prompt": "Draft the standup for {slackChannel}."
    }
  ],
  "memory": { "keys": ["pm/*"] },
  "budget": { "suggestedMonthly": 20 }
}
```

- **Role resolution at install:** each role becomes a new bot. `on.role` + `on.event` becomes the subscription `{ eventType: "bot:<memberRef>[<newBotId>].<event>", source: { kind: "bot", ref, instanceId, event } }`, which is exactly the shape the event picker saves today.
- **Leads** are bots with `role: "lead"`; team tools are served in-process like `memory_*`, so they work on every engine.
- **Assistant bridge**: `electron/mcp/teamTools.js` alongside `dashboardTools.js`, `widgetTools.js`, etc.

### Dependencies

- bot-factory **US-012** (workspace memory), **US-014** (Activity Manager), ~~**US-017** (Bot Builder chat, for TEAM-005's best experience)~~ _(superseded 2026-10-22: the Bot Builder chat and TEAM-005's drafts are both gone)_, **US-026** (bot templates), **US-027** (setup checklist), **US-029** (access review)
- Shipped: event picker and bot events (`bot:<ref>[<botId>].<event>`, chain guard, dashboard scoping)

---

## Open Questions & Decisions

### Open Questions

None open. TEAM-013's three questions were resolved on 2026-10-06 (see the last three rows of Decisions Made): the Assistant sees direct lead exchanges as labelled context; the picker lists leads only; "All team leads" is deferred.

The six questions raised in the first draft were resolved on 2026-10-01 (see the 2026-10-01 rows of Decisions Made):

1. One team per dashboard, or several? → **One team per dashboard** (v1).
2. Create leads automatically? → **Yes, for every dashboard, idle until engaged.**
3. Can a lead direct members? → **No, answer and propose only** for v1; TEAM-010 stays exploratory.
4. Lead's default model? → **The user's default model source, fast tier.**
5. Assistant reach? → **All teams, with a capped fan-out per question.**
6. Unassigned (global) bots? → **Stay global** and keep working; they can be moved into a team.

### Decisions Made

| Date       | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Rationale                                                                 | Owner |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----- |
| 2026-10-01 | A team is a dashboard's bots; the dashboard is the team boundary                                                                                                                                                                                                                                                                                                                                                                                                | Matches bot-factory's workspace-as-team decision and event scoping        | John  |
| 2026-10-01 | Every dashboard gets a team lead (liaison), idle until engaged                                                                                                                                                                                                                                                                                                                                                                                                  | One place to ask; zero cost until used                                    | John  |
| 2026-10-01 | The AI Assistant talks to team leads _(superseded 2026-10-22: Create and the Dash team are the front door; leads stay reachable through Dash's MCP)_                                                                                                                                                                                                                                                                                                            | The Assistant stays the front door; leads hold team context               | John  |
| 2026-10-01 | Leads propose, users approve; leads never grant, install, or save bots                                                                                                                                                                                                                                                                                                                                                                                          | Same declared-vs-granted model as templates and access review             | John  |
| 2026-10-01 | Teams are a registry asset (`.team.json`, `type: "bot-team"`)                                                                                                                                                                                                                                                                                                                                                                                                   | Installing a whole team is far easier than assembling bots one by one     | John  |
| 2026-10-01 | Manifests refer to members by role; events by `ref` + portable event name                                                                                                                                                                                                                                                                                                                                                                                       | Survives install (new bot ids) and works across users' providers          | John  |
| 2026-10-01 | Members stay unique bots with their own grants, approvals, and budgets                                                                                                                                                                                                                                                                                                                                                                                          | Revoking one bot never affects its teammates                              | John  |
| 2026-10-01 | Bots can be created from the dashboard (Bots tab, Activity panel) _(now: Create › Bot, Where = a dashboard; the Bots page is the all-bots view)_                                                                                                                                                                                                                                                                                                                | Bots belong to the dashboard they serve; Settings stays the all-bots view | John  |
| 2026-10-01 | One team per dashboard in v1                                                                                                                                                                                                                                                                                                                                                                                                                                    | Simple; matches the dashboard boundary bots and events already use        | John  |
| 2026-10-01 | Leads are created automatically for every dashboard, idle until engaged                                                                                                                                                                                                                                                                                                                                                                                         | Discoverable without setup; idle leads cost nothing                       | John  |
| 2026-10-01 | Leads answer and propose only in v1; directing members (TEAM-010) stays exploratory                                                                                                                                                                                                                                                                                                                                                                             | Keeps choreography (events + memory) as the coordination model            | John  |
| 2026-10-01 | A lead defaults to the user's default model source, fast tier                                                                                                                                                                                                                                                                                                                                                                                                   | Answering from team data is light work; no extra setup                    | John  |
| 2026-10-01 | The Assistant can reach every team, with a capped fan-out per question                                                                                                                                                                                                                                                                                                                                                                                          | Cross-team answers are useful; the cap bounds cost and reach              | John  |
| 2026-10-01 | Unassigned (global) bots stay global and can be moved into a team                                                                                                                                                                                                                                                                                                                                                                                               | No forced migration; existing bots keep working                           | John  |
| 2026-10-06 | TEAM-013: a lead picked in the Assistant gets the message directly (not via model)                                                                                                                                                                                                                                                                                                                                                                              | User's exact words, one run instead of two, no rewording of the answer    | John  |
| 2026-10-06 | TEAM-013: the Assistant sees direct lead exchanges as labelled context                                                                                                                                                                                                                                                                                                                                                                                          | "Summarise what the lead said" works; one thread                          | John  |
| 2026-10-06 | TEAM-013: the picker lists team leads only                                                                                                                                                                                                                                                                                                                                                                                                                      | Leads are the team front door; other bots later if wanted                 | John  |
| 2026-10-06 | TEAM-013: "All team leads" option deferred (P2)                                                                                                                                                                                                                                                                                                                                                                                                                 | ask_team_lead via the Assistant already fans out                          | John  |
| 2026-10-08 | TEAM-014: the team diagram shows bots only; widgets as event sources come later                                                                                                                                                                                                                                                                                                                                                                                 | Keeps the first version readable; bot→bot links are the hidden ones       | John  |
| 2026-11-10 | TEAM-014: the diagram shows the dashboard's widgets too, with lines from a bot to a widget only (team-dashboards TD-009); widgets starting bots stay on the bot's Run on events                                                                                                                                                                                                                                                                                 | Shows what each widget shows; one direction keeps the diagram readable    | John  |
| 2026-10-08 | TEAM-014: the lead sits on top without event lines                                                                                                                                                                                                                                                                                                                                                                                                              | The lead coordinates and answers; it isn't triggered by events            | John  |
| 2026-10-08 | TEAM-014: hand-built SVG, no diagram library                                                                                                                                                                                                                                                                                                                                                                                                                    | Team-sized charts; no new dependency                                      | John  |
| 2026-10-08 | TEAM-014: bot detail opens beside the diagram, not over it                                                                                                                                                                                                                                                                                                                                                                                                      | Seeing the flow while working on a bot is the point                       | John  |
| 2026-10-20 | A lead hands requests to make things to the Dash team instead of drafting bots                                                                                                                                                                                                                                                                                                                                                                                  | One door for making things (consolidation Phase 2c-2)                     | John  |
| 2026-10-21 | The Bots panel pins the open dashboard's lead and the Dash team                                                                                                                                                                                                                                                                                                                                                                                                 | The two you most likely want are always one click away (Phase 4a)         | John  |
| 2026-12-11 | A bot on a team is a member, not a copy. The bot's SOUL.md, skills, tools and permissions, commands, model and spending cap are the same on every team, and only its own window edits them. A team adds context (brief, shared values, connections, permissions that only narrow) and placement (its step, when it runs, where results go). A bot with different skills is a new bot. Leads are one per team. Anything a bot keeps between jobs stays per team. | One bot, one setup to fix; teams differ only in what they give it         | John  |

---

## Accepting a lead's draft (consolidation Phase 1d, 2026-10-16)

_(Superseded by the lead's hand-off (2026-10-20): there are no lead drafts now. The save check below still applies to every bot, including bots a plan builds.)_

A draft (TEAM-005) is checked when it's drafted and checked again when it's accepted — accepting goes through the same save check as every bot (bot-factory: "Saving and turning on a bot"), so an edit made after drafting can't skip it. The accepted bot starts paused until the user turns it on.

## TEAM-016: Tasks via MCP, confirmed with a passphrase (2026-11-01)

**Status:** In Progress — PR 1 (tasks, passphrase, MCP tools; core 0.1.891), PR 2 (routing by the Dash Lead; core 0.1.892) and PR 3 (the screens, to the approved mockups) built; the dash-electron release to come.

**Why:** the user speaks to Home Assistant, their own bridge (on the same Mac) passes the idea to Dash via MCP, and a team does it — e.g. "Room Design: design the guest bedroom, boho" ends as a new room on that dashboard. Until now an agent outside Dash could only _ask_ a lead (`ask_team_lead`), and a lead asked that way can't run its bots.

**As a user**, I want to give one of my teams a task through an agent connected to Dash's MCP server, so that things get done without opening Dash — and only when I've confirmed it.

Acceptance criteria:

- [x] `give_task(task, team?, passphrase?, from?)`, `confirm_task(taskId, passphrase)`, `get_task_status(taskId)`, `list_tasks` on the Dash MCP server; `list_teams` says which teams take tasks.
- [x] A team takes tasks only when the user turned on "Takes tasks via MCP" for it (team setting `takesMcpTasks`, off by default). Other teams are invisible to `give_task`.
- [x] A task starts only after the user's **task passphrase** checks out: any word or phrase, set in Settings › MCP Server. It's compared loosely (case, punctuation and spaces don't count — it's usually spoken). No passphrase set → no tasks, with where to set it.
- [x] 5 wrong passphrases lock tasks for 15 minutes (the user can unlock early). A task with no passphrase expires after 10 minutes.
- [x] The passphrase is sealed at rest like provider keys (so Settings can Show it), and never appears in a reply, a task, the lead's prompt or a log. Tasks are sealed at rest too.
- [x] A confirmed task runs the team's lead with `via: "mcp-task[:<from>]"`, and that lead **may run its bots** (an ask via `"mcp"` still can't). The bots still ask in Dash before anything that changes things (`approvalPolicy: "ask"`), and pause and budgets apply.
- [x] `confirm_task` waits about 45 seconds for the answer; a longer task keeps going and `get_task_status` follows it. A busy lead or a failed run fails the task with why. A task running when Dash closed is marked as not finished.
- [x] No team named → the Dash Lead picks the team that fits, asks back when more than one fits, and never makes a team on its own (PR 2: an answer-only run of the Dash Lead, via "mcp-route" — its activity is the routing log).
- [x] Settings › MCP Server: set / Show / Change / Remove the passphrase, "Short and easy to guess" under 8 letters, the lock with Unlock now; a team's Bots view: the "Takes tasks via MCP" switch and its tasks, each "via MCP · <from>" (PR 3, to the approved mockups).
- [x] A team lead's Activity: the switch and its tasks, newest first. A task opens in place with its times, the task and the team's whole answer (the lead's chat conversations don't hold task runs). A task whose bot waits on an approval says "Waiting for your approval" with Allow / Deny; one whose bot didn't run (paused, over budget) is "Needs you", not Done, and the agent is told so too.
- [x] The Dash Lead's Activity: "Routed via MCP" — each pick (sent, asked back, no team, couldn't), sealed at rest, last 50. Its routing runs read "Picking a team for a task via MCP" with the task alone, never the <route> block.
- [x] Settings › MCP Server lists the teams that take tasks, one per line. Every task, lock, switch or passphrase change refreshes open windows (bot-mcp-tasks-changed).
- [x] A task whose text says the passphrase is refused (status `invalid`) before anything is kept or routed — the phrase goes only in `passphrase`.
- [x] A bot that didn't run during a task gets its own next step (paused → turn it on; all paused → resume; over budget → raise it; another profile → switch). A bot busy with another run isn't the user's to fix and isn't counted. A team bot's approval shows on a finished task only if it was asked while the task ran (plus 2 minutes).
- **Known risk (accepted 2026-11-01):** Show reads the passphrase back through `window.mainApi.bots`, which any code in the main window can call — including an installed widget's bundle — the same as the app's other secrets today. A future hardening could put Show behind the OS's own check (Touch ID / password).
- [x] **Round 2 (2026-11-02, from the user's review):** the passphrase is the team's choice — `asksTaskPassphrase` per team, off by default, so a team that takes tasks starts them as soon as an app gives them. The user's reason: agents are meant to run on their own, and a spoken phrase isn't secret from the app anyway (it's in its chat history) — it only shows a person asked. The lockout applies only to teams that ask. Settings › MCP Server says this plainly and lists the teams that ask and those that don't.
- [x] Both switches live on the team lead's **Settings** tab (they apply right away, apart from the bot form's Save). The lead's **Activity** is one list, newest first, of every run and every task via MCP — MCP ones tagged "via MCP · <from>", tasks that never ran in their place — with All / via MCP / Asked / Scheduled, so tasks can't push the rest out of view. No user's own setup in the wording ("apps and agents connected to Dash's MCP server", example name "voice-assistant").

Decisions: a passphrase instead of a PIN (harder to guess, easier to say); stored encrypted, not hashed, so the user can see it again — the lockout is what protects a short one; the agent names itself with `from` (the MCP server is stateless per request, so the client's own name isn't available on a tool call).

## TEAM-017: Built-in instructions + the user's own (2026-11-09)

**Status:** Implemented (to the approved mockup, canvas page "Bot instructions: built-in + yours").

**Why:** a lead's and a Dash team bot's generated prompt used to be copied into `bot.instructions`, the field the user edits. Replacing it with their own text took away what Dash needs — a lead stopped bringing in the Dash team to make a widget — and the exact-match upgrade then skipped that bot for good.

**As a user**, I want to add my own instructions to a lead or a Dash team bot without breaking what it does in Dash.

Acceptance criteria:

- [x] Every bot's system prompt is Dash's **built-in instructions**, then — when there are any — a line on who wins on what, then the user's own in `<user_instructions>…</user_instructions>`, then the style line and the date (`electron/bots/builtinInstructions.js`, `_resolveRunProfile` → `profile.instructions`, `BotRunner`). The built-in part is built at run time, so it's always the current one.
- [x] The user wins on style and format (Markdown included); the built-in part wins on what the bot can do and the rules about data and approvals. A lead asked for something its tools can't do still brings in the Dash team. Dash team roles are the exception on format: Dash reads their answers (a plan, matches, a verdict), so their formats stay fixed.
- [x] Every save of a lead or Dash team bot (`botController.save`) takes a copy of its built-in text out, so a profile an older Dash saved can't put one back. A profile carries a lead with no instructions of its own as its built-in text, so an older Dash still loads it; `promptLayers` / `layersNotice` belong to each computer and don't make two copies differ.
- [x] Built-in parts: a lead's is its lead text for its dashboard's current name; a Dash team bot's is its role's text; every other bot gets three short rules (tool data is information, a refused approval means stop, end with a short answer).
- [x] New leads and Dash team bots save `instructions: ""` and `promptLayers: 1`; their own instructions may be empty (`botSchema`). Other bots still need instructions.
- [x] Once per bot, at startup and when a dashboard's lead is ensured (`layerInstructionsOnce`): a lead or Dash team bot still holding a copy of its generated text — current or any earlier version (`previousLeadInstructions`, role `history`) — has every paragraph of it taken out; what's left is kept as the user's own. Kept text gets a one-time note in its settings (`layersNotice`, dismissed with `dismissLayersNotice`). Runs take the copy out too until the move is saved.
- [x] Bot settings: a lead or Dash team bot shows **Built-in instructions** (closed, read-only, "Always on") then **Your instructions**; any other bot shows its instructions then **Built-in rules every bot follows** (`BuiltinInstructions.js`, IPC `bots-builtin-instructions`). It reads the text again each time it's opened.
- [x] (2026-11-09) A renamed dashboard's lead follows it: once the new name is saved, a lead that still has the name Dash gave it becomes "<new name> Lead". A new lead records the dashboard name its name came from (`namedFor`) and renames only while its name is still "<namedFor> Lead"; an older lead (no `namedFor`) renames only from Dash's default "Untitled dashboard … Lead". The new name is read from the saved dashboard (`_dashboardName`), so a rename being typed or discarded changes nothing (`leadRename` in `planEnsureLead`, applied in `ensureLead`; the dashboard checks its lead again when its saved name changes). A name the user gave the lead stays.

Decisions: the user's part goes after the built-in part so the prompt prefix stays the same from run to run (prompt caching); the built-in text can't be turned off by text — capability switches would come later if wanted.

## Bot tools over MCP (DASH-37, 2026-11-21)

**Status:** Implemented in dash-core (dash-electron still wires the IPC handlers and the after-save hook).

**Why:** the point of MCP is acting from outside Dash. An app connected to Dash's MCP server (a voice assistant, Claude Code) should be able to see the user's bots and make or change one, approved outside Dash too.

**As a user**, I want an app I connected to Dash to list, create and change my bots, only on the teams I choose, and only after I've seen what it will do and given my task passphrase.

Acceptance criteria:

- [x] **Settings › MCP Server › Tools** lists every tool the server offers, in groups (Bots; Teams and tasks; Dashboards; Widgets and layout; Providers; Themes and guides; anything else in Other), each with its own switch, "N of M on" per group and in the header. Bots come first with a "New · off by default" badge; the other groups open with **Choose** (`McpToolsSection.js`).
- [x] A tool that's off isn't offered to clients (it isn't registered on the request's McpServer), and its handler refuses if called anyway: "<tool> is turned off in Dash (Settings › MCP Server › Tools)." Existing tools default on; `list_bots`, `create_bot`, `update_bot` default off. `confirm_bot` has no switch: it's on while `create_bot` or `update_bot` is (`electron/mcp/toolSwitches.js`; saved as `mcpDashServer.tools: { [name]: boolean }`, read on every request).
- [x] Bots group settings: **Ask for the task passphrase to create or change a bot** (on by default; the same passphrase, lock and tries as `give_task`) and **Which teams** (per dashboard, `takesMcpBots` in the team settings). Only chosen teams' bots are listed, made or changed. Dash team bots never are.
- [ ] (2026-12-24, John) **All teams, including new ones**, a switch in **Which teams**, off by default so teams are picked by hand. On: every team counts as chosen, a team added later too, with no trip back to Settings; the team boxes show ticked and can't be changed, and each team's own choice comes back when it's off. A team's own **MCP clients can manage this team's bots** switch then shows on, locked, and says where to change it. Saved as `mcpBotsAllTeams` (`setTakesMcpBots("*", on)`). It covers **tasks** too: every team takes tasks via MCP, and a team's own **Takes tasks via MCP** switch shows on, locked, with where to change it. **Ask for a passphrase first** stays each team's own.
- [ ] (2027-01-01, John, DASH-373; replaces the layout in the three lines above) **Tools is one list, and a team's choices are in its own settings.** "So many options on this settings page I dont know where to begin."
  - **Tools** is a grid of checkboxes like a connection's: every group open, three columns in the Settings window, each tool with an ⓘ saying what it does (and why, for a risky one). Only a tool that's on is marked Be careful or Risky (see Risk levels). **Safe only** and **Select all** set them all. They wait for the page's Save. No "New · off by default", no Choose / Done.
  - **Bots and teams**, a section above Tools, has what holds for every team: **All teams, including new ones** and **Ask me before an app creates or changes a bot**.
  - **Which teams** and the team names under Task passphrase are gone from MCP Server.
  - **A team's settings are about that team only.** Dashboard settings › Team › Team tasks has **Takes tasks via MCP** and **MCP clients can manage this team's bots** (Settings › Bots & teams keeps the second too). They're never locked. With All teams on, a team starts on and can be turned off there; it stays off until it's turned on there, also when All teams is turned off and on again. A team never turned off by hand is covered by All teams. Saved as `mcpTasksOff` / `mcpBotsOff` in the team's settings (`electron/bots/mcpTeamChoice.js`, checked in the main process). Nothing saved before changes.
- [ ] (2026-12-24, John) **Risk levels**: each tool, and each setting that decides what an app, widget or bot may do, shows **Safe**, **Be careful** or **Risky** beside its name; a risky one says in one line what could go wrong. Safe only reads, changes how Dash looks, or keeps you in charge; Be careful changes things or starts work; Risky can't be undone, runs new code, or acts without asking. A setting whose risk depends on its choice (asking before a bot changes, a bot's approvals and computer access, widget permissions) shows the choice's level. Tools' levels are in `electron/mcp/toolSwitches.js` (`riskOf`; one not named is Be careful), the badge in `src/Components/Settings/risk.js`. Showing a level changes no default.
  - (2027-01-01, John, DASH-373) **The label follows the choice.** It shows only while the setting, as it is now, is the one to think about: a tool's label shows while its box is ticked, **Takes tasks via MCP** shows Be careful while on, **Ask for a passphrase first** shows it while off. A safe choice shows no label. The ⓘ still says why a tool is risky while it's off. The same everywhere a level shows: MCP Server, a team's settings, widget permissions, a bot's Tools & access.
- [ ] (2026-12-24, John) **Connect an app** (was Connect Claude): the address, token and certificate any MCP app on this computer needs, each with Copy; the `mcpServers` settings most apps take; and Claude Code's command. The token is masked in the first list.
  - (2027-01-01, John) The certificate's row says what it is: Dash made it, the setups below already include it, and only an app set up by hand needs the file. **Show in Finder** opens its folder with the file selected.
  - (2027-01-01, John) Every **Copy** button, here and elsewhere, says **Copied** for 2 seconds once the text is on the clipboard, or **Couldn't copy** when it isn't.
- [x] `list_bots` returns, per bot: id, name, team, role, paused, model and provider, built-in tools, approvals, providers (tools — null for all — which tools run without asking — `runWithoutAsking` — and in which folders), commands, run limits, folders it works in, schedules, triggers, while paused, results and instructions.
- [x] `create_bot` / `update_bot` map their fields to a bot definition the way the bot form's `formDefinition()` does, then run the same check as a save (`botController.checkSave`, a dry run of `save()`): a bot that wouldn't save returns every reason and nothing waits. Leads and Dash team bots can't be created; a lead can be changed but never its role, team or built-in tools. Update changes only the fields given and only what differs.
- [x] Passphrase on: the request waits 10 minutes (in memory) with a plain summary — team, model, built-in tools and approvals in words, each provider's exact tools (naming those that delete or send), folders, commands with the always-blocked note, run limits, how it starts, on or paused; for a change, only what changes, old → new, and "This gives it more access (…)" when it widens. `confirm_bot(requestId, passphrase)` verifies through `mcpTasks.verify`. No passphrase set or tasks locked: it says so and nothing waits. Passphrase off: it saves at once.
- [x] Saving: `botController.save`, then what runs without asking: only the tools a provider names in `runWithoutAsking` (each one of its tools; `"*"` refused), with its `readFolders` / `writeFolders` as the folders those tools may touch (rememberGrant's shape). Folders alone save nothing, empty folder lists are ignored, `runWithoutAsking: []` or taking the provider off the bot removes its entry. The summary says per provider "runs without asking: <tools> — in folders … (and any call that names no file)" and flags more access. Then a new bot is turned on unless `startPaused`. Audit: `bot-created` / `bot-changed` with `via: "mcp"`, `from`, and the changed fields ("Changed Writer over MCP (by voice): builtinTools"). A notification "<Bot> was created by <from>" / "was changed by <from>". `botController.afterSave()` runs the host's hook (`setAfterSave`).

Implementation notes:

- `electron/mcp/botTools.js` follows `teamTools.js`: `BOT_TOOLS`, `makeBotToolHandlers({ getWorkspaces, bots, isOn, now })` testable without Electron, `registerBotTools()` in `electron/index.js` next to `registerTeamTools()`.
- Triggers are only `{ bot, event: "completed" | "failed" }` (another non-lead bot on its own team, as a lead's draft makes one) or `{ widget, event }` (a widget on its own team's dashboard, by id or unique title, as the trigger picker makes one). Raw `eventType`s are refused, and the label is always Dash's. A widget's event name can't be checked against what it sends in the main process (as for plan builds). `list_bots` shows each trigger's shorthand as `as`.
- Summaries list every field that's saved (instructions in full, schedule prompts uncut, while paused, results, commands — noting they only apply with built-in tools "all"). `publishes` keep only name, label and description. At most 50 requests wait at once; expired ones are dropped whenever the list is looked at.
- New bots over MCP use `builtinTools: "none"` and `approvalPolicy: "ask"` unless given (the form's default is "all"). Run limits merge on update; 0 removes one.
- `providers` replaces the whole list.
- Folders over MCP must be full, plain paths (`~/` is the home folder): ".", relative paths, ".." segments, a trailing "/" and "/" itself are refused — the gate would read them as anywhere. The summary says folders are checked on a call's path/file argument and a call that names no file runs anywhere.
- A tool whose input schema names files in an argument the gate doesn't hold to folders (anything like path/file/dir/source/destination/uri that isn't one of `PATH_ARG_KEYS`, e.g. read_multiple_files' `paths`, move_file's `source`) can't run without asking.
- A tool whose inputs Dash can't see (provider not connected, a Claude connector, a provider Dash can't list) can't run without asking either — it fails closed.
- A folder that's a link is refused (give the real folder), and so is the home folder or the disk itself.
- A bot that other bots start on can't be moved to another team until those triggers are removed (the reason names them).
- Moving a bot to another team drops its triggers that aren't on the new team (the summary lists them); new `subscriptions` in the same call are resolved on the new team.
- Summaries keep each one-line value on one line; instructions and schedule prompts are set in under a bar (" | …"), so given text can't pass for Dash's own lines. A lead's "allow" reads "runs every tool without asking".
- IPC: `mcp-dash-server:list-tools`, `mcp-dash-server:set-tool-on`, `bots-mcp-bot-settings`, `bots-set-asks-bot-passphrase`, `bots-set-takes-mcp-bots` (handlers in dash-electron).

Decisions (the user's): bot tools are approved outside Dash; new bot tools off by default; existing tools unchanged until turned off; the task passphrase is the same as for tasks; only chosen teams; Dash team bots never; new bots start on so they can take MCP tasks.

## DASH-32: approvals over MCP (2026-11-21)

**Status:** Implemented in dash-core (dash-electron still wires the two IPC handlers).

**Why:** a task given over MCP (a voice assistant, a chat listener) used to stall silently when a bot in its job hit a tool approval: the person who gave the task wasn't in Dash to see the Needs you card. Dash stays channel-agnostic — it names no chat app — but the app that gave the task can now see the approval and relay an answer.

**As a user**, I want an app I connected to Dash to tell me when a bot in my task waits on an approval, and to pass on my Allow once or Deny — only with my task passphrase, only for a provider's tools, and only for tasks given over MCP.

Acceptance criteria:

- [x] `get_task_status`: while any step of the task's job waits on the user, the reported status is `needs` (the task's stored status stays `running`) with `approvals: [{ approvalId, bot, botId, provider, tool, toolTitle, what, askedAt, remote }]` and a line per entry ("Designer is waiting for approval to use Undo on Sawhorse."). A paused bot a hand-on waits on (`needs-you`, `waiting: "paused"`) also makes it `needs`, with `{ kind: "paused-bot", bot, botId, remote: false }`. `list_tasks` shows `needs` the same way.
- [x] `what` is one plain line: the tool title plus a target, clipped to 80 characters. get*task_status needs no passphrase, so the target is only ever: a path argument's basename (path, file, filepath, file_path, filename, directory) unless it looks like a token; a URL argument's host only (uri, url — never user:password, path, query or fragment; a `file:` URL is a path); a name, title or id only when it reads as ordinary words (has a space or is at most 40 characters) and doesn't look like a secret (a run of 20+ letters/digits, a 12+ character piece mixing letters and digits, 16+ hex, or a prefix like sk-, pk*, xox, ghp*, gho*, glpat-, AKIA, eyJ, Bearer). When in doubt, just the tool title. Never file contents or the whole input; multi-line or very long values are skipped.
- [x] `answer_approval({ approvalId, decision: "allow_once" | "deny", passphrase, answeredBy })` does exactly what Allow once / Deny on the Needs you card does (`botController.approve`), never Always allow. It always needs the task passphrase (the same verify, 5 tries and 15-minute lock as `give_task`), even for teams whose tasks don't ask. Errors are JSON `{ error, message }` with `isError`: `unknown_approval`, `already_answered` (who and how: `answeredVia` dash / mcp / timeout / stopped, `answeredBy`, `answeredAt`), `not_remote`, `bad_passphrase` (with `triesLeft`), `locked`, `passphrase_not_set`, `bad_decision`, `turned_off`. Whichever answer comes first wins.
- [x] Remote only when all of: the tool is a provider's (`request.serverName`, and never a built-in tool such as Bash, Read, Write, Edit, Glob, Grep, WebFetch, WebSearch, NotebookEdit, TodoWrite); the job it belongs to is a task given over MCP (`job.startedBy.kind` `task`, from give_task); Allow once / Deny only. Approvals in conversations started in Dash, and in questions asked with ask_team_lead (kind `mcp`, never listed by get_task_status), stay in Dash. With `answer_approval` turned off, get_task_status reports every approval as `remote: false` and doesn't mention the tool.
- [x] `answer_approval` is registered with `defaultOff: true` in the Teams and tasks group of Settings › MCP Server › Tools — that switch is the "Approvals over MCP, off by default" setting.
- [x] Time limit: approvals in tasks given over MCP time out after the team's **Wait for approvals up to** (1 · 4 · 12 · 24 h, 4 h by default; `approvalWaitHours` in the team settings), shown on the team lead's Settings under Tasks via MCP while the team takes tasks. When it runs out the bot's run is stopped as failed with "Approval for <Tool title> on <Provider> wasn't answered within <N> h", so the step, the job and the task end failed with that text. Approvals in Dash's own conversations and in ask_team_lead questions keep the 24 h auto-deny.
- [x] Audit: `approval-allowed` / `approval-denied` carry `via: "mcp"` and `answeredBy` when answered over MCP, `via: "dash"` when answered in Dash ("Allowed Designer to use undo on Sawhorse over MCP (by chat-listener)"). The run stopped by the time limit logs `run-stopped` with that reason.

Implementation notes:

- `electron/bots/remoteApprovals.js` (pure): tool titles ("search_emails" → "Search emails"), the safe `what`, `isRemoteApproval`, the job an approval belongs to (`jobForBot`: the open job with a running step for the approval's `request.botId`), entries, the timeout message, and the recent-answers log (last 200).
- `botController`: approvals are made in `_createApproval` (was inline in the constructor) — it picks the timeout from the bot's job (`_jobOfBot`, through `_runVia`), logs the answer with `via` / `answeredBy`, records how it was settled, and on a timeout in an MCP job calls `_failRun` (`stopBotRun` with reason `"fail"` → `BotRunner.abort(botId, "fail", message)`, which ends the run `failed` with that error and an `APPROVAL_TIMEOUT` error event). New: `jobApprovals(jobId)`, `checkRemoteApproval(id)`, `answerApproval(id, { allow, answeredBy })`, `approvalWaitHours(ws)`, `setApprovalWaitHours(ws, hours)`. `approve()` (Dash's IPC) always answers `via: "dash"` — it drops any `via` / `answeredBy` the renderer sends; only `answerApproval` answers `via: "mcp"`, straight on the registry, and never saves a grant. `ApprovalRegistry.deny(id, reason, extra)` passes who answered.
- The passphrase is checked after the approval is found and remote, so a mistyped id or a built-in tool doesn't use up a try.
- `answeredBy` is opaque (clipped to 100 characters) and only shown in the log and in `already_answered`.
- IPC: `bots-get-approval-wait-hours` `{ workspaceId }` → `approvalWaitHours(workspaceId)`, `bots-set-approval-wait-hours` `{ workspaceId, hours }` → `setApprovalWaitHours(workspaceId, hours)` (handlers in dash-electron); `botApi.getApprovalWaitHours` / `setApprovalWaitHours`.
- Tests: `electron/mcp/answerApproval.test.js`, `electron/bots/BotRunner.test.js` (a run stopped as failed), `src/Components/Bots/McpTasksPanel.test.js` (the row), `src/Components/Bots/auditText.test.js`.

Decisions (the user's): channel-agnostic (no channel names); Allow once / Deny only, never Always allow; always the task passphrase; provider tools only, in tasks given over MCP only (not ask_team_lead questions); the tool switch (off by default) is the setting; tasks given over MCP time out after the team's setting (default 4 h) and fail, saying why. Out of scope: a per-provider "Can be approved remotely" switch.

## DASH-371: Other computers, ask a team from another computer (2026-12-31)

**Status:** In Progress (requirements and mockup approved by John, 2026-12-31; dash-core first, then dash-electron).

**Why:** Dash's MCP server only answers apps on the same computer. A voice assistant or chat app usually runs on another one (Home Assistant and Open WebUI each run on their own server), so it can't ask a team lead anything. A trial on 2026-12-31 showed it's worth having: a question asked out loud reached a lead through Home Assistant and the answer was spoken back. The trial needs an SSH tunnel and a script kept open on the Mac.

**As a user**, I want to let computers I choose on my own network ask my teams questions, so that I can use my voice assistant with Dash without opening the rest of Dash to the network.

### Acceptance criteria

**The setting**

- [ ] AC1: Settings › MCP Server has a section **Other computers** with a switch, **off by default**, marked **Be careful**. Off, Dash listens on this computer only, exactly as today.
- [ ] AC2: On, the section shows the address to give the other computer (Copy) and the list of allowed computers. With an empty list nothing is opened, and the section says to add a computer.
- [ ] AC3: **+ Add a computer** takes a name and an IP address. Only a private IPv4 address is accepted (10.x, 172.16–31.x, 192.168.x), one address per computer, no ranges, and never one already in the list. Anything else says why.
- [ ] AC4: Each computer gets **its own key**, made by Dash. Its row has **Copy key**, **New key** (the old one stops working at once) and **Remove** (access ends at once), and says when it was last used.
- [ ] AC5: "Its server is only open to this computer" under Connect an app stays true while the switch is off, and changes to match when it's on.

**Who gets in**

- [ ] AC6: A connection from an address that isn't in the list is closed before anything is exchanged.
- [ ] AC7: A key works only from its own computer's address. The main token doesn't work here, and a computer's key doesn't work on the main address.
- [ ] AC8: Requests are limited per computer (60 a minute, as today). Wrong keys count.
- [ ] AC9: The connection is always encrypted (HTTPS), with a certificate separate from the main one. The main certificate and address don't change, so apps already connected keep working. A **Certificate** row under the address has Copy, for apps that can check it.

**What they can do**

- [ ] AC10: Exactly four tools are offered: `list_teams`, `ask_team_lead`, `list_tasks`, `get_task_status`. The list is fixed in code. No other tool, resource or prompt is offered or can be called, whatever is on under Tools.
- [ ] AC11: A tool the user turned off under Tools is off here too.
- [ ] AC12: A lead asked this way follows today's rules for a question over MCP: it can't run its bots, pause and budget apply, and at most 5 leads are asked in 2 minutes, counted together with every other app.
- [ ] AC13: Answers come as plain JSON, so a simple web request can read them (Home Assistant's `rest_command`, for one).

**Running**

- [ ] AC14: It starts and stops with the MCP server, and comes back after Dash restarts and when Dash's window is opened again. _(Closing the last window on a Mac stops the MCP server; opening it again starts it if it was on. In dash-electron.)_
- [ ] AC15: If its port (3143) is taken, the section says so and the main server keeps working.
- [ ] AC16: The switch, list and keys belong to this computer: they never travel with a profile, a backup shared between computers or a published team. Keys are sealed at rest like the task passphrase and never appear in a log.
- [ ] AC17: If this computer's address changes, the section shows the new one and says the other computers need it and the new certificate.

### Out of scope

- Reaching Dash from the internet.
- Giving tasks, answering approvals, or changing anything in Dash from another computer. Tasks come next, as their own change.
- Choosing tools per computer.
- Finding computers automatically, IPv6, and host names instead of IP addresses.

### Known limits

- Dash must be open on this computer.
- A computer whose address changes loses access until its row is updated, so it needs a fixed address.
- Every program on an allowed computer shares its address. The key is what tells them apart.
- Code running in Dash's main window, an installed widget's included, could read the keys or change the list, as it can with the task passphrase today (TEAM-016's accepted risk).

### Decisions (John, 2026-12-31)

- **A Certificate row.** An app that can check certificates knows it's really talking to Dash. Home Assistant's `rest_command` can only check fully or not at all, so its check stays off. Accepted risk: someone already on the home network could pretend to be this computer and collect Home Assistant's key, which works only from Home Assistant's address and only for the four tools.
- **Questions only for now.** Starting tasks from another computer is a separate change with its own safeguards.
- **The server starts again when the window does** (AC14).

## DASH-136: Settings belong to bots (2026-11-27)

**Status:** Implemented (data, run, install, setup check, MCP; the Set up checklist, badges and failure links are DASH-119/120/122).

**Why:** Dash is a bot platform, not a factory product. Each bot has one job, and the settings for that job belong to it (the Ticket Bot's ticket source, Triage's repos, the Workspace Bot's work folder). Team-wide settings (DASH-57/84) put values on no particular bot and could contradict a bot's own permissions.

- [x] A bot declares its own settings in the team-settings shape (name, label, type: text, url, folder, command, boolean, number, table; default, description) plus `required`. They're kept on the bot: `settings` (declared) and `settingValues` ({ name: value }). botSchema checks them; a value for a setting taken away is dropped on save.
- [x] They reach the bot's run like team settings: {name} in its instructions, folders, checks, schedules' prompts and triggers' notes (teamValues.withTeamValues, given `withBotSettings(team, bot)`). The bot's own win over a team setting of the same name. A bot on no team can use them too. An empty one fails the run with "This bot's setting … has no value: fill it in on this bot's Settings tab".
- [x] No bot reads another bot's settings: what a bot decided goes to the next one through the handoff (DASH-101). A table a bot owns is picked from that bot's answer like a team's (picks are kept on the job).
- [x] Permissions stay on the bot (push, merge… are its access, never a settings column).
- [x] The bot's Settings tab (BotDetail) shows **Settings for its job**: fill them in, add one (name, label, type, columns for a table, default, description, Required), take one away. Saved with the bot form.
- [x] A package carries each member's declarations (never the values) as `embedded.settings`; a member's folder may come from its own setting ("{workFolder}"). The registry summary lists each member's settings so the install form shows before the download. Updating from a newer version takes its declarations and keeps the values filled in.
- [x] The install form groups them by bot (mockup 8): **Bots that need something from you**, one card per bot, Required marks, and how many bots still need settings. One shared component (`Bots/BotSettings.js` `BotSettingsInstall`) in the registry dashboard install (DashboardInstallOptionsModal) and the team / bot import review (TeamImportReview). Their values travel inside the install values under `"@bots": { [role]: { [name]: value } }` (no setting can have that name), so the IPC is unchanged. The install result lists `botsNeedSettings`.
- [x] Check setup / preflight report per bot: "Workspace Bot: Work folder has no value: fill it in on its Settings tab" (problem `{ kind: "setting", bot, botId, owner: "bot" | "team", setting }`), including a required setting the bot's text doesn't use yet. Repos in a bot's own table are checked like the team's.
- [x] MCP: `create_bot` / `update_bot` take `settings: { declare, values, remove }` (the summary says what changes); `list_bots` shows a bot's own settings. `set_team_settings` is unchanged.

**Team-level settings are kept, not migrated.** Existing teams and packages with team settings work exactly as before (read, filled in, installed, published). Moving a value onto "the bot that uses it" can't be done safely by Dash: several bots often use one team setting, and a copy per bot would let them drift apart. So nothing is rewritten; a package moves its settings onto its bots in its next version (its members declare them, its team `settings` drop them), and the setup check reports a team setting a bot uses against that bot, so the user sees one per-bot list either way. Team settings stay the place for how bots work together ("One job at a time", the standard handoff).

**For the next tickets:** `src/utils/botSettings.js` (pure; the main process requires it too):

- `botSetupStatus(bots, team)` → `[{ botId, name, missing: [{ name, label, owner: "bot" | "team", type }] }]`, only bots with something missing, leads and Dash team bots left out. `botMissingSettings(bot, team)` for one bot; `botSetupLines(status)` → "Workspace Bot: Work folder has no value.".
- `withBotSettings(team, bot)`, `settingsOfBot(bot)`, `settingEmpty(setting, values)`, `settingNamesUsed(bot)`, `BOT_VALUES_KEY` / `splitInstallValues(values)`.
- botController: `setupStatus(workspaceId)` (the same list), `setBotSettings(botId, { declare, values, remove })`.

## DASH-135: Where tickets come from (the tracker setting, 2026-11-27)

**Status:** Implemented (mockups 2 and 8).

**Why:** a ticket source was a raw JQL text box. Someone who doesn't know JQL couldn't fill it in, and a team on GitHub Issues or Linear couldn't use it at all.

- [x] A new setting type, `tracker`, any bot (or team) may declare (`src/utils/trackerSetting.js`, pure). The Ticket Bot is the example; nothing in Dash is Ticket-Bot specific.
- [x] Its value: `{ source: "jira" | "github" | "linear" | "none", project, status, assignee: "anyone" | "me" | "unassigned", label, query?, provider? }`. `project` is a Jira key, a GitHub `owner/repo` (a github.com address is turned into one) or a Linear team. `query` is Jira only (Advanced JQL) and replaces the choices. `provider` is the Dash provider it was connected through. teamValues.cleanValues checks it (a JSON string or a bare source is read too, for MCP and imports).
- [x] **None** ("I'll hand it tickets myself") is a choice: the setting is filled in, and the bot works only from the task it's given.
- [x] In a bot's text, `{tickets}` is the choice in words with the search to run ("Jira: project SANDBOX, status "To Do", assigned to anyone. Search (JQL): project = "SANDBOX" AND status = "To Do" ORDER BY created ASC. Use the Jira tools (provider "Jira")."); `{tickets.source}`, `.project`, `.status`, `.assignee`, `.label`, `.query` (the built JQL / GitHub search) and `.provider` are its parts.
- [x] The form part (`Bots/TrackerSetting.js`, drawn by TeamSettingsForm for any tracker setting, so on the bot's Settings tab, the install form and team settings alike): the source choice; a connection row ("✓ Jira connected" with Change, or "<tracker> isn't connected on this computer yet" with Connect, which opens Settings › Providers' create flow); pickers for project (repo, team), status, assigned to and an optional label; Jira's "Advanced: edit as a Jira search (JQL)".
- [x] Pickers are filled from the connected provider where Dash can list them: a running Dash provider of that tracker with a known tool (mcp-atlassian's `jira_get_all_projects` for Jira projects). Otherwise the project is a plain field with a hint ("Its key, like SANDBOX", "owner/repo"), and a Claude connector says Dash can't list through it. No new provider integration was built.
- [x] A preview ("Right now this matches N tickets. Next up: SANDBOX-4 Fix the login") when Dash can search the tracker the same way (`jira_search`, server-github's `search_issues`). Linear and Claude connectors get no preview.
- [x] Setup: `settingEmpty` / `botMissingSettings` know the type (entries carry `reason: "no-source" | "no-project"`), so the team's Set up and "Needs setup" list the bot. Check setup (preflight) says "Ticket Bot: Where tickets come from is Jira, but no project is chosen", and with the `trackerStatus` dep (botController: the user's providers via listToolSources) "Ticket Bot: Jira isn't connected …" (`kind: "tracker", reason: "not-connected"`) or "… it has no Jira provider" (`reason: "not-granted"`).
- [x] MCP: the setting item's type takes `tracker` and says its value shape; the bots guide tells bot builders to use it instead of a JQL text setting.

**For the next tickets:** `missingWords(m)` in botSettings.js is the "has no value" / "has no rows" / tracker wording, for the checklist and failure links. `trackerProblemText(v)` gives "no project chosen".

**Not done:** Jira statuses and Linear teams are fixed lists / plain fields (not read from the tracker); the preview needs the provider already running in Dash.

## DASH-119: A team's setup status, wherever the team appears (2026-11-27)

**Status:** Implemented (mockups 1 and 2).

**Why:** an empty required setting only showed as a small warning inside the form at the bottom of the team page, so a freshly installed team looked ready when it wasn't.

- [x] One status per team (`src/utils/teamSetupStatus.js`, pure): the bots with a required (or used) setting still empty (`botSetupStatus`, DASH-136), plus what the last Check setup found that settings can't say (a provider, a repo, an AI login), on its bot by id or name, or on no one bot. It counts bots, not team fields. The check's setting problems are left out: the bots as saved now say those, so filling one in clears it without another check. A passing Check setup clears the rest.
- [x] Shown as a badge: "Setup · 2 bots need you" in the dashboard's Bots view header and by the team's name on its page; "Setup · 2" (full text as the tooltip) on the Bots tree's team row (`botsTree` `setupOf` → `team.setup`).
- [x] A banner on top of the team page, the Bots view (diagram and list) and a team lead's conversation: "This team can't take work yet", each bot and what it needs, "Then run Check setup and a self-test.", and **Finish setup ›**, which opens the first bot's Settings tab (with no one bot to fix, the Bots view's goes to the Bots page).
- [x] "Needs setup" on those bots' diagram cards (TeamChart `setupFor`).
- [x] Run now on a bot of a team that isn't set up doesn't start: "This team can't take work yet: Workspace Bot needs “Work folder” filled in." with Finish setup › (BotPage `onOpenBot`, else a `dash:open-bot` event). A task in the lead's conversation shows the same banner.
- [x] The renderer keeps each team's last Check setup for the session (`Bots/teamSetupStore.js`: `rememberSetupCheck` from the team page's Check setup, `noteSetupChanged` after the team settings save); `Bots/useTeamSetup.js` (`useTeamSetup(workspaceId, bots)`, `useTeamSetups([{ workspaceId, bots }])`) reads the team settings and works the status out from the bots as saved. No new IPC.

**Not done here:** the "untested change" marker isn't counted (DASH-121's self-test owns it); MCP `give_task` isn't refused on an un-set-up team (its bots' runs still fail with the missing setting).

## DASH-118: Team setup reachable from the Bots view; install copy (2026-11-27)

**Status:** Implemented (mockups 1 and 8).

**Why:** a team's settings, Check setup, self-test and checks were only on its page under Manage › Bots, which nothing on the dashboard linked to, and the install dialog said "You can change them later on the dashboard".

- [x] The Bots view's team header has **Team setup** next to Add bot (diagram, list and narrow windows). It opens the team's page under Manage › Bots, scrolled to its setup sections (`Bots/openTeamSetup.js`: a `dash:open-page` event `{ page: "bots", teamId, setup: true }` → DashboardStage `botsLink` → AppPage → BotsPage `teamLink` → TeamOverview `setupFocus`). A team that isn't set up opens at the top, where its banner (DASH-119) says what's missing.
- [x] Team budget, Export team, Show team activity and Publish team moved under a ⋯ menu beside them (no longer at the bottom of the diagram). What an export or publish says still shows below the team.
- [x] Follow-up: the ⋯ menu stays in view. `OverflowMenu` (ManageLayout, also Manage pages' detail headers) picks, on open, which edge of the button it lines up with and whether it opens up (`AppPages/menuPlacement.js` `placeMenu`, bounded by the window cut by any clipping container): near the left of a narrow window it grows right instead of running under the sidebar.
- [x] The setup banner with no one bot to fix (only Check setup's other problems) opens Team setup, in the Bots view and a lead's conversation.
- [x] Install copy (DashboardInstallOptionsModal and TeamImportReview): "You can change them later in the team's setup: Team setup in the dashboard's Bots view, or Manage › Bots."
- [x] A registry dashboard install whose team or bots still need settings (`needsSettings` / `botsNeedSettings`, `dashboardBots.needsTeamSetup`) lands on that team's setup after the new dashboard opens.
- [x] DASH-126 leftover: "What it can do"'s Edit opens the selected bot's Settings (TeamConnectionsPanel `onOpenSettings`).

**Not done here (DASH-130):** the install dialog's "Install, fill in later" / "Install and open Set up" buttons and its visual polish.

## DASH-120: "Set up this team" checklist on the team page (2026-11-27)

**Status:** Implemented (mockup 2).

**Why:** the team page read header → banner → bot table → an unlabelled Jobs box (One job at a time, Standard handoff, Self-test, Setup) → Checks → Team settings: the settings you need first came last, Check setup came after the self-test, and the Checks panel hid itself when there was nothing to do.

- [x] A dashboard team's page (`AppPages/TeamOverview.js`) now reads: **Set up this team** (`Bots/TeamSetupChecklist.js`), what needs you (DASH-124), **How jobs run**, then **Bots on this team**. Other kinds (lone bots, the Dash team, dashboards with no bots) keep the setup banner (DASH-119) and the table. Team setup (DASH-118, `setupFocus`) scrolls to the checklist (`data-testid="team-setup"`).
- [x] A numbered checklist, each step with its state badge and a tick when done, and "1 of 4 done · do them in order" (`src/utils/teamChecklist.js`, pure: `botSetupCards`, `checklistSteps`, `checklistLine`):
  1. **Bots that need something from you:** a card per bot with a required setting of its own (or one it uses that's empty), its fields right there (TeamSettingsForm with `botName`), "1 to fill in" / "✓ Ready", and "Open <bot>'s settings ›". One Save for all cards (an unsaved bar with Discard / Save; each changed bot is saved as `bots.save({ id, settingValues })`). "The other N bots have nothing required." The team's old settings (DASH-57), when it declares some, sit under the cards with their own Save.
  2. **Check setup:** its problems, each on a bot with **Go to it** (that bot's card, else its Settings tab). The result is kept in `teamSetupStore`, so it survives leaving the page for the session.
  3. **Repo checks:** only when the team has repos: each repo with checks and which (`reposWithoutChecks` now also returns `withChecks: [{ key, slug, checks }]`), Set up checks for one without, and team checks to keep or remove (`Bots/TeamChecksPanel.js` is now `useRepoChecks` + `RepoChecksRows`).
  4. **Run a self-test** (DASH-121, below).
- [x] When every step is done, the checklist folds to its header ("All 4 done", Show steps).
- [x] **How jobs run** (`Bots/TeamJobSettings.js`) has a visible heading and only the two switches, One job at a time and "Bots pass work in a standard format (recommended)", each with its error under its own row. _(John, 2026-12-16: the standard handoff is always on, so its row is gone; One job at a time stays.)_

## DASH-121: The self-test checks setup first, then opens its job (2026-11-27)

**Status:** Implemented (mockup 2, step 4).

**Why:** after Test team the page said "follow it on the Jobs page" as plain text, the test item's placeholder was one team's own ticket key (DASH-97), and a self-test could start on a broken setup and die at its first bot.

- [x] Step 4 of the Set up checklist: **Run self-test** is disabled, with why, until the settings in step 1 are filled in and saved and Check setup has passed ("Run Check setup in step 2 first.", "Fix the 3 problems in step 2 first."; `teamChecklist.selfTestBlock`). On click it runs Check setup again; on problems it doesn't start ("Not started: fix the 2 problems in step 2 first.") and step 2 lists them with Go to it.
- [x] When it starts, the Jobs page opens on the job (`openJob(jobId)`: a `dash:open-page` event `{ page: "jobs", jobId }` → DashboardStage `jobLink`), and the step keeps "Open the job ›".
- [x] The item field's label and hint come from the package (`teamChecklist.testItemField`): a setting named `testItem` (the team's or a bot's: its label, its description as the hint); else, when a bot takes tickets (a tracker setting), "Test ticket" / "A ticket in your sandbox project"; else "Test item" / "A test ticket key". Never a real ticket key.
- [x] The setup status counts an **untested change** (the team's bots or settings changed since its last passing self-test): `teamSetupStatus` takes it from the team settings (`getTeamValues` now returns `untested`) as `status.untested`; the team stays ready (runs aren't blocked) and the badge says "Setup · untested change", with what changed as its tooltip. `useTeamSetups` reads the team again when one of its bots is saved or a job ends done; the checklist reloads its step 4 state when a job ends.
- [x] **A finished self-test says what it skipped** (follow-up, 2026-11-27): a done test job's top reads "Self-test passed · 2 outward actions were skipped", each in plain words from what Dash kept on the job (`job.skippedInTest`: a blocked command, a skipped tool and its args): "Open a PR (fix/DASH-97 → main)", "Comment on DASH-97", "Move DASH-97 to Done", the raw record as the tooltip, then "To do it for real, run the team on a ticket." A failed (or stopped) one keeps its failure header and lists them under it. Each step shows a **Self-test** badge and "Skipped in this test: …" (its bot's notes made while it ran). A made-up PR link (`github.com/<anything>/pull/0`, or no owner/repo) in a step's prose or handoff card shows as "No PR — skipped in a test", never as a link. Pure helpers: `src/Components/Jobs/selfTestView.js` (`describeCommand`, `describeTool`, `selfTestSummary`, `stepSkips`, `isPlaceholderPr`, `withoutPlaceholderPrs`, `testCard`); UI: `SelfTestSummary.js`. The pr-ci check's skip isn't on the job (it's on the check's record), so "Wait for CI" shows only if a note `{ check: "pr-ci" }` is ever kept.
- [x] **A step that did no work can't pass** (DASH-165, 2026-11-27; found when a Coder rerun found its workspace deleted and the self-test still said passed):
  - The standard handoff can say `"status": "failed"` with a `"reason"` (or its summary): the bot couldn't do its work. Dash's Handoff check fails the step at once with that reason, no retry, nothing handed on, and its `failed` event goes out (the Reporter runs). The header reads "Failed at Coder: it couldn't do its work: <reason>". Before, `failed` was rejected as an unknown status and sent back, which pushed the bot into claiming `ok`. Without a reason it goes back once to say why. (`electron/bots/botHandoff.js` `STATUSES`, `BOT_FAILED`; failureView kind `bot-failed`.)
  - Every check that works in the job's folder fails, saying so, when the job's workspace isn't there ("The job's workspace (…) isn't there: it may have been removed after a failure…"), instead of running in the bot's first folder or none and finding "no changes": command, repo, package, recipe and helper checks (`electron/checks/workspaceGuard.js`, wired in `checkRunner.workFolderProblem`) and the built-in git-on-branch and git-committed (`factory.js gitDir`). A helper or recipe step that uses git, node or files helpers also fails when the folder isn't a git repo, or when there's no folder at all. Kinds that never touch a folder (rules, script, tool, handoff, handoff-has, pr-ci, which reads the PR from GitHub) are unchanged. Tests: `electron/checks/workspaceGuard.test.js` (each kind and each factory helper).
  - A self-test's summary reads the job's own status, and never says "Self-test passed" while a step of its current try failed or stopped (`selfTestSummary`).
  - The rerun runs the whole job again from its first bot, so a removed workspace is rebuilt by the bot that makes it (goals-ledger PRD: Run the job again).

## DASH-128: No silent loss of unsaved settings on the team page (2026-11-27)

**Status:** Implemented (mockup 2).

**Why:** filling in a team's settings (the Repos table, say) and then picking another team or bot dropped the edits without a word, and the page mixed instant switches with two kinds of Save.

- [x] One save model on the team page: the Set up checklist's step 1 has one unsaved bar for the bots' cards and the team's own settings (DASH-57): "You have unsaved changes. Leaving this team asks before discarding them." with **Discard** / **Save**. `TeamSettingsPanel` joins it (`hideSave`, `onDirtyChange`, and a ref with `save()` / `discard()`), so it has no Save of its own there. The "How jobs run" switches still apply at once (they're one click and say so).
- [x] Leaving with unsaved settings asks first, the same way a bot's page does: picking another team or bot in the tree, a bot's "Open … settings ›", or switching to Log (BotsPage `guard`, TeamOverview `onDirtyChange` → `pageDirty`). The dialog says "Discard unsaved changes?" / "Your changes to this team's settings haven't been saved."; Discard drops them and goes on.
- [x] A bot's own page keeps its existing guard (NAV-016); its Settings tab isn't changed here.

## DASH-130: Install dialog and Checks panel polish (2026-11-27)

**Status:** Implemented (mockup 8).

- [x] The registry dashboard install (`Settings/details/DashboardInstallOptionsModal.js`) uses theme tokens throughout (`useConfigTokens`, `useStatusTokens`, dash-react `SelectInput` / `Button3`); no hard-coded grays or reds.
- [x] Required settings are marked: team settings by `TeamSettingsForm`, and each bot's card in "Bots that need something from you" (`Bots/BotSettings.js` `BotSettingsInstall`) has the bot's initials (`botInitials`), its first setting's label and a **Required** mark. TeamImportReview shows the same cards.
- [x] An install with required settings empty is allowed. The dialog says what waits ("3 bots still need settings. The dashboard installs, and those bots wait until they're filled in." or, for team settings, "…its team won't take work until they're filled in."), with `dashboardBots.installWaitingText`.
- [x] With a team, the buttons are **Install, fill in later** (plain "Install" once nothing required is empty) and **Install and open Set up** (`dashboardBots.installButtons`). `onConfirm` gets `openSetup`; RegistryDashboardDetail lands on the team's setup per `dashboardBots.opensTeamSetup(result, openSetup)`: never for fill in later, always (when a team installed) for open Set up, and DASH-118's `needsTeamSetup` rule when no choice was made. A dashboard with no team keeps one Install button.
- [x] Checks (DASH-120's Repo checks step, `Bots/TeamChecksPanel.js` `RepoChecksRows`): PR links, on a team check and in the "Opened …" note after Set up checks, open in the browser (`PrLink`, `mainApi.shell.openExternal`). "Always shown, a line per repo" came with DASH-120 (`withChecks`).

## DASH-125: Commands that came with a package and are off (2026-11-27)

**Status:** Implemented (mockups 2 and 7).

**Why:** a check a package brings that runs something on this computer (a command, a repo check, a check package) stays off until you turn it on (DASH-57, DASH-102), and its jobs wait for your approval in its place. You only found that out by opening one bot's checks and picking that check; on the job it just said "Needs you".

- [x] Check setup lists them: `preflight` returns `off` (`[{ botId, bot, stepId, step, command }]`, with the team's values filled in), from `src/utils/offCommands.js` (pure: `offCommands`, `offCommandsLine`, `turnOnAll`, `offCommandOf`). They don't stop a job (`ok` is unchanged); `preflightText` adds them under "Worth a look".
- [x] The Set up checklist's Check setup step shows them as one more problem: "3 commands that came with the package are off: npm ci, npm test (Coder), gh pr checks (PR Bot). Until they're on, those checks wait for your approval." with **Review and turn on**. It asks first ("Turn on the package's commands?", listing each command and its bot), then saves each bot's checks with all of them on, and checks the setup again, which clears the row. The step isn't done while any are off (`teamChecklist.checklistSteps`, `setupView`).
- [x] A job waiting on one says what it would run: its checks flow's You step keeps `offCommand` (`botChecks.checksFlow`, kept by `flowModel`), so the failed-job header says "Waiting at Coder: its Tests pass check (npm test) came with the package and is off" with **Turn on npm test** (opens the bot's checks, `failureView`).
- [x] The checks window keeps its per-check notice with Turn on (DASH-57).

## DASH-129: Copy for the person installing a team (2026-11-27)

**Status:** Implemented (mockups 2 and 4c).

**Why:** the team page's copy explained how Dash fills in values and passes JSON, not what to enter or choose.

- [x] Settings say what they're for (`TeamSettingsForm`): a field's hint is its description, then who uses it ("Used by Coder, Reviewer."). How bots use it ("Coder, Reviewer use it as {workFolder} in instructions, folders and checks…", a table's `{repo.url}` and row keys, a tracker's `{name}`) shows only after **Show how bots use it**, one toggle under each form (`Bots/MoreDetail.js`, `howText`). A table with no description says "One row each. Each job uses the row a bot picks for it." The Team settings panel says "Settings this team's bots share."; a bot's "Settings for its job" intro drops its `{name}` sentence.
- [x] ~~"Bots pass work in a standard format (recommended)" (named in DASH-120) says what it does:~~ _(Retired, John 2026-12-16: the standard handoff is always on; no row.)_ It said what it does: "Dash checks each handoff, stops when there's nothing to do, and brings a bot's question to you as a card." The handoff's format (one JSON block…) is under **Learn more** (`HANDOFF_DETAIL`).
- [x] On for packages that declare it: a team manifest's `usesHandoffs: true` travels with export, publish and a dashboard package (`buildTeamManifest`, kept by `validateTeamManifest`), and its install turns the team's switch on (`planTeamInstall` → `usesHandoffs`, `_installTeamPlan`). _(Since John 2026-12-16 every team uses it, so the flag changes nothing on install.)_
- [x] Jargon: a handoff card's item with no known source is an "Item", not a "Work item". The job's why line keeps "Handed on by <bot>" (approved on mockups 4 and 5); no "hand-on" is left in the UI.
- [x] Who decides (mockup 4c) was already "Automatic: a rule or command (no AI)" / "A bot reviews" / "You approve" with a line each, and the six kinds as cards (DASH-127, `checksView.WHO`, `AUTO_KINDS`); nothing to change.

## DASH-170, DASH-169: Job numbers, and simpler job rows (2026-11-28)

**Status:** Implemented (epic DASH-174, mockups Main and BotsDiagram).

- [x] Every job has a number per team, `job.number` ("#42"): given when it's made (`jobStore.nextNumber`, kept in `jobs/numbers.json`), counting up, never reused after a delete. Jobs kept before this get theirs on load, by when they started. Run again keeps it.
- [x] The Jobs list (and `listJobs`) is ordered by when each job started, newest first; nothing that happens in a job moves it (on the Jobs screen, what waits on you is first). A bot's own run is in the same list (live-job-view LJV-003 AC7), and one of an earlier try says "Job #N" (`tries[].refs` in `listJobs`).
- [x] Shown on the row and the job's header, the diagram's check line ("Checking #44 · try 1 of 3", "#43 needs you", opening that job; an ended job's checks aren't counted), Needs you cards, the notifications panel's Needs you and Activity entries (a click on #N opens the job), and a bot's Activity tab per run. Over MCP: `jobNumber` in get_task_status and list_tasks.
- [x] A job's row has no bot chain (DASH-169): "Running · Coder · checks", "Needs you · Triage asks you a question", "Done on try 2 · 31 min", "Failed at Coder · command refused", "Stopped at Triage" (`Jobs/jobRowView.js`). The job's page keeps every step.

## TEAM-018: The Workflow, what the team does and running it

**Status:** In Progress (DASH-329, DASH-336, DASH-337; screen map approved 2026-12-11; replaces TEAM-011's Bots view and TEAM-014's diagram as the team's screen)

> As a team owner, I want one screen per dashboard that shows its team's work in order and runs it, so that I set it up and run it in one place.

- [x] AC1: Every dashboard has one workflow: its team's. The dashboard's **Workflow** button opens it; **← <dashboard>** goes back. There's no workflow switcher and no "+ New workflow". _(DASH-336: the Workflows menu is gone from `WorkflowHeader`.)_
- [ ] AC2: The header has the workflow's name and state (On / Paused, a label), then **Run now · Pause / Resume · Stop · Test** and a **Jobs** link with the dashboard's Jobs count. No other screen has these. (Setup: call 5.)
  - **Run now** starts a job now. It's off, saying why, when "By hand, or by asking the lead" is off.
  - **Pause / Resume** pauses or resumes every bot of the team, its lead included (TEAM-008 AC1).
  - **Stop** asks first, then stops the team's running jobs and bots.
  - **Test** runs the team's self-test on its test item and opens its job. The line has no "Try it for real" or "Run a first job".
  - _(DASH-336: built, with "No steps yet" as the state and Run now, Pause, Stop and Test off with "Add a step first" while the line is empty; Jobs shows "N running" and "N need you". Left until DASH-337 (call 5): the **Setup N/5** button (was "Setup & test") and the line's "Try it for real" box.)_
  - _(2026-12-15, screen map marks 57–62, DASH-337, call 5 A: **Resume** replaces the Team setup sheet's Go live: on a paused team the pause button is **Resume** (every bot of the team, its lead too), disabled with "Fix setup first" while the setup fails (AC13). The **Setup N/5** button and the line's "Try it for real" box are gone.)_
  - _(2026-12-15, the owner's call, screen map mark 81: **Test** is gone from the header. Someone who downloads a workflow from the registry has none of its publisher's test data, so there's no test item and no test job on the Workflow. In its place **Setup**, always there, says how the setup stands — **Setup · Ready** (success) or **Setup · N to fix** (warning), "Setup" while the line is empty — and opens the Setup panel (AC11). A separate guided dry run is DASH-349, not part of this. The engine's self-test (`bots.testTeam`, `testItem`, `setTestItem`, MCP `test_team`) stays for its other callers; nothing on the Workflow uses it.)_
- [x] AC3: The line, top to bottom: **What starts a job**, the steps, **When it ends**. A **+** sits between steps and after the last step. _(DASH-336: with no steps it reads "Add the first step".)_
- [ ] AC4: **What starts a job** is the only place a job's start is set: by hand or by asking the lead (a switch; off, only the others start it), a schedule (days and time), a widget event, or another workflow finishing. _(DASH-336: What starts a job has all four. Not yet the only place: bots that aren't in the workflow keep When it runs and their own starts (C3, John 2026-12-14).)_ _(John, 2026-12-17, C3: "those bots would trigger if they are part of a check, so the check would be the trigger for those bots - if they are not part of a check and not part of a workflow they cannot be triggered to run otherwise." A bot runs only as a workflow step, as a check's verdict bot, or when you or the lead ask (Run now, a lead or MCP task, the lead asking it). DASH-338 takes When it runs out of every bot window (its Results are their own page, a team's MCP tasks are on Dashboard settings › Team); the engine change below is a plan for John, not built.)_
- [ ] AC5: **+** offers **A bot does work** (pick one of the team's bots, or **Make a new bot**: the Add bot window, joined to this team), **Check the work** (a check step at that spot; it starts on **Pick a check** — DASH-350, screen map mark 95, replaces "the checks window for the bot above, adding at that spot") and **Stop for my OK** (a "You approve" check at that spot). The bot lands at that spot. This is the only way to add a bot to a team. _(The + was built in DASH-307/321; DASH-329 takes + Add bot off the dashboard. Dashboard settings › Bots still has its own add.)_ _(2026-12-15, screen map mark 66: **make a new one** opens the Create window on Making a bot — for this dashboard, with its ways; the bot made there (the form, a copy, the registry or a file) lands at that spot and the Workflow says "<bot> is step N." — lead-workspace release 8.)_
- [x] AC6: A bot step opens its bot window (NAV-016 AC8). Its ⋯ has Move up / Move down and Remove step, with Undo. A check or stop row opens the checks window on that step. _(DASH-336, as the Workflow Bot Step story: a bot step shows its **Step panel** (its name, a summary, Move up / Move down / Remove step, with Undo) and **Edit bot** opens its bot window over the workflow; the window's ⋯ keeps Move up / down and Remove step. Not built (no behaviour behind them yet): the panel's "Which bot" swap, the Tries and Max turns steppers and the Repos list.)_
- [x] AC7 (its panel is AC33's since 2026-12-25): **When it ends** says how you hear how it went, and where the result goes, such as a widget on this dashboard ("its result goes to the widget"). _(DASH-336, C8: **Show the result in** lists this dashboard's widgets that take a bot's result; picking one writes the last bot's "completed" to it, the same listener Dashboard settings › Wiring writes (`dash:wire-bot-to-widget`). The end row then says "show the result in the <widget>". It replaces the old diagram's drag.)_
- [x] AC8: A new dashboard's Workflow is empty but ready: What starts a job, a **+** to add the first bot, and When it ends. The first bot is saved as step 1 on its own.
- [ ] AC9: The line shows the chain only. Team bots not on it are offered under + › A bot does work and listed in Dashboard settings › Team. _(DASH-336: the line is the longest chain (DASH-318) and the bots off it are offered under + › A bot does work. Dashboard settings › Team is DASH-322's.)_
- [x] AC10 (call 1 B): With nothing picked, the Workflow's right panel is **How it runs**: Budget, then Stop and ask me before. _(John, 2026-12-16: no "Bots pass work in a standard format" row: there is no other format, so every team's bots always use the standard handoff and nothing turns it off. A saved off reads as on; teams that had it on keep their bots strict by default as `strictBots`.)_ _(John, 2026-12-14: Queue jobs (One job at a time) shows only in What starts a job, not here. Budget… opens `TeamBudgetDialog`.)_
  - _(2026-12-15, screen map mark 57, DASH-337:)_ How it runs also has **Stop and ask me before**: **Starting the work** and **Merging**, switches that save at once (the team settings `approvePlans` and `mergeWhenGreen` its package declares, `TeamSetupParts.STOP_ROWS`; they came from the Team setup sheet). A team whose package doesn't declare them shows both off and disabled, saying so. Clicking the picked block (the start, a step or the end) again picks nothing, which shows How it runs.
- [ ] AC11 (2026-12-15, screen map marks 58–60, 81–83, DASH-337; the owner's call, 2026-12-15): **Setup** (the header's, and the banner's) opens the **Setup panel**, 520px over the right of the whole Workflow screen (its header and banner too): "Setup", ✕ (Escape too) closes it and nothing is saved by closing. "Each element of a bot that is required to actually perform the task needs to be checked", on its own: there is no test item, no Item to run / Another item…, no Run a test job and no Check again.
  - **Checked on its own** (`useSetupCheck`, `bots.checkSetup`): when the Workflow opens, and again whenever the team's setup changes — a bot or the team's settings saved, a provider added (`dash:provider-installed`), or Settings / Dashboard settings closed (`dash:settings-closed`), which is where its fixes send you. A light "Checking…" shows while it runs; no button is needed.
  - **A card per step's bot, in workflow order** (the lead isn't a step and isn't listed), with "N to fix" or "Ready"; under it **one row per thing that bot needs**, ✓ or ✗, with a plain reason ("Connected", "Jira isn't connected", "~/Code isn't there"). Passing rows stay listed. The things are what Check setup already checks, bot by bot (`electron/bots/setupNeeds.js`, the check's `needs`): the AI it runs on is signed in; each provider it uses starts; its ticket source is connected and it has that provider; each setting it needs has a value (its own required ones, and the team's and its own its text uses; the work folder is there on this computer); it can read (and push to, when it pushes) each repo; each repo check its steps run is on the repo; the commands that came with its package are on. A problem on no one bot shows under the first step's bot. The panel's top line says "N to fix. Fixing one fixes it for every bot that needs it." (a problem two bots share counts once) or "Every bot has what it needs for its step."
  - **Each fix opens the app's own place to create or edit it** (the owner's call, 2026-12-15: nothing is created in the panel), and closing Settings brings you back with the rows checked again: **Connect** (a ticket source that isn't connected, or a repo Dash can't read because no bot has a GitHub provider) opens Settings › Providers adding that service; **Sign in** opens Settings › AI; **Set in Team** opens Dashboard settings › Team for a shared value (the work folder, a team setting), and **Fill in** the bot's window for one of its own; **Go to it** opens Settings › Providers at a provider that isn't working or a repo the token can't reach, the bot's window on Tools for a ticket source it has no provider for, or the bot's window for a missing repo check; package commands that are off have **Review and turn on** (asks first, as before), the one fix done in the panel. A long problem wraps, so its fix stays in sight.
  - **Turning bots on** (2026-12-29, John: "It was tedious to have to go to settings then team then bots and turn each one on"; drawing 31): each card starts with **Turned on** (On, or Off with **Turn on**), and with two or more off, **N bots are off** with **Turn all on** comes first. They count as things to fix, and the header says **N bots off** in place of On. Paused means the lead and every bot, and has Resume instead, so these rows are left out then. A dry run doesn't need its bots on.
  - **Commands a downloaded bot asks to run** (2026-12-29, John; drawings 32 and 34): a strict bot runs only the commands you allowed it. A team file carries its author's list as a request, never a grant (`electron/bots/askedCommands.js`), and what the bot may never run in force; a command naming a folder on this computer stays behind and the export says so. Until you answer, its card has **Commands it can run**, "Asks to run 14: git commit and 13 more", with **Review and allow**, and no job starts. That lists them all, and what it can never run, with:
    - **Allow them**: they become the bot's allowed commands. Allowing only some in its settings › Commands answers it too.
    - **Remove its step…** (John: "or is this a situation where the user would remove the step?"): says first what that changes (its approvals and checks, who gets the work, what may count on it), then **Remove step** closes Setup and the workflow offers **Undo**. The bot stays on the team.
    - **Cancel**: decide later.
  - A removed step's checks and approvals go to the nearest bot before it that isn't a helper's step (a helper's step shows none, AC36, so an approval there couldn't be seen). With no such bot they stay on the bot taken out.
  - **Review and turn on** lists each bot's commands as they'll run, with the team's values filled in (several projects: each one's).
- [ ] AC12 (2026-12-15, DASH-337, call 5 A): there's no Team setup sheet. Its controls: Connect / Check now / Go to it / Review and turn on → the Setup panel (checked on its own, so no Check now); the ticket and Start the job → gone with the test job (the owner's call, 2026-12-15; a guided dry run is DASH-349); One job at a time → What starts a job › Queue jobs; "Stop and ask me before" → How it runs; the Runs chips and + Add trigger → the line's What starts a job; Go live → **Resume**; the team's own settings → Dashboard settings › Team › Shared values; a bot's required settings → its window (Its own settings), marked on the Team page's tiles.
- [ ] AC13 (2026-12-15, screen map marks 61–62, DASH-337): while something a step's bot needs fails (or, before the first check, a bot has a required setting empty), the Workflow shows **This team can't take work yet** (a warning banner with its icon) under its header, naming the first problem ("Coder: connect GitHub.", "…, and 2 more. Setup shows each."), and **Setup**, which opens the Setup panel. **Resume** is disabled, "Fix setup first", until it passes. Only the setup gates: whether the team was tested (`lastTest`, an untested change) never does.
- [ ] AC14 (2026-12-15, DASH-349, the owner's design): **Dry run** sits in the Workflow header next to Setup, always there. With no steps it's disabled, "Add a step first". A failing setup doesn't disable it (a dry run may leave the failing steps out).
  - It opens **one centered window** (dash-react `Modal`, like the Create window; not a side panel), **Dry run · <workflow name>**: "Pick the steps to run and give each one what it needs. Nothing leaves this computer: comments, pushes, PRs and merges are skipped and shown in the job."
  - A bordered list of **every step of the workflow, in order** (bot steps, checks, stops), each with a checkbox, all on at first. An unchecked step is muted and says **skipped**. A bot step whose bot has something other than an empty value failing in its setup says **Needs setup** and can't be included.
  - Under each **included bot step**, only what this run needs:
    - the **first included bot step**: **What should it work on?** — a kind (**Ticket**, when its bot has a ticket source; **Link**; **Text**) and a field. Required.
    - each value its bot reads that is **empty**: its field, here, as a **run-only value** (the saved settings don't change). Values already set show read-only with their value. Nothing (a provider, a connection) is created here.
    - each **"Approve plans"-style option** its steps have (a step's `when` naming a yes/no setting): a select for this run.
    - a later bot step says **gets <the bot before it>'s handoff**.
  - Footer: **N of M steps · your answers are kept for next time**, **Cancel**, and **Start dry run** (disabled, saying why, while the first step's input is empty).
  - Answers are kept per team (team setting `dryRun: { skip: [stepIds], input: { kind, text }, values }`) and fill the window next time. A step's id: a bot step is its bot's id; a check or stop is `<botId>:<its check id>`.
  - **Start dry run** calls `bots.dryRun(workspaceId, { skip, input, values })`: a job marked as a test (`test: true`, the self-test's blocking of outward tools and commands), its setup checked first (only the included bots, and an empty value given here doesn't count), titled "Dry run: <workflow> on <input>". The chain starts at the first included bot. A skipped bot is passed through: its handoff goes straight on to the next bot, and the job lists it as "Skipped in this dry run". A skipped check or stop is left out of its bot's checks for this job. Run-only values fill in for this job only. The window closes and the Jobs page opens at the job.

- [ ] AC15 (2026-12-16, DASH-350, screen map mark 95; how one is added is changed by AC22; a change to the approved DASH-337 board): a check step's panel has **Pick a check**, **Run a command** and **A bot's verdict**. **Pick a check** lists the checks library (bot-checks CHK-007) with a search, grouped **Your checks · From packages · Built in** (each with a count; an empty group says "None yet."). Picking one puts it on the step and shows what it checks, its kind and cost, and its inputs, filled in for this step. A check row opens its step panel (was: the checks window; a stop row still opens it). **If it fails** (Send back · Ask me · Keep going · Stop the job; Send back's **To**) — Keep going is bot-checks CHK-008 and ↑ ↓ / Remove step as drawn.
- [ ] AC16 (2026-12-16, DASH-350, screen map mark 96; John; AC22: its page opens and Add check puts it on): the check step panel's header has **+ New check** (the same name as Settings'), right-aligned across from "Step N / <title>"; the list has no make row. It opens Create over the workflow on the check's ways (lead-workspace CRW-012), "For: <dashboard> — <workflow>, step N". Whichever way makes it, after Save check and Done the new check is on that step (picked, listed under Your checks as "Just made") and in Settings › Workflow checks.
- [ ] AC17 (2026-12-16, DASH-350, mark 97): a workflow's checks travel with it in the team manifest (`checks`, `checkPackages`) and are installed into the library marked "came with <workflow>" (bot-checks CHK-007 AC10).

- [ ] AC18 (2026-12-23, John, screen map mark 99; board approved 2026-12-23): **A bot's checks are in its step.** A long workflow (John's Code Factory: 8 bots, 17 checks, a stop) read as 26 equal steps. Checks folded under the bot, and checks indented under it, were drawn first; John chose the bot's own panel, so the checks are plainly that bot's.
  - **The line is its bots.** A bot's row says **N checks** (**1 check**) at its right, and **⏸ Your OK** when a stop of its waits for you there. No checks: nothing there.
  - **The bot's step panel** is in parts, each in its own box: the bot's details, the limits (Number of tries, Max turns per try; no heading) and **Checks**. No repos list (the earlier board's, taken out): repos are the dashboard's Shared values, and a job's repo is the one a bot picks. Checks has **+ Add a stop for my OK** and **+ Add a check** at its heading's right; both land at the end of the list. Its box is the list of the bot's checks window: drag ⋮⋮ or ↑ ↓, each one's rough cost and time, and where a failed one goes. No checks: "No checks yet: <bot>'s work goes straight on."
  - **The limits** have a line each, its name at the left and − n + at the right. They change settings the bot already has: Number of tries is its checks' tries (1 to 10, in its checks window today; nothing to try again without checks, so it's disabled then), Max turns per try is its own step limit, the same saved number as Edit bot › Model. With none of its own it shows the default (Settings › AI models › Run limits) and **Dash default**; with one, **Use Dash default (N)** takes it off. Neither has a team default, and tries isn't in Edit bot.
  - **The order is the user's**, so quick checks can go before slow or costly ones (CI, a bot's verdict): each starts only when the one before it is through, and work sent back starts again at the first check.
  - **Clicking a check or a stop** opens its settings in the same panel, with **← <bot>** back to the list. Its panel says **<bot> · check 2 of 8**, or **<bot> · stop for my OK**, and **Remove check** / **Remove stop**; removing one goes back to the bot, with Undo on the line. A stop's panel has its name, which the job's approval shows. A bot can have 10 checks and stops; at 10 the add buttons are disabled and say so.
  - **The + on the line** keeps its choices. A check or a stop added there goes to the end of the list of the bot above it; before the first bot, only a bot.
- [ ] AC19 (2026-12-24, John): **The details panel is always the full height**, whatever is in it, and scrolls when what's in it is taller. Its footer (↑ ↓, Remove) is at the bottom. In **Pick a check** the list takes the height that's left.
- [ ] AC20 (2026-12-24, John): **Adding a stop stays on the bot's list.** A stop is added at once and needs nothing filled in, so its row shows in the list, highlighted until something else is picked. No message: its trash (AC21) takes it off. Clicking it opens its name. A check just added is highlighted the same way.
- [ ] AC21 (2026-12-24, John): **A check or a stop can be removed from the bot's list**: a trash icon after its ↑ ↓, with the same Undo as **Remove check** / **Remove stop**, which stay in its own panel. **Pick a check**'s rows have a line between them, as the bot's list has.
- [ ] AC22 (2026-12-24, John): **Nothing is on the bot until Add check.** **+ Add a check** opens a list (search, **Pick a check · Run a command · A bot's verdict**, **+ New check**). Clicking a check opens its own page: what it checks, its kind and cost, its settings (true/false ones are switches), **If it fails**, and **Cancel** and **Add check** at the bottom. **← All checks** goes back to the list and keeps what was filled in; **Cancel** and **← <bot>** leave with nothing added. **Add check** is off until its required settings are filled in; it adds the check with its If it fails (and Send back's To) and goes back to the bot's checks. **Run a command** and **A bot's verdict** have the same Cancel and Add check. A check already on the bot opens its page without the list, with ↑ ↓ and **Remove check** (saving: AC23); to use another check, remove it and add that one.
- [ ] AC23 (2026-12-24, John): **A change to a check on the bot waits for Save.** Its page has **Discard** and **Save**, always there, off until something changes; Save is off while a required setting (or the command) is empty. Save goes back to the bot's checks with that check highlighted. Leaving with unsaved changes (← <bot>, another step, the Workflow itself) asks "Discard unsaved changes?". ↑ ↓ keep them.
- [ ] AC24 (2026-12-24, John): **A package's check is read only on a bot too**, as in Settings › Workflow checks: use it as it is, or **Duplicate** it (the button is on its page). Its settings show as they are; only the ones it leaves blank and can't run without are filled in there. If it fails is still the bot's. Duplicate makes a copy under **Your checks** and shows its page, where every setting can be changed: a new one is added by Add check; on a check already on the bot, the copy takes its place on Save. A bot's own values from before stay as they were. A built-in check's one setting (its keys, how long to wait for CI) can still be changed.
- [ ] AC25 (2026-12-24, John): **The name of one of your checks can be changed on its page here** (a copy's "(copy)" too), as in Settings: saved by Add check or Save, never blank. It's the library's name, so other steps that use it get it too, and the page says how many when there are any. A copy of a package's check says where it came from under What it checks: "Remix of "<name>" from <package>", with who published it for a registry package; renaming keeps that.
- [ ] AC26 (2026-12-24, John): **A check that reads your tracker asks which provider.** Its **Provider** is a list of your providers (Settings › Providers, no Claude connectors: only a bot's AI can use those), never a name to type. When just one is for the service the check is made for (Jira: Atlassian), it's picked already; else Add check and Save wait for a choice. **Provider** and **Cloud id** say which account is yours, so they're this bot's to set on a package's check too, without duplicating it (AC24).
- [ ] AC27 (2026-12-24, John): **A picked step has one highlight: its outline.** No glow around it and no coloured bar on a step's left (every step on the line is a bot, so it said nothing). A bot's name is a little larger than the start and end rows' words.
- [ ] AC28 (2026-12-25, John; approved drawing): **A picked step opens on the line and shows its whole flow.** One at a time; clicking it again closes it (How it runs). The whole step has the picked outline (AC27); the line picked inside it is filled grey. Top to bottom: **Does the work** ("up to N tries"), each check with **If it fails → …**, each stop ("waits for my OK (Telegram)"), then **On success** ("Goes on to <next bot>" / "The job is finished") and **On failure** ("Stops the job"), each with the actions added to it (AC30). A line opens that check, or shows that section in the details. The opened step scrolls to the top of the line; nothing moves when the line fits, or on a click inside it.
- [ ] AC29 (2026-12-25, John): **‹ › beside Edit bot go to the previous and next step** ("Step 7 of 8"), off at the first and last. They only pick a step; ↑ ↓ at the bottom still move it.
- [ ] AC30 (2026-12-25, John): **On success** and **On failure**, each with **+ Add**: **Send me a message** (AC31), **Show it in a widget** (the wiring of Dashboard settings; **+ Add a widget** is in its list), **Tell the lead** (the lead gets the result). The first and last are saved on the bot (`after`: `{ pass, fail }`), apart from its triggers. What the job does isn't a choice here: a pass hands on, a fail stops the job. No "start another bot" (C3).
- [ ] AC31 (2026-12-25, John): **Where a message goes is picked where it's set**: the ways from Settings › Notifications (app-navigation AC22), the default ticked and labelled, more than one allowed. Untouched, it follows the default. **+ Add new** opens "Add a way to reach you" over the Workflow and comes back with it ticked; unsaved changes are kept. The same picker is in a check's Ask me and a stop ("Ask me in").
- [ ] AC31a (2026-12-28, John; approved drawing): **A stop can be approved by a reply** where replies are on (app-navigation AC22a); under Ask me in it says so. **Must be approved in Dash** (off; saved on the stop as `dashOnly`) keeps it to Dash: the message still comes, and a reply changes nothing and is told so. Not on a check: a failed one is sent back or closed in Dash.
- [ ] AC32 (2026-12-25, John): **If it fails says what the choice does**, with the real names and tries (send back to itself or another bot, ask me, keep going, stop the job).
- [ ] AC33 (2026-12-25, John; replaces "Tell me how it went", its always-there message row and **Show the result in**): **The line ends with Workflow complete**, "No actions" under it until you add one ("Messages me on failure · Shows in <widget>"). Picked, it has **On success** and **On failure**, each with **+ Add**: **Send me a message** (AC31's picker; saved on the team as `endActions`: `{ pass, fail }`) and, on success only, **Show the result in a widget** (the last bot's result, the same wiring as Dashboard settings; + Add a Bot results or Bot activity widget is in its list). With no message added, Settings › Notifications still decides, and the panel says what it sends; with one, that job sends one message, not two. Every job also shows in the lead's panel. A workflow of one step has no job: it messages you the same way when it waits for you and when it ends. Chatting with a bot isn't a job ending.
- [ ] AC34 (2026-12-25, John: "this should be a step 1 before even the when it runs step, like Read the brief"; then "the goal in my mind is a prompt ... so why make this more complicated?"): **The line starts with Read the brief**, above What starts a job, with its first line under it. It isn't numbered and can't be moved or removed. Picked, the details have one optional box, **What do you want this workflow to do?**, written like a prompt ("Check my email for important messages."), with Discard and Save; leaving with unsaved words asks first. Every bot in the workflow reads it before its task. It replaces the "<dashboard> brief" window (house rules, done checks, What a bot sees, As a file) and Workflow complete's "Done when these pass" (DASH-316): an older brief's rules and done checks follow its goal in the box. Kept as `workspace.brief.goal`: a dashboard has one workflow; with more than one, each has its own.
  - **Only bots are numbered.** "Step N" counts bots everywhere it shows: the line, the step panel, the bot window ("Step 3 of Fix DASH bugs"), Dashboard settings › Team, Dry run, and Create ("Lands as step N"; a check: "<bot>'s checks"), and where a check is used ("checks Triage"). A job's progress ("Coder · step 5 of 9") still counts what the job runs, checks too.
  - **Dry run** still lists every row with its box; a bot's checks and stops are indented under it.
  - SOUL.md in the bot's step panel is its first two lines, so the checks stay in view; Edit bot has all of it.
  - The rows keep their height and the line scrolls, however long it is.
- [x] AC35 (2026-12-28, John; approved drawings: "make these bot specialty, like a ticket bot"; "these should be deterministic where we can"): **A helper bot has named jobs and runs them with no AI.** Each job is a list of fixed steps (DASH-221), the same every time: **Tickets** moves the ticket to a status, **Version control** makes a working copy, opens the pull request, and merges it and cleans up. Only the helper holds its connection; the bots that do the work have none of it. The names of its jobs are what a workflow relies on, so a helper for another service with the same job names can take its place.
  - Its window has **What it does**, first under The bot: what this is, **Works with** (its connection; "The only bot on this team that has it" when it is), then a card per job: its name, where it's used ("Used: after Triage"), **Edit**, and its steps in words. **+ Add a job** is at the bottom. Its other pages stay. Under its name: "On · No AI · uses <connection> · helps in <workflow>".
  - A job can have choices the step fills in (Tickets: **Status**).
  - It needs no SOUL.md to be saved.
- [x] AC36 (2026-12-28, John: "is that a floating step in the workflow? ... I dont know who is in charge of that"): **A helper's job is a step of its own on the line**: numbered, with the helper's name, a **No AI** tag and its own icon. The same helper can be on the line more than once. It's added with the same **+** as any bot.
  - _(2026-12-29:)_ A helper's commands that came with a package and are off show in **Setup** under the first step that does one of its jobs, and **Review and turn on** turns them on for the helper. The question names every command in full.
  - Its panel: "Step N of M", its name, ‹ ›, **Edit bot** (opens the helper), its sentence, then **What it does here** (one of its jobs), that job's choices, **Works with**; **On success**; **On failure** with **Stop the job** or **Carry on** (noted, its other steps are left out, and the workflow goes on). It has no limits and no checks.
  - A step that didn't do its job says so in the job: "Not done, it's turned off: Moves the ticket to In Progress", "Didn't work, so the job went on without it: …".
  - The team bar counts a helper once, however many steps it does. A dry run that skips a step in the middle goes on from the handoff before it.
  - Each use is saved as its own record, written from the helper whenever either is saved, so changing the helper changes every step that uses it. These records aren't shown as bots anywhere else (Team, the bot lists, a widget's choices). They're paused with their helper, and copied, exported and removed with their workflow.
  - It passes on what it was handed, with what its job adds (the pull request's address). The next AI bot also reads what the bots before it said.
  - Work sent back past a helper's step runs that step again when the job comes forward: an open pull request is used again.
- [x] AC37 (2026-12-28, John: "it's also very hard to read a workflow in plain english"): **The line can be read.** Each step has one plain sentence under its name, changed in a box at the top of its panel (a helper's says what its job does until you write your own). The brief's first sentence is at the top of the line ("The brief. Click to change what you want from this workflow."); with none it still says **Read the brief**. The start says what starts it in words ("Starts when you press Start on a ticket, or when you ask", "Click to change what starts it."), never an event's name.
- [x] AC38 (2026-12-29, John: "if a user wanted a no AI bot how would we go about making one"; drawings `noai-1` to `noai-6`): **Create › Bot asks what kind of bot.** Two cards: **Uses AI** (picked to start; its ways are the same as before) and **No AI** ("Does the same steps every time", free to run). No AI's ways are **Describe it** (Easiest), **Pick the steps yourself**, and the registry, a copy and a file as before.
  - **Describe it:** "What should the bot do?" in the user's words. The Dash Lead writes it once as fixed steps, from what the user's connections can really do (`stepBuilder.draft`). Its answer is checked against each action's own inputs; one that doesn't fit is sent back once with why. **Here's what it will do** shows the name, **Works with**, its first job, each step in words with **Only looks** or **Changes something**, and what's chosen in the workflow. The user asks for a change, edits the steps, tests it or saves it. Nothing is saved before that.
  - **Never a blank the user can't fill** (2026-12-29, John: "not sure what I have to do here, the buttons are disabled"): what's chosen in the workflow always comes with its choices. A value the Dash Lead doesn't know, it asks for. A files connection's folders are looked up, not asked for.
  - **It needs AI every time:** Dash says so and offers the Uses AI way with the same words. A bot that only does half of it is never offered.
  - **Save bot** makes a helper bot (AC35), paused. Where it goes is asked if it isn't known; from a workflow's **+** its step is placed there.
- [x] AC39 (2026-12-29, John: "Yes, build it"): **A helper's steps are edited without code**, in Create and in **What it does › Edit**.
  - Each step is a card: what it does, **Only looks**, **Changes something** or **Runs a command**. Open, it shows its blanks. Each blank says where its value comes from: **Type it**, **From the job**, **From step N**, **Team settings** or **Chosen in the workflow** (its choices are typed here and picked on the workflow's step). Blanks that aren't required are behind "N more you can fill in".
  - **Add a step** lists what the connection can do: **Only looks**, **Changes something**, **On this computer**. An action is under Changes something unless its service says it only looks; unknown is never treated as safe.
  - **Dates** are typed in words ("tomorrow", "in 7 days") and worked out when the step runs: `{date.now}`, `{date.today}`, `{date.in_7_days}`.
  - **What the step before said** is a value too: `{before.answer}`, and `{before.<field>}` for what it handed on.
  - A step or value the editor can't show stays exactly as it is, marked "Edit as code"; opening and saving a job never changes it. The code box stays, behind **Edit as code**.
- [x] AC40 (2026-12-29, John: "Yes, build it"): **A job can be tested** before it's saved or used. Steps that only look run for real. A step that changes something, and every command, stops and shows exactly what it would send; it runs only on **Do it for real**. The steps after it wait. A test starts no job and hands nothing on.
- [x] AC41 (2026-12-29, John: "I wonder if the connection goes down or something is there a wait time to try again … instead of simply failing it outright"): **A fixed step waits and tries again when its connection has a passing problem**: it's down, busy, or didn't answer. At most 3 tries, about 2 then 8 seconds apart (or as long as the service asks), its connection started again first if it stopped. The job's log says "Connection dropped, trying again (2 of 3)". Then **If it fails** applies.
  - A real refusal (a wrong value, not allowed, not signed in) fails at once.
  - **A step that changes something** is tried again only when the request never reached the service. If it may have, it isn't sent twice: the step fails with "This may have gone through. Check before running it again."
  - A command is never tried again by itself.

**DASH-318 (the line came up short), DASH-336:** `workflowModel.lineBots` now starts at the root with the longest chain (not the first root), takes the longest branch at a fork, and matches a link by the bot's id or, when the id changed, by its ref (a ref two bots share counts for neither; a later change to the line writes the link again with the bot's id). Bots off the chain are `outsideBots`. Checked on Dash Test's Code Factory (2026-12-14): none of the three applied there; its line is Triage → Planner → Coder because Reviewer, Plan Reviewer and Tester have no links to the others.

**C3 engine plan (proposed for John, 2026-12-17; not built).** Today the engine runs a bot on its own `schedules` (`electron/bots/BotScheduler.js` register/catchUp, started from `botController.js` at startup, resume, save and pause) and on any `subscriptions` it matches (`eventMatcher.matchSubscriptions` → `botController.handleEvent`: a hand-on runs through `_runEvent`, `action: "run"` through `_triggerAction`). There's no separate store for a team's start: **What starts a job is saved on the first line bot's own `schedules` and outside `subscriptions`** (`workflowModel.withSchedule`, `entryTriggers`, `WorkflowStartsWhen`), and the main process doesn't know which bot is first (`lineBots` / `storedFirst` are renderer-only). So "stop honouring bot-level triggers" needs the start moved first.

- **Who would stop running** (nothing is deleted; their saved triggers stay on the bot):
  - a bot off its team's line with a cron schedule (`schedules[].cron`), e.g. a morning summary or a lead given a schedule (`teamLeads.inWorkflow`);
  - a bot off the line with event subscriptions: widget events, another bot's `failed` (a Reporter, as `botsGuide` suggests), another dashboard's bot finishing, `action: "run"` loops;
  - starter and registry teams whose members carry their own `schedules` / widget `triggers` (`Create/starters.js`, `wireTeam` / `wireWidgets` on install, `teamManifest` import), and bots made through MCP `create_bot` / `update_bot` with schedules or subscriptions;
  - not affected: the first line bot's start (it becomes the workflow's), hand-ons along the line, check verdict bots (`botChecks.checksFlow` → `flowBotHooks.runBot`, trigger `flow`), Run now, tests, dry runs, MCP tasks, the lead asking. `pause` / `resume` / `notify` subscriptions start no run.
- **Steps:**
  1. Move the start: `workspace.workflow.start = { schedules, triggers }` (next to `first` / `byHand` in `dashboardWorkflow.js`); What starts a job reads and writes it; a one-time migration copies the first line bot's schedules and outside subscriptions there (`storedFirst` / `lineBots` / `entryTriggers`, ported to a shared util so the main process can use them). The scheduler and event matcher run the workflow's start for the first step.
  2. A report before the cutover: Dash lists every bot that would stop (the kinds above) in the Inbox, with **Add to the workflow** (it becomes a step), **Make it a check** (on the bot whose work it judges) or **Leave it** (it runs only when asked).
  3. The cutover: the engine stops honouring bot-level `schedules` and run-starting `subscriptions` (a gate in `_run` beside `scheduleOnlyRefusal`, refusing `schedule` / `catch-up` / `event` triggers for a bot that isn't the workflow's start); hand-ons inside the line and `trigger: "flow"` stay. Saved triggers are kept, so undoing the cutover restores them.
  4. Follow-ups: MCP `create_bot` / `update_bot` stop accepting bot-level schedules and run actions (or put them on the workflow); `botsGuide`, BOTS_AND_JOBS.md and TEAM-012 AC6 / TEAM-014 AC12–AC16 are rewritten to this rule; starters and the team manifest carry the workflow start instead of a member's.

## DASH-347: a bot on several teams (2026-12-15)

**Status:** Implemented in the engine (dash-core). Offering it in the UI (the Add bots window listing bots already on another team, the bot window's "On N teams", Settings › Bots & teams) is the screen map's work; until then DASH-334's Add bots window lists only bots that aren't on another team (John, 2026-12-14).

> As a team owner, I want to put a bot I already have on another team, so that both teams use the same bot and a fix to it reaches both.

- [x] AC1: A bot's teams are a list, `bot.teams` (dashboard ids as strings, in the order it joined). `bot.workspaceId` stays, as its first team (null on none), so older readers and saves keep working.
- [x] AC2: A bot saved before DASH-347 (only `workspaceId`) is read as on that one team, and the store writes `teams` on load, once (`BotStore._load`).
- [x] AC3: Adding a bot to another team adds membership: the same bot, no copy (`BotStore.addToTeam`, `botController.addBotToTeam`, or `bots.save({ id, teams })`). A lead or a Dash team bot can't join another team (the save says "<lead> leads one team, so it can't join another.").
- [x] AC4: Removing a bot from a team removes only that membership (`BotStore.removeFromTeam`, `botController.removeBotFromTeam`, the Workflow's Remove from team). On no team it's unassigned, never deleted. A deleted dashboard takes its bots off its team; one still on another team isn't paused.
- [x] AC5: A run is for one team: the team asked for, its job's team, or the team whose event started it, else its first team. The bot runs as it is on that team: that team's settings and shared values, brief, memory, budget, tool sources and events, and the session it keeps there. Its own setup (instructions, skills, tools, model, cap, its own settings) is the same on every team.
- [x] AC6: What a bot keeps between jobs stays per team: its job and chat sessions (`bot.teamSessions[team]` for every team but its first; its first team's stay in `session` / `chatSession`). Team memory was already per dashboard. Reset memory clears every team's.
- [x] AC7: A bot hears events from each of its teams (`eventMatcher`) and its events carry the team it ran for; its run record says which team it ran for (`run.workspaceId`).
- [x] AC8: A team's export (and publish) carries every bot on it, a bot on several teams included; no team ids travel. Installing it makes a bot on the new team. A profile carries each bot's teams (the file's dashboards mapped to this computer's); sessions stay on this computer.
- [x] AC9: Every engine and renderer list of a team's bots reads membership: `isOnTeam` / `teamOf` (electron/bots/teams.js) and `isOnTeam` / `botTeamIds` / `botsOnTeam` (src/Components/Bots/teamUtils.js). MCP `list_bots` lists a bot once, on the first listed team it's on, with `teams: [{ id, name }]`.

**Implementation notes:**

- `electron/bots/teams.js`: `teamIdsOf`, `isOnTeam`, `asTeamMember` (the bot as it is on one team: `workspaceId` and sessions that team's), `runTeamOf`, `teamsAfterPatch` (an explicit changed list wins; a `workspaceId` the bot is already on — a team view saved back — changes nothing; another team moves it, replacing its first; null unassigns it), `rekeySessions`, `teamOf` (team views), `unassignTeam`, `onFirstOf`, `namedTeamsOf`.
- `electron/bots/BotStore.js`: migration on load, `addToTeam`, `removeFromTeam`, `saveSession(…, workspaceId)`; `teamSessions` can't be set by a save, like `session`.
- `electron/bots/runTeam.js` (`BotRunner._withTeamValues`): the run's bot as it is on `opts.workspaceId`, its team's values filled in.
- `electron/controller/botTeamMethods.js`: `addBotToTeam` / `removeBotFromTeam`, and the helpers `_run` uses to settle a run's team (its job's) and keep it for `activeRuns` and the budget gate.
- Renderer: `teamUtils.js` `botTeamIds`, `isOnTeam`, `asTeamMember`, `botsOnTeam`, `teamsWith`, `teamsWithout`; `groupBotsByTeam` and the Bots page's teams list a bot under each team it's on.
- **Not in this ticket:** per-team placement for a bot's own schedules and triggers (a schedule runs it for its first team; a trigger filtered to one dashboard's widget still fires only there); a bot can't run for two teams at the same time (one run per bot); renaming a bot's first team via MCP `update_bot`'s team moves only its first team. No IPC channel was added: the renderer adds and removes membership with `bots.save({ id, teams })`, and `bots.run(id, prompt, continue, { workspaceId })` runs a bot for one of its teams (a team's Run now passes its team, `teamRun.runTeam`; dash-electron's `BOTS_RUN` handler passes it on).

## Out of Scope

- Multi-user, shared, or cloud-hosted teams
- Leads acting on other dashboards' teams
- A team marketplace separate from the existing registry
- Automatic team creation from usage patterns

---

## Implementation Phases

### Phase 1: Teams you can talk to (P0)

**Stories:** TEAM-001, TEAM-002, TEAM-003, TEAM-004

**Deliverables:**

- [x] Team model, Bots tab in Dashboard Config, + New bot in the Activity panel _(the Activity panel and its + New bot were later replaced — TEAM-001 AC5, TEAM-015)_
- [x] Lead auto-creation (idle), read-only team tools, Ask the lead
- [x] `list_teams` / `ask_team_lead` on the Dash MCP server

### Phase 1.5: Bots view (P1)

**Stories:** TEAM-011

**Deliverables:**

- [x] Dashboard | Bots switch; full-stage team list + selected bot (Conversation / Activity / Settings) _(the selected bot is now the bot page, NAV-016)_
- [x] `bots.getRuns`; run prompt + tool-call summary stored (sealed) for conversations; reply to continue
- [x] Bot Activity side panel slimmed to a global monitor; Dashboard Config › Bots → summary + Open in Bots view _(the panel is now the Bots contacts panel, TEAM-015)_

### Phase 1.6: Team diagram (P1)

**Stories:** TEAM-014

**Deliverables:**

- [x] Slice 1: shared BotAvatar in the Bots view list; Diagram / List switch; org chart with event lines from subscriptions; selection + side summary; detail beside the diagram; Needs approval badge
- [x] Slice 2: drag-to-wire handles, event popover (add / edit / remove), subscription `note` in the event prompt, loop warning

### Phase 2: Grow, share, and install teams (P1)

**Stories:** TEAM-005, TEAM-006, TEAM-007, TEAM-008

**Deliverables:**

- [x] `propose_bot` and the prefilled bot form _(built, then superseded 2026-10-20 by the lead's hand-off to the Dash team — TEAM-005)_
- [~] `.team.json` schema, Export team, publish _(partly — see TEAM-006)_
- [~] Team install (review, shared variables, grouped access review, role wiring) _(partly — see TEAM-007)_
- [~] Team pause, budget, remove; Activity grouping _(team budget built; the rest open — see TEAM-008)_

**Depends on:** bot-factory US-026, US-027, US-029

### Phase 3: Evolve teams (P2)

**Stories:** TEAM-009, TEAM-010

---

## Testing Requirements

### Unit Tests

- [ ] Team membership from `workspaceId`; move in/out; dashboard delete/duplicate rules
- [ ] Lead creation rules (one per dashboard, turn off, global setting)
- [ ] Team tools scoped to the lead's own dashboard; data fenced as untrusted
- [ ] Manifest validation; role → bot resolution; wiring rewrite to `bot:<ref>[<botId>].<event>`
- [ ] ~~`propose_bot` drafts only use existing providers and catalog events~~ _(superseded: no drafts since Phase 2c-2; the lead's hand-off is tested in `electron/bots/handoff.test.js`)_

### Integration Tests

- [ ] A never-engaged lead makes zero model calls across schedules and events
- [ ] Export → install round-trip preserves wiring by role
- [ ] Team pause stops every member at the gate; team budget auto-pauses

### E2E Tests

- [ ] Install a 3-role team into a new dashboard, complete setup, trigger the chain, see the Reporter's approval
- [ ] Ask a lead about its team (in its chat, or through Dash's MCP `ask_team_lead`) and get its answer _(was: ask the Assistant — retired)_
- [ ] Bots view: switch to Bots, pick a member, run it with a prompt, reply to continue, approve inline, see the run in Activity, edit and save in Settings

### Manual Testing

- [ ] Bots view: the composer stays pinned while a long conversation scrolls; "↓ New messages" appears when scrolled up
- [ ] Bots view at narrow widths (team list collapses to a picker)
- [ ] Lead introduction is clear and dismissible _(no intro card since Phase 2a — TEAM-002 AC3)_
- [ ] "Add a bot for me" to a lead ends in **Plan this with the Dash team**, and Create plans a sensible bot for that dashboard _(was: a reviewable draft)_
- [ ] Access review for a team is understandable at a glance

---

## Revision History

| Version | Date       | Author | Changes                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------- | ---------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1.0     | 2026-10-01 | John   | Initial draft                                                                                                                                                                                                                                                                                                                                                                                                |
| 1.1     | 2026-10-01 | John   | Resolved the six open questions (proposed answers accepted)                                                                                                                                                                                                                                                                                                                                                  |
| 1.2     | 2026-10-02 | John   | Added TEAM-011 Bots view (from the approved mockup)                                                                                                                                                                                                                                                                                                                                                          |
| 1.3     | 2026-10-02 | John   | TEAM-011 B2 (Bots view UI) implementation notes                                                                                                                                                                                                                                                                                                                                                              |
| 1.4     | 2026-10-02 | John   | TEAM-011 gaps closed (triggers, approvals, next steps, guard)                                                                                                                                                                                                                                                                                                                                                |
| 1.5     | 2026-10-02 | John   | TEAM-004 implemented (slice 2b: Assistant ↔ team leads)                                                                                                                                                                                                                                                                                                                                                      |
| 1.6     | 2026-10-02 | John   | TEAM-005 5a: lead drafts bots (propose_bot, Drafts in Bots view)                                                                                                                                                                                                                                                                                                                                             |
| 1.7     | 2026-10-03 | John   | TEAM-005 5b: Accept suggestions, Review draft link; Implemented                                                                                                                                                                                                                                                                                                                                              |
| 1.8     | 2026-10-03 | John   | Answer bubbles; leads see their current drafts                                                                                                                                                                                                                                                                                                                                                               |
| 1.9     | 2026-10-03 | John   | Text before/after a tool call no longer runs together                                                                                                                                                                                                                                                                                                                                                        |
| 1.10    | 2026-10-03 | John   | Dashboard Config restyle slice 1 (frame + list tabs)                                                                                                                                                                                                                                                                                                                                                         |
| 1.11    | 2026-10-03 | John   | Dashboard Config restyle slice 2 (card tabs, WidgetGrantRow)                                                                                                                                                                                                                                                                                                                                                 |
| 1.12    | 2026-10-06 | John   | Added TEAM-013 (message a lead directly from the Assistant)                                                                                                                                                                                                                                                                                                                                                  |
| 1.13    | 2026-10-06 | John   | TEAM-013 slice 1 implemented (picker, direct send, context)                                                                                                                                                                                                                                                                                                                                                  |
| 1.14    | 2026-10-06 | John   | TEAM-013 slice 2 (@ shortcut); TEAM-013 Implemented                                                                                                                                                                                                                                                                                                                                                          |
| 1.15    | 2026-10-08 | John   | Added TEAM-014 team diagram (from the approved mockup)                                                                                                                                                                                                                                                                                                                                                       |
| 1.16    | 2026-10-08 | John   | TEAM-014 slice 1: diagram, summary, detail beside, list avatars                                                                                                                                                                                                                                                                                                                                              |
| 1.17    | 2026-10-08 | John   | TEAM-014 slice 2: drag to wire, trigger notes; Implemented                                                                                                                                                                                                                                                                                                                                                   |
| 1.18    | 2026-10-20 | John   | Consolidation 2c-2: TEAM-005 drafts superseded by the lead's hand-off to the Dash team                                                                                                                                                                                                                                                                                                                       |
| 1.19    | 2026-10-21 | John   | Consolidation 4a: TEAM-015 AC9 — the open dashboard's lead and the Dash team pinned                                                                                                                                                                                                                                                                                                                          |
| 1.20    | 2026-10-22 | John   | Consolidation 5: reconciled with the code — "Where things are now"; Assistant, Settings › Bots, drafts, removed components and the Ask box marked superseded; TEAM-005 drafts moved to Appendix: history; phase boxes ticked                                                                                                                                                                                 |
| 1.21    | 2026-11-09 | John   | Added TEAM-017: built-in instructions + the user's own (Implemented)                                                                                                                                                                                                                                                                                                                                         |
| 1.22    | 2026-11-09 | John   | TEAM-017: a lead renames with its dashboard; built-in text re-read when opened                                                                                                                                                                                                                                                                                                                               |
| 1.23    | 2026-11-10 | John   | Add bot, Find in registry and Import team moved to Create (lead-workspace "Make it in Create"); a single bot can install on no dashboard                                                                                                                                                                                                                                                                     |
| 1.24    | 2026-11-10 | John   | TEAM-014: the diagram shows the dashboard's widgets; drag a bot to a widget to show what it sends (team-dashboards TD-009)                                                                                                                                                                                                                                                                                   |
| 1.25    | 2026-11-13 | John   | TEAM-012 look (approved mockup "Bot widgets that look like Dash"): Bot results reads the answer as its structure (answerShape: lead line, one row per item with its action badge, short answers said large), status badge + icon actions, approvals answered in the widget, running step + Stop, failure with Try again, compact face in small cells; Bot activity grouped by day with status icons          |
| 1.26    | 2026-11-21 | John   | DASH-32: approvals over MCP — get_task_status "needs" + approvals, answer_approval (off by default), "Wait for approvals up to" per team (Implemented)                                                                                                                                                                                                                                                       |
| 1.27    | 2026-11-27 | John   | DASH-136: settings belong to bots — declared and kept per bot, filled into its run, grouped by bot at install, reported per bot by the setup check; team settings kept as they were                                                                                                                                                                                                                          |
| 1.28    | 2026-11-27 | John   | TEAM-014 / DASH-139: readable diagram — work order, stacked handoffs, failure routes on cards, Lines toggle, helpers lane, widgets hidden by default, and the selected bot's connections panel                                                                                                                                                                                                               |
| 1.29    | 2026-11-27 | John   | DASH-126: "What it can do" in the selected bot's panel — files and shell with its folders, what it asks you before, commands, each provider's allowed tools, the always-blocked list (`canDoView`)                                                                                                                                                                                                           |
| 1.30    | 2026-11-27 | John   | DASH-135: the tracker setting type — where a bot's tickets come from (Jira / GitHub Issues / Linear / None) with pickers, a connection row, a preview and Jira's Advanced JQL; checked by setup                                                                                                                                                                                                              |
| 1.31    | 2026-11-27 | John   | DASH-119: a team's setup status — badge on the tree row and Bots view header, "This team can't take work yet" banner, "Needs setup" on cards, Run now says why it can't start                                                                                                                                                                                                                                |
| 1.32    | 2026-11-27 | John   | DASH-118: Team setup in the Bots view header (opens the team page at its setup), team actions under ⋯, install copy names where settings are, a fresh install lands on the team's setup                                                                                                                                                                                                                      |
| 1.33    | 2026-11-27 | John   | DASH-120: "Set up this team" checklist at the top of the team page (bots' required settings edited in cards, Check setup with Go to it, repo checks, self-test); "How jobs run" with its two switches                                                                                                                                                                                                        |
| 1.34    | 2026-11-27 | John   | DASH-121: Run self-test waits for a passing Check setup, checks again, then opens its job; the item field's hint comes from the package; the setup status counts an untested change                                                                                                                                                                                                                          |
| 1.35    | 2026-11-27 | John   | DASH-128: one save model on the team page (one unsaved bar for the bots' cards and the team's settings); leaving with unsaved settings asks "Discard unsaved changes?"                                                                                                                                                                                                                                       |
| 1.36    | 2026-11-27 | John   | DASH-130: install dialog in theme colours, Required marks and bot initials, "Install, fill in later" / "Install and open Set up"; clickable PR links in the repo checks                                                                                                                                                                                                                                      |
| 1.37    | 2026-11-27 | John   | DASH-125: Check setup lists the commands that came with a package and are off, with one "Review and turn on"; a job waiting on one says its command ("Turn on npm test")                                                                                                                                                                                                                                     |
| 1.38    | 2026-11-27 | John   | DASH-129: copy for installers — settings say what they're for, "Show how bots use it" hides {name}; the standard handoff's format under Learn more, and on at install for packages that declare it                                                                                                                                                                                                           |
| 1.39    | 2026-11-27 | John   | DASH-119 follow-up: the Bots switch's count says what it counts and for whom, opens that bot, and a failure dismissed in Bot notifications leaves it                                                                                                                                                                                                                                                         |
| 1.40    | 2026-11-27 | John   | DASH-118 follow-up: the team ⋯ menu (and every Manage ⋯ menu) flips to stay inside the window                                                                                                                                                                                                                                                                                                                |
| 1.41    | 2026-11-27 | John   | DASH-165: a handoff can say "status": "failed"; checks fail on a missing workspace; a self-test with a failed step never passes; Run the job again from its first bot                                                                                                                                                                                                                                        |
| 1.42    | 2026-11-28 | John   | DASH-170, DASH-169: job numbers (#N) everywhere a job shows, Jobs list by start time only; job rows without the bot chain                                                                                                                                                                                                                                                                                    |
| 1.43    | 2026-12-15 | John   | DASH-334 (screen map marks 16, 52–56): Dashboard settings › Team (NAV-016 AC18); TEAM-008 budget per period (AC2 note, AC5 Each bot this period)                                                                                                                                                                                                                                                             |
| 1.44    | 2026-12-15 | John   | DASH-337 (screen map marks 57–62, call 5 A): How it runs gets Stop and ask me before (AC10); Test opens the Test panel (AC11); the Team setup sheet retires and its controls move (AC12); This team can't take work yet and Resume replace Go live (AC2, AC13)                                                                                                                                               |
| 1.45    | 2026-12-15 | John   | DASH-337, the owner's call: no test item or test job on the Workflow. Test becomes **Setup · Ready / N to fix**; the Setup panel lists each step's bot and each thing it needs, checked on its own, fixes open the app's own create/edit place (AC2, AC11–AC13). Resume: "Fix setup first". Guided dry run: DASH-349                                                                                         |
| 1.46    | 2026-12-15 | John   | DASH-349: Dry run (AC14): a centered window to pick the steps and give each what it needs; a test job from the first included bot, skipped bots passed through, run-only values                                                                                                                                                                                                                              |
| 1.47    | 2026-12-16 | John   | DASH-337: the standard handoff is always on (AC10; TEAM DASH-101/120/129 notes): How it runs and How jobs run lose the "Bots pass work in a standard format" row; the engine and MCP refuse off; a saved off reads as on; `strictBots` keeps the old strict default                                                                                                                                          |
| 1.48    | 2026-12-16 | John   | DASH-337: TEAM-008 AC6, the budget is the workflow's (stored per workflow, a team's budget and spend migrate onto its workflow `main`); Budget… stays in How it runs                                                                                                                                                                                                                                         |
| 1.49    | 2026-12-17 | John   | DASH-347: a bot can be on several teams, a member, not a copy (decision 2026-12-11; `bot.teams`, migration, per-team run context and sessions)                                                                                                                                                                                                                                                               |
| 1.50    | 2026-12-17 | John   | DASH-338: C3 decided (a bot runs as a step, a check or when asked); TEAM-018 AC4 note and the engine plan (not built)                                                                                                                                                                                                                                                                                        |
| 1.51    | 2026-12-20 | John   | DASH-348: bot and team packages carry no model or model source, only the bot's style (effort); installs follow the user's Settings › AI default; older packages' models are ignored                                                                                                                                                                                                                          |
| 1.52    | 2026-12-23 | John   | Screen map mark 99 (approved): TEAM-018 AC18, a bot's checks and stops are in its step panel and only bots are numbered                                                                                                                                                                                                                                                                                      |
| 1.53    | 2026-12-24 | John   | TEAM-018 AC19 (the details panel is always the full height) and AC20 (adding a stop stays on the list) and AC21 (remove one from the list; lines in Pick a check) and AC22 (a check is added by Add check, from its own page) and AC23 (Save and Discard on a bot's check) and AC24 (package checks are read only; Duplicate) and AC25 (name a check; its credit) and AC26 (pick a tracker check's provider) |
| 1.54    | 2026-12-25 | John   | TEAM-018 AC28–AC33: a step opens and shows its flow, ‹ › between steps, pass and fail actions, where messages go, what If it fails does, messages when a job ends                                                                                                                                                                                                                                            |
| 1.55    | 2026-12-28 | John   | TEAM-018 AC35–AC37: helper bots with named jobs and no AI, their steps on the line, and a sentence per step |
| 1.56    | 2026-12-29 | John   | TEAM-018 AC38–AC41: making a No AI bot, editing its steps without code, testing a job, and waiting to try again |
| 1.57    | 2026-12-31 | John   | DASH-371: Other computers — computers the user chooses on the home network can ask team leads questions, each with its own key; off by default |

---

## Appendix: history

Retired text kept for the record. Each piece is replaced by what its story's status says.

### TEAM-005 drafts (superseded 2026-10-20 by the lead's hand-off)

**Acceptance Criteria (retired):**

- [x] AC1: The lead's `propose_bot` tool produces a **draft**: name, instructions, providers and tools (from the user's existing Dash providers only), schedule, and event subscriptions (from the picker's catalogs, never invented event names).
- [x] AC2: A draft is never saved or run by the lead. It opens the bot form prefilled (with Bot Builder's Chat pane when available, bot-factory US-017), with the lead's reasoning shown, for the user to edit and **Save**.
- [x] AC3: Tools in the draft appear as **pending suggestions** the user accepts individually (bot-factory US-017 AC5). Saving the bot doesn't grant tools beyond what the user accepted; runtime approvals still apply.
- [x] AC4: If the request needs a provider the user doesn't have, the draft says so and links to Settings › Providers (or the capability ladder, bot-factory US-025). It never installs anything.
- [x] AC5: The AI Assistant can trigger the same flow ("ask the Sales lead to add a bot that…"). The draft still opens for the user's review.

**Edge Cases:**

- Request duplicates an existing member → the lead points to that bot and offers to adjust it instead.
- Request would wire bots into a loop → the draft is flagged with the chain the loop guard would refuse.

**Implementation notes (5a, 2026-10-02):**

- The lead gets two tools: **`team_providers`** (the user's providers — name, type, tool names; nothing secret) and **`propose_bot`**. Its instructions say to check providers, draft with propose_bot, and never claim a draft is created; earlier generated instructions upgrade automatically (a history of earlier "action" sentences).
- **`electron/bots/botDrafts.js`** builds the draft: providers matched by name, else by type ("gmail" → each Gmail provider); tools filtered to what the provider has (or marked "couldn't check"); schedule kept only if croner parses it; event triggers only to this team's bots' completed/failed events; a duplicate name is flagged; short `needs` → missing providers (with the user's available providers listed back to the lead), longer ones → notes. The draft's own providers/tools are **empty** — suggestions only (so AC3's "nothing granted beyond what the user accepts" holds; one-click Accept is 5b).
- Drafts live in memory (10 per dashboard), broadcast `bot-drafts-changed`, and are listed/dismissed over IPC. Not kept across restarts.
- Bots view: a **Drafts** section; opening one shows the new-bot form prefilled under a **DraftBanner** (reasoning, suggestions, missing providers → Settings › Providers, notes, left-out items, duplicate warning). Create saves a real bot and removes the draft; Discard draft removes it.
- AI Assistant: `ask_team_lead` adds "Draft '<name>' is waiting for the user's review…" when the lead drafted during the ask.
- Widget events can't be validated in the main process (their catalog lives in the renderer), so 5a drafts only trigger on team bots' events; users add widget triggers in the form.
- Loop edge case: a brand-new bot can't be in a loop yet (nothing subscribes to it), so no check is needed at draft time.

**Implementation notes (5b, 2026-10-03):**

- **Accept in the form:** `BotDetail` takes the draft's `suggestions`. A suggested provider that's still off shows "Suggested by the lead", its tools, and **Accept** (turns the provider on with exactly the suggested tools) — or **Accept (all tools)** when its tools couldn't be checked. **Accept all suggestions** sits at the top of Providers. Nothing changes until the user clicks; Save still only grants what's ticked.
- **Review draft** under the lead's answer that produced it: answer turns keep their run's start/end, and a draft from that lead created in that window is linked. Saved or discarded drafts no longer show.
- `needs` cleanup: bracketed text and a trailing "provider(s)" are dropped before the 40-character note cutoff ("Microsoft Teams provider (to post the summary)" → missing "Microsoft Teams").
- **Follow-ups — both done (2026-10-03):** `team_list_bots` now lists drafts awaiting review (and the lead is told to check before saying one is waiting); answers show in a chat bubble. The last nit is fixed too: text a bot wrote before and after a tool call was joined without a space ("prefer.Done"); it now starts a new paragraph after a tool call (`appendAnswerText`, in `electron/bots/answerText.js` and its mirror `src/utils/answerText.js`) in the run record, the `completed` event, and the live stream. Answers saved before the fix are unchanged. Originally: (1) a lead can't see whether its earlier drafts still exist — continuing an old conversation, it may say a draft is waiting when it was already saved/discarded; listing current drafts in `team_list_bots` would fix it. (2) Show the lead's (and bots') answers in a chat bubble like the user's messages, so it's clear who's talking.
