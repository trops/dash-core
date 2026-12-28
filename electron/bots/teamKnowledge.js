/**
 * teamKnowledge.js: what a team lead looks up about its own dashboard
 * itself, without asking a bot (bot-teams PRD TEAM-002 AC11): its jobs, its
 * workflow and its team settings. Read-only. The words only: teamTools.js
 * fences them as data, and scopes them to the lead's own dashboard.
 *
 * Pure (NFR-006): the jobs, bots, settings and approvals are passed in.
 */
"use strict";

const { chainAfter } = require("../jobs/chainJobs");
const { fill, rowsText, settingTexts } = require("./teamValues");

const MAX_JOBS = 30;
const SAID_LIMIT = 1500;

const KNOWLEDGE_TOOLS = [
  {
    name: "team_jobs",
    description:
      "Your dashboard's jobs, newest first: each job's number, what it's about, how it stands, its bots, and what waits for the user. With `job` (its number), that job in full: what each bot said, its checks, errors, files and branch.",
    inputSchema: {
      type: "object",
      properties: {
        job: { type: "number", description: "A job's number, e.g. 26." },
        open: {
          type: "boolean",
          description: "Only jobs still going or waiting for the user.",
        },
        limit: {
          type: "number",
          description: `How many jobs (default 10, max ${MAX_JOBS}).`,
        },
      },
    },
  },
  {
    name: "team_workflow",
    description:
      "Your dashboard's workflow: its bots in order, what starts it, each bot's folders and commands, its checks, where the user approves, which bots are paused, and the bots that aren't in it.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "team_settings",
    description:
      "Your dashboard's team settings: its work folder, repos, tracker and the team's other shared values.",
    inputSchema: { type: "object", properties: {} },
  },
];

const clip = (s, n) => {
  const t = String(s == null ? "" : s).trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

/** A time as the user's clock shows it ("Dec 27, 2026, 2:24 PM"). */
const when = (iso) => {
  const d = new Date(iso);
  return iso && !Number.isNaN(d.getTime())
    ? d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })
    : "?";
};

const STATUS = {
  "needs-you": "waiting for the user",
  running: "running",
  checking: "having its checks run",
  queued: "waiting its turn",
  done: "done",
  failed: "failed",
  stopped: "stopped",
};
const statusWord = (s) => STATUS[s] || s || "unknown";

/** A question to the lead (only it answered), not work: left out. */
function isTalk(job) {
  const by = job && job.startedBy && job.startedBy.kind;
  return (
    !!job.leadId &&
    (by === "you" || by === "mcp") &&
    job.status !== "needs-you" &&
    (job.steps || []).every((s) => s.botId === job.leadId && !s.goalId)
  );
}

const yourChecks = (bot) =>
  ((bot && bot.checks && bot.checks.steps) || [])
    .filter((c) => c && c.kind === "you")
    .map((c) => c.name || "You approve");

/** What a step waits for the user for, in words; "" when it doesn't. */
function waitsFor(step, bot, approvals) {
  const asked = (approvals || []).find(
    (a) => a && a.botId === step.botId && step.status === "running",
  );
  if (asked) return `the user to allow ${asked.toolName || "a tool"}`;
  if (step.status !== "needs-you") return "";
  if (step.waiting === "paused") return "the user to turn the bot on";
  const said = String(step.summary || "");
  if (/^It asks:/.test(said)) return `an answer. ${clip(said, 600)}`;
  const yours = yourChecks(bot);
  return yours.length
    ? `the user's approval ("${yours.join('", "')}")`
    : "the user";
}

const titleOf = (job) =>
  job.item && job.item.id
    ? `${job.item.id} ${job.item.title || ""}`.trim()
    : clip(job.title, 200) || "Untitled";

function jobLine(job, botOf, approvals) {
  const steps = (job.steps || [])
    .map((s) => `${s.botName || "A bot"} (${statusWord(s.status)})`)
    .join(" → ");
  const waits = (job.steps || [])
    .map((s) => [s, waitsFor(s, botOf(s.botId), approvals)])
    .filter(([, w]) => w)
    .map(([s, w]) => `\n  ${s.botName || "A bot"} waits for ${w}`)
    .join("");
  return `- Job #${job.number || "?"} · ${titleOf(job)} · ${statusWord(job.status)} · started ${when(job.createdAt)}${job.endedAt ? ` · ended ${when(job.endedAt)}` : ""}\n  Bots: ${steps || "none yet"}${waits}`;
}

function jobInFull(job, botOf, approvals) {
  const out = [
    `Job #${job.number || "?"}: ${titleOf(job)}`,
    `Status: ${statusWord(job.status)}`,
    `Started: ${when(job.createdAt)}${job.endedAt ? `, ended ${when(job.endedAt)}` : ""}`,
  ];
  if (job.item && job.item.url) out.push(`Ticket: ${job.item.url}`);
  if ((job.tries || []).length) out.push(`Try: ${job.tries.length + 1}`);
  if (job.workspace && job.workspace.branch)
    out.push(`Branch: ${job.workspace.branch}`);
  for (const s of job.steps || []) {
    const waits = waitsFor(s, botOf(s.botId), approvals);
    const files = s.handoff && s.handoff.files;
    out.push(
      "",
      `${s.botName || "A bot"}: ${statusWord(s.status)}${s.startedAt ? `, started ${when(s.startedAt)}` : ""}${s.endedAt ? `, ended ${when(s.endedAt)}` : ""}`,
    );
    if (waits) out.push(`  Waits for ${waits}`);
    if (s.summary) out.push(`  Said: ${clip(s.summary, SAID_LIMIT)}`);
    if (s.error) out.push(`  Error: ${clip(s.error, 500)}`);
    if (Array.isArray(files) && files.length)
      out.push(`  Files: ${clip(files.join(", "), 500)}`);
    for (const c of s.checks || []) {
      out.push(
        `  Check "${c.name || c.checkId}": ${c.pass ? "passed" : `didn't pass${c.reason ? ` (${clip(c.reason, 300)})` : ""}`}`,
      );
    }
  }
  return out.join("\n");
}

/**
 * @param {object[]} jobs      the dashboard's jobs, newest first
 * @param {object[]} bots      its team, the lead too
 * @param {object[]} approvals tool approvals waiting for the user
 * @param {{ job?, open?, limit? }} args
 */
function jobsText({ jobs, bots, approvals }, args = {}) {
  const botOf = (id) => (bots || []).find((b) => b.id === id) || null;
  if (args.job !== undefined && args.job !== null && args.job !== "") {
    const n = Number(String(args.job).replace(/^#/, ""));
    const job = (jobs || []).find((j) => Number(j.number) === n);
    return job
      ? jobInFull(job, botOf, approvals)
      : `There's no job #${args.job} on this dashboard.`;
  }
  const work = (jobs || []).filter((j) => !isTalk(j));
  const open = (j) =>
    j.status === "running" || j.status === "needs-you" || j.status === "queued";
  const shown = args.open ? work.filter(open) : work;
  if (!shown.length) {
    return args.open && work.length
      ? "No job is going or waiting for the user."
      : "This dashboard has no jobs yet.";
  }
  const limit = Math.max(1, Math.min(MAX_JOBS, Number(args.limit) || 10));
  const lines = shown
    .slice(0, limit)
    .map((j) => jobLine(j, botOf, approvals))
    .join("\n");
  const more = shown.length - limit;
  return more > 0 ? `${lines}\n(${more} older not shown)` : lines;
}

const startsText = (bot) => {
  const on = [
    ...(bot.schedules || []).map((s) => s && s.cron && `schedule ${s.cron}`),
    ...(bot.subscriptions || []).map((s) => s && (s.label || s.eventType)),
  ].filter(Boolean);
  return on.length ? on.join("; ") : "when the user runs it";
};

/**
 * Where a bot works and what it may run, the team's settings filled in
 * ("{workRoot}/app" → "/Users/me/work/app").
 */
function reachText(bot, settings) {
  const { text } = settingTexts({
    declared: (settings && settings.declared) || [],
    values: (settings && settings.values) || {},
  });
  const folders = (Array.isArray(bot.projects) ? bot.projects : [])
    .map((p) => fill(String(p || ""), text))
    .filter(Boolean);
  const cmd = bot.commands || {};
  const may = (cmd.allowed || []).join(", ");
  const never = (cmd.blocked || []).join(", ");
  return [
    `Works in: ${folders.join(", ") || "no folder of its own"}`,
    may ? `May run without asking: ${clip(may, 600)}` : "",
    never ? `Never runs: ${clip(never, 300)}` : "",
  ].filter(Boolean);
}

/** The team's lines: each starts at a bot no other bot of the team starts. */
function workflowLines(store, bots) {
  const lines = (bots || []).map((b) => [
    b,
    ...chainAfter(store, b)
      .map((n) => bots.find((x) => x.id === n.botId))
      .filter(Boolean),
  ]);
  const after = new Set(lines.flatMap((l) => l.slice(1).map((b) => b.id)));
  return lines.filter((l) => l.length > 1 && !after.has(l[0].id));
}

/**
 * @param {object} store  the bots ({ list() })
 * @param {object[]} bots its team, the lead too
 * @param {object} settings the team's settings
 * @param {(id) => boolean} isPaused
 */
function workflowText({ store, bots, settings, isPaused }) {
  const lines = workflowLines(store, bots);
  const step = (b, i) => {
    const checks = ((b.checks && b.checks.steps) || []).filter(Boolean);
    const ran = checks.filter((c) => c.kind !== "you").map((c) => c.name);
    const yours = yourChecks(b);
    return [
      `${i + 1}. ${b.name}${isPaused(b.id) ? " (paused)" : ""}`,
      i === 0 ? `   Starts on: ${startsText(b)}` : "",
      ...reachText(b, settings).map((l) => `   ${l}`),
      ran.length ? `   Its checks: ${ran.filter(Boolean).join(", ")}` : "",
      yours.length ? `   The user approves: ${yours.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  };
  const name = settings && settings.workflowName;
  const out = lines.map((l) => l.map(step).join("\n"));
  if (!lines.length) out.push("This dashboard's bots aren't in a workflow.");
  else if (name) out.unshift(`Workflow: ${name}`);
  const inLine = new Set(lines.flat().map((b) => b.id));
  const others = (bots || []).filter(
    (b) => b.role !== "lead" && !inLine.has(b.id),
  );
  if (others.length) {
    out.push(
      `Not in the workflow:\n${others
        .map(
          (b) =>
            `- ${b.name}${isPaused(b.id) ? " (paused)" : ""}, starts: ${startsText(b)}\n  ${reachText(b, settings).join("\n  ")}`,
        )
        .join("\n")}`,
    );
  }
  return out.join("\n\n");
}

/** @param {object} settings  the team's settings (BotStore) */
function settingsText(settings) {
  const declared = (settings && settings.declared) || [];
  const values = (settings && settings.values) || {};
  if (!declared.length) return "This dashboard has no team settings yet.";
  const { text } = settingTexts({ declared, values });
  return declared
    .map((d) => {
      const label = d.label || d.name;
      if (d.type === "table") {
        const rows = Array.isArray(values[d.name]) ? values[d.name] : d.default;
        const listed = Array.isArray(rows) ? rowsText(d, rows) : "";
        return `- ${label}: ${listed ? `\n${listed.replace(/^/gm, "  ")}` : "not set"}`;
      }
      const v = text[d.name];
      return `- ${label}: ${v === undefined || v === "" ? "not set" : clip(v, 600)}`;
    })
    .join("\n");
}

module.exports = {
  KNOWLEDGE_TOOLS,
  jobsText,
  reachText,
  workflowText,
  settingsText,
};
