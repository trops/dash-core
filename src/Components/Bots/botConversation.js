import { leadText } from "../../utils/leadReplies";

/**
 * botConversation.js
 *
 * Pure helpers for the Bots view (bot-teams PRD TEAM-011): turn a bot's run
 * records into chat turns, and work out each bot's status and how many things
 * on a team need the user.
 *
 * A run record (BotRunner) carries: trigger, status, startedAt/endedAt,
 * prompt, output (the answer), toolCalls [{ tool, provider, ok }], continued
 * (a reply in the same session), error, outputUnavailable, and — for event
 * runs — source { eventType, label, originBotId, chain }.
 *
 * Turn kinds: "user" (what was asked), "system" (what started a run that
 * nobody typed), "tools" (tool-call rows), "bot" (the answer), "error",
 * "divider" (a new conversation started).
 */

const sameId = (id) => id;

/**
 * The note while a run waits to try again (US-023): "Overloaded — trying
 * again in 8s (2 of 3)".
 * @param {{ reason?: string, attempt: number, of: number, delayMs?: number }} retry
 */
export function retryNote(retry) {
  const r = retry || {};
  const secs = Math.max(1, Math.round((r.delayMs || 0) / 1000));
  return `${r.reason || "Something went wrong"} — trying again in ${secs}s (${r.attempt} of ${r.of})`;
}

/**
 * "2 events waiting" — events kept for a paused / over-budget bot (US-011
 * AC8), or null when none.
 */
export function waitingText(n) {
  if (!n) return null;
  return `${n} event${n === 1 ? "" : "s"} waiting`;
}

/** A run stopped because Dash quit mid-way (US-018 AC6). */
export const INTERRUPTED_TEXT = "Interrupted when Dash quit";

/**
 * What started a run nobody typed, or null for typed runs. Event runs name
 * their event (the bot's subscription label) and, for bot events, the chain
 * of bots that led here. Runs recorded before `source` existed fall back to
 * "Triggered by an event".
 *
 * @param {object} r a run record
 * @param {(botId: string) => string} [nameOf] bot id → name
 */
export function triggerLabel(r, nameOf = sameId) {
  if (!r) return null;
  if (r.trigger === "schedule") return "Scheduled run";
  // A run streaming in that this window didn't start (Run now, a trigger…).
  if (r.trigger === "running") return "Running now";
  if (r.trigger !== "event") return null;
  const src = r.source;
  if (!src || !(src.label || src.eventType)) return "Triggered by an event";
  let text =
    botEventText(src, nameOf) || `Triggered by ${src.label || src.eventType}`;
  const chain = Array.isArray(src.chain) ? src.chain : [];
  if (chain.length > 1) text += ` · ${chain.map(nameOf).join(" → ")}`;
  return text;
}

/**
 * A run that came via Dash's MCP server for a task (bot-teams TEAM-016):
 * "via MCP · voice-assistant" for a team lead's task (the task itself says
 * whether it was confirmed with a passphrase — teams choose),
 * "Picking a team for a task via MCP" for the Dash Lead's routing. Null
 * otherwise.
 */
export function mcpViaLabel(via) {
  const v = String(via || "");
  if (v === "mcp-route") return "Picking a team for a task via MCP";
  const m = /^mcp-task(?::(.+))?$/.exec(v);
  if (!m) return null;
  return ["via MCP", m[1] || null].filter(Boolean).join(" · ");
}

/**
 * What the run was asked, as the user should read it: a task via MCP is
 * the task itself — not the note added for the lead, nor the routing
 * instructions around it.
 */
export function askedText(r) {
  const prompt = String((r && r.prompt) || "");
  const via = String((r && r.via) || "");
  if (via === "mcp-route") {
    const m = /<task>\n?([\s\S]*?)\n?<\/task>/.exec(prompt);
    return m ? m[1].trim() : prompt;
  }
  if (/^mcp-task(:|$)/.test(via)) {
    return prompt.replace(/\n\n\(A task given via MCP[\s\S]*\)\s*$/, "");
  }
  return prompt;
}

const BOT_EVENT_RE = /^bot:.+\[([^\]]+)\]\.(.+)$/;

/**
 * "Started after Schema Planner completed" for a bot event — what the other
 * bot did, so it doesn't read as this run's own status. Null otherwise.
 */
function botEventText(src, nameOf) {
  const m = String(src.eventType || "").match(BOT_EVENT_RE);
  if (!m) return null;
  const [, botId, event] = m;
  const named = nameOf(botId);
  const who =
    (named && named !== botId ? named : null) ||
    String(src.label || "").split(" › ")[0] ||
    "another bot";
  const did =
    event === "completed" || event === "failed"
      ? event
      : `used ${String(event).split(".").slice(2).join(".") || event}`;
  return `Started after ${who} ${did}`;
}

// The bot's AI model can't run: no model chosen, or its key, credit or quota.
const AI_MODEL_PROBLEM =
  /no ai model chosen|credit balance|api[ -]?key|x-api-key|insufficient[_ ]quota|exceeded your current quota|billing/i;

// An MCP provider problem: a server that couldn't start, or an auth failure.
const PROVIDER_PROBLEM =
  /couldn't start|settings › (connections|providers)|\b(in|on) the (connections|providers) page\b|\b401\b|unauthori[sz]ed|authentication|token (has )?expired|expired token|invalid token|forbidden|\b403\b/i;

/**
 * A run error as a person reads it: raw API errors (`400 {"type":"error",
 * "error":{"message":…}}`) become just their message; anything else is
 * left as is.
 */
export function readableError(text) {
  const raw = text == null ? "" : String(text);
  const start = raw.indexOf("{");
  if (start === -1) return raw;
  try {
    const body = JSON.parse(raw.slice(start));
    const err = body && body.error;
    const message =
      (err && typeof err === "object" && err.message) ||
      (typeof err === "string" && err) ||
      (body && body.message);
    return typeof message === "string" && message ? message : raw;
  } catch (_e) {
    return raw;
  }
}

/**
 * Next steps for a failed run: always run it again (ask again, for a lead);
 * when the bot's AI model can't run (no model, key, credit), a way to change
 * it; when an MCP provider is the problem, a way to its settings.
 *
 * @returns {{ action: "run-again" | "change-model" | "open-settings", label: string, section?: string }[]}
 */
export function errorNextSteps(text, { isLead = false } = {}) {
  if (!text) return [];
  const steps = [
    { action: "run-again", label: isLead ? "Ask again" : "Run again" },
  ];
  if (AI_MODEL_PROBLEM.test(String(text))) {
    steps.push({ action: "change-model", label: "Change AI model" });
  } else if (PROVIDER_PROBLEM.test(String(text))) {
    steps.push({
      action: "open-settings",
      section: "providers",
      label: "Open Connections",
    });
  }
  return steps;
}

function turnsForRun(
  r,
  { pending = false, stale = false, nameOf = sameId } = {},
) {
  const turns = [];
  const at = r.startedAt || r.at || null;
  // An event that came while it was paused, skipped by its "While paused"
  // setting (US-011 AC8): one line, no conversation.
  if (r.status === "skipped" && r.skipped === "paused") {
    const what = r.source && (r.source.label || r.source.eventType);
    return [
      {
        kind: "system",
        text: `Skipped while paused${what ? ` · ${what}` : ""}`,
        at,
      },
    ];
  }
  const label = triggerLabel(r, nameOf);
  if (label) {
    // Event prompts are machine-written (and fence untrusted payloads) — show
    // what started the run, not the raw prompt.
    turns.push({ kind: "system", text: label, at });
  } else if (r.prompt) {
    // Asked on the user's behalf (TEAM-004) — say by what, then show the
    // question. "assistant": the AI Assistant panel (retired in 5e-2c; older
    // runs keep it); "mcp": another app through Dash's MCP server.
    if (r.via === "assistant") {
      turns.push({ kind: "system", text: "Asked via the AI Assistant", at });
    } else if (r.via === "mcp") {
      turns.push({
        kind: "system",
        text: "Asked through Dash's MCP server",
        at,
      });
    } else if (r.via === "create") {
      // From Create's Ask box "To:" (create-entry 5e-2a).
      turns.push({ kind: "system", text: "Asked from Create", at });
    } else if (mcpViaLabel(r.via)) {
      // A task via MCP, or the Dash Lead picking its team (TEAM-016).
      turns.push({ kind: "system", text: mcpViaLabel(r.via), at });
    }
    // Typed by the user: a manual run, a reply, or a question to the lead.
    turns.push({ kind: "user", text: askedText(r), at });
  } else {
    // Started with no prompt (Run now) — still its own, labelled run.
    turns.push({ kind: "system", text: "Run now", at });
  }
  if (Array.isArray(r.toolCalls) && r.toolCalls.length) {
    // Only a run in progress has tool calls still going; a finished run's
    // unanswered ones didn't finish (no spinner).
    turns.push({ kind: "tools", calls: r.toolCalls, at, live: pending });
  }
  if (r.status === "failed" && r.error) {
    // The prompt rides along so "Run again" can repeat the run.
    turns.push({
      kind: "error",
      text: readableError(r.error),
      prompt: r.prompt || "",
      at: r.endedAt || at,
      // A later run exists — this failure is history (no Run again / Change
      // AI model; the bot may already be fixed).
      stale,
    });
  }
  // Stopped before it answered (Stop in the chat, TEAM-015): say so, so the
  // question isn't left hanging.
  if (r.status === "stopped" && !r.output && !pending) {
    turns.push({ kind: "system", text: "Stopped", at: r.endedAt || at });
  }
  // Trying again after temporary trouble (US-023), while it waits.
  if (pending && r.retry) {
    turns.push({ kind: "system", text: retryNote(r.retry), at });
  }
  if (r.outputUnavailable) {
    turns.push({
      kind: "bot",
      unavailable: true,
      text: "",
      at: r.endedAt || at,
    });
  } else if (r.output || pending) {
    turns.push({
      kind: "bot",
      text: r.output || r.text || "",
      pending,
      at: r.endedAt || at,
      // Shown beside the bot's name: "Sonnet · 2.1k tokens" (TEAM-015 AC8).
      model: r.model || null,
      usage: r.usage || null,
      cost: r.cost || null,
      // The run's window — a lead's drafts made in it are linked here (5b).
      startedAt: r.startedAt || null,
      endedAt: r.endedAt || null,
    });
  }
  // Cut off when Dash quit (US-018 AC6): after whatever it had said.
  if (r.status === "interrupted" && !pending) {
    turns.push({ kind: "system", text: INTERRUPTED_TEXT, at: r.endedAt || at });
  }
  return turns;
}

/**
 * @param {object[]} runs  oldest first
 * @param {{ live?: { prompt?, text?, toolCalls?, continued? }, nameOf?: Function }} [opts]
 *        the run in progress, if any; bot id → name for trigger chains
 * @returns {object[]} turns
 */
export function buildConversation(runs, { live = null, nameOf = sameId } = {}) {
  const list = Array.isArray(runs) ? runs.filter(Boolean) : [];
  const turns = [];
  list.forEach((r, i) => {
    if (i > 0 && !r.continued) {
      turns.push({
        kind: "divider",
        text: "New conversation",
        at: r.startedAt || r.at || null,
      });
    }
    const later = i < list.length - 1 || !!live;
    turns.push(...turnsForRun(r, { nameOf, stale: later }));
  });
  if (live) {
    if (list.length && !live.continued) {
      turns.push({ kind: "divider", text: "New conversation", at: null });
    }
    turns.push(
      ...turnsForRun(
        {
          trigger: live.trigger || "manual",
          prompt: live.prompt || "",
          toolCalls: live.toolCalls || [],
          text: live.text || "",
          retry: live.retry || null,
        },
        { pending: true, nameOf },
      ),
    );
  }
  return turns;
}

/**
 * One bot's status. Needs approval > Running > Paused > Failed (its last run)
 * > Idle.
 */
export function botStatus({ botId, running, paused, approvals, lastRun }) {
  if (
    (approvals || []).some((a) => a && a.request && a.request.botId === botId)
  ) {
    return "Needs approval";
  }
  if ((running || []).includes(botId)) return "Running";
  if (paused && (paused.global || (paused.bots || []).includes(botId))) {
    return "Paused";
  }
  if (lastRun && lastRun.status === "failed") return "Failed";
  return "Idle";
}

/**
 * Bot answers are shown as plain text — never rendered as HTML, because they
 * can quote email or web content. Strip leftover Markdown markers — and a
 * team lead's hand-off marker (2c-2; its button is shown instead).
 */
export function toPlainText(text) {
  return (
    // A lead's hand-off, job offer and reply buttons are for Dash to draw.
    leadText(text)
      // The Dash Lead's pick for a task via MCP (TEAM-016) is for Dash, not
      // the reader — its sentence says the same.
      .replace(/\s*<route>[\s\S]*?<\/route>/gi, "")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/^>\s?/gm, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
  );
}

/**
 * The Bots switch badge: the team's pending approvals plus bots whose last
 * run failed.
 */
export function attentionCount({ botIds, approvals, lastRunByBot }) {
  const ids = new Set(botIds || []);
  const pending = (approvals || []).filter(
    (a) => a && a.request && ids.has(a.request.botId),
  ).length;
  const failed = [...ids].filter(
    (id) =>
      lastRunByBot && lastRunByBot[id] && lastRunByBot[id].status === "failed",
  ).length;
  return pending + failed;
}

/**
 * What to say when a message to a bot didn't start a run (the runner skipped
 * it): paused, busy, or another reason — the message is kept to send again.
 */
export function skipNotice(name, reason) {
  const who = name || "This bot";
  const r = String(reason || "").toLowerCase();
  // A paused bot still takes the user's message: only "all bots are
  // paused" stops it.
  if (r.includes("paused")) {
    return "All bots are paused — turn them back on in the Bots page, then send again.";
  }
  if (r.includes("budget")) {
    return `${who} is over its budget — keep it running this month, then send again.`;
  }
  if (r.includes("in progress") || r.includes("busy")) {
    return `${who} is busy with another run — send again when it finishes.`;
  }
  return reason
    ? `${who} didn't run: ${reason}. Your message is still in the box.`
    : `${who} didn't run. Your message is still in the box.`;
}

/**
 * What a message does to a bot whose job runs on a schedule or on events:
 * it runs the bot now, with the message as its task, tools and all. Null
 * for a lead (it's asked, not run) or a bot that only runs when asked.
 */
export function jobRunNote(bot, isLead = false) {
  if (!bot || isLead) return null;
  const scheduled = (bot.schedules || []).some((s) => s && s.cron);
  const events = (bot.subscriptions || []).length > 0;
  if (!scheduled && !events) return null;
  const when =
    scheduled && events
      ? "on a schedule and on events"
      : scheduled
        ? "on a schedule"
        : "on events";
  return `${bot.name || "This bot"} usually runs ${when}. A message here runs it now, using your message as its instructions. It can use its tools while it runs.`;
}
