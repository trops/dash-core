/**
 * pictureAsk.js — which screen a job wants pictured (docs/PICTURES.md). Pure.
 */
"use strict";

const text = (v) => (typeof v === "string" ? v.trim() : "");

/** The screen names docs/PICTURES.md lists: each table row's first `name`. */
const screenNames = (md) =>
  [...String(md || "").matchAll(/^\|\s*`([^`]+)`/gm)].map((m) => m[1]);

/** Why this screen can't be pictured, with the ones it may have meant. */
function screenProblem(names, name) {
  if (names.includes(name)) return null;
  const last = name.split("/").pop().toLowerCase();
  const near = names.filter((n) => last && n.toLowerCase().includes(last));
  return `There's no screen called "${name}". ${
    near.length
      ? `Did you mean ${near.join(", ")}?`
      : "docs/PICTURES.md lists them."
  }`;
}

/**
 * The screen a job names: "screen": { name, title, press } in the handoff,
 * else in the newest one before it that has it (a bot may not repeat it).
 * @param {object} input  a Dash check's input ($DASH_INPUT)
 */
function screenOf(input) {
  const handed = (input && input.handedOn) || {};
  const entries = (handed.job && handed.job.entries) || [];
  const said = [
    handed.handoff,
    ...entries.map((e) => e && e.handoff).reverse(),
  ].find((h) => h && h.screen && text(h.screen.name));
  if (!said) return null;
  const { name, title, press } = said.screen;
  return {
    name: text(name),
    title: text(title) || text(name),
    press: Array.isArray(press)
      ? press.map(text).filter(Boolean).join(" > ")
      : text(press),
  };
}

module.exports = { screenNames, screenProblem, screenOf };
