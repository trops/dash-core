/**
 * needsYou.js — what needs the user, from every dashboard (lead-workspace
 * release 4, frames 22 and 27–29): a bot waiting for an OK, a bot whose
 * latest run failed, and a plan waiting for a yes in a conversation. Each
 * item says which bot asks and which dashboard it's on, and what it opens.
 * Pure.
 */
import { approvalText } from "../DashTeamApprovals";
import { errorNextSteps, readableError } from "../botConversation";
import { jobTitleText, jobsNeedingYou } from "../../Jobs/jobText";

// A failure older than this isn't news any more.
const FAILURE_DAYS = 7;
// A plan nobody built after this long is left be.
const PLAN_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

const ms = (t) => (typeof t === "number" ? t : Date.parse(t) || 0);
const firstLine = (t) =>
  String(t || "")
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean) || "";
const clip = (t, max) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

/** A run's error as a person reads it, short: no engine wrapper. */
export function errorLine(error, max = 140) {
  const line = firstLine(readableError(error || "")).replace(
    /^(Claude Code|The engine) returned an error( result)?:\s*/i,
    "",
  );
  return clip(line, max);
}

/** "9:12 AM", or "Yesterday", or "Oct 21". */
export function whenText(at, now = Date.now()) {
  const t = ms(at);
  if (!t) return "";
  const d = new Date(t);
  const today = new Date(now);
  const sameDay = d.toDateString() === today.toDateString();
  if (sameDay)
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const yesterday = new Date(now - DAY);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

/**
 * Where a bot belongs, in words and as the conversation to open: a
 * dashboard's bot → its lead's; the Dash team → the Dash Lead; a bot on no
 * dashboard → itself.
 */
function placeOf(bot, { leads, dashboards }) {
  if (!bot) return { dashboard: null, name: "", open: null };
  if (bot.system || bot.dashTeam)
    return {
      dashboard: null,
      name: "Dash team",
      open: { key: "role:dashlead" },
    };
  const id = bot.workspaceId == null ? null : String(bot.workspaceId);
  if (!id) return { dashboard: null, name: "", open: { botId: bot.id } };
  const lead = (leads || []).find((l) => String(l.dashboardId) === id);
  return {
    dashboard: id,
    name:
      (dashboards && dashboards[id]) ||
      (lead && (lead.dashboardName || lead.dashboardLabel)) ||
      "",
    open: lead ? { key: `lead:${lead.botId}` } : { botId: bot.id },
  };
}

/**
 * What needs the user, newest first.
 * @param {object} p
 * @param {object[]} p.approvals   listApprovals()
 * @param {object[]} p.bots        the user's bots and the Dash team's
 * @param {object} p.lastRuns      { [botId]: { at, status, error, text } }
 * @param {object[]} p.running     ids of bots running now
 * @param {object[]} p.recents     listCreateRecent() summaries
 * @param {object[]} p.leads       useTeamLeads()
 * @param {object} p.dashboards    { [id]: name }
 * @param {string|null} p.current  the dashboard shown
 * @param {number} p.now
 * @param {number} p.seenAt        when the user last looked (for NEW)
 * @param {Function} [p.jobOfBot]  botId → the open job it works in
 *   (DASH-170): an approval names it, `job: { id, number, stepId }`
 * @param {object[]} [p.botChanges] bot creates and changes an app asked
 *   for over MCP, waiting for the user (DASH-42): listWaitingBotChanges()
 * @param {object[]} [p.jobs]      listJobs() (DASH-166): every job that
 *   waits on you (jobsNeedingYou: a check waiting for your look, a
 *   question, a paused bot) is an item of its own, `kind: "job"`, unless
 *   an approval already names that job
 * @returns {object[]} items: { id, kind: "approval" | "job" | "failed" |
 *   "plan" | "test" | "botform" | "botchange",
 *   at, who, where, dashboard, title, text, convo?, isNew, open, … } —
 *   `dashboard`: the dashboard's id it's on, or null
 */
export function needsYou({
  approvals = [],
  bots = [],
  lastRuns = {},
  running = [],
  recents = [],
  leads = [],
  dashboards = {},
  current = null,
  now = Date.now(),
  seenAt = 0,
  jobOfBot = null,
  jobs = [],
  botChanges = [],
  goals = [],
} = {}) {
  const byId = new Map((bots || []).map((b) => [String(b.id), b]));
  const here = current == null ? null : String(current);
  const items = [];
  // Jobs an approval already names (its card is the job's).
  const asked = new Set();
  const tagged = (place) =>
    place.dashboard && place.dashboard !== here ? place.name : "";

  for (const a of approvals || []) {
    const req = (a && a.request) || {};
    const bot = byId.get(String(req.botId)) || null;
    const name = (bot && bot.name) || "A bot";
    const place = placeOf(bot, { leads, dashboards });
    const job = typeof jobOfBot === "function" ? jobOfBot(req.botId) : null;
    if (job && job.id) asked.add(String(job.id));
    // The step of the job it asks from: #N opens there.
    const step =
      job &&
      (job.steps || []).find(
        (s) =>
          String(s.botId) === String(req.botId) &&
          ["running", "checking", "needs-you"].includes(s.status),
      );
    items.push({
      id: `approval:${a.id}`,
      job:
        job && job.id
          ? {
              id: job.id,
              number: job.number || null,
              stepId: step ? step.id : null,
            }
          : null,
      dashboard:
        job && job.workspaceId != null
          ? String(job.workspaceId)
          : place.dashboard,
      kind: "approval",
      approvalId: a.id,
      request: req,
      botId: req.botId,
      at: ms(a.createdAt) || now,
      who: place.name ? `${name} · ${place.name}` : name,
      where: tagged(place),
      // What it wants to do (frame 22): "Inbox Watch wants to use …".
      title: approvalText(req, name).replace(/\.$/, ""),
      text: req.reason ? String(req.reason) : "It waits for your answer.",
      open: place.open,
    });
  }

  // Bot changes an app asked for over MCP (DASH-42): confirmed or denied
  // here, so the passphrase never has to go through the app.
  for (const c of botChanges || []) {
    if (!c || !c.id || ms(c.expiresAt) <= now) continue;
    const dashboard = c.teamId == null ? null : String(c.teamId);
    const team = dashboard ? (dashboards && dashboards[dashboard]) || "" : "";
    const who = c.from ? `${c.from} · over MCP` : "An app over MCP";
    const name = c.name ? `“${clip(String(c.name), 40)}”` : "a bot";
    items.push({
      id: `botchange:${c.id}`,
      kind: "botchange",
      changeId: c.id,
      botId: c.botId || null,
      dashboard,
      at: ms(c.createdAt) || now,
      who: team ? `${who} · ${team}` : who,
      where: dashboard && dashboard !== here ? team : "",
      title:
        c.kind === "create"
          ? `Create ${name}?`
          : c.kind === "settings"
            ? `Change ${team || "a team"}'s settings?`
            : `Change ${name}?`,
      text: c.summary || "",
      convo: `Waits until ${whenText(c.expiresAt, now)}. Nothing is saved until you confirm.`,
      open: c.botId ? { botId: c.botId } : null,
    });
  }

  // Jobs that wait on you (DASH-166): the same list the Jobs panel and the
  // Jobs tab count, so every "needs you" matches and opens #N at its step.
  for (const { job, step, text } of jobsNeedingYou(jobs, approvals)) {
    if (asked.has(String(job.id))) continue;
    const dashboard = job.workspaceId == null ? null : String(job.workspaceId);
    const name = dashboard
      ? (dashboards && dashboards[dashboard]) || job.dashboardName || ""
      : "";
    const who = step.botName || "A bot";
    items.push({
      id: `job:${job.id}:${step.id}`,
      kind: "job",
      job: { id: job.id, number: job.number || null, stepId: step.id },
      jobId: job.id,
      stepId: step.id,
      botId: step.botId,
      // The board's Plan / Question cards (DASH-330): its step's checks
      // (a "You approve" stop or a question), its bot and what it did.
      goalId: step.goalId || null,
      botName: step.botName || "",
      planText: step.summary || "",
      dashboard,
      at: ms(job.updatedAt) || ms(job.createdAt) || now,
      who: name ? `${who} · ${name}` : who,
      where: dashboard && dashboard !== here ? name : "",
      title: text,
      text: jobTitleText(job) || "It waits for you.",
      // Its dashboard's Jobs screen opens on it (DASH-339).
      open: { jobId: job.id, stepId: step.id, workspaceId: dashboard },
    });
  }

  // A goal (a bot's checks job) waiting on you outside any open job
  // (DASH-330): the team bar counts it, so the Inbox lists it too.
  const inOpenJobs = new Set();
  for (const j of jobs || []) {
    if (!j || ["done", "failed", "stopped"].includes(j.status)) continue;
    for (const st of j.steps || [])
      if (st && st.goalId) inOpenJobs.add(st.goalId);
  }
  for (const g of goals || []) {
    if (!g || !g.id || inOpenJobs.has(g.id) || g.closed) continue;
    if (g.flow && g.flow.kind !== "bot-checks") continue;
    if (g.status !== "needs-you" && g.status !== "ready") continue;
    const dashboard = g.workspaceId == null ? null : String(g.workspaceId);
    const name = dashboard ? (dashboards && dashboards[dashboard]) || "" : "";
    items.push({
      id: `goal:${g.id}`,
      kind: "goal",
      goalId: g.id,
      dashboard,
      at: ms(g.updatedAt) || ms(g.createdAt) || now,
      who: name || "A bot",
      where: dashboard && dashboard !== here ? name : "",
      title: g.title || "Its work waits for you",
      text: "It waits for your OK.",
      open: null,
    });
  }

  // A job waiting for a folder another team's job works in (DASH-330, W3):
  // the board's card asks Wait for it or Start anyway, until you pick.
  for (const job of jobs || []) {
    const w = job && job.queued ? job.waitsFor : null;
    if (!w || w.kind !== "folder" || w.chosen === "wait") continue;
    const dashboard = job.workspaceId == null ? null : String(job.workspaceId);
    const team = (dashboard && dashboards && dashboards[dashboard]) || "";
    const other = (dashboards && dashboards[String(w.workspaceId)]) || "";
    const number = job.number ? `Job #${job.number}` : "A job";
    const theirs = w.number ? `job #${w.number}` : "job";
    items.push({
      id: `folder:${job.id}`,
      kind: "folder",
      jobId: job.id,
      dashboard,
      at: ms(job.queuedAt) || ms(job.createdAt) || now,
      who: team || "Your team",
      where: dashboard && dashboard !== here ? team : "",
      title: `${team ? `${team} · ` : ""}${number} wants to start`,
      text: `${other ? `${other}'s ${theirs}` : `Another team's ${theirs}`} is working in ${w.folder} right now.`,
      open: { jobId: job.id, workspaceId: dashboard },
    });
  }

  // listRunning: [{ id, name, workspaceId, startedAt }].
  const busy = new Set(
    (running || []).map((r) =>
      String(r && typeof r === "object" ? r.id || r.botId : r),
    ),
  );
  for (const bot of bots || []) {
    const run = lastRuns && lastRuns[bot.id];
    if (!run || run.status !== "failed") continue;
    // Leads answer in their conversations; the Dash team in theirs.
    if (bot.role === "lead" || bot.system || bot.dashTeam) continue;
    if (busy.has(String(bot.id))) continue;
    const at = ms(run.at);
    if (!at || now - at > FAILURE_DAYS * DAY) continue;
    const error = errorLine(run.error || run.text || "");
    const place = placeOf(bot, { leads, dashboards });
    // A connection problem is fixed on the Providers page, not by trying again.
    const reconnect = errorNextSteps(error).some(
      (s) => s.action === "open-settings",
    );
    const servers = Array.isArray(bot.mcpServers) ? bot.mcpServers : [];
    items.push({
      id: `failed:${bot.id}:${at}`,
      kind: "failed",
      dashboard: place.dashboard,
      botId: bot.id,
      at,
      who: place.name ? `${bot.name} · ${place.name}` : bot.name,
      where: tagged(place),
      title: reconnect ? `${bot.name} couldn't run` : `${bot.name} failed`,
      text: error || "Its last run didn't finish.",
      reconnect,
      provider: reconnect && servers.length === 1 ? servers[0] : null,
      // Fixed on the bot's own page (its model, its connections).
      open: { botId: bot.id },
    });
  }

  for (const r of recents || []) {
    if (!r || r.kind !== "question" || !r.planned) continue;
    // Built, or building: nothing to say yes to any more.
    if (r.built && r.built !== "removed") continue;
    // When the plan came in — chatting on in its conversation isn't news.
    const at = ms(r.plannedAt) || ms(r.updatedAt);
    if (!at || now - at > PLAN_DAYS * DAY) continue;
    const key = r.with || "role:dashlead";
    const lead = key.startsWith("lead:")
      ? (leads || []).find((l) => `lead:${l.botId}` === key) || null
      : null;
    const leadName = lead ? lead.leadName : r.to || "Dash Lead";
    const dashboard = lead ? String(lead.dashboardId) : null;
    items.push({
      id: `plan:${r.id}`,
      kind: "plan",
      dashboard,
      at,
      who: lead
        ? `Planner · Dash team, for ${leadName}`
        : "Planner · Dash team",
      where:
        dashboard && dashboard !== here
          ? (dashboards && dashboards[dashboard]) || lead.dashboardName || ""
          : "",
      title: `A plan is ready: ${clip(r.planName || r.title || "your plan", 48)}`,
      text: "It's waiting for your yes.",
      convo: `In your conversation with ${leadName} · “${clip(r.title || "Plan", 60)}”`,
      open: { key, recentId: r.id },
    });
  }

  // Bots not created until they're tested (bot-test-run TST-003): one an
  // Ask AI build made, waiting for its test; a new bot's form closed before
  // it was created.
  for (const r of recents || []) {
    if (!r) continue;
    const at = ms(r.updatedAt);
    if (!at) continue;
    // A kept form stays until it's created or discarded — nowhere else
    // lists it; a waiting test goes quiet after a week, like a plan.
    if (r.kind !== "botform" && now - at > PLAN_DAYS * DAY) continue;
    if (r.kind === "question" && r.waitingTest) {
      const key = r.with || "role:dashlead";
      const lead = key.startsWith("lead:")
        ? (leads || []).find((l) => `lead:${l.botId}` === key) || null
        : null;
      const leadName = lead ? lead.leadName : r.to || "Dash Lead";
      const dashboard = lead ? String(lead.dashboardId) : null;
      items.push({
        id: `test:${r.id}`,
        kind: "test",
        dashboard,
        at,
        who: lead ? `Dash team, for ${leadName}` : "Dash team",
        where:
          dashboard && dashboard !== here
            ? (dashboards && dashboards[dashboard]) || lead.dashboardName || ""
            : "",
        title: `${clip(r.waitingTest, 48)} is waiting for its test`,
        text: "Nothing is saved until you test it and save it.",
        convo: `In your conversation with ${leadName} · “${clip(r.title || "Plan", 60)}”`,
        open: { key, recentId: r.id },
      });
    } else if (r.kind === "botform") {
      // A bot by that name exists now (made some other way, e.g. the lead's
      // Create <name>): the kept form needs nothing more, so it leaves.
      const formName = String(r.title || "")
        .trim()
        .toLowerCase();
      if (
        formName &&
        (bots || []).some(
          (b) =>
            b &&
            String(b.name || "")
              .trim()
              .toLowerCase() === formName,
        )
      )
        continue;
      const dashboard = r.workspaceId == null ? null : String(r.workspaceId);
      items.push({
        id: `botform:${r.id}`,
        kind: "botform",
        dashboard,
        at,
        who: "New bot",
        where:
          dashboard && dashboard !== here
            ? (dashboards && dashboards[dashboard]) || ""
            : "",
        title: `${clip(r.title || "New bot", 48)} isn't created yet`,
        text: "Test it to create it. What you typed is kept.",
        draftId: r.id,
        open: null,
      });
    }
  }

  return items
    .map((it) => ({ ...it, isNew: !!seenAt && it.at > seenAt }))
    .sort((a, b) => b.at - a.at);
}

/**
 * What needs you in one dashboard's jobs (DASH-166): the items of
 * needsYou() that name a job on it — the Jobs panel's NEEDS YOU, and the
 * count on its toggle and the Jobs tab.
 */
/** What waits on you outside any job on one dashboard (DASH-330). */
export function goalNeedsHere(items, workspaceId) {
  if (workspaceId == null) return [];
  const id = String(workspaceId);
  return (items || []).filter(
    (it) => it && it.kind === "goal" && it.dashboard === id,
  );
}

export function jobNeedsHere(items, workspaceId) {
  if (workspaceId == null) return [];
  const id = String(workspaceId);
  return (items || []).filter(
    (it) => it && it.job && it.job.id && it.dashboard === id,
  );
}

export default needsYou;
