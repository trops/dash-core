/**
 * botStepField.js — the `step` field of create_bot / update_bot / list_bots
 * (DASH-221): the program a bot runs instead of an AI, as MCP shows, reads
 * and summarises it.
 */
"use strict";

const { stepError, programChoices } = require("../bots/programBot");

/** A bot's program as it's shown and saved: { use, with } or null. */
function cleanStep(step) {
  if (!step || typeof step !== "object" || typeof step.use !== "string")
    return null;
  return {
    use: step.use.trim(),
    with: step.with && typeof step.with === "object" ? { ...step.with } : {},
  };
}

/** A program in a change summary: its name, or "an AI" when it has none. */
function stepText(step) {
  if (!step) return "an AI";
  const p = programChoices().find((x) => x.id === step.use);
  const label = p ? p.label : step.use;
  const settings = Object.entries(step.with || {})
    .map(([k, v]) => `${k} ${JSON.stringify(v)}`)
    .join(", ");
  return `the program ${label}${settings ? ` (${settings})` : ""}`;
}

/** The field's schema, listing every program with what it's for. */
function stepFieldSchema() {
  return {
    type: ["object", "null"],
    description: `Run a program instead of an AI (DASH-221): { use, with } names one and its settings ({team settings} like {workRoot} work). The bot then needs no model, instructions or built-in tools; its triggers, checks and hand-on work as for any bot. null makes it an AI bot again. The programs: ${programChoices()
      .map(
        (p) =>
          `${p.id} (${p.label}: ${p.summary} Settings: ${Object.keys(p.params).join(", ") || "none"})`,
      )
      .join("; ")}.`,
    properties: {
      use: {
        type: "string",
        description: "The program's id, e.g. repo-check.",
      },
      with: { type: "object", description: "Its settings by name." },
    },
  };
}

/** args.step read for a save: { field } to save, { problem }, or {} when not given. */
function readStep(args) {
  if (!args || args.step === undefined) return {};
  if (args.step === null) return { field: { step: null } };
  const err = stepError(args.step);
  return err
    ? { problem: `step: ${err}.` }
    : { field: { step: cleanStep(args.step) } };
}

module.exports = { cleanStep, stepText, stepFieldSchema, readStep };
