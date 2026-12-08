/**
 * plannerRailView — the Planner rail in words (DASH-291). Pure.
 */
import { jobNumberText, jobTitleText, shownStatus } from "../Jobs/jobText";

export const RAIL_TABS = ["lead", "inbox", "running", "history"];

// Things to ask from any tab, the Lead's too (the story's suggestion
// chips over "Message Planner").
export const RAIL_STARTERS = [
  "What did my bots do today?",
  "Is anything waiting on me?",
  "What's running right now?",
];

const ENDED = ["done", "failed", "stopped"];
const GOING = ["running", "needs-you"];

/** A job's state as a StatusBadge state. */
export function jobBadgeState(job) {
  const s = shownStatus(job);
  if (s === "running") return "info";
  if (s === "needs-you") return "warning";
  if (s === "done") return "success";
  if (s === "failed") return "error";
  return "neutral";
}

/** "#12 · DASH-251 · formatCount(-1200)". */
export function jobRowTitle(job) {
  return [jobNumberText(job), jobTitleText(job)].filter(Boolean).join(" · ");
}

/** This dashboard's jobs, or every one's (`current` null: every one). */
export function inScope(jobs, current, scope = "here") {
  const here = scope === "here" && current != null ? String(current) : null;
  return (jobs || []).filter(
    (j) => j && (!here || String(j.workspaceId) === here),
  );
}

const ms = (t) => Date.parse(t || "") || 0;

/**
 * Running: the jobs going (waiting on you first), then the queued ones.
 * History: the ones that ended, newest first. Each job once.
 */
export function railJobs({ open = [], ended = [], current = null, scope }) {
  const seen = new Set();
  const all = [...(open || []), ...(ended || [])].filter((j) => {
    if (!j || seen.has(String(j.id))) return false;
    seen.add(String(j.id));
    return true;
  });
  const shown = inScope(all, current, scope);
  const going = shown
    .filter((j) => GOING.includes(j.status))
    .sort(
      (a, b) =>
        (b.status === "needs-you") - (a.status === "needs-you") ||
        ms(b.updatedAt || b.createdAt) - ms(a.updatedAt || a.createdAt),
    );
  const queued = shown.filter((j) => j.status === "queued");
  const past = shown
    .filter((j) => ENDED.includes(j.status))
    .sort(
      (a, b) =>
        ms(b.endedAt || b.updatedAt || b.createdAt) -
        ms(a.endedAt || a.updatedAt || a.createdAt),
    );
  return { running: [...going, ...queued], history: past };
}

/**
 * The launcher's line (the mockup's "Plan for job #12 needs your OK"):
 * the newest thing that needs you, or what the rail is for.
 */
export function launcherLine(needs) {
  const newest = (needs || []).reduce(
    (best, n) => (!best || (n.at || 0) > (best.at || 0) ? n : best),
    null,
  );
  if (!newest) return "";
  const job = newest.job ? jobNumberText(newest.job) : "";
  const title = String(newest.title || "").trim();
  return job && !title.includes(job) ? `${job} · ${title}` : title;
}

/** A lead's initials for its avatar: "Code Factory lead" → "CF". */
export function initials(name) {
  const words = String(name || "")
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !/^(lead|the)$/i.test(w));
  if (!words.length) return "Pl";
  if (words.length === 1) return words[0].slice(0, 2);
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/**
 * Who the rail's Lead talks to when nothing asked for someone: the shown
 * dashboard's lead, or the Dash Lead (no dashboard, or one without a
 * lead). `seq` is stable per lead, so the Lead isn't started over.
 */
export function defaultLeadRequest(leads, current) {
  const lead =
    current != null
      ? (leads || []).find(
          (l) => l && String(l.dashboardId) === String(current),
        )
      : null;
  const key = lead ? `lead:${lead.botId}` : "role:dashlead";
  return { key, seq: `auto:${key}`, auto: true };
}

/** The lead the rail is about, for its launcher and header. */
export function railLead(leads, current) {
  const lead =
    current != null
      ? (leads || []).find(
          (l) => l && String(l.dashboardId) === String(current),
        )
      : null;
  return lead
    ? { name: lead.leadName || "Team lead", botId: lead.botId }
    : { name: "Dash Lead", botId: null };
}
