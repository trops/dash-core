/**
 * folderWaitMethods.js — two teams, one folder (DASH-330, the screen map's
 * W3; John 2026-12-18: "this needs to be resolved by the user").
 *
 * A run that would start a job in the folder another team's running job
 * works in doesn't start: its job waits, queued with `waitsFor: { kind:
 * "folder", jobId, workspaceId, folder }` (jobQueue.js), and the lead's
 * Inbox asks (needsYou "folder"): Wait for it — it starts when that job
 * ends — or Start anyway — it starts now.
 *
 * The folder is the team's work folder (team setting workRoot / workFolder,
 * preflight.workFolderState). A team without one never waits for a folder.
 *
 * Mixed into BotController (`this` is the controller), like
 * scheduleOnlyMethods.js.
 */
const os = require("os");
const { workFolderState } = require("../bots/preflight");
const { isLead } = require("../bots/teamLeads");
const { chainStartedBy } = require("../bots/leadAsk");
const {
  BOTS_WAIT_FOR_FOLDER,
  BOTS_START_ANYWAY,
} = require("../events/botEvents");

const FINAL = new Set(["done", "failed", "stopped", "sent-back"]);

/** A team's work folder: { path, shown } or null. */
function teamFolder(ctl, workspaceId) {
  if (workspaceId === null || workspaceId === undefined) return null;
  let team = null;
  try {
    team = ctl._store.getTeamSettings(workspaceId) || null;
  } catch (_e) {
    return null;
  }
  const st = workFolderState(team, os.homedir(), () => true);
  return st && st.path
    ? { path: clean(st.path), shown: clean(st.shown || st.path) }
    : null;
}

const clean = (p) => String(p || "").replace(/[/\\]+$/, "");

/**
 * Another team's job going in this folder (not queued, not ended), or null.
 * @returns {object|null} the job
 */
function folderBusyWith(ctl, workspaceId, folder) {
  if (!ctl._jobs || !folder) return null;
  const ws = String(workspaceId);
  const jobs =
    typeof ctl._jobs.list === "function" ? ctl._jobs.list() || [] : [];
  for (const j of jobs) {
    if (!j || j.queued || FINAL.has(j.status)) continue;
    if (j.workspaceId == null || String(j.workspaceId) === ws) continue;
    const theirs = teamFolder(ctl, j.workspaceId);
    if (theirs && theirs.path === folder.path) return j;
  }
  return null;
}

/** Who started it, as _run says it (a task over MCP, or you). */
function startedByOf(opts = {}) {
  const m = /^mcp-task(?::(.*))?$/.exec(String(opts.via || ""));
  if (m) return { kind: "task", label: m[1] || "MCP" };
  if (/^mcp/.test(String(opts.via || ""))) return { kind: "mcp", label: "MCP" };
  return { kind: "you" };
}

/**
 * The start gate's folder check (_gateTeamJob, a run that starts a job on
 * a team with nothing going): the run's promise when it waits for the
 * folder, or null to run as usual.
 */
function folderGate(botId, bot, opts = {}) {
  if (!this._jobs || !bot || bot.workspaceId == null) return null;
  const folder = teamFolder(this, bot.workspaceId);
  const busy = folderBusyWith(this, bot.workspaceId, folder);
  if (!busy) return null;
  const asked = String(opts.jobTitle || opts.prompt || "").split("\n")[0];
  const lead = isLead(bot);
  const job = this._jobs.startJob({
    workspaceId: bot.workspaceId,
    leadId: lead ? bot.id : null,
    leadName: bot.name,
    title: lead ? asked : asked ? `${bot.name}: ${asked}` : bot.name,
    request: lead
      ? String(opts.jobRequest || opts.jobTitle || opts.prompt || "")
      : "",
    startedBy: lead
      ? startedByOf(opts)
      : chainStartedBy(bot, opts, startedByOf(opts)),
    conversationId: opts.conversationId || null,
    waitsFor: {
      kind: "folder",
      jobId: busy.id,
      ...(busy.number ? { number: busy.number } : {}),
      workspaceId: String(busy.workspaceId),
      folder: folder.shown || folder.path,
    },
  });
  return this._jobs.waitForStart(job.id).then((started) =>
    started
      ? this._run(botId, { ...opts, jobId: job.id })
      : {
          botId,
          skipped: true,
          reason: "it was taken out of the queue",
        },
  );
}

/** Wait for it: keeps waiting, and the Inbox stops asking. */
function waitForFolder(jobId) {
  if (!this._jobs) return { error: "Jobs aren't ready yet." };
  const ok = this._jobs.waitForFolder(String(jobId || ""));
  return ok ? { ok: true } : { error: "That job isn't waiting any more." };
}

/** Start anyway: the job waiting for a folder starts now. */
function startAnyway(jobId) {
  if (!this._jobs) return { error: "Jobs aren't ready yet." };
  const job = this._jobs.get(String(jobId || ""));
  if (!job || !job.queued || !job.waitsFor) {
    return { error: "That job isn't waiting any more." };
  }
  this._jobs.releaseQueued(job.id);
  return { ok: true };
}

/** The IPC (`handle` is ipcMain.handle): the host app needs no change. */
function registerFolderWaitHandlers(handle, ctl) {
  handle(BOTS_WAIT_FOR_FOLDER, (_e, msg) =>
    waitForFolder.call(ctl, msg && msg.jobId),
  );
  handle(BOTS_START_ANYWAY, (_e, msg) =>
    startAnyway.call(ctl, msg && msg.jobId),
  );
}

module.exports = {
  teamFolder,
  folderBusyWith,
  folderGate,
  waitForFolder,
  startAnyway,
  registerFolderWaitHandlers,
};
