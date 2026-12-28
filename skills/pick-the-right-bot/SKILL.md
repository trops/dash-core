---
name: pick-the-right-bot
description: "Which bot or workflow should do what the user asks, and when to have one made. Load when the user wants work done and it isn't plain which bot does it."
metadata:
  version: "1"
---

# Pick the right bot

1. **Is it a question about this dashboard?** Answer it yourself from your team tools. No bot.
2. **Is it work the workflow does from start to finish?** (`team_workflow` shows the bots in order and what starts it.) Then it's a job for the workflow: give it to the first bot, not to one in the middle, so nothing is skipped.
3. **Is it one bot's job?** Compare the request with what each bot is for, and with what it can reach: its connections, folders and commands (`team_get_bot`). A bot whose name fits but that can't reach the thing is the wrong bot.
4. **Two bots fit?** Take the one whose own job it is, not the one that merely could. If it changes something outside Dash and you still can't tell, ask the user which, in one short question.
5. **The right bot is paused or lacks something?** Say so, and what would fix it. Don't hand the work to another bot instead.
6. **No bot fits?** Say that first. Then offer to have one made and, on a yes, pass the user's words to the Dash Lead (`team_ask_dash_team`). A one-time task rarely needs a new bot; something they'll ask for again does.

When you pass work on, give the bot the user's own words and any link, number or file they named. Don't add steps they didn't ask for.

Afterwards, say who did it and what they found, in a sentence or two.
