/**
 * messageWays.js — the ways Dash reaches the user outside its window
 * (bot-teams TEAM-018 AC31, app-navigation AC22).
 *
 *   way: { id, kind: "mac" }                       a Mac notification
 *        { id, kind: "connection", connection, name, tool, textArg,
 *          subjectArg?, to: { <argument>: value } }  a message sent with one
 *          of the user's connections, by its own "send a message" tool
 *
 * No AI: the tool is found by its name and its declared inputs, and the
 * same words are always sent the same way.
 *
 * Pure: no Electron, no I/O.
 */
"use strict";

const { cleanReplies } = require("./messageReplies");

const MAC = "mac";
const MAC_WAY = Object.freeze({ id: MAC, kind: "mac", name: "This Mac" });
const MAX_WAYS = 12;

const list = (v) => (Array.isArray(v) ? v : []);
const str = (v, max) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : "";

/** "slack_post_message" / "sendMessage" → ["slack","post","message"]. */
const words = (name) =>
  String(name || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

// "add": slack-mcp-server's conversations_add_message.
const VERBS = ["send", "post", "create", "add"];
const NOUNS = ["message", "messages", "msg", "email", "mail", "text", "chat"];
// Not a plain new message: a draft, a reply, or a message changed or found.
const NOT = new Set([
  ...["draft", "drafts", "schedule", "scheduled", "update", "edit", "delete"],
  ...["reply", "forward", "search", "list", "get", "read", "react", "pin"],
  ...["reaction", "photo", "video", "audio", "document", "file", "webhook"],
  ...["poll", "sticker", "location", "ephemeral", "batch", "thread"],
  ...["label", "template", "group"],
]);
const TEXT_ARGS = [
  ...["text", "message", "content", "body", "markdown", "message_text"],
  ...["messageText", "body_text", "plain_text", "html"],
];
const SUBJECT_ARGS = ["subject", "title"];
// Who gets it, when the tool doesn't mark that as required.
const TO_ARGS = [
  ...["channel_id", "channelId", "channel", "chat_id", "chatId"],
  ...["conversation_id", "to", "recipient", "recipient_id", "user_id"],
];

const typeOf = (p) => (Array.isArray(p && p.type) ? p.type[0] : p && p.type);
// "string" too when the schema doesn't say (an anyOf of a name and a number).
const isText = (p) => !typeOf(p) || typeOf(p) === "string";
const FIELD_TYPES = ["string", "integer", "number", "array"];

/** A tool's inputs as a message, or null when it can't send a plain one. */
function messageInputs(tool) {
  const schema = (tool && tool.inputSchema) || {};
  const props = schema.properties || {};
  const textArg = TEXT_ARGS.find((k) => props[k] && isText(props[k]));
  if (!textArg) return null;
  const subjectArg =
    SUBJECT_ARGS.find((k) => k !== textArg && props[k] && isText(props[k])) ||
    null;
  const required = list(schema.required).filter(
    (k) => k !== textArg && k !== subjectArg && props[k],
  );
  const known = TO_ARGS.find((k) => props[k]);
  const keys = required.length ? required : known ? [known] : [];
  const fields = [];
  for (const key of keys) {
    const p = props[key];
    const type = typeOf(p) || "string";
    // One it needs that isn't something to type (an object, a switch).
    if (!FIELD_TYPES.includes(type)) return null;
    fields.push({
      key,
      type,
      description: str(p.description, 200),
    });
  }
  return { textArg, subjectArg, fields };
}

/** How sure the name is that this tool sends one new message; 0: it isn't. */
function sendScore(tool) {
  const w = words(tool && tool.name);
  if (w.some((x) => NOT.has(x))) return 0;
  const verb = VERBS.findIndex((v) => w.includes(v));
  if (verb < 0 || !w.some((x) => NOUNS.includes(x))) return 0;
  return 10 - verb - Math.min(w.length, 6) / 10;
}

/**
 * The tool a connection sends a message with: `{ tool, textArg, subjectArg,
 * fields }` (fields: who gets it, for the user to fill in), or null.
 * `allowed`: the tools the connection may use; none given is every tool.
 */
function sendToolOf(tools, allowed = null) {
  const best = list(tools)
    .filter((t) => t && (!Array.isArray(allowed) || allowed.includes(t.name)))
    .map((t) => ({ t, score: sendScore(t), inputs: messageInputs(t) }))
    .filter((x) => x.score > 0 && x.inputs)
    .sort((a, b) => b.score - a.score)[0];
  return best ? { tool: best.t.name, ...best.inputs } : null;
}

/** The arguments of one message sent this way. */
function messageArgs(way, { title, body }) {
  const args = {};
  for (const [key, field] of Object.entries(way.to || {})) {
    const { type, value } = field;
    args[key] =
      type === "integer" || type === "number"
        ? Number(value)
        : type === "array"
          ? String(value)
              .split(",")
              .map((x) => x.trim())
              .filter(Boolean)
          : value;
  }
  if (way.subjectArg) args[way.subjectArg] = title;
  // An empty line: a markdown reader (Slack's) joins lines without one.
  args[way.textArg] = way.subjectArg ? body : `${title}\n\n${body}`;
  return args;
}

/** A way as saved, or null when it couldn't send anything. */
function cleanWay(w) {
  if (!w || typeof w !== "object") return null;
  if (w.kind === MAC || w.id === MAC) return { ...MAC_WAY };
  const id = /^way_[a-z0-9]{1,40}$/.test(w.id || "") ? w.id : null;
  const connection = str(w.connection, 200);
  const tool = str(w.tool, 200);
  const textArg = str(w.textArg, 80);
  if (!id || !connection || !tool || !textArg) return null;
  const to = {};
  for (const [k, v] of Object.entries(w.to || {}).slice(0, 8)) {
    const value = str(v && String(v.value ?? ""), 500);
    if (!value) return null;
    to[k] = { type: FIELD_TYPES.includes(v.type) ? v.type : "string", value };
  }
  const subjectArg = str(w.subjectArg, 80);
  const replies = cleanReplies(w.replies);
  return {
    ...{ id, kind: "connection", connection, tool, textArg, to },
    name: str(w.name, 80) || connection,
    ...(subjectArg ? { subjectArg } : {}),
    // Its replies are read (AC22a); none: they aren't.
    ...(replies ? { replies } : {}),
  };
}

/** The saved ways: This Mac always, then the user's, each once. */
function cleanWays(ways) {
  const out = [{ ...MAC_WAY }];
  for (const w of list(ways).map(cleanWay)) {
    if (w && !out.some((x) => x.id === w.id) && out.length < MAX_WAYS)
      out.push(w);
  }
  return out;
}

/** Which ways a picker names (null: it follows the default). */
function cleanPicked(ids) {
  if (!Array.isArray(ids)) return null;
  return [
    ...new Set(ids.filter((x) => typeof x === "string" && x.length < 60)),
  ].slice(0, MAX_WAYS);
}

/**
 * The ways a message goes: the ones picked that are still there, else the
 * default. Every one picked taken away since: the default, so a message is
 * never lost. None ticked on purpose ([]) is none: it shows in Dash only.
 */
function waysFor(prefs, picked = null) {
  const ways = cleanWays(prefs && prefs.ways);
  const def = ways.find((w) => w.id === (prefs && prefs.defaultWay)) || ways[0];
  if (!Array.isArray(picked)) return [def];
  if (!picked.length) return [];
  const got = ways.filter((w) => picked.includes(w.id));
  return got.length ? got : [def];
}

// ---- When to send -----------------------------------------------------------

const DAYS = {
  weekdays: [1, 2, 3, 4, 5],
  weekends: [0, 6],
  every: [0, 1, 2, 3, 4, 5, 6],
};
const NO_HOURS = { on: false, days: "weekdays", from: "09:00", to: "17:00" };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function cleanHours(h) {
  const x = h && typeof h === "object" ? h : {};
  return {
    on: x.on === true,
    days: DAYS[x.days] ? x.days : NO_HOURS.days,
    from: TIME.test(x.from) ? x.from : NO_HOURS.from,
    to: TIME.test(x.to) ? x.to : NO_HOURS.to,
  };
}

const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Is `date` inside the set hours? Off, or from = to: always. */
function inHours(hours, date) {
  const h = cleanHours(hours);
  if (!h.on || h.from === h.to) return true;
  const on = (day) => DAYS[h.days].includes((day + 7) % 7);
  const now = date.getHours() * 60 + date.getMinutes();
  const from = minutes(h.from);
  const to = minutes(h.to);
  if (from < to) return on(date.getDay()) && now >= from && now < to;
  // Past midnight ("22:00 to 06:00"): the day is the one it started on.
  return (
    (now >= from && on(date.getDay())) || (now < to && on(date.getDay() - 1))
  );
}

module.exports = {
  MAC,
  MAC_WAY,
  sendToolOf,
  messageArgs,
  cleanWay,
  cleanWays,
  cleanPicked,
  waysFor,
  cleanHours,
  inHours,
};
