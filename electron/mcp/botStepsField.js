/**
 * botStepsField.js — the setup, teardown and always fields of create_bot /
 * update_bot / list_bots (DASH-221): a bot's fixed steps around its AI
 * work, as MCP shows, reads and summarises them.
 */
"use strict";

const {
  LISTS,
  cleanSteps,
  stepsError,
  MAX_STEPS,
} = require("../bots/botSteps");

const WHEN = {
  setup:
    'before its AI runs, once per job try. Each result reaches its prompt and later steps as {setup.<name>}. A step with ifEmpty "end" that finds nothing ends the job quietly (nothing to do) before any AI runs. It can have a check step ({ name, check: { kind, … } }): one that fails stops the bot before its AI, and pictures it takes are kept with the job and shown to the bot',
  teardown:
    "after its checks pass, before its work is handed on. A step that fails fails the job and nothing is handed on. It can have a check step ({ name, check: { kind, … } })",
  always:
    "once its job ends, done, failed or stopped: reporting and cleanup. {job.status} and {job.summary} say how it ended",
};

/** One list's schema. */
function stepsFieldSchema(which) {
  return {
    type: ["array", "null"],
    maxItems: MAX_STEPS,
    description: `Fixed steps (DASH-221) that run ${WHEN[which]}. No AI reads them, and a step's tool needn't be one the bot's AI may use (toolSelections): give the AI only what it needs, so only the step can merge. Each is one provider tool call ({ name, tool: "<provider> › <tool>", args }) or one command ({ name, run, in }), run in order. Values: {team settings}, {repo.*}, and as it runs {setup.x.y}, {teardown.x}, {answer.x} (the bot's handoff), {item.id}, {item.title|slug}, {workspace.dir}, {workspace.branch}. Optional: when (skipped unless true; "!" negates), ifEmpty ("end" | "fail"), ifExists ("reuse": "already exists" counts as done), ifFails ("continue": a failure is noted on the job, which goes on; for a step the work doesn't depend on, like moving a finished ticket; never for the move that takes a ticket off the To Do list, or it's picked up again), each (a value holding a list: the step runs once per item as {each}; its result is [{ item, value }]), sets ({ item: { id, title, url }, workspace: { dir, branch } } names the job's item or folder), timeoutSec. null or [] removes them.`,
    items: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "Its name: how later steps use its result.",
        },
        tool: {
          type: "string",
          description:
            "<provider> › <tool name>, from the bot's own providers.",
        },
        args: { type: "object", description: "The tool's input." },
        run: { type: "string", description: "One command (no && ; |)." },
        in: {
          type: "string",
          description:
            "The folder the command runs in (default: the job's folder).",
        },
        check: {
          type: "object",
          description: "Teardown only: a check, as in checks.",
        },
        when: { type: ["string", "boolean"] },
        ifEmpty: { type: "string", enum: ["end", "fail"] },
        ifExists: { type: "string", enum: ["reuse"] },
        ifFails: { type: "string", enum: ["continue"] },
        each: {
          type: "string",
          description:
            'Runs the step once per item of a list, e.g. "{setup.stale.data.issues}": {each} is the item, when is checked per item, and its result is a list of { item, value }.',
        },
        sets: { type: "object" },
        timeoutSec: { type: "number" },
        note: { type: "string" },
      },
      required: ["name"],
    },
  };
}

/** The three lists' schemas, for BOT_FIELDS. */
function stepsFieldSchemas() {
  const out = {};
  for (const which of LISTS) out[which] = stepsFieldSchema(which);
  return out;
}

/**
 * args.setup / teardown / always read for a save: { problems, fields } —
 * fields[which] = { [which]: list | null } for each one given.
 */
function readStepLists(args) {
  const problems = [];
  const fields = {};
  for (const which of LISTS) {
    if (!args || args[which] === undefined) continue;
    const v = args[which];
    if (v === null || (Array.isArray(v) && !v.length)) {
      fields[which] = { [which]: null };
      continue;
    }
    const err = stepsError(v, which);
    if (err) problems.push(`${which}: ${err}.`);
    else fields[which] = { [which]: cleanSteps(v) };
  }
  return { problems, fields };
}

/** A list in a change summary. */
function stepsText(list) {
  if (!Array.isArray(list) || !list.length) return "none";
  return list
    .map((s) => `${s.name} (${s.tool || (s.run ? `\`${s.run}\`` : "a check")})`)
    .join(", ");
}

const LABELS = { setup: "Setup", teardown: "Teardown", always: "Always" };

/** A change summary's line for one list: [label, before, after]. */
function stepsChange(key, bot, next) {
  return [
    LABELS[key],
    stepsText(cleanSteps(bot && bot[key])),
    stepsText(next && next[key]),
  ];
}

/** The three lists as list_bots shows them. */
function stepListsOf(bot) {
  const out = {};
  for (const which of LISTS) out[which] = cleanSteps(bot && bot[which]);
  return out;
}

/** The three lists as update_bot compares them: { setup: { setup } … }. */
function stepListFrags(bot) {
  const out = {};
  for (const which of LISTS) {
    out[which] = { [which]: cleanSteps(bot && bot[which]) };
  }
  return out;
}

/** Read into readFields' problems and fields. */
function readStepListsInto(args, problems, fields) {
  const r = readStepLists(args);
  problems.push(...r.problems);
  Object.assign(fields, r.fields);
}

/** A new bot's lists from the fields read (create_bot). */
function pickStepLists(pick) {
  return { ...pick("setup"), ...pick("teardown"), ...pick("always") };
}

module.exports = {
  stepsFieldSchemas,
  readStepLists,
  readStepListsInto,
  stepsText,
  stepsChange,
  stepListsOf,
  stepListFrags,
  pickStepLists,
};
