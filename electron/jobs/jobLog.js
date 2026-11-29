/**
 * jobLog.js — what each step of a job did, line by line (DASH-168): the
 * bot's run (what it was told, each tool call with its input and result,
 * each refusal, its words), then each of its checks (started, what it
 * printed, how it ended), then a reviewer's or a retry's run. Kept so the
 * step can be watched live and read again after, even after a restart and
 * after the job is run again (an earlier try's steps keep their logs).
 *
 *   <jobsRoot>/logs/<jobId>/<stepId>.jsonl
 *
 * Each line is one batch of events, sealed at rest like the job itself
 * (secretBox; plain without a keychain). Events are buffered and written,
 * and handed to `onBatch` (the app broadcasts them), every FLUSH_MS.
 *
 * An event: { n, at, type, … } — n counts up in its step's log, at is ms.
 *   start        { who, botId, role: "work"|"review"|"retry", told }
 *   text         { who, text }                 its words (pieces join up)
 *   tool         { who, id, name, input }      a tool call, secrets hidden
 *   result       { who, id, ok, output }       what it gave back
 *   refused      { who, refusal }              what its setup refused
 *   warning      { who, message }
 *   end          { who, status, error }        the run ended
 *   check        { checkId, name, round }      a check started
 *   check-output { checkId, round, text }      what it printed, as it ran
 *   check-end    { checkId, name, round, pass, reason, ms, exitCode,
 *                  output }                    how it ended (its last lines)
 *   cut          { what }                      the log hit its size cap
 *
 * Caps: a log keeps MAX_LOG_BYTES of output and words (the events that say
 * what happened are always kept); a check's output MAX_CHECK_OUTPUT; a
 * tool's result MAX_RESULT; what a bot was told MAX_TOLD.
 *
 * Injected, no Electron.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const FLUSH_MS = 250;
const MAX_LOG_BYTES = 8 * 1024 * 1024;
const MAX_CHECK_OUTPUT = 2 * 1024 * 1024;
// A command's whole output is kept (DASH-183): Copy log copies it. Past
// this, its start and end are, with the middle cut.
const MAX_RESULT = 256 * 1024;
const MAX_INPUT_STRING = 16 * 1024;
const MAX_TOLD = 32 * 1024;
const MAX_TEXT = 8 * 1024;

const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
// A key's words: "issueIdOrKey" → issue id or key, "api_key" → api key.
const keyWords = (k) =>
  String(k)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
const SECRET_WORDS = new Set([
  "token",
  "secret",
  "password",
  "passwd",
  "pwd",
  "passphrase",
  "credential",
  "credentials",
  "auth",
  "authorization",
  "cookie",
  "cookies",
  "apikey",
  "bearer",
  "session",
  "sessionid",
  "jwt",
  "otp",
]);
// "key" is a secret's name only as "key", "api key", "private key", …: a
// ticket key ("issueIdOrKey", "issueKey") is what the call is about.
const KEY_BEFORE = new Set(["api", "private", "access", "secret", "signing"]);

/** A key that names a secret (DASH-175): token, password, api_key, … */
function isSecretKey(k) {
  const w = keyWords(k);
  if (w.some((x) => SECRET_WORDS.has(x))) return true;
  if (w.length === 1 && w[0] === "key") return true;
  return w.some((x, i) => x === "key" && i > 0 && KEY_BEFORE.has(w[i - 1]));
}

/**
 * A value that looks like a secret, whatever its key (DASH-175): a known
 * token shape ("ghp_…", "sk-…", "xoxb-…", "Bearer …", a JWT) or a long
 * unbroken blob of mixed letters and digits. A path, a sentence, a JQL
 * query or a git sha isn't one.
 */
function isSecretValue(v) {
  if (typeof v !== "string") return false;
  const t = v.trim();
  if (/^(bearer|basic)\s+\S{8,}$/i.test(t)) return true;
  if (
    /^(gh[pousr]_|github_pat_|sk-|sk_live_|rk_live_|xox[abprs]-|AKIA|ASIA|glpat-|npm_)[A-Za-z0-9_-]{8,}/.test(
      t,
    )
  )
    return true;
  if (/^eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./.test(t)) return true;
  if (t.length >= 32 && /^[A-Za-z0-9+/=_-]+$/.test(t)) {
    // A path ("src/Components/…") has slashes and no digits run together.
    if (t.includes("/") && !/[+=]/.test(t)) return false;
    return /[a-z]/.test(t) && /[A-Z]/.test(t) && /[0-9]/.test(t);
  }
  return false;
}

const clip = (s, n) => {
  const t = typeof s === "string" ? s : s == null ? "" : String(s);
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

/**
 * A long result's start and end, the middle cut (DASH-183): a command's
 * failure and summary are at its end.
 */
const clipMiddle = (s, n) => {
  const t = typeof s === "string" ? s : s == null ? "" : String(s);
  if (t.length <= n) return t;
  const head = Math.floor(n / 4);
  const tail = n - head;
  const middle = t.slice(head, t.length - tail);
  const lines = middle.split("\n").length - 1;
  return `${t.slice(0, head)}\n… (${t.length - n} characters${lines ? `, ${lines} lines` : ""} cut from the middle) …\n${t.slice(t.length - tail)}`;
};

/**
 * A tool's input as kept: secrets hidden (a secret's key, or a value that
 * looks like one), long strings clipped. The rest shows: a ticket key, a
 * JQL query, a file path (DASH-175).
 */
function cleanInput(input) {
  let v = input;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch (_e) {
      return isSecretValue(v) ? "(hidden)" : clip(v, MAX_INPUT_STRING);
    }
  }
  const seen = new WeakSet();
  const walk = (x, depth) => {
    if (x === null || typeof x !== "object") {
      if (isSecretValue(x)) return "(hidden)";
      return typeof x === "string" ? clip(x, MAX_INPUT_STRING) : x;
    }
    if (seen.has(x) || depth > 5) return "…";
    seen.add(x);
    if (Array.isArray(x)) return x.slice(0, 50).map((y) => walk(y, depth + 1));
    const out = {};
    for (const [k, y] of Object.entries(x).slice(0, 40)) {
      out[k] = isSecretKey(k) ? "(hidden)" : walk(y, depth + 1);
    }
    return out;
  };
  try {
    return walk(v, 0);
  } catch (_e) {
    return null;
  }
}

/** A tool's result as text. */
function resultText(output) {
  if (typeof output === "string") return output;
  if (output == null) return "";
  if (Array.isArray(output)) {
    // MCP content: [{ type: "text", text }].
    const texts = output
      .map((c) => (c && typeof c.text === "string" ? c.text : null))
      .filter((t) => t !== null);
    if (texts.length) return texts.join("\n");
  }
  try {
    return JSON.stringify(output);
  } catch (_e) {
    return String(output);
  }
}

/**
 * @param {{ root: string, box?: { seal, open }, onBatch?: Function,
 *           now?: () => number, setTimer?: Function, clearTimer?: Function,
 *           flushMs?: number }} deps
 */
function createJobLog({
  root,
  box = null,
  onBatch = () => {},
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  flushMs = FLUSH_MS,
} = {}) {
  // `${jobId}/${stepId}` → { jobId, stepId, n, bytes, cut, pending: [],
  //   checkBytes: Map(stepId → bytes), checkCut: Set }
  const logs = new Map();
  // Jobs deleted (DASH-179): nothing more is kept for them.
  const gone = new Set();
  let timer = null;

  const fileOf = (jobId, stepId) =>
    path.join(root, String(jobId), `${stepId}.jsonl`);

  function readFile(jobId, stepId) {
    let raw = "";
    try {
      raw = fs.readFileSync(fileOf(jobId, stepId), "utf8");
    } catch (_e) {
      return [];
    }
    const out = [];
    for (const line of raw.split("\n")) {
      if (!line) continue;
      try {
        const opened = box ? box.open(line) : line;
        if (opened == null) continue;
        const batch = JSON.parse(opened);
        if (Array.isArray(batch)) out.push(...batch);
      } catch (_e) {
        // A line cut short (the app closed mid-write): skipped.
      }
    }
    return out;
  }

  /** A step's log in memory: its count and size picked up from disk. */
  function logOf(jobId, stepId) {
    const key = `${jobId}/${stepId}`;
    let log = logs.get(key);
    if (log) return log;
    const kept = readFile(jobId, stepId);
    const last = kept[kept.length - 1];
    log = {
      jobId,
      stepId,
      n: last && Number.isInteger(last.n) ? last.n : kept.length,
      bytes: kept.reduce((b, e) => b + sizeOf(e), 0),
      cut: kept.some((e) => e.type === "cut" && e.what === "log"),
      pending: [],
      checkBytes: new Map(),
      checkCut: new Set(),
    };
    logs.set(key, log);
    return log;
  }

  // The words and output an event carries (what the caps count).
  function sizeOf(e) {
    if (!e) return 0;
    return (
      (typeof e.text === "string" ? e.text.length : 0) +
      (typeof e.output === "string" ? e.output.length : 0) +
      (typeof e.told === "string" ? e.told.length : 0)
    );
  }

  function schedule() {
    if (timer) return;
    timer = setTimer(() => {
      timer = null;
      flush();
    }, flushMs);
    if (timer && typeof timer.unref === "function") timer.unref();
  }

  /** Write every step's new events, and hand each batch on. */
  function flush() {
    if (timer) {
      clearTimer(timer);
      timer = null;
    }
    for (const log of logs.values()) {
      if (!log.pending.length) continue;
      const batch = log.pending;
      log.pending = [];
      try {
        fs.mkdirSync(path.join(root, String(log.jobId)), { recursive: true });
        const json = JSON.stringify(batch);
        fs.appendFileSync(
          fileOf(log.jobId, log.stepId),
          `${box ? box.seal(json) : json}\n`,
        );
      } catch (_e) {
        // Kept for the live view; a disk that's full loses the record.
      }
      try {
        onBatch(log.jobId, log.stepId, batch);
      } catch (_e) {
        // What the app does with it never stops the log.
      }
    }
  }

  function push(log, event) {
    log.n += 1;
    const e = { n: log.n, at: now(), ...event };
    log.pending.push(e);
    schedule();
    return e;
  }

  /**
   * Add an event to a step's log. Words and output past the caps are
   * dropped (once said, with a `cut` event); what happened is always kept.
   * @returns {object|null} the event as kept
   */
  function append(jobId, stepId, event) {
    if (
      !SAFE_ID.test(String(jobId || "")) ||
      !SAFE_ID.test(String(stepId || ""))
    )
      return null;
    if (!event || typeof event.type !== "string") return null;
    if (gone.has(String(jobId))) return null;
    const log = logOf(String(jobId), String(stepId));
    const e = { ...event };
    if (e.type === "text") {
      e.text = clip(e.text, MAX_TEXT);
      if (!e.text) return null;
    }
    if (e.type === "tool") e.input = cleanInput(e.input);
    if (e.type === "result")
      e.output = clipMiddle(resultText(e.output), MAX_RESULT);
    if (e.type === "start" && e.told !== undefined)
      e.told = clip(e.told, MAX_TOLD);
    if (e.type === "check-end" && e.output !== undefined) {
      e.output = clip(e.output, 4000);
    }
    if (e.type === "check-output") {
      const id = `${e.checkId || ""}:${e.round || 1}`;
      if (log.checkCut.has(id)) return null;
      const used = log.checkBytes.get(id) || 0;
      let text = String(e.text || "");
      if (!text) return null;
      if (used + text.length > MAX_CHECK_OUTPUT) {
        text = text.slice(0, Math.max(0, MAX_CHECK_OUTPUT - used));
        log.checkCut.add(id);
      }
      log.checkBytes.set(id, used + text.length);
      e.text = text;
      const kept = text ? capped(log, e) : null;
      if (log.checkCut.has(id)) {
        push(log, {
          type: "cut",
          what: "check-output",
          checkId: e.checkId || null,
          round: e.round || 1,
        });
      }
      return kept;
    }
    // A text piece right after another of the same bot's joins it.
    if (e.type === "text") {
      const last = log.pending[log.pending.length - 1];
      if (
        last &&
        last.type === "text" &&
        last.who === e.who &&
        last.text.length + e.text.length <= MAX_TEXT &&
        !log.cut
      ) {
        if (log.bytes + e.text.length > MAX_LOG_BYTES) return cutLog(log);
        last.text += e.text;
        log.bytes += e.text.length;
        return last;
      }
    }
    return capped(log, e);
  }

  function cutLog(log) {
    if (!log.cut) {
      log.cut = true;
      push(log, { type: "cut", what: "log" });
    }
    return null;
  }

  function capped(log, e) {
    const size = sizeOf(e);
    if (size && (log.cut || log.bytes + size > MAX_LOG_BYTES)) {
      // Words and output go; what happened stays, without them.
      if (e.type === "text" || e.type === "check-output") return cutLog(log);
      cutLog(log);
      if (typeof e.output === "string") e.output = "";
      if (typeof e.told === "string") e.told = "";
      e.cut = true;
    } else {
      log.bytes += size;
    }
    return push(log, e);
  }

  /**
   * A step's whole log, oldest first, with what hasn't been written yet.
   * @returns {{ events: object[], cut: boolean }}
   */
  function read(jobId, stepId) {
    if (
      !SAFE_ID.test(String(jobId || "")) ||
      !SAFE_ID.test(String(stepId || ""))
    )
      return { events: [], cut: false };
    const key = `${jobId}/${stepId}`;
    const log = logs.get(key);
    const events = readFile(String(jobId), String(stepId));
    if (log && log.pending.length) events.push(...log.pending);
    return {
      events,
      cut: events.some((e) => e.type === "cut" && e.what === "log"),
    };
  }

  /**
   * Forget a deleted job's logs, and take none for it after (DASH-179): a
   * check's last lines landing a moment later would make its folder again.
   */
  function remove(jobId) {
    if (!SAFE_ID.test(String(jobId || ""))) return;
    gone.add(String(jobId));
    for (const [key, log] of logs) {
      if (log.jobId === String(jobId)) logs.delete(key);
    }
    try {
      fs.rmSync(path.join(root, String(jobId)), {
        recursive: true,
        force: true,
      });
    } catch (_e) {
      // Gone already.
    }
  }

  /**
   * Remove the logs of jobs that are gone (DASH-179): every job folder not
   * in `keep` (the ids of the jobs kept). How many went.
   */
  function prune(keep) {
    const ids = new Set([...(keep || [])].map(String));
    let names = [];
    try {
      names = fs.readdirSync(root);
    } catch (_e) {
      return 0;
    }
    let n = 0;
    for (const name of names) {
      if (!SAFE_ID.test(name) || ids.has(name)) continue;
      // Only a log folder: a stray file is left alone.
      try {
        if (!fs.statSync(path.join(root, name)).isDirectory()) continue;
      } catch (_e) {
        continue;
      }
      remove(name);
      n += 1;
    }
    return n;
  }

  /** Drop a finished step from memory (its file stays). */
  function close(jobId, stepId) {
    flush();
    logs.delete(`${jobId}/${stepId}`);
  }

  return { append, read, flush, remove, prune, close };
}

module.exports = {
  createJobLog,
  cleanInput,
  isSecretKey,
  isSecretValue,
  resultText,
  MAX_LOG_BYTES,
  MAX_CHECK_OUTPUT,
  MAX_RESULT,
  FLUSH_MS,
};
