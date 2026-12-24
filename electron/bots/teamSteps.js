/**
 * teamSteps.js — a bot's program and its setup, teardown and always steps
 * in a team file (DASH-239), so a team that runs them can be exported and
 * installed on another computer.
 *
 * - A program bot's `step: { use, with }` travels as it is.
 * - Step lists travel with each tool step's provider named by its type
 *   ("@github › create_pull_request"), as the file names providers; on
 *   install it becomes the provider picked for that type on the review.
 * - A command step comes in held (off): it came with a file, so it waits
 *   until it's turned on, like a package's check commands (DASH-125).
 *
 * Pure (NFR-006).
 */
"use strict";

const { LISTS, cleanSteps, stepsError, toolOf } = require("./botSteps");
const { runsProgram, stepError } = require("./programBot");

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const TYPE_REF_RE = /^@([a-z0-9][a-z0-9._-]{0,63})$/i;

/** A tool step's ref with its provider swapped by `swap(provider)`. */
function swapProvider(step, swap) {
  if (!step || !step.tool) return step;
  const t = toolOf(step.tool);
  if (!t) return step;
  const provider = swap(t.provider);
  return provider ? { ...step, tool: `${provider} › ${t.tool}` } : null;
}

/**
 * For the file: { step?, setup?, teardown?, always? }. A tool step whose
 * provider has no known type stays behind, said in `notIncluded`.
 */
function exportBotSteps(bot, typeOf, notIncluded = []) {
  const out = {};
  if (runsProgram(bot)) {
    out.step = {
      use: bot.step.use.trim(),
      ...(isObj(bot.step.with) ? { with: { ...bot.step.with } } : {}),
    };
  }
  for (const which of LISTS) {
    const list = cleanSteps(bot && bot[which]);
    if (!list) continue;
    const kept = [];
    for (const s of list) {
      const { held: _h, ...plain } = s;
      const moved = swapProvider(plain, (name) => {
        const type = typeOf(name);
        return type ? `@${type}` : null;
      });
      if (moved) kept.push(moved);
      else {
        notIncluded.push(
          `${bot.name}: the ${which} step "${s.name}" (its connection has no known type)`,
        );
      }
    }
    if (kept.length) out[which] = kept;
  }
  return out;
}

/** The file's step fields read and checked: { fields, errors }. */
function importBotSteps(e, where) {
  const errors = [];
  const fields = {};
  if (e.step != null) {
    const err = stepError(e.step);
    if (err) errors.push(`${where}: ${err}`);
    else {
      fields.step = {
        use: String(e.step.use).trim(),
        ...(isObj(e.step.with) ? { with: { ...e.step.with } } : {}),
      };
    }
  }
  for (const which of LISTS) {
    if (e[which] == null) continue;
    const err = stepsError(e[which], which);
    if (err) {
      errors.push(`${where}: ${err}`);
      continue;
    }
    const list = cleanSteps(e[which]);
    const badRef = (list || []).find(
      (s) => s.tool && !TYPE_REF_RE.test(toolOf(s.tool).provider),
    );
    if (badRef) {
      errors.push(
        `${where}: ${which} step "${badRef.name}" must name its connection by type ("@github › …")`,
      );
      continue;
    }
    if (list) fields[which] = list;
  }
  return { fields, errors };
}

/**
 * The installed bot's fields: its program, and its lists with each tool
 * step's provider the one picked for its type (`nameOfType`), and each
 * command held (off). A step whose type has no provider picked keeps
 * "@type": its run fails saying which provider to pick.
 */
function installBotSteps(e, nameOfType) {
  const out = {};
  if (e.step) out.step = { ...e.step };
  for (const which of LISTS) {
    if (!Array.isArray(e[which]) || !e[which].length) continue;
    out[which] = e[which].map((s) => {
      const named = swapProvider(s, (ref) => {
        const m = TYPE_REF_RE.exec(ref);
        return (m && nameOfType(m[1])) || ref;
      });
      return named.run ? { ...named, held: true } : named;
    });
  }
  return out;
}

module.exports = { exportBotSteps, importBotSteps, installBotSteps };
