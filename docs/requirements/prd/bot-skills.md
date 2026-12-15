# PRD: Bot skills

**Status:** In Progress (phases 1-4 on epic/DASH-267-bot-skills)
**Last Updated:** 2026-12-06
**Owner:** John Giatropoulos
**Related PRDs:** [bot-factory](bot-factory.md), [bot-teams](bot-teams.md), [bot-checks](bot-checks.md)
**Jira:** epic DASH-267; phases DASH-268 (core), DASH-269 (Settings › Skills), DASH-270 (Skill in Create), DASH-271 (trim + measure), DASH-272 (Save as skill), DASH-273 (suggested skills)

---

## Executive Summary

A **skill** is reusable know-how (a procedure, a format, reference notes) that a bot loads **only when it needs it**. Skills replace copied blocks of bot instructions, so prompts get smaller and the same procedure is written once for many bots and teams.

---

## Context & Background

### Problem Statement

Everything a bot knows lives in `bot.instructions`, and all of it goes into every run.

- The Dash team Planner's built-in prompt is about 4.7k tokens per run. About 1.4k of those apply only to some requests.
- A real user's 57 bots carried 87k characters of instructions.
- The same procedures were copied by hand and then drifted apart: hand-off rules in 5 bots, git/PR steps in 6, a repo map in 4.

### Current State

Bots had no skills on purpose. The Claude engine leaves out the SDK's `Skill` tool, because skills can pre-approve tools. The tool-loop engine has none.

---

## Decisions (John, 2026-12-06)

1. The feature is called Skills.
2. **Every skill is loaded on demand. There is no always-on mode.** Text that every run needs stays in the instructions, and facts stay in team values.
3. Today's instructions are trimmed onto skills; tests prove the runs still pass, and the token savings are measured.
4. Skill becomes an asset in Create, next to dashboard, widget, bot and theme.
5. Dash suggests skills from repeated fail-then-succeed patterns, and the user approves each one.
6. Registry publishing comes later.

---

## User Stories

### SKL-001 — A skill file (phase 1)

As a user, I want a skill to be a folder with a `SKILL.md` in the open Agent Skills format, so that skills from other tools work in Dash and mine are plain files.

**Acceptance criteria:**

- [x] `name`, which matches the folder, and `description` are required. `metadata.version` and `metadata.dash-needs` are optional.
- [x] The body may be at most 8 KB for my skills and 32 KB for built-in ones. A skill that breaks a rule is listed with its problem and never loaded.
- [x] Fields that grant tools elsewhere (`allowed-tools`, `hooks`, `model`, …) are ignored and reported.

### SKL-002 — Attach and load on demand (phase 1)

As a user, I want to give a bot or a team skills that the bot loads only when it needs them, so that its prompt stays small.

**Acceptance criteria:**

- [x] `bot.skills` and `teams[ws].skills` hold skill names.
- [x] The run's prompt lists each attached skill's name and description, and nothing more. A bot with no skills gets exactly the prompt it got before.
- [x] `use_skill` returns the body with team values filled in. `read_skill_file` returns one file, fenced to the skill's folder. Both are auto-allowed.
- [x] Both engines work. The SDK `Skill` tool stays off. A skill never adds tools.
- [x] The job log shows each load with its name, version and hash. A run keeps the version it loaded first.
- [ ] (2026-12-15, DASH-334, screen map mark 80) A team skill can be **Always load**: `teams[ws].skillsAlways` holds the names (only skills the team has). Every bot on the team but its lead gets their text in every run's prompt, like its own `alwaysSkills` (`skillTools.alwaysSkillNames(bot, team)`); Settings › Skills marks that team's entry `always`. `skills.setTeamSkills(workspaceId, names, always)` sets both; `always` left out keeps the ones set that are still on the team. A skill taken off the team, or deleted, leaves `skillsAlways` too. Set on Dashboard settings › Team › Team skills (app-navigation NAV-016 AC18). _(Replaces the unreleased on/off `skillsOff` of the same day.)_

### Later phases

The phase tickets hold the details:

- Settings › Skills (DASH-269)
- Skill in Create (DASH-270)
- Trim and measure (DASH-271)
- Save as skill and the duplicate finder (DASH-272)
- Suggested skills (DASH-273)

---

## Implementation notes

- Code: `electron/skills/` (`skillFormat.js`, `skillLibrary.js`, `skillTools.js`). The wiring is in `botController._resolveTools` and `_callTool`, plus `skillCache` per run in `BotRunner`.
- Built-in skills live in `skills/` (shipped in the npm package):
  - `dash-check-authoring`
  - `git-pr-workflow`
  - `jira-ticket-work`
  - `handoff-and-results`
- Version freeze is per run. A later bot in the same job loads the version current at that time.

### Trim and measure (DASH-271)

The Planner's rules for a change to one widget and for a widget that shows a bot are built-in skills now (`dash-change-widget`, `dash-wire-bot-to-widget`), word for word. Its always-on text went from 18,708 to 17,014 characters.

Rules for themes and new bots stay in the prompt. In Dash Test, moving them made bot plans cost a whole extra step, about 9k tokens, because loading a skill re-sends the prompt. A skill saves tokens only when most runs don't need it.

Dash Test runs, before → after:

| Request   | Before (tokens) | After (tokens) |
| --------- | --------------- | -------------- |
| Theme     | 21,365          | 21,206         |
| Bot       | 10,595          | 10,269         |
| Dashboard | 34,126          | 33,905         |

The plans were the same. The full report is in Task Management `dash/skills/TRIM-REPORT.md`.

The skill list now tells a bot to load a skill in the same step as its first other tool calls.
