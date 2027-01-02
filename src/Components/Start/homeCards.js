/**
 * homeCards.js — what the home screen's cards say (first-screen PRD): the
 * order, one line about each dashboard, and when it was last opened. Pure.
 */
import { dashboardSummary, pageGrid } from "../AppPages/dashboardSummary";

const DAY = 24 * 60 * 60 * 1000;
const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
const midnight = (t) => new Date(t).setHours(0, 0, 0, 0);

/** "Opened an hour ago", "Opened yesterday"; "" when it isn't known. */
export function openedText(openedAt, now = Date.now()) {
  const at = Date.parse(openedAt || "");
  if (Number.isNaN(at)) return "";
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return "Opened just now";
  if (minutes < 60) return `Opened ${count(minutes, "minute")} ago`;
  const days = Math.round((midnight(now) - midnight(at)) / DAY);
  if (days < 1) {
    const hours = Math.floor(minutes / 60);
    return hours === 1 ? "Opened an hour ago" : `Opened ${hours} hours ago`;
  }
  if (days === 1) return "Opened yesterday";
  const date = new Date(at);
  if (days < 7)
    return `Opened ${date.toLocaleDateString("en-US", { weekday: "long" })}`;
  if (days < 14) return "Opened last week";
  if (days < 30) return `Opened ${Math.floor(days / 7)} weeks ago`;
  if (days < 60) return "Opened last month";
  return `Opened ${date.toLocaleDateString("en-US", { month: "long", year: "numeric" })}`;
}

/** What it's for: its brief, its package's words, or what's in it. */
export function aboutText(workspace, bots = 0) {
  const ws = workspace || {};
  const goal = ws.brief && ws.brief.goal;
  const described = ws._dashboardConfig && ws._dashboardConfig.description;
  const words = String(goal || described || "").trim();
  if (words) return words;
  const widgets = dashboardSummary(ws).widgets.length;
  return [widgets && count(widgets, "widget"), bots && count(bots, "bot")]
    .filter(Boolean)
    .join(", ");
}

const firstPageGrid = (ws) => {
  const page = Array.isArray(ws.pages) && ws.pages.length ? ws.pages[0] : ws;
  return pageGrid(page.layout);
};

/**
 * The cards, most recently opened first; ones never opened keep their order
 * after those.
 * @param {object[]} workspaces
 * @param {{ workspaceId, openedAt }[]} recents
 * @param {object[]} bots
 */
export function homeCards(
  workspaces,
  recents = [],
  bots = [],
  now = Date.now(),
) {
  const opened = new Map(
    (recents || []).map((r) => [String(r.workspaceId), r.openedAt]),
  );
  const at = (ws) => Date.parse(opened.get(String(ws.id)) || "") || 0;
  return [...(workspaces || [])]
    .sort((a, b) => at(b) - at(a))
    .map((ws) => ({
      id: ws.id,
      workspace: ws,
      name: ws.name || "Untitled",
      about: aboutText(
        ws,
        (bots || []).filter((b) => b && String(b.workspaceId) === String(ws.id))
          .length,
      ),
      opened: openedText(opened.get(String(ws.id)), now),
      grid: firstPageGrid(ws),
    }));
}

const JOB_ORDER = { "needs-you": 0, running: 1, queued: 2 };

/**
 * The home screen's jobs: waiting on you, running, queued, then the rest,
 * the newest first in each. Only jobs of these dashboards (the profile's),
 * since the jobs list has every profile's.
 * @returns {{ job, dashboard: string }[]}
 */
export function homeJobs(jobs, workspaces, limit = 5) {
  const names = new Map(
    (workspaces || []).map((ws) => [String(ws.id), ws.name || "Untitled"]),
  );
  const rank = (j) => JOB_ORDER[j.status] ?? 3;
  const at = (j) => Date.parse(j.createdAt || "") || 0;
  return (jobs || [])
    .filter((j) => j && names.has(String(j.workspaceId)))
    .sort((a, b) => rank(a) - rank(b) || at(b) - at(a))
    .slice(0, limit)
    .map((job) => ({ job, dashboard: names.get(String(job.workspaceId)) }));
}
