/**
 * helperJobs.js — a helper bot's jobs in the app's words (bot-teams TEAM-018
 * AC35, AC36): what each does, step by step, where a workflow uses it, and
 * the saves that change them. The main process runs them and writes each
 * step from its helper (electron/bots/botJobs.js). Pure.
 */
import { isHelper, isJobStep, isOnTeam } from "./teamUtils";
import { checksOf, lineBots, lineSteps } from "./Workflow/workflowModel";

const list = (v) => (Array.isArray(v) ? v : []);

/** The helper a step's job belongs to, or null. */
export const helperOf = (step, bots) =>
  (isJobStep(step) &&
    list(bots).find((b) => b && b.id === step.doesJob.bot && isHelper(b))) ||
  null;

/** The job a step does. */
export const jobOf = (step, helper) =>
  list(helper && helper.jobs).find((j) => j.id === step.doesJob.job) || null;

/** What a job's fixed step does, in words: its note, else its name. */
export const stepWords = (s) => (s && (s.note || s.name)) || "";

/** The choices a step has made, each one's first when it hasn't. */
export function choicesOf(step, job) {
  const given = (step && step.doesJob && step.doesJob.with) || {};
  return list(job && job.params).map((p) => {
    const options = list(p.options);
    const value = given[p.key] || p.value || options[0] || "";
    return {
      key: p.key,
      label: p.label || p.key,
      value,
      options: options.includes(value) ? options : [value, ...options],
    };
  });
}

/** A step given another job, or another choice: its own sentence goes. */
export function jobPatch(step, { job, choice }) {
  const { says: _s, ...now } = step.doesJob;
  return {
    doesJob: job
      ? { ...now, job, with: {} }
      : { ...now, with: { ...(now.with || {}), ...choice } },
  };
}

/** The sentence of any step changed: its own, or on the helper's use of it. */
export const saysPatch = (bot, says) =>
  isJobStep(bot) ? { doesJob: { ...bot.doesJob, says } } : { says };

/**
 * The bot record that puts a helper in a line: one it had there before and
 * was taken out, or a new one.
 */
export function newStepOf(helper, bots, line, workspaceId) {
  const on = new Set(list(line).map((b) => b.id));
  const spare = list(bots).find(
    (b) => isJobStep(b) && b.doesJob.bot === helper.id && !on.has(b.id),
  );
  return {
    ...(spare ? { id: spare.id } : { name: helper.name }),
    workspaceId: String(workspaceId),
    doesJob: { bot: helper.id, job: helper.jobs[0].id, with: {} },
    after: null,
  };
}

/** Where each job is used on a team: { [jobId]: ["after Triage", …] }. */
export function usesOf(helper, bots, workspaceId) {
  const line = lineBots(list(bots).filter((b) => isOnTeam(b, workspaceId)));
  const steps = lineSteps(line);
  const out = {};
  line.forEach((b, i) => {
    if (!isJobStep(b) || b.doesJob.bot !== helper.id) return;
    const before = line[i - 1];
    const asks =
      before && checksOf(steps, before.id).some((s) => s.k === "stop");
    (out[b.doesJob.job] = out[b.doesJob.job] || []).push(
      before
        ? `after ${before.name}${asks ? ", once you say yes" : ""}`
        : "first",
    );
  });
  return out;
}

/** The other bots on the team that have this connection. */
export const othersWith = (helper, bots, connection) =>
  list(bots).filter(
    (b) =>
      b.id !== helper.id &&
      !isJobStep(b) &&
      isOnTeam(b, helper.workspaceId) &&
      list(b.mcpServers).includes(connection),
  );

/** The jobs with one connection swapped for another in their steps. */
export function swapConnection(jobs, from, to) {
  return list(jobs).map((j) => ({
    ...j,
    steps: list(j.steps).map((s) => {
      const [name, tool] = String(s.tool || "").split(" › ");
      return tool && name === from ? { ...s, tool: `${to} › ${tool}` } : s;
    }),
  }));
}

/** A new job, to fill in. */
export function newJob(jobs) {
  let n = list(jobs).length + 1;
  while (list(jobs).some((j) => j.id === `job${n}`)) n++;
  return { id: `job${n}`, name: "", says: "", steps: [] };
}
