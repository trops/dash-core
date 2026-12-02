/**
 * programView.js — what the bot settings form shows for a bot set to
 * "None: run a program" (DASH-221). The programs and their plain-language
 * explanations come from @trops/dash-check's catalog, so nothing here
 * describes a program by hand. Pure.
 */
import catalog from "@trops/dash-check/programs/catalog.json";

/** The model source that means "no AI: run a program". */
export const PROGRAM_SOURCE = "program";

export const PROGRAM_SOURCE_OPTION = {
  value: PROGRAM_SOURCE,
  label: "None — run a program instead of an AI",
};

export const PROGRAMS = Array.isArray(catalog) ? catalog : [];

export const programOf = (id) => PROGRAMS.find((p) => p.id === id) || null;

/** The program dropdown: its name and what it's for. */
export const programOptions = () =>
  PROGRAMS.map((p) => ({ value: p.id, label: `${p.label} — ${p.summary}` }));

/** The explanation panel, in the order a new user reads it. */
export function programExplanation(id) {
  const p = programOf(id);
  if (!p) return [];
  return [
    { title: "What it does", text: p.does },
    { title: "What it needs", text: p.needs },
    { title: "What it hands on", text: p.handsOn },
    { title: "When it stops the job", text: p.stopsWhen },
  ];
}

/** Its settings as form fields: [{ name, type, label, description, value, options }]. */
export function programFields(step) {
  const p = programOf(step && step.use);
  if (!p) return [];
  const given = (step && step.with) || {};
  return Object.entries(p.params || {}).map(([name, s]) => ({
    name,
    type: s.type,
    label: s.label,
    description: s.description,
    options: s.options || null,
    value: given[name] !== undefined ? given[name] : s.default,
    isDefault: given[name] === undefined,
  }));
}

/**
 * A new value for one setting. A setting put back to its default is left
 * out, so the program's own default (and a later change to it) applies.
 */
export function withSetting(step, name, value) {
  const p = programOf(step && step.use);
  const s = p && p.params ? p.params[name] : null;
  const next = { ...((step && step.with) || {}) };
  let v = value;
  if (s && s.type === "number") v = value === "" ? undefined : Number(value);
  if (s && s.type === "boolean") v = !!value;
  if (v === undefined || (s && v === s.default)) delete next[name];
  else next[name] = v;
  return { use: step.use, with: next };
}

/** A step for a newly picked program: its defaults. */
export const pickProgram = (id) =>
  programOf(id) ? { use: id, with: {} } : null;
