---
name: handoff-and-results
description: "End a run so the next bot, a check or a person can use it: a short answer, the handoff data, and evidence. Use before you finish any job step whose work another bot or a check picks up."
metadata:
  version: "1"
---

# End a run well

Whoever picks up your work (the next bot, your checks, the user) reads only your answer. Make it enough on its own.

1. **First line: the outcome.** Done, partly done or blocked, in one sentence ("Opened PR #42 fixing the date bug.", "Blocked: the repo has no test script.").
2. **What you made or changed, with where it is**: links, file paths, ticket keys, ids. Never "see above".
3. **Evidence**: what you ran or checked and what it showed (the test command and "41 passed", the URL that returned 200). Say what you did *not* check.
4. **What's left or needs a person**: one line each. If you need an answer, ask one clear question.
5. **The handoff data, when your job hands on**: end with a fenced ```json block holding only what the next step needs (ids, URLs, the pick it should use, e.g. `{"repo": "dash-core", "pr": 42}`). Use the field names your instructions or the team's setup give; don't invent new ones.
6. **On a goal task**: claim it with `claim_task` before you start and finish with `write_done` (passed or failed, a one-line summary, the evidence).

Keep it short. No restating the task, no step-by-step diary, no praise.
