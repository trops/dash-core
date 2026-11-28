/**
 * jobsPanelView.js — a dashboard's Jobs panel in words (DASH-166,
 * SidePanel mockup): what needs you first, then the jobs running, then the
 * recent ones that ended, and the header toggle's line, "Jobs · 1 running ·
 * 1 needs you". NEEDS YOU is needsYou()'s items for this dashboard's jobs
 * (jobNeedsHere) — the same source as the dashboard's Needs you — so every
 * count matches. Pure.
 */

const ENDED = ["done", "failed", "stopped"];
// How many ended jobs the panel lists (the Jobs page has the rest).
export const RECENT_JOBS = 5;

const ms = (t) => Date.parse(t || "") || 0;

/**
 * @param {object[]} jobs   this dashboard's jobs (listJobs, newest first)
 * @param {object[]} needs  jobNeedsHere(needsYou(…), workspaceId)
 * @returns {{ needs, running, queued, recent, toggleText }}
 */
export function jobsPanelView(jobs, needs = [], { recent = RECENT_JOBS } = {}) {
  const list = (jobs || []).filter(Boolean);
  const waiting = new Set((needs || []).map((n) => String(n.job.id)));
  // A job waiting on you is under NEEDS YOU, not twice.
  const running = list.filter(
    (j) =>
      (j.status === "running" || j.status === "needs-you") &&
      !waiting.has(String(j.id)),
  );
  const queued = list.filter((j) => j.status === "queued");
  const ended = list
    .filter((j) => ENDED.includes(j.status))
    .sort(
      (a, b) =>
        ms(b.endedAt || b.updatedAt || b.createdAt) -
        ms(a.endedAt || a.updatedAt || a.createdAt),
    )
    .slice(0, recent);
  return {
    needs: needs || [],
    running,
    queued,
    recent: ended,
    toggleText: toggleText(running.length, (needs || []).length),
  };
}

/** The dashboard header's toggle: "Jobs · 1 running · 1 needs you". */
export function toggleText(running, needs) {
  return [
    "Jobs",
    running ? `${running} running` : "",
    needs ? `${needs} needs you` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export default jobsPanelView;
