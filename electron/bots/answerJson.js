/**
 * answerJson.js — the one way Dash reads the JSON a bot's answer ends with
 * (DASH-101): the whole answer when it's JSON, else its last ```json (or
 * bare ```) block. The handoff, table picks (DASH-84), the work item and
 * workspace (DASH-100) and an answer's shape all read it this way.
 *
 * Pure.
 */
"use strict";

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * The JSON an answer ends with: the whole answer when it's JSON, else its
 * last ```json (or bare ```) block. Blocks in other languages (```bash) are
 * skipped. `broken`: the last block is there but doesn't parse.
 * @returns {{ found: boolean, value?: any, fenced?: boolean,
 *             broken?: boolean, error?: string }}
 */
function lastJsonBlock(text) {
  const s = String(text == null ? "" : text).trim();
  if (!s) return { found: false };
  const parse = (t) => {
    try {
      const v = JSON.parse(t);
      return isObj(v) || Array.isArray(v)
        ? { ok: true, v }
        : { ok: false, error: "it isn't a JSON object" };
    } catch (e) {
      return { ok: false, error: (e && e.message) || "it isn't JSON" };
    }
  };
  const whole = parse(s);
  if (whole.ok) return { found: true, value: whole.v, fenced: false };
  let last = null;
  for (const m of s.matchAll(/```([A-Za-z0-9_+-]*)([\s\S]*?)```/g)) {
    const lang = m[1].toLowerCase();
    if (lang === "json" || lang === "jsonc" || lang === "") last = m[2];
  }
  if (last === null) return { found: false };
  const inBlock = parse(last.trim());
  if (inBlock.ok) return { found: true, value: inBlock.v, fenced: true };
  // A ``` inside one of the JSON's strings (a plan quoting a code fence)
  // ends the block early. Read the JSON value after the last ```json
  // opener by its own brackets and quotes instead (DASH-225).
  const scanned = jsonAfterOpeners(s, (t) => parse(t).ok);
  if (scanned) return { found: true, value: JSON.parse(scanned), fenced: true };
  return { found: false, broken: true, error: inBlock.error };
}

/** The JSON text from `start` to its matching close bracket, or null. */
function balancedFrom(s, start) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

/**
 * The answer's last JSON value after a ```json (or bare ```) opener, read by
 * its own brackets and quotes so a ``` inside its strings doesn't end it.
 * It must parse (`ok`) and no other opener may start after it, so an earlier
 * handoff never stands in for a broken last one; of those, the outermost
 * wins, so a fence quoted inside a string can't. Null when there's none.
 */
function jsonAfterOpeners(s, ok) {
  const starts = [];
  for (const m of s.matchAll(/```([A-Za-z0-9_+-]*)[ \t]*\r?\n?/g)) {
    const lang = m[1].toLowerCase();
    if (lang !== "json" && lang !== "jsonc" && lang !== "") continue;
    const at = m.index + m[0].length;
    const lead = s.slice(at).match(/^\s*/)[0].length;
    if (s[at + lead] === "{" || s[at + lead] === "[") starts.push(at + lead);
  }
  const lastStart = starts.length ? starts[starts.length - 1] : -1;
  for (const start of starts) {
    const text = balancedFrom(s, start);
    if (!text) continue;
    if (start + text.length <= lastStart) continue;
    if (ok(text)) return text;
  }
  return null;
}

/** The last block as an object, or null (pickFrom, contextFrom). */
function lastJsonObject(text) {
  const j = lastJsonBlock(text);
  return j.found && isObj(j.value) ? j.value : null;
}

module.exports = { lastJsonBlock, lastJsonObject };
