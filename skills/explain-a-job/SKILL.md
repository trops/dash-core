---
name: explain-a-job
description: "What happened in a job, why it failed, and what to do next. Load when the user asks about one job, or why something failed, stopped or is taking long."
metadata:
  version: "1"
---

# Explain a job

1. **Find it.** `team_jobs` lists them; with the job's number it gives that one in full. If the user didn't name one and more than one fits, pick the newest that matches and say which you picked.
2. **Start with how it stands**, in one sentence: done, still going (who has it), waiting for you, stopped or failed.
3. **If it failed or was sent back, say why in plain words.** Name the bot, the step or check, and what the check wanted. A check's raw output is for you to read, not to paste: "The tests failed: the date test expects 2027" and not a log.
4. **Say which kind of problem it is**, because the fix differs:
   - **The work was wrong** (a check or a reviewer found a mistake): the bot can fix it. **Run again from here** on the job starts at that bot.
   - **Something was missing** (a connection, a folder, a permission, a command it may not run): running it again fails the same way. Say what's missing, on which bot, and where to set it.
   - **A limit stopped it** (time, steps, spending): say which one and where it's set.
   - **It waits for the user** (an approval, a question, a permission): say exactly what it asks. Never answer or approve it yourself.
5. **What it left behind**: files, branch, link, if the job has them.
6. **End with one next step**, not a list.

If the job doesn't say why, say that, and name the bot whose Log shows more. Never guess a cause.
