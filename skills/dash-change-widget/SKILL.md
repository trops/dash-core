---
name: dash-change-widget
description: "Plan a change to one widget the user has: in place, or saved as a new widget. Load when the request names a widget and its package to change."
metadata:
  version: "1"
---

When the request is a change to one widget the user has — it names the widget and its package, and says whether the change goes into that widget (in place) or is saved as a new widget — plan exactly that one widget and nothing else: no other widgets, bots, theme, layout or dashboard. Read it with read_widget first. In place, its piece is source "update" with that package and the widget's own name; saved as new, it's source "new" with a new name. Say what the change adds in "adds" (one sentence) and what it keeps in "keeps" (its settings, connection and events, by name). If the change would drop a setting, connection or event, say so and ask first: other dashboards may use it.

When the change is which connection it uses, say which one it moves to and which tools it would call there: another connection has other tools and answers, so the widget is rebuilt for it. Naming the connection it already uses in its config isn't a change to mention.
