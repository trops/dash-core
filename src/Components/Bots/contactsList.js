/**
 * contactsList.js — the Bots dock's contacts list (bot-teams PRD TEAM-015):
 * every user bot as a contact, its latest activity on the row, grouped by
 * dashboard or one list, newest activity first or A–Z. The open
 * dashboard's lead and the Dash team are pinned above (Phase 4a).
 *
 * Pure: no React, no IPC.
 */
import { groupBotsByTeam } from "./teamUtils";
import { INTERRUPTED_TEXT, toPlainText, waitingText } from "./botConversation";

export const SORTS = ["recent", "az"];

const lower = (v) => String(v || "").toLowerCase();

const money = (n) => "$" + (Number(n) || 0).toFixed(2);

/**
 * What a bot's budget limit is called (US-019): "its $5.00 monthly budget",
 * "the dashboard's $20.00 monthly budget", "the $50.00 overall budget".
 * @param {{ limit?: { scope: string, budget: number } }} budget  botStatus
 */
export function budgetLimitText(budget) {
  const l = budget && budget.limit;
  if (!l) return "its budget";
  // A cap may be a day's or a week's (DASH-324).
  const every = { day: "daily", week: "weekly" }[l.period] || "monthly";
  // A team's budget is its workflow's (John 2026-12-16).
  if (String(l.scope).startsWith("workflow:")) {
    return `the workflow's ${money(l.budget)} ${every} budget`;
  }
  if (String(l.scope).startsWith("workspace:")) {
    return `the dashboard's ${money(l.budget)} ${every} budget`;
  }
  if (l.scope === "global")
    return `the ${money(l.budget)} overall ${every} budget`;
  return `its ${money(l.budget)} ${every} budget`;
}

/** "now" · "4m" · "3h" · "Tue" · "Sep 30" — a row's time, kept short. */
export function shortTime(iso, now = Date.now()) {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return "";
  const min = Math.floor((now - t) / 60000);
  if (min < 1) return "now";
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h`;
  const d = new Date(t);
  if (h < 24 * 6) return d.toLocaleDateString(undefined, { weekday: "short" });
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * One contact: what the row says and how it sorts.
 * @returns {{ bot, id, name, isLead, status, line, at, approvals: number,
 *   budget: "over" | "warn" | null }}
 *   status: "Needs approval" | "Over budget" | "Running" | "Paused" |
 *   "Failed" | "Idle"
 */
export function contactOf(
  bot,
  { last, running, approvals, paused, budget = null, queued = 0, now },
) {
  const mine = (approvals || []).filter(
    (a) => a && a.request && a.request.botId === bot.id,
  );
  const run = (running || []).find((r) => r && r.id === bot.id);
  const isPaused = !!(paused && paused.has(bot.id));
  let status = "Idle";
  let line = "Hasn't run yet";
  let at = last ? last.at : null;
  if (last) {
    if (last.status === "failed") {
      status = "Failed";
      line = `Failed · ${last.error || "see Activity"}`;
    } else if (last.status === "interrupted" && !last.text) {
      line = INTERRUPTED_TEXT;
    } else {
      line = toPlainText(last.text || "") || "Done";
    }
  }
  // Events kept for it while it's held (US-011 AC8).
  const waiting = waitingText(queued);
  if (isPaused) {
    status = "Paused";
    line = waiting ? `Paused · ${waiting}` : "Paused";
  }
  if (run) {
    status = "Running";
    line = "Running now…";
    at = run.startedAt || new Date(now || Date.now()).toISOString();
  }
  // Over budget: it won't start again until kept running or raised (US-019).
  const budgetState =
    budget && budget.over
      ? "over"
      : budget && budget.overall === "warn"
        ? "warn"
        : null;
  if (budgetState === "over") {
    status = "Over budget";
    line = `Over ${budgetLimitText(budget)}${waiting ? ` · ${waiting}` : ""}`;
  }
  if (mine.length) {
    status = "Needs approval";
    const tool = mine[0].request.toolName;
    line = `Needs approval${tool ? ` · ${tool}` : ""}`;
    at = mine[0].createdAt || at;
  }
  return {
    bot,
    id: bot.id,
    name: bot.name || bot.id,
    isLead: bot.role === "lead",
    status,
    line,
    at,
    approvals: mine.length,
    budget: budgetState,
  };
}

// Waiting on you: an approval, or over budget.
const needsYou = (c) => !!(c.approvals || c.budget === "over");

const atOf = (c) => {
  const t = c.at ? Date.parse(c.at) : NaN;
  return Number.isNaN(t) ? 0 : t;
};

function sortContacts(list, sort) {
  const byName = (a, b) => lower(a.name).localeCompare(lower(b.name));
  return list.slice().sort((a, b) => {
    if (sort === "az") return byName(a, b);
    // Needing you first, then newest activity; quiet bots by name.
    if (needsYou(b) !== needsYou(a)) return needsYou(b) ? 1 : -1;
    return atOf(b) - atOf(a) || byName(a, b);
  });
}

/**
 * The lead of the dashboard that's open, pinned at the top of the Bots
 * panel (consolidation Phase 4a) — or null (no dashboard open, or no lead).
 */
export function pinnedLeadOf(bots, workspaceId) {
  if (workspaceId === null || workspaceId === undefined) return null;
  return (
    (bots || []).find(
      (b) =>
        b &&
        b.role === "lead" &&
        b.workspaceId !== null &&
        b.workspaceId !== undefined &&
        String(b.workspaceId) === String(workspaceId),
    ) || null
  );
}

/** Whether the Dash team's pinned row matches a search. */
export function dashTeamMatches(query) {
  const q = lower(query).trim();
  return !q || "dash team".includes(q);
}

/**
 * The contacts list's sections.
 * @param {object} args
 *   bots, workspaces, lastRuns ({ [botId]: { at, status, text, error } }),
 *   running, approvals, paused (Set of bot ids), budgets ({ [botId]:
 *   botStatus }), sort ("recent" | "az"),
 *   byTeam, query, now, exclude (bot ids shown elsewhere — the pinned lead)
 * @returns {Array<{ key, label, contacts }>} — one section ("All bots") when
 *   not grouped; empty sections left out.
 */
export function contactSections({
  bots = [],
  workspaces = [],
  lastRuns = {},
  running = [],
  approvals = [],
  paused = new Set(),
  budgets = {},
  queued = {},
  sort = "recent",
  byTeam = true,
  query = "",
  now = Date.now(),
  exclude = [],
} = {}) {
  const q = lower(query).trim();
  const visible = (bots || []).filter(
    (b) =>
      b && b.id && !exclude.includes(b.id) && (!q || lower(b.name).includes(q)),
  );
  const contact = (b) =>
    contactOf(b, {
      last: lastRuns[b.id] || null,
      running,
      approvals,
      paused,
      budget: budgets[b.id] || null,
      queued: queued[b.id] || 0,
      now,
    });
  if (!byTeam) {
    const contacts = sortContacts(visible.map(contact), sort);
    return contacts.length ? [{ key: "all", label: "All bots", contacts }] : [];
  }
  const groups = groupBotsByTeam(visible, workspaces).map((g) => ({
    key: g.workspaceId === null ? "none" : g.workspaceId,
    label: g.workspaceId === null ? "No dashboard" : g.label,
    contacts: sortContacts(g.bots.map(contact), sort),
  }));
  if (sort === "az") {
    // Dashboards A–Z too; bots on no dashboard last.
    return groups.sort((a, b) =>
      a.key === "none"
        ? 1
        : b.key === "none"
          ? -1
          : lower(a.label).localeCompare(lower(b.label)),
    );
  }
  // Recent: the team with the newest activity (or something waiting) first.
  const lead = (g) => g.contacts[0];
  return groups.sort((a, b) => {
    const x = lead(a);
    const y = lead(b);
    if (needsYou(y) !== needsYou(x)) return needsYou(y) ? 1 : -1;
    return atOf(y) - atOf(x);
  });
}

/** The first bot waiting on an approval (the "Needs you" banner opens it). */
export function firstWaiting(approvals, bots) {
  const ids = new Set((bots || []).map((b) => b && b.id));
  const a = (approvals || []).find(
    (x) => x && x.request && ids.has(x.request.botId),
  );
  return a ? a.request.botId : null;
}

/**
 * Everything waiting on you, for the "Needs you" banner (TEAM-015 AC6,
 * US-019): approvals first, then bots stopped for budget.
 * @returns {{ botIds: string[], approvals: object[], overBudget: string[] }}
 */
export function needsYouItems(approvals, bots, budgets = {}) {
  const list = bots || [];
  const ids = new Set(list.map((b) => b && b.id));
  const waiting = (approvals || []).filter(
    (x) => x && x.request && ids.has(x.request.botId),
  );
  const overBudget = list
    .filter((b) => b && budgets[b.id] && budgets[b.id].over)
    .map((b) => b.id);
  const botIds = [];
  for (const id of [...waiting.map((a) => a.request.botId), ...overBudget]) {
    if (!botIds.includes(id)) botIds.push(id);
  }
  return { botIds, approvals: waiting, overBudget };
}
