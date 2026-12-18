/**
 * jobQueue.js — a team's queue (DASH-81), moved out of jobTracker.js, and a
 * job waiting for its folder (DASH-330, the screen map's W3).
 *
 * One job at a time per team: a new job while the team has one going waits
 * as `queued`, in order, and starts when the one before it ends.
 *
 * A folder (W3, John 2026-12-18): a job that would start in the folder
 * another team's running job works in waits too, queued with
 * `waitsFor: { kind: "folder", jobId, workspaceId, folder }`. The lead's
 * Inbox asks: Wait for it (it starts when that job ends, `chosen: "wait"`)
 * or Start anyway (releaseQueued: it starts now).
 */

/**
 * @param {object} deps  the tracker's own: store, jobOf, commit, addStep,
 *   preparing, iso, setTimer, pickupMs, FINAL, MAX_QUEUED
 */
function createTeamQueue({
  store,
  jobOf,
  commit,
  addStep,
  preparing,
  iso,
  setTimer,
  pickupMs,
  FINAL,
  MAX_QUEUED,
}) {
  const starters = new Map(); // jobId → [resolve(started)] (DASH-81)

  /** Is this queued job waiting for a folder another job still works in? */
  function folderBusy(job) {
    const w = job && job.waitsFor;
    if (!w || w.kind !== "folder") return false;
    const other = store.get(w.jobId);
    return !!other && !FINAL.has(other.status);
  }

  const sameTeam = (job, ws) =>
    ws != null &&
    job.workspaceId != null &&
    String(job.workspaceId) === String(ws);

  /** The team's job that's going (not queued, not ended), or null. */
  function activeFor(workspaceId) {
    return (
      store
        .list()
        .find(
          (j) => sameTeam(j, workspaceId) && !j.queued && !FINAL.has(j.status),
        ) || null
    );
  }

  /** The team's queued jobs, first in line first. */
  function queuedFor(workspaceId) {
    return store
      .list()
      .filter((j) => sameTeam(j, workspaceId) && j.queued)
      .sort(
        (a, b) =>
          String(a.queuedAt || a.createdAt).localeCompare(
            String(b.queuedAt || b.createdAt),
          ) || String(a.id).localeCompare(String(b.id)),
      );
  }

  /**
   * Where a queued job is: { position (1 = next), waitingFor: { id, title,
   * status } | null }, or null when it isn't queued.
   */
  function queueInfo(jobId) {
    const job = jobOf(jobId);
    if (!job || !job.queued) return null;
    const line = queuedFor(job.workspaceId);
    const active = activeFor(job.workspaceId);
    return {
      position: line.findIndex((j) => j.id === job.id) + 1,
      waitingFor: active
        ? {
            id: active.id,
            ...(active.number ? { number: active.number } : {}),
            title: active.title,
            status: active.status,
          }
        : null,
    };
  }

  /** Is the team's queue full? */
  function queueFull(workspaceId) {
    return queuedFor(workspaceId).length >= MAX_QUEUED;
  }

  /** Look again in a while (a job still preparing, DASH-204). */
  function later(fn) {
    const t = setTimer(fn, pickupMs);
    if (t && typeof t.unref === "function") t.unref();
  }

  function resolveStart(jobId, started) {
    const list = starters.get(jobId) || [];
    starters.delete(jobId);
    for (const resolve of list) resolve(started);
  }

  /**
   * Let the team's next queued job start, when nothing of the team's is
   * going. Its starter hears (waitForStart). One that nothing picks up
   * within a minute is stopped, so it never holds the team up.
   */
  function startNext(workspaceId) {
    if (activeFor(workspaceId)) return null;
    const next = queuedFor(workspaceId).find((j) => !folderBusy(j));
    if (!next) return null;
    return releaseQueued(next.id);
  }

  /** Let a queued job start now, its turn or not (the team's queue is off). */
  function releaseQueued(jobId) {
    const next = jobOf(jobId);
    if (!next || !next.queued) return null;
    next.queued = false;
    next.startedAt = iso();
    commit(next);
    const pickup = setTimer(function check() {
      const job = store.get(next.id);
      if (!job || job.queued || FINAL.has(job.status) || job.steps.length) {
        return;
      }
      // Its repo copies are being updated (DASH-204): its bot starts after.
      if (preparing(job)) return later(check);
      const st = addStep(job, {
        botId: job.leadId,
        botName: job.leadName,
        status: "stopped",
        why: job.startedBy,
        summary: "Its turn came, but nothing started it.",
      });
      if (st) st.endedAt = iso();
      commit(job);
    }, pickupMs);
    // Never keeps Dash (or a test) running on its own.
    if (pickup && typeof pickup.unref === "function") pickup.unref();
    resolveStart(next.id, true);
    return next;
  }

  /**
   * Resolves true when the job may start (now, or when its turn comes), or
   * false when it was taken out of the queue (or is gone) before then.
   */
  function waitForStart(jobId) {
    const job = jobOf(jobId);
    if (!job) return Promise.resolve(false);
    if (!job.queued) return Promise.resolve(!FINAL.has(job.status));
    return new Promise((resolve) => {
      const list = starters.get(job.id) || [];
      list.push(resolve);
      starters.set(job.id, list);
    });
  }

  /**
   * A job ended: the jobs waiting for its folder start, unless their own
   * team has one going (then they start in their turn).
   */
  function folderFreed(endedId) {
    for (const j of store.list()) {
      if (!j.queued || !j.waitsFor || j.waitsFor.kind !== "folder") continue;
      if (String(j.waitsFor.jobId) !== String(endedId)) continue;
      if (activeFor(j.workspaceId)) continue;
      if (queuedFor(j.workspaceId)[0] !== undefined) {
        const first = queuedFor(j.workspaceId).find((q) => !folderBusy(q));
        if (first && first.id !== j.id) continue;
      }
      releaseQueued(j.id);
    }
  }

  /** The jobs waiting for a folder (every team's), first in line first. */
  function folderWaits() {
    return store
      .list()
      .filter((j) => j.queued && j.waitsFor && j.waitsFor.kind === "folder")
      .sort((a, b) =>
        String(a.queuedAt || a.createdAt).localeCompare(
          String(b.queuedAt || b.createdAt),
        ),
      );
  }

  /**
   * Wait for it: the job keeps waiting for the folder, and the Inbox stops
   * asking. False when it isn't waiting for a folder any more.
   */
  function waitForFolder(jobId) {
    const job = jobOf(jobId);
    if (!job || !job.queued || !job.waitsFor) return false;
    job.waitsFor = { ...job.waitsFor, chosen: "wait" };
    commit(job);
    // Its folder may have freed up meanwhile.
    if (!folderBusy(job) && !activeFor(job.workspaceId)) releaseQueued(job.id);
    return true;
  }

  return {
    activeFor,
    queuedFor,
    queueInfo,
    queueFull,
    startNext,
    releaseQueued,
    waitForStart,
    resolveStart,
    later,
    folderBusy,
    folderFreed,
    folderWaits,
    waitForFolder,
  };
}

module.exports = { createTeamQueue };
