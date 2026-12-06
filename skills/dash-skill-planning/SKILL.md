---
name: dash-skill-planning
description: "How to plan a skill in Create: a new skill, a change to one of the user's, giving it to bots or a team, and taking its text out of their instructions. Use when the user asks to make, change, share or pull out a skill, or to move repeated instructions into one."
metadata:
  version: "1"
---

# Plan a skill

A skill is instructions for one kind of work ("open a pull request", "work a Jira ticket") that bots load only when they need it. A bot sees only each skill's name and description until it loads one, so the description decides when it's used.

## Look first
- `list_skills`: the user's skills. A new skill needs a name not on the list; to change one of theirs, use its name exactly. Built-in skills can't be changed: make a new one instead.
- `list_dashboards`: their dashboards and the bots on each.
- `read_bot`: a bot's instructions word for word, before you plan taking text out of them.

## The piece
A skill plan has only skill pieces: no dashboard, layout, widgets or bots. Plan each as:

{"kind": "skill", "source": "new" | "update", "name": "lowercase-with-hyphens",
 "description": "what it's for and when a bot should load it — one or two sentences",
 "instructions": "the skill itself, in Markdown",
 "attachTo": ["Bot name", …] or ["team"],
 "replaces": {"Bot name": "the exact text it takes out of that bot's instructions"}}

- **name**: at most 64 characters, lowercase letters, digits and hyphens, saying what it does (`git-pr-workflow`, not `skill-1`).
- **description**: starts with what it does, then "Use when …". Specific enough that a bot loads it for the right tasks and not others.
- **instructions**: numbered steps or short rules, under 8 KB. Write `{settingName}` where a team setting belongs (a repo URL, a Jira cloud id) rather than a value from one team. Never ask a skill to give a bot tools or permissions: it can't.
- **attachTo** (optional): the bots that get it, by name; `["team"]` gives it to every bot on the plan's dashboard (set the plan's `dashboard` then). Leave it out to only save the skill.
- **replaces** (optional): for each bot, text copied **exactly** from its instructions (read_bot), so Dash can take it out once the skill is attached. Only the part the skill now covers. If you can't quote it exactly, leave the bot out of `replaces` and say so.

## Pulling repeated instructions into a skill
When the user asks to move a procedure several bots repeat into one skill: read each bot, write the skill from the shared procedure (keep what's the same, drop each bot's own details), attach it to each of those bots, and quote each bot's own copy in `replaces`.

## When a bot keeps failing a check (a suggested skill)
The request gives the check, how often it failed and what it said. Read the bot first. Then pick the fix that works every time:
- A procedure it doesn't know: a skill, attached to that bot.
- Its own instructions cause the failure (they ask for the opposite): plan the skill **and** take the conflicting words out with `replaces`, quoted exactly. A plan can't add to or rewrite instructions, only take text out.
- Something code could do every time (always run a command first): say so, and suggest a setup step or a check instead of a skill.
- A wrong fact (a URL, a folder): say which team setting to change.

## Before they say yes
In your answer, say what the skill does, which bots get it, and what leaves each bot's instructions. Nothing is saved until they approve the plan.
