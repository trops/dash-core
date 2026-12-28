/**
 * jobLogView.js — a job read like the Build log (DASH-150, DASH-168): its
 * bots as steps (done ones folded to a line with their time, the working
 * one open, the ones to come as next), each step's checks listed from the
 * start of the try (passed, failed, running with its time, waiting), and a
 * step's live activity feed from its log (electron/jobs/jobLog.js).
 *
 *   checkList     every check of a step's try, in order, with its state
 *   foldChecks    passed checks in a row become one "9 checks passed" row
 *   feedLines     a step's log events as time-stamped lines
 *   feedNow       what the bot is doing now, from its lines
 *   latestLine    a running bot's newest line of its own (never a check's)
 *   stepOutcome   what a finished bot did, in one line (DASH-178)
 *   failedWhy     where and why a step failed, in one line (DASH-178)
 *   logText       the lines as plain text (Copy log)
 *   checkOutputs  a check's whole output from the log, by check and round
 *   jobLogRows    the job's steps as Build log rows, with the bots to come
 *   jobLogHead    "Bot 6 of 9 · running for 12m 40s"
 *
 * Pure: no React, no IPC.
 */
import { retryText, sentBackTry } from "./sentBack";
import { logDuration, logTime } from "../LeadWorkspace/workspaceBuild";
import {
  WORK_STEP,
  isBotJob,
  checkOutputOf,
  jobBot,
  jobTimeline,
  picturesOf,
} from "../Goals/jobTimeline";
import { stepParts } from "./stepView";
import { nothingToDo } from "./jobText";
import { providerDisplayName } from "../../utils/toolNames";

// A record's time is a number (ms); a run's or a step's an ISO string.
const msOf = (v) =>
  typeof v === "number" ? v : v ? Date.parse(v) : Number.NaN;
const between = (from, to) => {
  const a = msOf(from);
  const b = msOf(to);
  return Number.isFinite(a) && Number.isFinite(b) && b >= a
    ? logDuration(b - a)
    : "";
};
const firstLine = (t) =>
  String(t || "")
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean) || "";
const short = (t, n = 90) => {
  const s = String(t || "").trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

/**
 * Every check of a step's current try, in order (DASH-150): each one's
 * state — "done" (passed), "bad" (failed), "running" (with how long),
 * "you" (waits for your look), "warn" (came to you), "next" (the one up
 * next) or "waiting" — and the earlier tries' failures.
 *
 * @returns {{ round, of, rows: object[], earlier: object[] } | null}
 *   row: { id, name, kind, state, side, reason, output, exitCode,
 *          reviewer, said, ms, since }
 */
export function checkList(goal, { now = Date.now() } = {}) {
  if (!isBotJob(goal)) return null;
  const flow = goal.flow;
  const task = (goal.tasks || [])[0] || null;
  const history = ((task && task.history) || []).filter(Boolean);
  // Each record's try: its own round, else counted from the bot's answers
  // before it (each answer starts a try), as jobTimeline counts them.
  const roundOf = new Map();
  let answers = 0;
  for (const h of history) {
    if (h.by !== "you" && h.stepId === WORK_STEP) answers += 1;
    roundOf.set(h, h.round || Math.max(answers, 1));
  }
  const round = Math.max((task && task.round) || 1, answers, 1);
  const of = Math.max((task && task.maxRounds) || flow.maxRounds || 3, round);
  const checks = (flow.steps || []).filter((s) => s && s.id !== WORK_STEP);
  const ofRound = (r) =>
    history.filter(
      (h) =>
        h.by !== "you" &&
        roundOf.get(h) === r &&
        h.stepId &&
        h.stepId !== WORK_STEP,
    );
  const latest = new Map();
  for (const h of ofRound(round)) latest.set(h.stepId, h);
  const status = task ? task.status : null;
  const finished =
    !!goal.closed || ["done", "closed"].includes(status) || !task;
  const at = task ? task.stepId : null;
  const working = at === WORK_STEP;
  // The running check started when the step before it ended.
  const last = history[history.length - 1];
  const since = last ? last.at : task && task.updatedAt;
  // Where each fail sent the work (jobTimeline's words), in order: the
  // timeline's fails are the history's, one for one.
  const thens = jobTimeline(goal)
    .filter((r) => r.type === "failed")
    .map((r) => r.then || null);
  const fails = history.filter(
    (h) => h.by !== "you" && h.stepId !== WORK_STEP && h.status === "failed",
  );
  const thenOf = (rec) => {
    const i = fails.indexOf(rec);
    return i >= 0 ? thens[i] || null : null;
  };
  // The stops you approved this try: your own move, not a check's record.
  const approved = new Set(
    history
      .filter(
        (h) =>
          h.by === "you" && h.status === "done" && roundOf.get(h) === round,
      )
      .map((h) => h.stepId),
  );
  let nextSeen = false;
  const rows = checks.map((c) => {
    const rec = latest.get(c.id);
    const reviewer = c.kind === "bot";
    const row = {
      id: c.id,
      name: c.name || (reviewer ? "Reviewer" : "A check"),
      kind: c.kind,
      state: "waiting",
      side: "waiting",
      reason: "",
      output: null,
      exitCode: null,
      reviewer: reviewer ? (rec && rec.botName) || null : null,
      said: "",
      ms: null,
      since: null,
    };
    if (rec) {
      const { output, exitCode } = checkOutputOf(rec);
      row.output = output;
      row.exitCode = exitCode;
      row.pictures = picturesOf(rec, goal.id);
      row.at = rec.at || null;
      row.reason = rec.summary || "";
      row.ms = typeof rec.ms === "number" ? rec.ms : null;
      if (reviewer) row.said = rec.summary || "";
      const took = row.ms != null ? logDuration(row.ms) : "";
      if (rec.status === "passed") {
        row.state = "done";
        row.side = ["passed", took].filter(Boolean).join(" · ");
      } else if (rec.status === "failed") {
        row.state = "bad";
        row.then = thenOf(rec);
        row.side = ["failed", took].filter(Boolean).join(" · ");
      } else if (rec.verdict === "ask") {
        // The reviewer is unsure (DASH-206): it asks you.
        row.state = "warn";
        row.verdict = "ask";
        row.side = ["unsure: asks you", took].filter(Boolean).join(" · ");
      } else {
        row.state = c.kind === "you" ? "you" : "warn";
        row.side = c.kind === "you" ? "waits for your look" : "came to you";
      }
      return row;
    }
    if (c.kind === "you" && approved.has(c.id)) {
      row.state = "done";
      row.side = "approved";
      return row;
    }
    if (finished) {
      row.state = "off";
      row.side = "not run";
      return row;
    }
    if (!working && at === c.id) {
      if (c.kind === "you" || status === "ready" || status === "needs-you") {
        row.state = "you";
        row.side = "waits for your look";
      } else {
        row.state = "running";
        row.since = since || null;
        const took = between(since, now);
        row.side = took ? `running ${took}` : "running";
      }
      return row;
    }
    if (!nextSeen && !working) {
      row.state = "next";
      row.side = "next";
      nextSeen = true;
    }
    return row;
  });
  const earlier = [];
  for (let r = 1; r < round; r++) {
    const failed = ofRound(r).find((h) => h.status === "failed");
    const sent = failed ? null : sentBackTry(history, roundOf, r, checks);
    if (sent) {
      earlier.push(sent);
      continue;
    }
    const step = failed && checks.find((c) => c.id === failed.stepId);
    const { output, exitCode } = checkOutputOf(failed);
    earlier.push({
      round: r,
      name: (step && step.name) || (failed ? "A check" : ""),
      checkId: failed ? failed.stepId : null,
      reason: (failed && failed.summary) || "",
      pictures: picturesOf(failed, goal.id),
      output,
      exitCode,
      at: failed ? failed.at : null,
      then: failed ? thenOf(failed) || "back" : null,
    });
  }
  return { round, of, rows, earlier, working, botName: jobBot(goal).name };
}

/**
 * Passed checks in a row (three or more, not a reviewer's) fold into one
 * row: "9 checks passed · handoff, lockfile, …" with their time together.
 */
export function foldChecks(rows, min = 3) {
  const out = [];
  let run = [];
  const flush = () => {
    if (run.length >= min) {
      const ms = run.reduce((n, r) => n + (r.ms || 0), 0);
      out.push({
        id: `fold-${run[0].id}`,
        group: run,
        name: `${run.length} checks passed`,
        names: run.map((r) => r.name.toLowerCase()).join(", "),
        state: "done",
        side: ms ? logDuration(ms) : "passed",
      });
    } else out.push(...run);
    run = [];
  };
  for (const r of rows || []) {
    if (r.state === "done" && r.kind === "check") run.push(r);
    else {
      flush();
      out.push(r);
    }
  }
  flush();
  return out;
}

// "mcp__jira__getJiraIssue" → { server: "jira", tool: "getJiraIssue" }.
function toolParts(name) {
  const m = /^mcp__(.+?)__(.+)$/.exec(String(name || ""));
  return m ? { server: m[1], tool: m[2] } : { server: null, tool: name };
}

const lineCount = (t) => (t ? String(t).split("\n").length : 0);

// A file path, shown from the bot's work folder down.
const pathOf = (input) => {
  const p =
    input &&
    (input.file_path || input.path || input.notebook_path || input.file);
  return typeof p === "string" ? p : "";
};

/** An edit's change as diff lines: [{ sign: "+"|"-"|" ", text }]. */
export function diffLines(input) {
  if (!input || typeof input !== "object") return [];
  const edits = Array.isArray(input.edits)
    ? input.edits
    : input.old_string !== undefined || input.new_string !== undefined
      ? [input]
      : [];
  const out = [];
  for (const e of edits) {
    for (const l of String(e.old_string || "").split("\n")) {
      if (e.old_string) out.push({ sign: "-", text: l });
    }
    for (const l of String(e.new_string || "").split("\n")) {
      if (e.new_string) out.push({ sign: "+", text: l });
    }
  }
  if (!out.length && typeof input.content === "string") {
    for (const l of input.content.split("\n")) out.push({ sign: "+", text: l });
  }
  return out;
}

// The inputs that say what a call is about, in the order they're looked for.
const FIRST_ARG = [
  "command",
  "issueIdOrKey",
  "issueKey",
  "jql",
  "cql",
  "query",
  "q",
  "pattern",
  "url",
  "path",
  "file_path",
  "name",
  "title",
  "summary",
  "id",
];
// Ids nobody reads: a cloud or site UUID.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SECRET_KEY_WORDS =
  /(^|[^a-z])(token|secret|password|passwd|credentials?|auth|authorization|cookie|apikey|bearer)([^a-z]|$)/;
const keyWords = (k) =>
  String(k)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase();

/** A key that names a secret: token, api_key, … (not a ticket's key). */
export function secretKey(k) {
  const w = keyWords(k);
  if (SECRET_KEY_WORDS.test(w)) return true;
  if (w.trim() === "key") return true;
  return /(^|[^a-z])(api|private|access|signing)[^a-z]+key([^a-z]|$)/.test(w);
}

/** A value that looks like a secret (or was hidden when it was kept). */
export function secretValue(v) {
  if (typeof v !== "string") return false;
  const t = v.trim();
  if (t === "(hidden)") return true;
  if (/^(bearer|basic)\s+\S{8,}$/i.test(t)) return true;
  if (
    /^(gh[pousr]_|github_pat_|sk-|sk_live_|xox[abprs]-|AKIA|glpat-|npm_)[A-Za-z0-9_-]{8,}/.test(
      t,
    )
  )
    return true;
  if (/^eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./.test(t)) return true;
  if (t.length >= 32 && /^[A-Za-z0-9+/=_-]+$/.test(t)) {
    if (t.includes("/") && !/[+=]/.test(t)) return false;
    return /[a-z]/.test(t) && /[A-Z]/.test(t) && /[0-9]/.test(t);
  }
  return false;
}

/**
 * What a call is about, from its safe inputs (DASH-175): "DASH-137", a
 * JQL query, a path; never a secret, never a UUID. Clipped to `max`.
 */
export function inputSummary(input, max = 80) {
  if (!input || typeof input !== "object") return "";
  const ok = (k, v) =>
    (typeof v === "string" || typeof v === "number") &&
    String(v).trim() &&
    !secretKey(k) &&
    !secretValue(String(v)) &&
    !UUID.test(String(v).trim());
  const k =
    FIRST_ARG.find((x) => ok(x, input[x])) ||
    Object.keys(input).find((x) => ok(x, input[x]));
  return k ? short(firstLine(String(input[k])), max) : "";
}

/** A tool call in words: "Read CLAUDE.md", "$ npm run ci", "Jira › get…". */
export function toolLine(name, input, { providers = null } = {}) {
  const { server, tool } = toolParts(name);
  const i = input && typeof input === "object" ? input : {};
  const p = pathOf(i);
  if (!server) {
    if (tool === "Read") return p ? `Read ${p}` : "Read a file";
    if (tool === "Edit" || tool === "MultiEdit")
      return p ? `Edited ${p}` : "Edited a file";
    if (tool === "Write") return p ? `Wrote ${p}` : "Wrote a file";
    if (tool === "Bash") return `$ ${short(firstLine(i.command), 200)}`;
    if (tool === "Grep")
      return `Searched for ${short(i.pattern || "", 80)}${p ? ` in ${p}` : ""}`;
    if (tool === "Glob") return `Looked for ${short(i.pattern || "files", 80)}`;
  }
  // A bot's own skills (DASH-269): what it loaded, in words.
  if (tool === "use_skill" && i.name) return `Loaded skill ${i.name}`;
  if (tool === "read_skill_file" && i.name)
    return `Read ${i.path || "a file"} from skill ${i.name}`;
  const any = inputSummary(i, 80);
  const label = server
    ? `${providerDisplayName(server, providers)} › ${tool}`
    : String(tool || "A tool");
  return `${label}${any ? ` ${any}` : ""}`;
}

// Products a tool's name can say it's about: "transitionJiraIssue" → Jira.
const PRODUCTS = [
  "Jira",
  "Confluence",
  "GitHub",
  "GitLab",
  "Slack",
  "Linear",
  "Notion",
  "Asana",
  "Gmail",
  "Calendar",
  "Drive",
];

/**
 * A self-test's planned skip in one line (DASH-177): "Not run in a
 * self-test: it would change something in Jira". The product its tool
 * names, else its provider; a command, outside this computer.
 */
export function skipLine(name, { providers = null } = {}) {
  const { server, tool } = toolParts(name);
  if (!server && tool === "Bash")
    return "Not run in a self-test: it would reach outside this computer";
  const words = String(tool || "");
  const product = PRODUCTS.find((p) =>
    new RegExp(p, "i").test(words.replace(/[_-]/g, "")),
  );
  const where =
    product || (server ? providerDisplayName(server, providers) : "");
  return `Not run in a self-test: it would change something${where ? ` in ${where}` : ""}`;
}

const ROLE_WORDS = {
  work: (who, told) =>
    told ? `${who} was told: ${short(firstLine(told), 80)}` : `${who} started`,
  retry: (who, told) => retryText(who, told),
  review: (who) => `${who} started reviewing the work`,
  // A job run again (DASH-185): its earlier work is checked first.
  recheck: (who) => `Dash checks ${who}'s earlier work again`,
};

/**
 * A step's log as lines, oldest first (DASH-168). Each: { n, time, text,
 * kind, tone: "" | "ok" | "bad" | "warn", running, output, exitCode,
 * diff, plus, minus, detail, who }. A tool call's result joins its line;
 * a check's output joins its "Running check" line.
 */
export function feedLines(events = []) {
  const lines = [];
  const tools = new Map();
  const checks = new Map();
  for (const e of events || []) {
    if (!e || !e.type) continue;
    const time = logTime(e.at);
    const base = { n: e.n, time, who: e.who || "", tone: "" };
    switch (e.type) {
      case "start": {
        const words = ROLE_WORDS[e.role] || ROLE_WORDS.work;
        lines.push({
          ...base,
          kind: "told",
          role: e.role || "work",
          text: words(e.who || "The bot", e.told),
          detail: e.told || "",
        });
        break;
      }
      case "tool": {
        const input = e.input && typeof e.input === "object" ? e.input : {};
        const { tool } = toolParts(e.name);
        const diff =
          tool === "Edit" || tool === "MultiEdit" || tool === "Write"
            ? diffLines(input)
            : [];
        const line = {
          ...base,
          kind: tool === "Bash" ? "command" : diff.length ? "edit" : "tool",
          text: toolLine(e.name, input),
          running: true,
          output: null,
          ok: null,
          diff,
          plus: diff.filter((d) => d.sign === "+").length,
          minus: diff.filter((d) => d.sign === "-").length,
          input,
          name: e.name,
        };
        if (e.id) tools.set(e.id, line);
        lines.push(line);
        break;
      }
      case "result": {
        const line = e.id ? tools.get(e.id) : null;
        if (!line) break;
        line.running = false;
        // A self-test's planned skip (DASH-177): muted, not failed; what
        // the bot was told is behind "see what it was told", not output.
        if (e.skipped) {
          line.ok = null;
          line.skipped = String(e.skipped);
          line.skipNote = skipLine(line.name);
          line.detail = e.output || "";
          line.output = null;
          break;
        }
        line.ok = e.ok !== false;
        line.output = e.output || null;
        if (line.ok === false) line.tone = "bad";
        // A file it read: how long it is.
        if (line.kind === "tool" && /^Read /.test(line.text) && e.output) {
          line.lines = lineCount(e.output);
        }
        break;
      }
      case "text": {
        const prev = lines[lines.length - 1];
        if (prev && prev.kind === "said" && prev.who === base.who) {
          prev.detail += e.text;
          prev.text = `${prev.who || "It"} said: ${short(firstLine(prev.detail), 100)}`;
        } else {
          lines.push({
            ...base,
            kind: "said",
            detail: e.text,
            text: `${base.who || "It"} said: ${short(firstLine(e.text), 100)}`,
          });
        }
        break;
      }
      case "refused": {
        const r = e.refusal || {};
        lines.push({
          ...base,
          kind: "refused",
          tone: "bad",
          text: `Refused: ${short(r.what, 120)}${r.why ? ` · ${r.why}` : ""}`,
          detail: r.fix || "",
          test: !!r.test,
        });
        break;
      }
      case "warning":
        lines.push({ ...base, kind: "warning", tone: "warn", text: e.message });
        break;
      // Its earlier work reused (DASH-185): "Reused from try 1 · …".
      case "reuse":
        lines.push({
          ...base,
          kind: "reuse",
          tone: "ok",
          text: e.text || "Its earlier work was reused",
        });
        break;
      case "error":
        lines.push({ ...base, kind: "error", tone: "bad", text: e.message });
        break;
      case "end": {
        // Anything still running when its run ended didn't finish.
        for (const l of tools.values()) l.running = false;
        const who = e.who || "The bot";
        const text =
          e.status === "completed"
            ? `${who} finished`
            : e.status === "skipped"
              ? `${who} didn't run${e.error ? `: ${e.error}` : ""}`
              : e.status === "failed"
                ? `${who} failed${e.error ? `: ${short(e.error, 160)}` : ""}`
                : `${who} stopped`;
        lines.push({
          ...base,
          kind: "end",
          tone:
            e.status === "completed"
              ? "ok"
              : e.status === "failed"
                ? "bad"
                : "warn",
          text,
        });
        break;
      }
      case "check": {
        const line = {
          ...base,
          kind: "check",
          checkId: e.checkId,
          round: e.round || 1,
          text: `Running check: ${e.name || "a check"}…`,
          running: true,
          output: "",
        };
        checks.set(`${e.checkId}:${e.round || 1}`, line);
        lines.push(line);
        break;
      }
      case "check-output": {
        const line = checks.get(`${e.checkId}:${e.round || 1}`);
        if (line) line.output += e.text || "";
        break;
      }
      case "check-end": {
        const line = checks.get(`${e.checkId}:${e.round || 1}`);
        if (line) {
          line.running = false;
          line.exitCode = e.exitCode;
          // No streamed output (a quick check): its kept last lines.
          if (!line.output && e.output) line.output = e.output;
        }
        const took = typeof e.ms === "number" ? logDuration(e.ms) : "";
        lines.push({
          ...base,
          kind: "check-end",
          checkId: e.checkId,
          round: e.round || 1,
          tone: e.skipped ? "muted" : e.pass ? "ok" : "bad",
          text: e.skipped
            ? `– ${e.name || "The step"} skipped${e.reason ? `: ${short(String(e.reason).replace(/^Skipped:\s*/, ""), 200)}` : ""}`
            : e.pass
              ? `✓ ${e.name || "The check"} passed${took ? ` in ${took}` : ""}`
              : `✕ ${e.name || "The check"} failed${e.reason ? `: ${short(e.reason, 200)}` : ""}`,
        });
        break;
      }
      case "cut":
        lines.push({
          ...base,
          kind: "cut",
          tone: "warn",
          text:
            e.what === "check-output"
              ? "Its output got too long: the rest wasn't kept."
              : "The log got too long: later output wasn't kept.",
        });
        break;
      default:
        break;
    }
  }
  return lines;
}

/** How many tool calls the lines hold. */
export const toolCount = (lines) =>
  (lines || []).filter((l) => ["tool", "command", "edit"].includes(l.kind))
    .length;

/**
 * What the bot is doing now, in a few words: "running npm run ci",
 * "running Validate passes", or its newest line.
 */
export function feedNow(lines) {
  const list = lines || [];
  for (let i = list.length - 1; i >= 0; i--) {
    const l = list[i];
    if (!l.running) continue;
    if (l.kind === "command") return `running ${l.text.replace(/^\$ /, "")}`;
    if (l.kind === "check")
      return `running ${l.text.replace(/^Running check: /, "").replace(/…$/, "")}`;
    return l.text.charAt(0).toLowerCase() + l.text.slice(1);
  }
  return "";
}

/** The lines as plain text, for Copy log: each with its output. */
export function logText(lines) {
  const out = [];
  for (const l of lines || []) {
    out.push(`${l.time ? `${l.time} · ` : ""}${l.text}`);
    if (l.diff && l.diff.length)
      for (const d of l.diff) out.push(`  ${d.sign} ${d.text}`);
    if (l.kind === "told" && l.detail) out.push(indent(l.detail));
    if (l.kind === "said" && l.detail) out.push(indent(l.detail));
    if (l.skipped && l.skipNote) out.push(indent(l.skipNote));
    if (l.output) out.push(indent(l.output));
  }
  return out.join("\n");
}

const indent = (t) =>
  String(t)
    .replace(/\s+$/, "")
    .split("\n")
    .map((x) => `    ${x}`)
    .join("\n");

/**
 * A check's whole output from a step's log lines (DASH-168), by check id
 * and round: { [`${checkId}:${round}`]: output }.
 */
export function checkOutputs(lines) {
  const out = {};
  for (const l of lines || []) {
    if (l.kind === "check" && l.output)
      out[`${l.checkId}:${l.round}`] = l.output;
  }
  return out;
}

/**
 * A reviewer's run so far (DASH-168), while its check runs: the lines
 * since it started reviewing, when that's the newest run in the log.
 */
export function reviewLines(lines) {
  const list = lines || [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].kind !== "told") continue;
    return list[i].role === "review" ? list.slice(i) : [];
  }
  return [];
}

// Lines that say something failed (DASH-183): jest, node --test, npm, tsc,
// a thrown error, an exit code — the same marks the bot is told about
// (electron/bots/engines/commandOutput.js). Not jest's console.error/warn
// blocks, nor a line saying nothing failed.
const FAILURE_MARKERS = [
  /\bFAIL(ED)?\b/,
  /^\s*not ok\b/,
  /\b\d+ (failing|failed)\b/i,
  /\bfailed\b.*\b(test|suite|check)s?\b/i,
  /\b([A-Z]\w*)?(Error|Exception)\b/,
  /\bERR!/,
  /[✕✗✖×]/,
  /\bexit(ed)? (with )?code [1-9]\d*/i,
  /\berror TS\d+/,
];
const NOT_FAILURE = [
  /console\.(error|warn)/,
  /\b0 (failing|failed)\b/i,
  /\bfail(ed|ures?)?:? 0\b/i,
  /^\s*# fail 0\b/,
];

/**
 * An output's lines that mark a failure (DASH-183), each once, at most
 * `max`: what the output box shows first.
 */
export function failureLines(text, max = 5) {
  const out = [];
  const seen = new Set();
  for (const raw of String(text || "").split("\n")) {
    if (out.length >= max) break;
    const l = raw.replace(/\s+$/, "");
    if (!l.trim() || NOT_FAILURE.some((re) => re.test(l))) continue;
    if (!FAILURE_MARKERS.some((re) => re.test(l))) continue;
    if (seen.has(l.trim())) continue;
    seen.add(l.trim());
    out.push(l);
  }
  return out;
}

/** The newest lines of an output: its last `n`. */
export function tailLines(text, n = 5) {
  const lines = String(text || "")
    .replace(/\s+$/, "")
    .split("\n")
    .filter((l) => l.trim());
  return lines.slice(-n);
}

/**
 * What a step's bot said, in one plain line: its prose's first line, its
 * Markdown marks taken out (never its handoff JSON).
 */
export function stepLine(step, n = 80) {
  const { prose } = stepParts(step);
  return short(
    firstLine(prose)
      .replace(/\*\*|__|`/g, "")
      .replace(/^#+\s*/, ""),
    n,
  );
}

// One plain line: Markdown marks, list bullets and headings out, every
// whitespace run (newlines too) one space.
const plain = (t) =>
  String(t || "")
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .split("\n")
    .map((l) =>
      l
        .trim()
        .replace(/^#+\s*/, "")
        .replace(/^([-*+]|\d+[.)])\s+/, "")
        .replace(/^>\s*/, ""),
    )
    .join(" ")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * What a finished step's bot did, in one line (DASH-178): its handoff's
 * `summary` when its answer was JSON, else the last thing it said (its
 * prose's last paragraph), never its first line (an intention, often
 * undone) and never a check's words. Shortened to `n`.
 */
export function stepOutcome(step, n = 80) {
  if (!step) return "";
  const { prose, handoff } = stepParts(step);
  if (handoff && typeof handoff.summary === "string" && handoff.summary.trim())
    return short(plain(handoff.summary), n);
  const paras = String(prose || "")
    .replace(/```[\s\S]*?(```|$)/g, "\n\n")
    .split(/\n\s*\n/)
    .map(plain)
    .filter(Boolean);
  return short(paras.length ? paras[paras.length - 1] : "", n);
}

/**
 * Where and why a step failed, in one line (DASH-178): what its setup
 * refused, the setup problem, why its checks failed it, or its error.
 */
export function failedWhy(step) {
  if (!step) return "";
  const r = step.refusal;
  if (r && (r.what || r.why))
    return plain(`Refused: ${r.what || "a tool"}${r.why ? ` · ${r.why}` : ""}`);
  if (Array.isArray(step.problems) && step.problems.length) {
    const m = step.problems[0] && step.problems[0].message;
    if (m) return plain(m);
  }
  if (step.failed) return plain(step.failed);
  return firstLine(step.summary);
}

// A bot's own lines: what it was told, said and ran — never its checks'.
const OWN_KINDS = new Set([
  "told",
  "said",
  "tool",
  "command",
  "edit",
  "refused",
  "warning",
  "error",
]);

/**
 * A running bot's newest line, live (DASH-178): what it is running now
 * (feedNow), else the newest line of its own — the last thing it said,
 * its last tool call. A check's output is never one.
 */
export function latestLine(lines, n = 100) {
  const now = feedNow(lines);
  if (now) return now;
  const list = lines || [];
  for (let i = list.length - 1; i >= 0; i--) {
    const l = list[i];
    if (!l || !OWN_KINDS.has(l.kind)) continue;
    if (l.kind === "said") {
      const said = String(l.detail || "")
        .split(/\n\s*\n/)
        .map(plain)
        .filter(Boolean);
      if (said.length) return short(said[said.length - 1], n);
      continue;
    }
    return short(l.text, n);
  }
  return "";
}

const STEP_SIDE = {
  queued: "waiting to start",
  stopped: "stopped",
  skipped: "didn't run",
  "sent-back": "sent back",
};

/**
 * A job's steps as Build log rows (DASH-168): done ones a line with their
 * time, the working one with its start and time so far, the ones still to
 * come (`ahead`: [{ botId, botName }]) as next. Each row: the Build log's
 * shape, plus `step` (the job's step) and `sub` (what it did, or is doing).
 */
export function jobLogRows(job, { now = Date.now(), ahead = [] } = {}) {
  const steps = (job && job.steps) || [];
  const rows = steps.map((s) => {
    const row = {
      id: s.id,
      step: s,
      label: s.botName || s.botId || "A bot",
      who: s.botName || "bot",
      state: "next",
      side: "",
      sub: "",
      note: "",
      now: "",
      activity: [],
      tries: [],
      badge: "",
    };
    const took = between(s.startedAt, s.endedAt);
    switch (s.status) {
      case "done":
        row.state = "done";
        row.side = took;
        // Its earlier try's work, reused (DASH-185); else what it did
        // (DASH-178), not the first thing it said.
        row.sub = s.reused ? reusedText(s.reused) : stepOutcome(s);
        if (s.reused) row.reused = s.reused.fromTry || 1;
        break;
      case "running":
      case "checking":
        row.state = "running";
        row.side = [
          s.startedAt ? `started ${logTime(s.startedAt)}` : "",
          between(s.startedAt, now),
        ]
          .filter(Boolean)
          .join(" · ");
        row.sub =
          s.status === "checking" ? "· its checks are running" : "· working";
        break;
      case "failed":
        row.state = "bad";
        row.side = took;
        {
          // Where and why (DASH-178); the whole reason in its body.
          const why = failedWhy(s);
          row.sub = why ? `· failed: ${short(why, 80)}` : "· failed";
          row.note = why.length > 80 ? why : "";
        }
        break;
      case "needs-you":
        row.state = "you";
        row.side = "waits for you";
        break;
      case "skipped":
        row.state = "off";
        row.side = STEP_SIDE.skipped;
        break;
      case "stopped":
        row.state = "warn";
        row.side = STEP_SIDE.stopped;
        break;
      default:
        row.state = "next";
        row.side = STEP_SIDE[s.status] || "next";
    }
    return row;
  });
  const going = job && ["running", "needs-you"].includes(job.status);
  if (going) {
    (ahead || []).forEach((b, i) => {
      rows.push({
        id: `ahead-${b.botId}`,
        ahead: true,
        label: b.botName || b.botId,
        who: b.botName || "bot",
        state: "next",
        side: i === 0 ? "next" : `after ${ahead[i - 1].botName}`,
        sub: "",
        activity: [],
        tries: [],
      });
    });
  }
  return rows;
}

/**
 * A reused step's line (DASH-185): "Reused from try 1 · checks passed
 * again", or, for a bot with no checks, that its handoff was reused.
 */
export function reusedText(reused) {
  if (!reused) return "";
  const from = `Reused from try ${reused.fromTry || 1}`;
  return reused.noChecks
    ? `${from} · no checks, its handoff reused`
    : `${from} · checks passed again`;
}

/**
 * Reused steps in a row fold to one line (DASH-185): "Ticket Bot, Triage,
 * Planner" · "Reused from try 1 · checks passed again". One alone stays
 * its own row (it opens, with what was checked again).
 */
export function foldReused(rows) {
  const out = [];
  let run = [];
  const flush = () => {
    if (run.length === 1) out.push(run[0]);
    else if (run.length > 1) {
      const tries = [...new Set(run.map((r) => r.reused))];
      out.push({
        id: `reused-${run[0].id}`,
        folded: true,
        reusedFold: true,
        label: run.map((r) => r.label).join(", "),
        who: "bots",
        state: "done",
        side: "",
        sub: `Reused from try ${tries.join(", ")} · checks passed again`,
        activity: [],
        tries: [],
      });
    }
    run = [];
  };
  for (const r of rows || []) {
    if (r && r.step && r.reused) {
      run.push(r);
      continue;
    }
    flush();
    out.push(r);
  }
  flush();
  return out;
}

/**
 * The words after "Try 2" over this try's steps (DASH-185): when it was
 * run again, where real work restarted (or that it was started over, or
 * that every bot so far was reused), and the user's note.
 */
export function thisTryParts(job, { time = (iso) => iso } = {}) {
  if (!job) return [];
  const steps = job.steps || [];
  const reused = steps.filter((s) => s && s.reused).length;
  let how = "";
  if (job.startOver) how = "started over: every bot runs for real";
  else if (job.realFrom && job.realFrom.botName) {
    how = `real work restarted at ${job.realFrom.botName}${
      reused
        ? ` (${reused === 1 ? "1 bot" : `${reused} bots`} reused before it)`
        : ""
    }`;
  } else if (reused) {
    how = `${reused === 1 ? "1 bot" : `${reused} bots`} reused so far`;
  }
  return [
    `Try ${job.try || (job.tries || []).length + 1}`,
    job.restartedAt ? `run again at ${time(job.restartedAt)}` : "",
    how,
    job.rerunNote ? `your note: "${job.rerunNote}"` : "",
  ].filter(Boolean);
}

/**
 * The job's rows folded for the Jobs panel (DASH-166, SidePanel mockup):
 * bots done in a row fold to one line — "Ticket Bot, Triage, Workspace
 * Bot, Planner" with their time together — and the bots still to come to
 * one, "Next: PR Bot, Merge Bot, Reporter". The rest stay as they are
 * (the working bot open, with its feed and checks).
 */
export function compactRows(rows) {
  const out = [];
  let done = [];
  const flush = () => {
    if (done.length === 1) out.push(done[0]);
    else if (done.length > 1) {
      let ms = 0;
      for (const r of done) {
        const a = msOf(r.step.startedAt);
        const b = msOf(r.step.endedAt);
        if (Number.isFinite(a) && Number.isFinite(b) && b >= a) ms += b - a;
      }
      out.push({
        id: `done-${done[0].id}`,
        folded: true,
        label: done.map((r) => r.label).join(", "),
        who: "bots",
        state: "done",
        side: ms ? logDuration(ms) : "",
        sub: "",
        activity: [],
        tries: [],
      });
    }
    done = [];
  };
  const ahead = [];
  for (const r of rows || []) {
    if (r.ahead) {
      ahead.push(r);
      continue;
    }
    if (r.step && r.state === "done") {
      done.push(r);
      continue;
    }
    flush();
    out.push(r);
  }
  flush();
  if (ahead.length) {
    // One line, "Next: Triage, Workspace Bot, …" (DASH-177): never a
    // "next" wrapped under the names.
    out.push({
      id: "ahead",
      ahead: true,
      oneLine: true,
      label: `Next: ${ahead.map((r) => r.label).join(", ")}`,
      who: "bots",
      state: "next",
      side: "",
      sub: "",
      activity: [],
      tries: [],
    });
  }
  return out;
}

/**
 * The job's top line (DASH-168): "Bot 6 of 9 · running for 12m 40s",
 * "Try 2 · Bot 1 of 9 · …", "Done · 9 bots in 18m". tone: "running" |
 * "ok" | "bad" | "warn" | "".
 */
export function jobLogHead(job, { now = Date.now(), ahead = [] } = {}) {
  if (!job) return { lead: "", rest: "", tone: "" };
  const steps = job.steps || [];
  const total = steps.length + (ahead || []).length;
  const tryWord = (job.try || 1) > 1 ? `Try ${job.try} · ` : "";
  const start = job.restartedAt || job.createdAt;
  const at = steps.findIndex((s) =>
    ["running", "checking", "needs-you", "queued"].includes(s.status),
  );
  const n = at >= 0 ? at + 1 : Math.max(steps.length, 1);
  const bots = (k) => (k === 1 ? "1 bot" : `${k} bots`);
  if (job.status === "running" || job.status === "needs-you") {
    const took = between(start, now);
    return {
      lead: `${tryWord}Bot ${n} of ${Math.max(total, n)}`,
      rest:
        job.status === "needs-you"
          ? "waiting for you"
          : took
            ? `running for ${took}`
            : "starting…",
      tone: job.status === "needs-you" ? "warn" : "running",
    };
  }
  const took = between(start, job.endedAt);
  // Nothing to do (DASH-179): neutral, with why.
  const nothing = nothingToDo(job);
  if (nothing)
    return {
      lead: `${tryWord}Nothing to do`,
      rest: [nothing.reason, took].filter(Boolean).join(" · "),
      tone: "",
    };
  if (job.status === "done")
    return {
      lead: `${tryWord}Done`,
      rest: [`${bots(steps.length)}`, took ? `in ${took}` : ""]
        .filter(Boolean)
        .join(" "),
      tone: "ok",
    };
  if (job.status === "failed") {
    const failed = steps.find((s) => s.status === "failed");
    return {
      lead: `${tryWord}Failed${failed ? ` at ${failed.botName}` : ""}`,
      rest: took,
      tone: "bad",
    };
  }
  if (job.status === "stopped")
    return { lead: `${tryWord}Stopped`, rest: took, tone: "warn" };
  if (job.status === "queued")
    return { lead: "Queued", rest: "waiting its turn", tone: "" };
  return { lead: "", rest: "", tone: "" };
}

/** An earlier try's line: "Try 1 · failed at Reporter · 7 of 8 bots done". */
export function tryLine(t) {
  if (!t) return { lead: "", rest: "" };
  const steps = t.steps || [];
  const done = steps.filter((s) => s.status === "done").length;
  const at = t.failedAt && t.failedAt.botName;
  const first = steps[0];
  const took = between(first && first.startedAt, t.endedAt);
  return {
    lead: `Try ${t.try} · ${t.status === "failed" ? `failed${at ? ` at ${at}` : ""}` : t.status || "ended"}`,
    rest: [`${done} of ${steps.length} bots done`, took]
      .filter(Boolean)
      .join(" · "),
  };
}

/**
 * An earlier try as one folded Build log row (DASH-217): "Try 1 · failed at
 * Reporter" with why it failed and how long it took beside it.
 * @returns {{ id, label, sub, state, oneLine }}
 */
export function tryHeader(t) {
  const head = tryLine(t);
  const failed = ((t && t.steps) || []).find((s) => s.status === "failed");
  const reason = (failed && failed.failed) || (t && t.failedAt?.summary) || "";
  return {
    id: `try-${t ? t.try : ""}`,
    label: head.lead,
    sub: [reason, head.rest].filter(Boolean).join(" · "),
    state: "warn",
    oneLine: true,
  };
}

/**
 * The trigger actions that fired after the job's bots (DASH-187): one
 * Build log row each, "Reporter › completed → run Ticket Bot (fresh)", in
 * order. A skipped one (nothing to do, its hourly limit, paused) is off.
 * @returns {{ id, label, state, side, oneLine }[]}
 */
export function actionRows(job, { time = (iso) => iso || "" } = {}) {
  const list = (job && Array.isArray(job.actions) ? job.actions : []).filter(
    (a) => a && typeof a.text === "string",
  );
  return list.map((a, i) => ({
    id: `action-${i}`,
    label: a.text.replace(/\.$/, ""),
    state: a.skipped ? "off" : "done",
    side: a.at ? time(a.at) : "",
    oneLine: true,
  }));
}

/**
 * The team's repo copies brought up to date before the job's first bot
 * (DASH-204): one Build log row each, "Repo copy dash-core up to date
 * (abc1234)", or what went wrong (the job goes on without it).
 * @returns {{ id, label, state, side, oneLine }[]}
 */
export function repoCopyRows(job, { time = (iso) => iso || "" } = {}) {
  const list = (
    job && Array.isArray(job.repoCopies) ? job.repoCopies : []
  ).filter((r) => r && typeof r.text === "string");
  return list.map((r, i) => ({
    id: `repo-copy-${i}`,
    label: r.text.replace(/\.$/, ""),
    state:
      r.state === "running" ? "running" : r.state === "failed" ? "bad" : "done",
    side: r.at ? time(r.at) : "",
    oneLine: true,
  }));
}
