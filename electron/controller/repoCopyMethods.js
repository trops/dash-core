/**
 * repoCopyMethods.js — a team's repo copies brought up to date before a
 * job's first bot (DASH-204), for the bot controller.
 */
"use strict";

const {
  repoCopyPlan,
  updateRepoCopy,
  copyText,
} = require("../jobs/repoCopies");
const { isOnTeam } = require("../bots/teams");
const { gitSignInEnv } = require("../bots/gitSignIn");

/**
 * Bring the team's repo copies up to date before a job's first bot
 * (DASH-204, repoCopies.js): a promise that resolves when every row is
 * done or failed (each one noted on the job), or null when there's
 * nothing to do — the team keeps no copies, or this try already has.
 */
function repoCopiesBefore(ctl, jobId, bot) {
  if (!ctl._jobs || !ctl._jobs.noteRepoCopy || !bot) return null;
  const job = ctl._jobs.get(jobId);
  if (!job || job.repoCopies || (job.steps || []).length) return null;
  if (job.workspaceId == null) return null;
  let plan = null;
  try {
    plan = repoCopyPlan(ctl._store.getTeamSettings(job.workspaceId), {
      home: require("os").homedir(),
    });
  } catch (_e) {
    plan = null;
  }
  if (!plan || !plan.rows.length) return null;
  for (const row of plan.rows) {
    ctl._jobs.noteRepoCopy(jobId, {
      key: row.key,
      state: "running",
      text: `Updating the repo copy ${row.key}`,
    });
  }
  const exec = ctl._repoCopyExec || undefined;
  return (async () => {
    // Signed in as the job's bot, else any bot on its team (DASH-66).
    let token = null;
    const team = ctl._store
      .list()
      .filter((b) => isOnTeam(b, job.workspaceId) && b.id !== bot.id);
    for (const b of [bot, ...team]) {
      token = await ctl._gitTokenFor(b).catch(() => null);
      if (token) break;
    }
    const env = { ...process.env, ...gitSignInEnv(token, process.env) };
    await Promise.all(
      plan.rows.map(async (row) => {
        const result = await updateRepoCopy(row, { exec, env, token });
        ctl._jobs.noteRepoCopy(jobId, {
          key: row.key,
          state: result.ok ? "done" : "failed",
          text: copyText(result),
        });
        if (!result.ok) {
          console.warn(`[jobs] ${jobId}: ${copyText(result)}`);
        }
      }),
    );
  })().catch((e) => {
    console.warn(
      `[jobs] ${jobId}: the repo copies couldn't be updated: ${(e && e.message) || e}`,
    );
  });
}

module.exports = { repoCopiesBefore };
