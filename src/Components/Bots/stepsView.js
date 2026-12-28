// A bot's setup, teardown and always (DASH-221) in its settings form: each
// list as JSON text to edit, read back when it's saved. Dash checks the
// steps themselves when the bot is saved (electron/bots/botSteps.js).

export const STEP_LISTS = [
  {
    id: "setup",
    label: "Setup",
    help: 'Runs before its AI, once per job try. A step\'s result is {setup.<name>} in its prompt and later steps. ifEmpty "end" ends the job quietly when a step finds nothing. ifFails "continue" notes a failure and goes on.',
  },
  {
    id: "teardown",
    label: "Teardown",
    help: "Runs after its checks pass, before its work is handed on. A step that fails fails the job. It can have a check step, as setup can.",
  },
  {
    id: "always",
    label: "Always",
    help: "Runs once its job ends, done, failed or stopped. {job.status} and {job.summary} say how.",
  },
];

/** A list as the text the form shows: "" for none. */
export function stepsText(list) {
  if (!Array.isArray(list) || !list.length) return "";
  return JSON.stringify(list, null, 2);
}

/** The form's texts from a bot. */
export function stepTextsOf(bot) {
  const out = {};
  for (const { id } of STEP_LISTS) out[id] = stepsText(bot && bot[id]);
  return out;
}

/**
 * The texts read back: { lists: { setup, teardown, always }, error } — a
 * blank text is no steps (null); one that isn't a JSON list is an error.
 */
export function readStepTexts(texts) {
  const lists = {};
  for (const { id, label } of STEP_LISTS) {
    const t = String((texts && texts[id]) || "").trim();
    if (!t) {
      lists[id] = null;
      continue;
    }
    let v;
    try {
      v = JSON.parse(t);
    } catch (e) {
      return { lists, error: `${label} isn't valid JSON: ${e.message}` };
    }
    if (!Array.isArray(v)) {
      return { lists, error: `${label} must be a list of steps: [ { … } ]` };
    }
    lists[id] = v.length ? v : null;
  }
  return { lists, error: null };
}

/** Whether the bot has, or the form now has, any steps. */
export function hasStepTexts(texts, bot) {
  return (
    STEP_LISTS.some(({ id }) => String((texts && texts[id]) || "").trim()) ||
    STEP_LISTS.some(({ id }) => bot && Array.isArray(bot[id]))
  );
}

/**
 * The form's save fields for them: none until the bot has or had steps;
 * text that isn't a list yet keeps what the bot had.
 */
export function stepFields(texts, read, bot) {
  if (!hasStepTexts(texts, bot)) return {};
  if (!read.error) return read.lists;
  const out = {};
  for (const { id } of STEP_LISTS) out[id] = (bot && bot[id]) || null;
  return out;
}
