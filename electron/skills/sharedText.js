/**
 * sharedText.js — text several bots share (bot-skills PRD, DASH-272): the
 * duplicate finder on Settings › Skills, and what Save as skill offers to
 * take out of other bots.
 *
 * Deterministic: a bot's instructions are split into paragraphs (blank
 * lines); two paragraphs match when they're the same after normalising
 * (case, spacing, punctuation) — or, for longer ones, when their word
 * 3-grams overlap enough (a copy edited a little). Short paragraphs never
 * match: "Answer briefly." in five bots isn't a procedure.
 *
 * Pure: bots in, groups out.
 */
"use strict";

/** Paragraphs shorter than this never count. */
const MIN_CHARS = 80;
/** Near-matches: only paragraphs this long, at least this similar. */
const NEAR_MIN_CHARS = 160;
const NEAR_SIMILARITY = 0.8;

const paragraphs = (text) =>
  String(text || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

function normalize(p) {
  return String(p || "")
    .toLowerCase()
    .replace(/[^a-z0-9{}]+/g, " ")
    .trim();
}

function shingles(norm) {
  const w = norm.split(" ").filter(Boolean);
  const out = new Set();
  for (let i = 0; i + 2 < w.length; i++)
    out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return out;
}

function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/**
 * Groups of paragraphs that two or more bots share.
 * @param {object[]} bots  { id, name, workspaceId, instructions, role? }
 * @returns {Array<{ text: string, chars: number, near: boolean,
 *   bots: Array<{ id, name, workspaceId, text }> }>}
 *   text: the first bot's copy; each bot's own copy is in bots[].text (what
 *   Save as skill takes out of it); biggest saving first
 */
function findShared(bots) {
  const items = [];
  for (const bot of bots || []) {
    if (!bot || !bot.id || bot.role === "lead" || bot.system) continue;
    paragraphs(bot.instructions).forEach((text, at) => {
      if (text.length < MIN_CHARS) return;
      const norm = normalize(text);
      items.push({
        bot,
        at,
        text,
        norm,
        sh: text.length >= NEAR_MIN_CHARS ? shingles(norm) : null,
      });
    });
  }
  const groups = [];
  const used = new Set();
  for (let i = 0; i < items.length; i++) {
    if (used.has(i)) continue;
    const a = items[i];
    const members = [i];
    let near = false;
    for (let j = i + 1; j < items.length; j++) {
      if (used.has(j)) continue;
      const b = items[j];
      if (b.bot.id === a.bot.id) continue;
      if (members.some((m) => items[m].bot.id === b.bot.id)) continue;
      if (a.norm === b.norm) {
        members.push(j);
      } else if (a.sh && b.sh && similarity(a.sh, b.sh) >= NEAR_SIMILARITY) {
        members.push(j);
        near = true;
      }
    }
    if (members.length < 2) continue;
    for (const m of members) used.add(m);
    groups.push({
      text: a.text,
      chars: a.text.length,
      near,
      bots: members.map((m) => ({
        id: items[m].bot.id,
        name: items[m].bot.name || "",
        workspaceId: items[m].bot.workspaceId ?? null,
        text: items[m].text,
        at: items[m].at,
      })),
    });
  }
  // A section several paragraphs long is one group: next paragraphs in the
  // same bots, each right after the last, join it.
  const merged = [];
  for (const g of groups) {
    const prev = merged[merged.length - 1];
    const sameBots =
      prev &&
      prev.bots.length === g.bots.length &&
      g.bots.every((b) => {
        const p = prev.bots.find((x) => x.id === b.id);
        return p && b.at === p.at + 1;
      });
    if (!sameBots) {
      merged.push(g);
      continue;
    }
    prev.text = `${prev.text}\n\n${g.text}`;
    prev.chars = prev.text.length;
    prev.near = prev.near || g.near;
    for (const b of g.bots) {
      const p = prev.bots.find((x) => x.id === b.id);
      p.text = `${p.text}\n\n${b.text}`;
      p.at = b.at;
    }
  }
  groups.length = 0;
  groups.push(
    ...merged.map((g) => ({ ...g, bots: g.bots.map(({ at, ...b }) => b) })),
  );
  // The biggest saving first: its size times the bots that carry it.
  groups.sort((x, y) => y.chars * y.bots.length - x.chars * x.bots.length);
  return groups;
}

module.exports = { findShared, normalize, paragraphs, MIN_CHARS };
