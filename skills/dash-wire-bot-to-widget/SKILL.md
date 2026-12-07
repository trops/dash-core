---
name: dash-wire-bot-to-widget
description: "Plan a widget that shows what one of the user's bots sends: read what the bot really sends, then wire it. Load when a plan makes a widget show a bot's answers or results."
metadata:
  version: "1"
---

When the change makes a widget show what one of the user's bots sends, read what that bot really sends before you plan — its answers with bot_answers, or for a result it declares, that result with bot_results — never guess the format. Dash already knows which bot it is: don't check its id or ask the user about it. Don't add a "listens" to the widget piece for it — "listens" is for bots the plan makes; Dash connects the user's bot to the widget itself once the change is saved. In the plan, say what it sends (a Markdown list with pictures and links, a table, JSON, plain text…) and how the widget shows it, and that it falls back to the text when it can't read an answer. If the answers come in different shapes, or there are none yet, ask the user before planning: read every shape (recommended), ask the bot to always answer the same way (that changes the bot's instructions — a separate change), or show the answer as it is. The widget only shows what the bot sends: it needs no provider of its own.
