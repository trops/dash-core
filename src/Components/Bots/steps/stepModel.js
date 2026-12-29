/**
 * stepModel.js — a fixed step as the step editor shows it (bot-teams
 * TEAM-018 AC39): the blanks an action has, where each one's value comes
 * from, and the changes the editor makes. A value it can't show is "code":
 * it stays exactly as it is. Pure.
 */

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);

/** "start.dateTime" / "pull_number" → "Start date time". */
export function plain(name) {
  const words = String(name || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-./]+/g, " ")
    .trim()
    .toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : "";
}

/** A step's connection and action, or null: "Jira › moveIssue". */
export function toolOf(step) {
  const m = /^(.+?)\s*›\s*(\S+)$/.exec(String((step && step.tool) || ""));
  return m ? { connection: m[1].trim(), tool: m[2] } : null;
}

/** The action a step does, from { [connection]: actions }, or null. */
export function actionOf(step, actions) {
  const t = toolOf(step);
  return (
    (t &&
      list(actions && actions[t.connection]).find((a) => a.name === t.tool)) ||
    null
  );
}

/** What kind of step it is: its icon and words. Unknown isn't safe. */
export function kindOf(step, action) {
  if (step && step.run) {
    return { key: "command", icon: "terminal", words: "Runs a command" };
  }
  if (step && step.check) {
    return { key: "check", icon: "circle-check", words: "Checks something" };
  }
  return action && action.looks
    ? { key: "looks", icon: "magnifying-glass", words: "Only looks" }
    : { key: "changes", icon: "pen", words: "Changes something" };
}

/** What a step is called on its card. */
export const titleOf = (step, action) =>
  (step && step.note) || (action && action.title) || plain(step && step.name);

// ---- Blanks --------------------------------------------------------------

const DATE_NAME =
  /(date|time|since|until|before|after|deadline|due)$|^(start|end)s?$/i;

function blankOf(path, schema, need) {
  const types = list(schema.type).length ? schema.type : [schema.type];
  const type = types.find((t) => t && t !== "null") || "string";
  const items = isObj(schema.items) ? schema.items : {};
  const day = schema.format === "date";
  const date =
    type === "string" &&
    !schema.enum &&
    (day ||
      schema.format === "date-time" ||
      (!schema.format && DATE_NAME.test(path[path.length - 1])));
  return {
    key: path.join("."),
    path,
    need,
    label: plain(path.join(" ")),
    what: String(schema.description || "")
      .replace(/\s+/g, " ")
      .trim(),
    type,
    options: Array.isArray(schema.enum) ? schema.enum : null,
    date,
    day,
    many:
      type === "array" && !isObj(items.properties) && items.type !== "array",
  };
}

/** Every blank an action has: its inputs, an object's own fields apart. */
export function blanksOf(inputs, path = [], need = true) {
  const props = isObj(inputs && inputs.properties) ? inputs.properties : {};
  const must = new Set(list(inputs && inputs.required));
  return Object.entries(props).flatMap(([k, raw]) => {
    const schema = isObj(raw) ? raw : {};
    const at = [...path, k];
    const needed = need && must.has(k);
    return isObj(schema.properties) && at.length < 3
      ? blanksOf(schema, at, needed)
      : [blankOf(at, schema, needed)];
  });
}

export const valueAt = (args, path) =>
  path.reduce((v, k) => (isObj(v) ? v[k] : undefined), args);

/** `args` with one value set; "" or undefined takes it (and what's empty) out. */
export function withValue(args, path, value) {
  const [k, ...rest] = path;
  const out = { ...(isObj(args) ? args : {}) };
  const next = rest.length ? withValue(out[k], rest, value) : value;
  const gone =
    next === undefined ||
    next === "" ||
    (rest.length > 0 && !Object.keys(next).length);
  if (gone) delete out[k];
  else out[k] = next;
  return out;
}

/** The arguments a step has that its action's blanks don't show. */
export function extraArgs(args, blanks, path = []) {
  return Object.entries(isObj(args) ? args : {}).flatMap(([k, v]) => {
    const at = [...path, k];
    const key = at.join(".");
    if (blanks.some((b) => b.key === key)) return [];
    if (isObj(v) && blanks.some((b) => b.key.startsWith(`${key}.`))) {
      return extraArgs(v, blanks, at);
    }
    return [key];
  });
}

// ---- Where a value comes from --------------------------------------------

/** From the job: what every job has, in words. */
export const JOB_VALUES = [
  ["{item.title}", "The ticket's title"],
  ["{item.id}", "The ticket's number"],
  ["{item.id} {item.title}", "The ticket's number and title"],
  ["{item.url}", "The ticket's link"],
  ["{before.answer}", "What the bot before said"],
  ["{workspace.branch}", "The ticket's branch"],
  ["{workspace.dir}", "The job's folder"],
].map(([value, label]) => ({ value, label }));

const ONE = /^\{([A-Za-z][A-Za-z0-9_]*)((?:\.[A-Za-z0-9_-]+)*)\}$/;
const HAS = /\{[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_-]+)*(?:\|\w+)?\}/;
const DATE = /^\{date\.([A-Za-z0-9_]+)(\|day)?\}$/;

/** "in 7 days" → "{date.in_7_days}", or null when it isn't said that way. */
export function dateFromWords(text, day = false) {
  const t = String(text || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  const ok =
    /^(now|today|tomorrow|yesterday)$/.test(t) ||
    /^in \d{1,4} (minute|hour|day|week)s?$/.test(t) ||
    /^\d{1,4} (minute|hour|day|week)s? ago$/.test(t);
  return ok ? `{date.${t.replace(/ /g, "_")}${day ? "|day" : ""}}` : null;
}

/** "{date.in_7_days}" → "in 7 days", or null. */
export function dateWords(value) {
  const m = DATE.exec(String(value || ""));
  return m ? m[1].replace(/_/g, " ") : null;
}

/** A path into a result, in words: ["slots","0","start"] → "Slots › first › Start". */
export const pathWords = (path) =>
  path.length
    ? path
        .map((p) =>
          p === "0" ? "first" : /^\d+$/.test(p) ? `no. ${+p + 1}` : plain(p),
        )
        .join(" › ")
    : "Everything it found";

/**
 * Where a blank's value comes from:
 * { from: "type"|"job"|"step:<name>"|"team"|"pick"|"code", value, text }
 */
export function sourceOf(value, blank, { before = [] } = {}) {
  if (value === undefined || value === null || value === "") {
    return { from: "type", value: "", text: "" };
  }
  if (Array.isArray(value)) {
    const plainList = value.every(
      (v) => (typeof v === "string" && !HAS.test(v)) || typeof v === "number",
    );
    return blank && blank.many && plainList
      ? { from: "type", value, text: value.join(", ") }
      : { from: "code", value };
  }
  if (isObj(value)) return { from: "code", value };
  if (typeof value !== "string") {
    return { from: "type", value, text: String(value) };
  }
  if (JOB_VALUES.some((j) => j.value === value)) return { from: "job", value };
  const words = dateWords(value);
  if (words) return { from: "type", value, text: words };
  const m = ONE.exec(value);
  if (m) {
    const path = m[2] ? m[2].slice(1).split(".") : [];
    if (m[1] === "setup") {
      return before.some((s) => s.name === path[0])
        ? { from: `step:${path[0]}`, value, path: path.slice(1) }
        : { from: "code", value };
    }
    if (m[1] === "with" && path.length === 1) {
      return { from: "pick", value, key: path[0] };
    }
    if (["item", "workspace", "before"].includes(m[1]) && path.length) {
      return { from: "job", value };
    }
    if (
      ["answer", "job", "each", "date", "teardown", "always"].includes(m[1])
    ) {
      return { from: "code", value };
    }
    return { from: "team", value };
  }
  return HAS.test(value)
    ? { from: "code", value }
    : { from: "type", value, text: value };
}

/** "Work, Personal" → ["Work", "Personal"]. */
export const commas = (text) =>
  String(text)
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

/** What's typed in a blank, as the action wants it. */
export function typed(text, blank) {
  if (blank.date) {
    const d = dateFromWords(text, blank.day);
    if (d) return d;
  }
  if (blank.many) {
    const parts = commas(text);
    return parts.length ? parts : undefined;
  }
  if (blank.type === "number" || blank.type === "integer") {
    const t = String(text).trim();
    return t !== "" && Number.isFinite(Number(t)) ? Number(t) : text;
  }
  if (blank.type === "boolean" && (text === "true" || text === "false")) {
    return text === "true";
  }
  return text;
}

/** The fields a result can have, as paths: from its schema, or a real one. */
export function pathsIn(schema, found, depth = 0) {
  const out = [];
  const add = (path) => {
    if (!out.some((p) => p.join(".") === path.join("."))) out.push(path);
  };
  const under = (k, inner, sample) => {
    add([k]);
    if (depth < 3) {
      for (const p of pathsIn(inner, sample, depth + 1)) add([k, ...p]);
    }
  };
  const s = isObj(schema) ? schema : {};
  if (isObj(s.properties)) {
    for (const [k, v] of Object.entries(s.properties)) under(k, v);
  } else if (s.type === "array" && isObj(s.items)) under("0", s.items);
  if (Array.isArray(found) && found.length) under("0", null, found[0]);
  else if (isObj(found)) {
    for (const [k, v] of Object.entries(found)) {
      if (/^[A-Za-z0-9_-]+$/.test(k)) under(k, null, v);
    }
  }
  return out.slice(0, 80);
}

// ---- Changes to a job ----------------------------------------------------

/** A step name nobody has: "create_event", "create_event2". */
export function freeName(base, steps) {
  const clean =
    String(base || "step")
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/^[^A-Za-z]+|_+$/g, "")
      .toLowerCase()
      .slice(0, 34) || "step";
  let name = clean;
  for (let n = 2; list(steps).some((s) => s.name === name); n++) {
    name = `${clean}${n}`;
  }
  return name;
}

/** A new step for an action of a connection, or a command (action null). */
export function newStep(connection, action, steps) {
  return action
    ? {
        name: freeName(action.name, steps),
        note: action.title,
        tool: `${connection} › ${action.name}`,
        args: {},
      }
    : { name: freeName("command", steps), note: "Runs a command", run: "" };
}

/** Is {with.<key>} still used anywhere in the job? */
const usesPick = (job, key) =>
  JSON.stringify([job.steps, job.says, job.gives]).includes(`{with.${key}}`);

/** The job with one step replaced; a choice only it used goes with it. */
export function changeStep(job, i, step) {
  const was = JSON.stringify(job.steps[i]);
  const next = {
    ...job,
    steps: job.steps.map((s, at) => (at === i ? step : s)),
  };
  return dropPicks(next, was);
}

function dropPicks(job, was) {
  if (!list(job.params).length) return job;
  const params = job.params.filter(
    (p) => !was.includes(`{with.${p.key}}`) || usesPick(job, p.key),
  );
  if (params.length === job.params.length) return job;
  const { params: _p, ...rest } = job;
  return params.length ? { ...rest, params } : rest;
}

export const removeStep = (job, i) =>
  dropPicks(
    { ...job, steps: job.steps.filter((_s, at) => at !== i) },
    JSON.stringify(job.steps[i]),
  );

export function moveStep(job, i, by) {
  const to = i + by;
  if (to < 0 || to >= job.steps.length) return job;
  const steps = [...job.steps];
  [steps[i], steps[to]] = [steps[to], steps[i]];
  return { ...job, steps };
}

/** A blank whose value is chosen in the workflow: its choice made, too. */
export function pickBlank(job, i, blank) {
  const params = list(job.params);
  const base = blank.key.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 30);
  let key = base;
  for (let n = 2; params.some((p) => p.key === key); n++) key = `${base}${n}`;
  const step = job.steps[i];
  return {
    ...changeStep(job, i, {
      ...step,
      args: withValue(step.args, blank.path, `{with.${key}}`),
    }),
    params: [
      ...params,
      { key, label: blank.label, options: list(blank.options).map(String) },
    ],
  };
}

export const setOptions = (job, key, options) => ({
  ...job,
  params: list(job.params).map((p) => (p.key === key ? { ...p, options } : p)),
});

/** The choices no blank is filled by: they're inside a text or a command. */
export const hiddenPicks = (job) =>
  list(job.params).filter(
    (p) => !JSON.stringify(job.steps).includes(`"{with.${p.key}}"`),
  );

/** The connections a job's steps use. */
export const connectionsOf = (job) => [
  ...new Set(
    list(job && job.steps)
      .map((s) => toolOf(s))
      .filter(Boolean)
      .map((t) => t.connection),
  ),
];

// ---- What's missing ------------------------------------------------------

/** What stops a step from working, in words, or null. */
export function stepProblem(job, i, actions) {
  const step = job.steps[i];
  if (step.run !== undefined && !step.tool) {
    return step.run.trim() ? null : "It needs a command";
  }
  const action = actionOf(step, actions);
  const t = toolOf(step);
  if (t && !action && list(actions && actions[t.connection]).length) {
    return `${t.connection} can't do this`;
  }
  const missing = action
    ? blanksOf(action.inputs)
        .filter((b) => b.need && valueAt(step.args, b.path) === undefined)
        .map((b) => b.label)
    : [];
  if (missing.length) return `Fill in ${missing.join(", ")}`;
  const later = new Set(job.steps.slice(i).map((s) => s.name));
  const refs = [
    ...JSON.stringify([step.args, step.run, step.in, step.when]).matchAll(
      /\{setup\.([A-Za-z0-9_]+)/g,
    ),
  ].map((m) => m[1]);
  const known = new Set(job.steps.slice(0, i).map((s) => s.name));
  const lost = refs.find((r) => !known.has(r));
  if (lost) {
    return later.has(lost)
      ? "It uses a step that comes after it"
      : "It uses a step that's gone";
  }
  const empty = list(job.params).find(
    (p) =>
      JSON.stringify(step).includes(`{with.${p.key}}`) &&
      !list(p.options).some((o) => String(o).trim()),
  );
  return empty ? `Type the choices for ${empty.label || empty.key}` : null;
}

/** The first thing that stops a job from being saved or tried, or null. */
export function jobProblem(job, actions) {
  if (!list(job && job.steps).length) return "Add a step first.";
  for (let i = 0; i < job.steps.length; i++) {
    const p = stepProblem(job, i, actions);
    if (p) return `Step ${i + 1}: ${p[0].toLowerCase()}${p.slice(1)}.`;
  }
  return null;
}

/** The fields of a step the editor has no place for ("when", "each"…). */
export const codeOnly = (step) =>
  ["when", "each", "sets", "ifEmpty", "timeoutSec", "check"].filter(
    (k) => step[k] !== undefined,
  );
