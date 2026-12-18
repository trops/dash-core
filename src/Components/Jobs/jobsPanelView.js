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

/**
 * The rail's Jobs panel (DASH-175): this dashboard's jobs, or every
 * dashboard's. `open`: the jobs still going; `ended`: the latest, for
 * RECENT; `needs`: needsYou()'s items. Its NEEDS YOU is only jobs' items.
 * @returns {{ needs, running, queued, recent, toggleText, badge }}
 */
export function railJobsView({
  open = [],
  ended = [],
  needs = [],
  current = null,
  scope = "here",
} = {}) {
  const here = scope === "here" && current != null ? String(current) : null;
  const jobNeeds = (needs || []).filter((n) => n && n.job && n.job.id);
  const shownNeeds = here
    ? jobNeeds.filter((n) => n.dashboard === here)
    : jobNeeds;
  const inScope = (j) => !here || String(j.workspaceId) === here;
  const seen = new Set();
  const jobs = [...(open || []), ...(ended || [])].filter((j) => {
    if (!j || seen.has(String(j.id)) || !inScope(j)) return false;
    seen.add(String(j.id));
    return true;
  });
  return {
    ...jobsPanelView(jobs, shownNeeds),
    // The rail's badge: jobs waiting on you anywhere.
    badge: new Set(jobNeeds.map((n) => String(n.job.id))).size,
    jobs,
  };
}

/**
 * The team bar's Jobs button counts (DASH-330): "N needs you" is the lead's
 * Inbox for this dashboard (jobNeedsHere's items), so the bar and the Inbox
 * always count the same things: its jobs waiting on you, and goals (a
 * bot's checks job) waiting on you outside any open job (goalNeedsHere),
 * which the Inbox lists too. Running: this dashboard's running
 * jobs and the goals still being worked on outside them.
 *
 * @param {{ working: number }} goalCount  goalCounts() of the goals outside jobs
 * @param {{ running: number }} jobCount   jobCounts() of the open jobs
 * @param {object[]} jobNeeds  jobNeedsHere(needsYou(…), workspaceId)
 * @param {object[]} [goalNeeds]  goalNeedsHere(needsYou(…), workspaceId)
 */
export function jobButtonCounts(goalCount, jobCount, jobNeeds, goalNeeds = []) {
  return {
    running:
      ((goalCount && goalCount.working) || 0) +
      ((jobCount && jobCount.running) || 0),
    needYou: (jobNeeds || []).length + (goalNeeds || []).length,
  };
}
