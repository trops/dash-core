/**
 * plannerRailView — the Planner rail in words (DASH-291). Pure.
 */
import { jobNumberText, jobTitleText, shownStatus } from "../Jobs/jobText";

export const RAIL_TABS = ["lead", "inbox", "running", "history"];

// Things to ask from any tab, the Lead's too (the screen map's suggestion
// chips over "Message <lead>", in its order).
export const RAIL_STARTERS = [
  "Is anything waiting on me?",
  "What did my bots do today?",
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
 * History's filter (DASH-308, the Inbox board): All, Done, Failed,
 * Stopped (each with its count) and Tests — the self-tests.
 */
export const HISTORY_FILTERS = ["all", "done", "failed", "stopped", "tests"];

/** The ended jobs a History filter keeps. */
export function historyFilter(jobs, filter = "all") {
  const list = jobs || [];
  if (filter === "tests") return list.filter((j) => j && j.test);
  if (filter === "all" || !HISTORY_FILTERS.includes(filter)) return list;
  return list.filter((j) => j && j.status === filter);
}

/** History's filter options: "All", "Done 13", "Failed 2", … "Tests". */
export function historyOptions(jobs) {
  const n = (f) => historyFilter(jobs, f).length;
  return [
    { value: "all", label: "All" },
    { value: "done", label: `Done ${n("done")}` },
    { value: "failed", label: `Failed ${n("failed")}` },
    { value: "stopped", label: `Stopped ${n("stopped")}` },
    { value: "tests", label: "Tests" },
  ];
}

const STEP_DONE = ["done", "skipped"];

/**
 * Where a job is (the board's "Planner · 2 of 5" and its bar): the step
 * it's on (the first not done), counted from 1, of how many, and its bot.
 * @returns {{ at: number, total: number, bot: string, share: number }}
 */
export function jobProgress(job) {
  const steps = ((job && job.steps) || []).filter(Boolean);
  const total = steps.length;
  if (!total) return { at: 0, total: 0, bot: "", share: 0 };
  const i = steps.findIndex((st) => !STEP_DONE.includes(st.status));
  const at = i < 0 ? total : i + 1;
  const cur = steps[Math.min(at, total) - 1];
  return {
    at,
    total,
    bot: (cur && cur.botName) || "",
    share: Math.max(0, Math.min(1, at / total)),
  };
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
  // A lead: its first word's letter and L ("Code Factory lead" → "CL",
  // the screen map's LeadDock and panel head, DASH-330).
  const lead = String(name || "").match(/^\s*(\p{L}|\p{N}).*\slead\s*$/iu);
  if (lead) return `${lead[1]}L`.toUpperCase();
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
 * lead) — straight into its newest chat when it has one (DASH-308, the
 * Main board: the Lead tab is the chat; past ones are in History).
 * `seq` is stable per lead and chat, so the Lead isn't started over.
 * @param {object} [latest]  { [leadKey]: its newest chat's id }
 */
export function defaultLeadRequest(leads, current, latest = {}) {
  const lead =
    current != null
      ? (leads || []).find(
          (l) => l && String(l.dashboardId) === String(current),
        )
      : null;
  const key = lead ? `lead:${lead.botId}` : "role:dashlead";
  const recentId = (latest && latest[key]) || null;
  return recentId
    ? { key, recentId, seq: `auto:${key}:${recentId}`, auto: true }
    : { key, seq: `auto:${key}`, auto: true };
}

/** Each lead's newest chat: { [leadKey]: id }, from leadChats(). */
export function latestChats(threads) {
  const out = {};
  for (const t of threads || []) {
    if (t && t.owner && !out[t.owner]) out[t.owner] = t.id;
  }
  return out;
}

/** A chat's last reply, for the launcher's line (one line, clipped). */
export function lastReplyText(entry, max = 80) {
  const conv = (entry && entry.conversation) || {};
  const list = Array.isArray(conv.messages) ? conv.messages : [];
  const last = [...list]
    .reverse()
    .find(
      (m) =>
        m &&
        m.who !== "you" &&
        m.who !== "note" &&
        m.who !== "step" &&
        String(m.text || "").trim(),
    );
  const t = last ? String(last.text).replace(/\s+/g, " ").trim() : "";
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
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
