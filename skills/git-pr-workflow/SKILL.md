---
name: git-pr-workflow
description: "Branch, commit, push and open a pull request with git and gh. Use when your work ends in a pull request, or you're asked to push changes."
metadata:
  version: "1"
  dash-needs: "github"
---

# Open a pull request

git and gh are signed in for the run when the bot has a GitHub provider. Never print, echo or write down a token.

1. **Start clean.** In the repo folder, run `git status`. If there are changes you didn't make, stop and say so; don't commit someone else's work.
2. **Branch from the base, up to date.** `git fetch origin`, then `git switch -c <type>/<ticket-key>-<short-slug> origin/<base>`. Use the base branch the job names; otherwise the repo's default (`gh repo view --json defaultBranchRef -q .defaultBranchRef.name`). Never commit to the base branch itself.
3. **Change only what the task needs.** No drive-by refactors or renames.
4. **Run the repo's own checks before committing**: its validate or test script (read package.json `scripts`, or the repo's CLAUDE.md / README). If they fail, fix the cause and run them again. Don't commit failing work.
5. **Commit what you changed, by path.** `git add <each file>`; never `git add -A` or `git add .`. Write a message that says what and why: `fix(bots): stop X when Y (DASH-123)`.
6. **Push the branch.** `git push -u origin <branch>`. Never force-push and never push to the base branch.
7. **Open the PR.** `gh pr create --base <base> --title "<same as the commit>" --body "<what changed, why, how you checked it, the ticket key>"`.
8. **Answer with the PR's URL**, the branch name and what you ran to check it.

If a step fails (push refused, conflicts, checks red), stop at that step and say exactly what failed and what you saw. Don't work around it.
