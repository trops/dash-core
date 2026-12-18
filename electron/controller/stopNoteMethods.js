/**
 * stopNoteMethods.js — the lead's note when one of its dashboard's jobs
 * stops for your OK (DASH-330, the screen map's LeadOpen: "…Planner wrote a
 * plan. It needs your OK.", the approval card under it).
 *
 * When a step's checks wait at a "You approve" stop (checks state
 * "waiting"), the dashboard's lead says so in its newest conversation (a
 * new one when it has none): a lead message carrying `stop: { key, jobId,
 * stepId, goalId }`, under which the chat draws the approval card. Once per
 * stop: a job run again (its `try`) is a new stop.
 *
 * Called with the controller (`ctl`): its jobs, bots and Create's Recent.
 */
"use strict";

const { leadOf } = require("../bots/teamLeads");

/** "Planner wrote a plan for Job #12. It needs your OK." */
function stopNoteText(step, job, checkName = "") {
  const bot = (step && step.botName) || "A bot";
  const n = job && job.number ? `Job #${job.number}` : "a job";
  const name = String(checkName || "").trim();
  const what = name.match(/^you approve\s+(?:the\s+|a\s+)?(\S+)$/i);
  if (what) {
    const a = /^[aeiou]/i.test(what[1]) ? "an" : "a";
    return `${bot} wrote ${a} ${what[1]} for ${n}. It needs your OK.`;
  }
  return name
    ? `${bot} on ${n} is waiting for you: ${name}.`
    : `${bot} on ${n} needs your OK.`;
}

/** The "You approve …" step the goal waits at: its name, or "". */
function youCheckName(goal) {
  const task = goal && Array.isArray(goal.tasks) ? goal.tasks[0] : null;
  const steps = (goal && goal.flow && goal.flow.steps) || [];
  const st = task ? steps.find((x) => x && x.id === task.stepId) : null;
  return st && st.kind === "you" ? st.name || "You approve" : "";
}

/** The newest conversation with this lead, in full, or null. */
function newestWith(recent, botId) {
  for (const s of recent.list() || []) {
    const e = recent.get(s.id);
    const to = e && e.conversation && e.conversation.recipient;
    if (to && String(to.botId) === String(botId)) return e;
  }
  return null;
}

/**
 * Post the note for the stop `goalId` waits at. Returns the saved entry,
 * or null when there's nothing to say (no job, no lead, said already).
 * @param {object} [goal] the goal (for its "You approve …" check's name)
 */
function postStopNote(ctl, goalId, goal = null) {
  if (!ctl || !ctl._jobs || !ctl._recent || !goalId) return null;
  const jobId = ctl._jobs.jobForGoal(goalId);
  const job = jobId ? ctl._jobs.get(jobId) : null;
  if (!job || job.workspaceId == null) return null;
  const step = (job.steps || []).find((s) => s && s.goalId === goalId);
  if (!step) return null;
  const lead = leadOf(ctl._store.list(), job.workspaceId);
  if (!lead) return null;
  const key = `${job.id}:${step.id}:${job.try || 1}`;
  const entry = newestWith(ctl._recent, lead.id);
  const messages =
    (entry && entry.conversation && entry.conversation.messages) || [];
  if (messages.some((m) => m && m.stop && m.stop.key === key)) return null;
  const note = {
    who: "lead",
    by: lead.name,
    text: stopNoteText(step, job, youCheckName(goal)),
    stop: { key, jobId: job.id, stepId: step.id, goalId },
  };
  return ctl._recent.save({
    id: entry ? entry.id : null,
    kind: "question",
    ...(entry ? {} : { prompt: job.title || "A job needs your OK" }),
    conversation: {
      ...(entry
        ? {}
        : {
            recipient: {
              botId: lead.id,
              leadName: lead.name,
              dashboardId: String(job.workspaceId),
            },
          }),
      messages: [...messages, note],
    },
  });
}

/** A step's checks wait for your OK (checkJobs notify): post its note. */
function onWaiting(ctl, goalId) {
  try {
    let goal = null;
    try {
      const store = require("./goalController").store();
      goal =
        store && typeof store.getGoal === "function"
          ? store.getGoal(goalId)
          : null;
    } catch (_e) {
      goal = null;
    }
    return postStopNote(ctl, goalId, goal);
  } catch (_e) {
    // A note never stops the job.
    return null;
  }
}

module.exports = { postStopNote, onWaiting, stopNoteText, youCheckName };
