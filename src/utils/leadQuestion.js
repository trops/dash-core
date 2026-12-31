/**
 * leadQuestion.js: is a job only a question to a team's lead (DASH-370)?
 *
 * You (or an app over MCP) asked, and only the lead has answered: a
 * conversation, not work (John, 2026-12-27, "Keep them out"; lead-workspace
 * PRD AC10e). It's a job once another bot works on it, or while it waits: on
 * you, or in line for a folder another team uses (Jobs is where it can be
 * taken out). What a schedule, an event or a task started is always a job.
 *
 * The record stays either way (its log, time and cost). Pure, no React: the
 * main process (listJobs, the lead's team_jobs) and the screens use it.
 */
export function isQuestion(job) {
  const by = job && job.startedBy && job.startedBy.kind;
  const steps = (job && job.steps) || [];
  return (
    !!(job && job.leadId) &&
    (by === "you" || by === "mcp") &&
    !job.test &&
    job.status !== "needs-you" &&
    job.status !== "queued" &&
    steps.every((s) => s.botId === job.leadId && !s.goalId)
  );
}
