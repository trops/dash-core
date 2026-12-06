/**
 * skillPlan.js — a skill made in Create (bot-skills PRD, DASH-270).
 *
 * The Planner plans a skill piece; the user reads it, whole, before saying
 * yes — the plan is the review:
 *
 *   { "kind": "skill", "source": "new" | "update", "name": "git-pr-workflow",
 *     "description": when a bot should load it,
 *     "instructions": the SKILL.md body (Markdown, team values as {name}),
 *     "attachTo": ["Coder", "PR Bot"] | ["team"],  (optional)
 *     "replaces": { "Coder": the text it takes out of Coder's
 *                   instructions, … } }                (optional)
 *
 * The build is fixed steps, no AI:
 *   makeskill:i    save it (the skill check: SkillLibrary.save refuses a
 *                  bad name, a built-in's name, no description, a body
 *                  over 8 KB, and never applies granting fields)
 *   attachskill:i  give it to the bots it names (on the plan's dashboard
 *                  first) or the dashboard's team
 *   trimskill:i    take its text out of each bot's instructions, exactly
 *                  as the plan quotes it; a quote that isn't there is said,
 *                  not guessed at
 *
 * Pure: the build's deps do the saving (botController's planSkillDeps).
 */
"use strict";

const isStr = (v) => typeof v === "string" && v.trim().length > 0;

/** The steps for a plan's skill pieces, through `add`. */
function skillSteps(pieces, add) {
  (pieces || []).forEach((p, i) => {
    if (!p || p.kind !== "skill") return;
    const name = String(p.name || "").trim();
    add({
      id: `makeskill:${i}`,
      kind: "makeskill",
      piece: i,
      role: "dash",
      label:
        p.source === "update"
          ? `Change the ${name} skill`
          : `Save the ${name} skill`,
    });
    const to = Array.isArray(p.attachTo) ? p.attachTo.filter(isStr) : [];
    if (to.length) {
      add({
        id: `attachskill:${i}`,
        kind: "attachskill",
        piece: i,
        role: "dash",
        label: to.some((t) => t.trim().toLowerCase() === "team")
          ? `Give ${name} to the team`
          : `Give ${name} to ${to.join(", ")}`,
        needs: [`makeskill:${i}`],
      });
    }
    const trims =
      p.replaces && typeof p.replaces === "object"
        ? Object.keys(p.replaces).filter((k) => isStr(p.replaces[k]))
        : [];
    if (trims.length) {
      add({
        id: `trimskill:${i}`,
        kind: "trimskill",
        piece: i,
        role: "dash",
        label: `Take its text out of ${trims.join(", ")}'s instructions`,
        needs: to.length ? [`attachskill:${i}`] : [`makeskill:${i}`],
      });
    }
  });
}

/** Text with `quote` taken out once, tidy blank lines; null if not there. */
function without(text, quote) {
  const t = String(text || "");
  const q = String(quote || "").trim();
  if (!q) return null;
  const at = t.indexOf(q);
  if (at === -1) return null;
  let before = t.slice(0, at);
  const after = t.slice(at + q.length);
  // A cut inside a line leaves two spaces where it was: keep one.
  if (/ $/.test(before) && /^ /.test(after)) before = before.slice(0, -1);
  return (before + after).replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Run one skill step.
 * @param {object} step
 * @param {object} piece  the plan's skill piece
 * @param {{ makeSkill, attachSkill, trimInstructions }} deps
 * @param {{ dashboardId?: string|null }} ctx
 */
async function runSkillStep(step, piece, deps, ctx = {}) {
  const name = String(piece.name || "").trim();
  if (step.kind === "makeskill") {
    const res = await deps.makeSkill({
      name,
      description: String(piece.description || "").trim(),
      body: String(piece.instructions || ""),
      update: piece.source === "update",
    });
    if (res && res.problems && res.problems.length) {
      throw new Error(`The skill can't be saved: ${res.problems.join(" ")}`);
    }
    step.detail = name;
    return;
  }
  if (step.kind === "attachskill") {
    const to = (piece.attachTo || []).filter(isStr).map((t) => t.trim());
    const res = await deps.attachSkill({
      name,
      bots: to.filter((t) => t.toLowerCase() !== "team"),
      team: to.some((t) => t.toLowerCase() === "team"),
      dashboardId: ctx.dashboardId || null,
    });
    const missing = (res && res.missing) || [];
    if (res && !(res.attached || []).length && !res.team) {
      throw new Error(
        `No bot to give it to: ${missing.length ? `there's no bot called ${missing.join(", ")}` : "none named"}.`,
      );
    }
    step.detail = [
      ...((res && res.attached) || []),
      ...(res && res.team ? ["the team"] : []),
    ].join(", ");
    if (missing.length) step.note = `Not found: ${missing.join(", ")}.`;
    return;
  }
  if (step.kind === "trimskill") {
    const res = await deps.trimInstructions({
      name,
      replaces: piece.replaces || {},
      dashboardId: ctx.dashboardId || null,
    });
    const trimmed = (res && res.trimmed) || [];
    const notFound = (res && res.notFound) || [];
    step.detail = trimmed.length
      ? `Trimmed ${trimmed.join(", ")}`
      : "Nothing trimmed";
    if (notFound.length) {
      step.note = `Its text wasn't found word for word in ${notFound.join(", ")}: their instructions are unchanged.`;
    }
    return;
  }
  throw new Error(`Unknown skill step ${step.kind}`);
}

module.exports = { skillSteps, runSkillStep, without };
