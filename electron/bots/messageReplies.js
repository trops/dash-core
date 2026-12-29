/**
 * messageReplies.js — reading the user's replies to Dash's own messages
 * (app-navigation AC22a). A way can be answered when its connection has a
 * tool that reads a message's thread and its send tool can post in one.
 *
 *   way.replies: { tool, threadArg, sendThreadArg, user: { id, name }|null }
 *     `user`: whose replies count, learned from their first one.
 *
 * No AI, and no app by name: the tool is found by its name and its declared
 * inputs, and a reply means the same every time.
 *
 * Pure: no Electron, no I/O.
 */
"use strict";

const list = (v) => (Array.isArray(v) ? v : []);
const str = (v, max) =>
  typeof v === "string" || typeof v === "number"
    ? String(v).trim().slice(0, max)
    : "";

const THREAD_ARGS = [
  ...["thread_ts", "threadTs", "thread_id", "threadId", "ts"],
  ...["message_ts", "messageTs", "message_id", "messageId"],
];
const NOT_READ = new Set([
  ...["add", "post", "send", "create", "update", "edit", "delete", "remove"],
  ...["reply", "mark", "open", "close", "archive", "subscribe"],
]);

const words = (name) =>
  String(name || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
const propsOf = (tool) =>
  (tool && tool.inputSchema && tool.inputSchema.properties) || {};

/**
 * How replies to `way`'s messages are read: { tool, threadArg,
 * sendThreadArg }, or null when they can't be.
 */
function replyToolOf(tools, way, allowed = null) {
  const sender = list(tools).find((t) => t && t.name === way.tool);
  // Its send tool must post in a thread by the thread's own name.
  const sendThreadArg = THREAD_ARGS.slice(0, 4).find((k) => propsOf(sender)[k]);
  if (!sendThreadArg) return null;
  const to = Object.keys(way.to || {});
  for (const t of list(tools)) {
    if (!t || (Array.isArray(allowed) && !allowed.includes(t.name))) continue;
    const w = words(t.name);
    if (!w.some((x) => ["replies", "thread"].includes(x))) continue;
    if (w.some((x) => NOT_READ.has(x))) continue;
    const props = propsOf(t);
    const threadArg = THREAD_ARGS.find((k) => props[k]);
    if (!threadArg || !to.every((k) => props[k])) continue;
    const known = [...to, threadArg];
    if (list(t.inputSchema.required).some((k) => !known.includes(k))) continue;
    return { tool: t.name, threadArg, sendThreadArg };
  }
  return null;
}

/** `way.replies` as saved, or null: replies aren't read. */
function cleanReplies(r) {
  if (!r || typeof r !== "object") return null;
  const tool = str(r.tool, 200);
  const threadArg = str(r.threadArg, 80);
  const sendThreadArg = str(r.sendThreadArg, 80);
  if (!tool || !threadArg || !sendThreadArg) return null;
  const id = str(r.user && r.user.id, 200);
  return {
    ...{ tool, threadArg, sendThreadArg },
    user: id ? { id, name: str(r.user.name, 120) || id } : null,
  };
}

/** CSV with quoted cells, as rows of cells. */
function csvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += c;
        i += 1;
      } else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      rows.push([...row, cell.replace(/\r$/, "")]);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

const ID = ["msgid", "ts", "messagets", "messageid", "id"];
const USER = ["userid", "user", "authorid", "author", "from"];
const NAME = ["realname", "displayname", "username", "name"];
const BOT = ["botname", "botid"];
const TEXT = ["text", "content", "message", "body"];

// "ts=1.2", "message_id: 42", "Message ID 42"; not a channel's or thread's id.
const SAID_ID =
  /(?<![a-z_])(?:ts|message[ _-]?(?:ts|id))\s*[=:]?\s*"?(\d[\w.-]*\w)/gi;

const plain = (k) => k.toLowerCase().replace(/[^a-z]/g, "");
/** An object's first value under one of these names. */
function pick(o, names) {
  const byName = new Map(
    Object.entries(o || {}).map(([k, v]) => [plain(k), v]),
  );
  for (const n of names) {
    const v = byName.get(n);
    if (typeof v === "string" || typeof v === "number") {
      if (String(v)) return String(v);
    } else if (v && typeof v === "object" && v.id) return String(v.id);
  }
  return "";
}

const row = (o) => ({
  id: pick(o, ID),
  user: pick(o, USER),
  name: pick(o, NAME),
  bot: !!pick(o, BOT) || (o && o.author && o.author.bot === true) || false,
  text: pick(o, TEXT),
});

/** The messages in a tool's answer, as { id, user, name, bot, text }. */
function readMessages(text) {
  const t = String(text || "").trim();
  if (/^[[{]/.test(t)) {
    let found = null;
    const look = (v, depth) => {
      if (found || !v || typeof v !== "object" || depth > 4) return;
      if (Array.isArray(v)) {
        const rows = v.map(row).filter((m) => m.id);
        if (rows.length) found = rows;
        return;
      }
      Object.values(v).forEach((x) => look(x, depth + 1));
    };
    try {
      look(JSON.parse(t), 0);
    } catch (_e) {
      return [];
    }
    return found || [];
  }
  const [head, ...rest] = csvRows(t);
  if (!head || !head.some((h) => ID.includes(plain(h)))) return [];
  return rest
    .map((cells) =>
      row(Object.fromEntries(head.map((h, i) => [h, cells[i] || ""]))),
    )
    .filter((m) => m.id);
}

/** The id of the message a send tool says it sent, or null. */
function sentId(text) {
  const t = String(text || "").trim();
  if (t.startsWith("{")) {
    try {
      const look = (v, depth) => {
        if (!v || typeof v !== "object" || depth > 4) return "";
        const own = pick(v, ID);
        if (own) return own;
        for (const x of Object.values(v)) {
          const inner = look(x, depth + 1);
          if (inner) return inner;
        }
        return "";
      };
      return look(JSON.parse(t), 0) || null;
    } catch (_e) {
      return null;
    }
  }
  const [first] = readMessages(t);
  if (first) return first.id;
  // A sentence: slack-mcp-server's "Successfully posted message to channel
  // C1 in thread 1.1 (ts=1.2)". The message's own is the last one.
  const said = [...t.matchAll(SAID_ID)].pop();
  return said ? said[1] : null;
}

// The whole reply, or it's words for the bot. Never "yes, but…".
const YES = new Set([
  ...["approve", "approved", "yes", "ok", "okay", "go ahead"],
  ...["yes approved", "yes go ahead", "ok go ahead", "ok approved"],
]);
const bare = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/:(\+1|thumbsup|white_check_mark):|👍|✅/g, " ")
    .replace(/[\s.!,"“”'*_`]+/g, " ")
    .trim();
const isYes = (text) => YES.has(bare(text));

/** The same words, whatever the app did to their layout. */
const same = (a, b) => {
  const only = (x) =>
    String(x || "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "");
  return !!only(a) && only(a) === only(b);
};

/**
 * What a reply does to what waits.
 * @param {string} kind  "question" | "ok"
 * @returns {{ type: "answer", reason } | { type: "done" } |
 *   { type: "send-back", reason }}
 */
function moveOf(kind, text) {
  const reason = String(text || "")
    .trim()
    .slice(0, 2000);
  if (kind === "question") return { type: "answer", reason };
  return isYes(reason) ? { type: "done" } : { type: "send-back", reason };
}

module.exports = {
  cleanReplies,
  isYes,
  moveOf,
  readMessages,
  replyToolOf,
  same,
  sentId,
};
