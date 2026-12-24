/**
 * pickedConnections.js — the connections a widget will run on, held while
 * it's built and checked (John, 2026-12-24). Two connections to one service
 * can have different tools (an API connection and an MCP server), so the
 * Builder's guide and the check of a draft's calls go by the one the widget
 * will use, never another.
 */
"use strict";

const plain = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

/**
 * What a widget runs on, { [type]: name }: the plan's pick over the changed
 * widget's cell's; with neither, a placed copy's.
 */
async function picksFor({ piece, edit = null, copyInputs = null }) {
  const picks = {
    ...plain(edit && edit.providers),
    ...plain(piece && piece.provider),
  };
  const pkg = piece && piece.package;
  if (Object.keys(picks).length || !edit || !pkg || !copyInputs) return picks;
  try {
    const copy = await copyInputs({
      package: pkg,
      workspaceId: edit.workspaceId ?? null,
    });
    return plain(copy && copy.providers);
  } catch (_e) {
    return {};
  }
}

/** Run a build or check step with its widget's connections held. */
async function withPicked({ step, piece, edit, deps }, run) {
  if (
    !piece ||
    !deps.holdConnections ||
    !["build", "check"].includes(step.kind)
  ) {
    return run();
  }
  const letGo = deps.holdConnections(
    await picksFor({ piece, edit, copyInputs: deps.copyInputs }),
  );
  try {
    return await run();
  } finally {
    if (typeof letGo === "function") letGo();
  }
}

/** The controller's side: hold these picks → a way to let go of only them. */
function holdOn(ctl, picks) {
  const hold = { picks: plain(picks) };
  ctl._connectionHold = hold;
  return () => {
    if (ctl._connectionHold === hold) ctl._connectionHold = null;
  };
}

/**
 * One tool connection of each wanted type: the held pick, else the type's
 * default, else the first — what a widget with no pick of its own gets.
 */
function onePerType(providers, want, hold = null) {
  const picks = (hold && hold.picks) || {};
  const rank = (p) =>
    picks[p.type] === p.name ? 0 : p.isDefaultForType === true ? 1 : 2;
  const out = new Map();
  for (const p of providers || []) {
    if (!p || !p.name || p.providerClass !== "mcp" || !want.has(p.type)) {
      continue;
    }
    const had = out.get(p.type);
    if (!had || rank(p) < rank(had)) out.set(p.type, p);
  }
  return [...out.values()];
}

module.exports = { picksFor, withPicked, holdOn, onePerType };
