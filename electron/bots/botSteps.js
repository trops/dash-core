/**
 * botSteps.js — a bot's setup, teardown and always (DASH-221): fixed steps
 * around its AI work, each one provider tool call, one command, or (in
 * setup and teardown) one check. No AI reads them: they run the same way every time.
 *
 *   setup     before the AI: gathers what it needs. Its results reach the
 *             prompt and later steps as {setup.<name>}.
 *   teardown  after its checks pass: acts on the result (push, open a PR,
 *             merge). A failed step fails the job; nothing is handed on.
 *   always    at every end of the job (done, failed or stopped): reports
 *             and cleans up.
 *
 * A step:
 *   { name: "pr",                          // its result is {teardown.pr}
 *     tool: "GitHub › create_pull_request", // a provider and its tool, or
 *     run: "git push -u origin {workspace.branch}", in: "{workspace.dir}",
 *     check: { kind: "command", … },        // setup, teardown: a check
 *     args: { … },                          // the tool's input
 *     when: "{mergeWhenGreen}",             // skipped unless true ("!" negates)
 *     ifEmpty: "end" | "fail",              // an empty result ends the job
 *                                           // quietly, or fails it
 *     ifExists: "reuse",                    // "already exists" (or git's "already used by worktree") counts as done
 *     ifFails: "continue",                  // a failure is noted and the job goes on
 *     sets: { item: {…}, workspace: {…} },  // names the job's item / folder
 *     timeoutSec: 600 }                     // a command's limit
 *
 * Values: the team's settings ({workRoot}, {repo.url}) are filled in when
 * the bot runs, like its checks (teamValues.js). These fill in as each step
 * runs: {setup.x.y}, {teardown.x}, {answer.x} (the bot's handoff), {job.x}
 * (its status and why, in always), {item.x}, {workspace.x}. A path may go
 * into lists ({setup.found.issues.0.key}) and end with a filter: |slug,
 * |lower, |upper, |json. A value that isn't there fails the step, naming it.
 * A string that is only one value keeps its type (a number stays a number).
 *
 * Pure: the caller hands in how to call a tool, run a command and run a
 * check (runSteps' deps).
 */
"use strict";

const os = require("os");
const { partsOf } = require("../checks/commandRules");
const { setupPromptSection } = require("./setupPrompt");

/** "~" or "~/x" → the home folder (DASH-242); anything else as it is. */
function expandHome(dir) {
  if (typeof dir !== "string") return dir;
  if (dir === "~") return os.homedir();
  if (dir.startsWith("~/")) return `${os.homedir()}${dir.slice(1)}`;
  return dir;
}

const LISTS = ["setup", "teardown", "always"];
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const MAX_STEPS = 20;
// A step with each goes through at most this many items (DASH-248).
const MAX_EACH = 50;
const MAX_TIMEOUT_SEC = 1800;
// "GitHub Dash Code Factory › create_pull_request" (or ">").
const TOOL_RE = /^(.+?)\s*(?:›|>)\s*([A-Za-z0-9_.:-]+)$/;
const SCOPES = [
  "setup",
  "teardown",
  "always",
  "answer",
  "job",
  "item",
  "workspace",
];
const VALUE_RE =
  /\{(setup|teardown|always|answer|job|item|workspace|each)((?:\.[A-Za-z0-9_-]+)*)(?:\|(slug|lower|upper|json))?\}/g;

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" ? v : "");

/** "GitHub › create_pull_request" → { provider, tool }, or null. */
function toolOf(ref) {
  const m = TOOL_RE.exec(str(ref).trim());
  return m ? { provider: m[1].trim(), tool: m[2] } : null;
}

/** One step, cleaned: only the fields it may have. */
function cleanStep(input) {
  if (!isObj(input)) return null;
  const s = { name: str(input.name).trim() };
  if (typeof input.tool === "string") s.tool = input.tool.trim();
  if (typeof input.run === "string") s.run = input.run.trim();
  if (isObj(input.check)) s.check = { ...input.check };
  if (isObj(input.args)) s.args = input.args;
  if (typeof input.in === "string" && input.in.trim()) s.in = input.in.trim();
  if (typeof input.when === "string" || typeof input.when === "boolean") {
    s.when = input.when;
  }
  if (input.ifEmpty === "end" || input.ifEmpty === "fail") {
    s.ifEmpty = input.ifEmpty;
  }
  if (input.ifExists === "reuse") s.ifExists = "reuse";
  if (input.ifFails === "continue") s.ifFails = "continue";
  if (typeof input.each === "string" && input.each.trim()) {
    s.each = input.each.trim();
  }
  if (isObj(input.sets)) {
    const sets = {};
    if (isObj(input.sets.item)) sets.item = input.sets.item;
    if (isObj(input.sets.workspace)) sets.workspace = input.sets.workspace;
    if (Object.keys(sets).length) s.sets = sets;
  }
  const t = Number(input.timeoutSec);
  if (Number.isFinite(t) && t > 0) {
    s.timeoutSec = Math.min(MAX_TIMEOUT_SEC, Math.round(t));
  }
  if (typeof input.note === "string" && input.note.trim()) {
    s.note = input.note.trim().slice(0, 300);
  }
  // A command that came with a team file stays off until it's turned on
  // (DASH-239), like a package's check commands (DASH-125).
  if (input.held === true && s.run) s.held = true;
  return s;
}

/** A list of steps, cleaned; null when there are none. */
function cleanSteps(list) {
  if (!Array.isArray(list)) return null;
  const out = list.map(cleanStep).filter(Boolean);
  return out.length ? out : null;
}

/**
 * What's wrong with a bot's list of steps, in words, or null.
 * @param {any} list
 * @param {"setup"|"teardown"|"always"} which
 */
function stepsError(list, which) {
  if (list === null || list === undefined) return null;
  const label =
    which === "always" ? "Always" : which[0].toUpperCase() + which.slice(1);
  if (!Array.isArray(list)) return `${label} must be a list of steps`;
  if (list.length > MAX_STEPS) {
    return `${label} has ${list.length} steps; at most ${MAX_STEPS}`;
  }
  const names = new Set();
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const at = `${label} step ${i + 1}`;
    if (!isObj(s)) return `${at} isn't a step`;
    const name = str(s.name).trim();
    if (!NAME_RE.test(name)) {
      return `${at} needs a name: a letter, then letters, digits or _ (it's how later steps use its result)`;
    }
    if (names.has(name)) return `${label} has two steps named "${name}"`;
    names.add(name);
    const kinds = ["tool", "run", "check"].filter(
      (k) => s[k] !== undefined && s[k] !== null && s[k] !== "",
    );
    if (kinds.length !== 1) {
      return `${label} step "${name}" must have exactly one of tool, run or check`;
    }
    if (s.tool !== undefined) {
      if (!toolOf(s.tool)) {
        return `${label} step "${name}": tool must be "<connection> › <tool name>"`;
      }
      if (s.args !== undefined && !isObj(s.args)) {
        return `${label} step "${name}": args must be an object`;
      }
    }
    if (s.run !== undefined) {
      if (typeof s.run !== "string" || !s.run.trim()) {
        return `${label} step "${name}": run must be a command`;
      }
      // A value's filter ({item.title|slug}) isn't a pipe.
      if (partsOf(s.run.replace(VALUE_RE, "X")).length > 1) {
        return `${label} step "${name}" runs more than one command (&&, ;, |). Make each its own step`;
      }
    }
    if (s.check !== undefined) {
      if (which === "always") {
        return `${label} step "${name}": only setup and teardown can run a check`;
      }
      if (!isObj(s.check) || typeof s.check.kind !== "string") {
        return `${label} step "${name}": check must be a check ({ kind, … })`;
      }
    }
    if (
      s.ifEmpty !== undefined &&
      s.ifEmpty !== "end" &&
      s.ifEmpty !== "fail"
    ) {
      return `${label} step "${name}": ifEmpty is "end" or "fail"`;
    }
    if (s.ifEmpty === "end" && which !== "setup") {
      return `${label} step "${name}": only setup can end the job quietly (ifEmpty "end")`;
    }
    if (s.ifExists !== undefined && s.ifExists !== "reuse") {
      return `${label} step "${name}": ifExists is "reuse"`;
    }
    if (s.ifFails !== undefined && s.ifFails !== "continue") {
      return `${label} step "${name}": ifFails is "continue"`;
    }
    if (
      s.ifFails === "continue" &&
      (s.sets !== undefined || s.each !== undefined || s.ifEmpty !== undefined)
    ) {
      return `${label} step "${name}": a step with ifFails can't have sets, each or ifEmpty`;
    }
    if (s.sets !== undefined && !isObj(s.sets)) {
      return `${label} step "${name}": sets is { item, workspace }`;
    }
    if (s.each !== undefined) {
      if (typeof s.each !== "string" || !VALUE_ONLY_RE.test(s.each.trim())) {
        return `${label} step "${name}": each is one value that holds a list, e.g. "{setup.found.issues}"`;
      }
      if (s.sets !== undefined || s.ifEmpty !== undefined) {
        return `${label} step "${name}": a step with each can't have sets or ifEmpty`;
      }
    }
  }
  return null;
}

/** A bot's three lists' problems, or null. */
function botStepsError(def) {
  for (const which of LISTS) {
    const e = stepsError(def && def[which], which);
    if (e) return e;
  }
  return null;
}

/** Does this bot have any fixed steps? */
function hasSteps(bot, which = null) {
  const lists = which ? [which] : LISTS;
  return !!bot && lists.some((w) => Array.isArray(bot[w]) && bot[w].length);
}

// ---- Values -----------------------------------------------------------

function slug(s) {
  return String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
}

function asText(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    return JSON.stringify(v);
  } catch (_e) {
    return String(v);
  }
}

function applyFilter(v, filter) {
  if (!filter) return v;
  if (filter === "json") return asText(v);
  const t = asText(v);
  if (filter === "slug") return slug(t);
  if (filter === "lower") return t.toLowerCase();
  if (filter === "upper") return t.toUpperCase();
  return v;
}

/** The value at a path in the scope: { found, value }. */
function lookup(scope, root, path) {
  let v = scope ? scope[root] : undefined;
  if (v === undefined) return { found: false };
  for (const key of path) {
    if (v === null || v === undefined) return { found: false };
    if (typeof v === "string") {
      // A tool's text that is JSON is read as JSON.
      try {
        v = JSON.parse(v);
      } catch (_e) {
        return { found: false };
      }
    }
    if (Array.isArray(v) && /^\d+$/.test(key)) v = v[Number(key)];
    else if (
      v &&
      typeof v === "object" &&
      Object.prototype.hasOwnProperty.call(v, key)
    ) {
      v = v[key];
    } else return { found: false };
  }
  return v === undefined ? { found: false } : { found: true, value: v };
}

/**
 * `value` with every {setup.x}, {answer.x}… filled from `scope`. Returns
 * { value, missing: string[] } — the placeholders that had no value (left
 * as they were).
 */
function fillValues(value, scope, opts = {}) {
  const missing = [];
  const quote = typeof opts.quote === "function" ? opts.quote : null;
  const one = (s) => {
    if (typeof s !== "string" || s.indexOf("{") === -1) return s;
    VALUE_RE.lastIndex = 0;
    const whole = VALUE_RE.exec(s);
    // Only one value, nothing around it: its own type.
    if (whole && whole.index === 0 && whole[0].length === s.length) {
      const path = whole[2] ? whole[2].slice(1).split(".") : [];
      const got = lookup(scope, whole[1], path);
      if (!got.found) {
        missing.push(whole[0]);
        return s;
      }
      const v = applyFilter(got.value, whole[3]);
      return quote ? quote(asText(v)) : v;
    }
    VALUE_RE.lastIndex = 0;
    return s.replace(VALUE_RE, (m, root, rest, filter) => {
      const path = rest ? rest.slice(1).split(".") : [];
      const got = lookup(scope, root, path);
      if (!got.found) {
        missing.push(m);
        return m;
      }
      const t = asText(applyFilter(got.value, filter));
      return quote ? quote(t) : t;
    });
  };
  const deep = (v) => {
    if (typeof v === "string") return one(v);
    if (Array.isArray(v)) return v.map(deep);
    if (isObj(v)) {
      const o = {};
      for (const [k, x] of Object.entries(v)) o[k] = deep(x);
      return o;
    }
    return v;
  };
  return { value: deep(value), missing };
}

/** What "it's already there" says: a provider's, and git's for a worktree or branch. */
const ALREADY_RE =
  /already exists|is already used by worktree|is already checked out at/i;

/** A value as one shell word: bare when it's plainly safe, else quoted. */
function shellQuote(text) {
  const t = String(text);
  if (/^[A-Za-z0-9_./:@%+=,-]+$/.test(t)) return t;
  // A leading ~/ stays outside the quotes, so the shell still expands it.
  if (t.startsWith("~/")) return `~/${shellQuote(t.slice(2))}`;
  return `'${t.replace(/'/g, "'\\''")}'`;
}

/** Whether a filled `when` lets its step run. */
function whenTrue(when) {
  if (when === undefined || when === null) return true;
  if (typeof when === "boolean") return when;
  let s = String(when).trim();
  let negate = false;
  if (s.startsWith("!")) {
    negate = true;
    s = s.slice(1).trim();
  }
  const falsy =
    !s ||
    /^(false|no|0|off|null|undefined|\[\]|\{\})$/i.test(s) ||
    /\{[^}]*\}/.test(s); // a value that never filled in
  return negate ? falsy : !falsy;
}

/** The lists in an object, and in its objects down to `depth` levels. */
function listsIn(obj, depth) {
  const out = [];
  for (const val of Object.values(obj)) {
    if (Array.isArray(val)) out.push(val);
    else if (isObj(val) && depth > 1) out.push(...listsIn(val, depth - 1));
  }
  return out;
}

/**
 * Whether a result is "nothing": no value, empty text, an empty list, an
 * empty object, or an object whose lists are all empty (a search that
 * found nothing: { issues: [], total: 0 }) — counting lists inside its
 * objects too, since providers wrap their answers
 * ({ data: { issues: [], isLast: true } } from Atlassian's MCP).
 */
function isEmptyResult(v) {
  if (v === null || v === undefined) return true;
  if (typeof v === "string") {
    const t = v.trim();
    if (!t) return true;
    try {
      return isEmptyResult(JSON.parse(t));
    } catch (_e) {
      return false;
    }
  }
  if (Array.isArray(v)) return v.length === 0;
  if (isObj(v)) {
    if (!Object.keys(v).length) return true;
    const lists = listsIn(v, 3);
    return lists.length > 0 && lists.every((l) => l.length === 0);
  }
  return false;
}

/** A tool's text answer as data: JSON when it is JSON. */
function asData(text) {
  if (typeof text !== "string") return text === undefined ? null : text;
  const t = text.trim();
  if (!t) return "";
  if (t[0] === "{" || t[0] === "[") {
    try {
      return JSON.parse(t);
    } catch (_e) {
      return t;
    }
  }
  return t;
}

/** A command's output as data: its last JSON line, else its text. */
function commandData(stdout) {
  const t = str(stdout).trim();
  if (!t) return "";
  const whole = asData(t);
  if (typeof whole !== "string") return whole;
  const last =
    t
      .split("\n")
      .filter((l) => l.trim())
      .pop() || "";
  const lastData = asData(last);
  return typeof lastData === "string" ? t : lastData;
}

function tail(text, lines = 12) {
  return str(text)
    .split("\n")
    .filter((l) => l.trim())
    .slice(-lines)
    .join("\n");
}

const what = (s) =>
  s.tool
    ? s.tool
    : s.run
      ? `\`${s.run}\``
      : `the check ${(s.check && s.check.kind) || ""}`.trim();

/** One value and nothing else, e.g. "{setup.found.issues}". */
const VALUE_ONLY_RE = /^\{[A-Za-z_][\w.]*\}$/;

/** How a list item is named in the log: its key, id or number, else its place. */
function itemLabel(item, i) {
  // An { item, value } from an earlier each step: named by its item.
  if (isObj(item) && "item" in item && "value" in item) {
    return itemLabel(item.item, i);
  }
  if (isObj(item)) {
    for (const k of ["key", "id", "number", "name"]) {
      if (typeof item[k] === "string" || typeof item[k] === "number") {
        return String(item[k]).slice(0, 60);
      }
    }
  }
  if (typeof item === "string" || typeof item === "number") {
    return String(item).slice(0, 60);
  }
  return String(i + 1);
}

/**
 * A step with `each` (DASH-248): runs once per item of a list, with {each}
 * as the item and its `when` checked per item. Its value is a list of
 * { item, value } (value null when the item was skipped), so a later step
 * can go through it in turn. → { value } or { failed: { step, reason } }.
 */
async function runEach(s, label, scope, deps, log) {
  const filled = fillValues(s.each, scope);
  if (filled.missing.length) {
    const reason = `${label}: ${filled.missing.join(", ")} has no value, so there's no list to go through`;
    log({
      type: "start",
      which: deps.which,
      step: s.name,
      label,
      what: what(s),
    });
    log({
      type: "end",
      which: deps.which,
      step: s.name,
      label,
      ms: 0,
      pass: false,
      reason,
    });
    return { failed: { step: s.name, reason } };
  }
  let list = filled.value;
  if (typeof list === "string") list = asData(list);
  if (!Array.isArray(list)) {
    const reason = `${label}: ${s.each} isn't a list`;
    log({
      type: "start",
      which: deps.which,
      step: s.name,
      label,
      what: what(s),
    });
    log({
      type: "end",
      which: deps.which,
      step: s.name,
      label,
      ms: 0,
      pass: false,
      reason,
    });
    return { failed: { step: s.name, reason } };
  }
  const { each: _each, ...one } = s;
  const out = [];
  for (let i = 0; i < Math.min(list.length, MAX_EACH); i++) {
    const item = list[i];
    const name = `${s.name} [${itemLabel(item, i)}]`;
    const r = await runSteps([{ ...one, name }], {
      ...deps,
      scope: { ...scope, each: item },
      log,
    });
    if (r.status === "failed")
      return { failed: { step: s.name, reason: r.reason } };
    out.push({
      item,
      value: Object.prototype.hasOwnProperty.call(r.values, name)
        ? r.values[name]
        : null,
    });
  }
  return { value: out };
}

/** A step's end as the log keeps it when its job goes on without it. */
const carriedOn = (e) =>
  e.type === "end" && e.pass === false
    ? {
        ...e,
        pass: true,
        carriedOn: true,
        reason:
          `Didn't work, so the job went on without it. ${e.reason || ""}`.trim(),
      }
    : e;

/**
 * A step with ifFails "continue": run like any other, but a failure is
 * logged as carried on (not as failed) and the job goes on. It leaves no
 * value, so a later step's when: "{setup.<name>}" is off.
 */
async function runCarryOn(s, scope, deps, log) {
  const { ifFails: _ifFails, ...one } = s;
  const r = await runSteps([one], {
    ...deps,
    scope,
    log: (e) => log(carriedOn(e)),
  });
  return r.status === "failed" ? {} : r.values;
}

/**
 * Run one list of steps in order.
 * @param {object[]} steps   the list (team settings already filled in)
 * @param {{
 *   which: "setup"|"teardown"|"always",
 *   scope: object,          // { setup, teardown, answer, job, item, workspace }
 *   callTool: (provider, tool, args) => Promise<{ text, isError?, skipped?, refused? }>,
 *   runCommand: (command, { cwd, timeoutSec }) => Promise<{ code, stdout, stderr, timedOut?, skipped? }>,
 *   runCheck?: (check, step) => Promise<{ pass, reason, handOn? }>,
 *   setContext?: ({ item?, workspace? }) => void,
 *   log?: (event) => void,  // { type: "start"|"end", which, step, … }
 *   cwd?: string|null,      // where a command runs when it says no "in"
 * }} deps
 * @returns {Promise<{ status: "ok"|"end"|"failed", values: object,
 *   step?: string, reason?: string, environment?: boolean }>}
 */
async function runSteps(steps, deps) {
  const which = deps.which;
  const scope = { ...(deps.scope || {}) };
  const values = { ...(scope[which] || {}) };
  scope[which] = values;
  const log = typeof deps.log === "function" ? deps.log : () => {};
  for (const step of steps || []) {
    const s = cleanStep(step);
    if (!s || !s.name) continue;
    const label = `${which === "always" ? "Always" : which[0].toUpperCase() + which.slice(1)} › ${s.name}`;
    const started = Date.now();
    const ended = (res) =>
      log({
        type: "end",
        which,
        step: s.name,
        label,
        ms: Date.now() - started,
        ...res,
      });
    if (s.ifFails === "continue") {
      const got = await runCarryOn(s, scope, deps, log);
      if (Object.prototype.hasOwnProperty.call(got, s.name)) {
        values[s.name] = got[s.name];
      }
      continue;
    }
    if (s.each) {
      const r = await runEach(s, label, scope, deps, log);
      if (r.failed) return { status: "failed", values, ...r.failed };
      values[s.name] = r.value;
      continue;
    }
    if (s.when !== undefined) {
      const w = fillValues(s.when, scope).value;
      if (!whenTrue(w)) {
        log({
          type: "skip",
          which,
          step: s.name,
          label,
          reason: "its condition is off",
        });
        continue;
      }
    }
    const filled = fillValues(
      { args: s.args || {}, in: s.in, check: s.check },
      scope,
    );
    // A command's values are quoted for the shell: a ticket's title is
    // text, never more of the command.
    if (s.run) {
      const run = fillValues(s.run, scope, { quote: shellQuote });
      filled.value.run = run.value;
      filled.missing.push(...run.missing);
    }
    if (filled.missing.length) {
      const reason = `${label}: ${filled.missing.join(", ")} ${filled.missing.length === 1 ? "has" : "have"} no value`;
      log({ type: "start", which, step: s.name, label, what: what(s) });
      ended({ pass: false, reason });
      return { status: "failed", values, step: s.name, reason };
    }
    log({ type: "start", which, step: s.name, label, what: what(s) });
    let value = null;
    let note = "";
    let skipped = false;
    try {
      if (s.tool) {
        const t = toolOf(s.tool);
        const r =
          (await deps.callTool(t.provider, t.tool, filled.value.args)) || {};
        if (r.skipped) {
          skipped = true;
          note = str(r.text) || "Skipped in a test";
        } else if (r.isError || r.refused) {
          const text = str(r.text) || "the tool failed";
          if (s.ifExists === "reuse" && ALREADY_RE.test(text)) {
            note = "It already existed: reused";
          } else {
            const reason = `${label}: ${t.provider} › ${t.tool} failed: ${text.slice(0, 600)}`;
            ended({ pass: false, reason, output: text.slice(0, 2000) });
            return { status: "failed", values, step: s.name, reason };
          }
        } else {
          value = asData(r.text);
        }
      } else if (s.run && s.held) {
        const reason = `${label}: \`${s.run}\` came with the team file and is off: turn it on in Check setup (Review and turn on), or in the bot's Setup and teardown`;
        ended({ pass: false, reason });
        return { status: "failed", values, step: s.name, reason, held: true };
      } else if (s.run) {
        const cwd = expandHome(filled.value.in) || deps.cwd || null;
        const r =
          (await deps.runCommand(filled.value.run, {
            cwd,
            timeoutSec: s.timeoutSec || 600,
          })) || {};
        if (r.skipped) {
          skipped = true;
          note = str(r.note) || "Skipped in a test";
        } else if (
          r.code !== 0 &&
          s.ifExists === "reuse" &&
          !r.timedOut &&
          ALREADY_RE.test(`${str(r.stdout)}\n${str(r.stderr)}`)
        ) {
          // It was there from an earlier try: reuse it (a rerun).
          note = "It already existed: reused";
        } else if (r.code !== 0) {
          const out = tail(`${str(r.stdout)}\n${str(r.stderr)}`);
          const environment = r.code === 127;
          const reason = r.timedOut
            ? `${label}: \`${filled.value.run}\` ran out of time (${s.timeoutSec || 600}s)`
            : environment
              ? `${label}: \`${filled.value.run}\` couldn't run: the command isn't installed or isn't on the PATH (exit 127)`
              : `${label}: \`${filled.value.run}\` failed (exit ${r.code})${out ? `:\n${out}` : ""}`;
          ended({ pass: false, reason, exitCode: r.code, output: out });
          return {
            status: "failed",
            values,
            step: s.name,
            reason,
            ...(environment ? { environment: true } : {}),
          };
        } else {
          value = commandData(r.stdout);
        }
      } else if (s.check) {
        const r =
          typeof deps.runCheck === "function"
            ? (await deps.runCheck(filled.value.check, s)) || {}
            : { pass: false, reason: "checks can't run here" };
        if (r.pass !== true) {
          const reason = `${label}: ${str(r.reason) || "the check failed"}`;
          ended({ pass: false, reason });
          return { status: "failed", values, step: s.name, reason };
        }
        value = {
          pass: true,
          reason: str(r.reason),
          // The pictures it took (CHK-009): kept with the bot's work.
          ...(Array.isArray(r.pictures) && r.pictures.length
            ? { pictures: r.pictures }
            : {}),
        };
      }
    } catch (e) {
      const reason = `${label}: ${(e && e.message) || e}`;
      ended({ pass: false, reason });
      return { status: "failed", values, step: s.name, reason };
    }
    values[s.name] = value;
    if (!skipped && s.ifEmpty && isEmptyResult(value)) {
      if (s.ifEmpty === "end") {
        const reason = `Nothing to do: ${s.name} found nothing`;
        ended({ pass: true, reason, empty: true });
        return { status: "end", values, step: s.name, reason };
      }
      const reason = `${label} found nothing`;
      ended({ pass: false, reason });
      return { status: "failed", values, step: s.name, reason };
    }
    if (s.sets && typeof deps.setContext === "function" && !skipped) {
      const sets = fillValues(s.sets, scope);
      if (sets.missing.length) {
        const reason = `${label}: ${sets.missing.join(", ")} for the job's item or folder ${sets.missing.length === 1 ? "has" : "have"} no value`;
        ended({ pass: false, reason });
        return { status: "failed", values, step: s.name, reason };
      }
      deps.setContext(sets.value);
      if (sets.value.item)
        scope.item = { ...(scope.item || {}), ...sets.value.item };
      if (sets.value.workspace) {
        scope.workspace = {
          ...(scope.workspace || {}),
          ...sets.value.workspace,
        };
      }
    }
    ended({
      pass: true,
      skipped,
      reason: note || "Done",
      output: tail(asText(value), 20).slice(0, 2000),
    });
  }
  return { status: "ok", values };
}

module.exports = {
  expandHome,
  shellQuote,
  LISTS,
  MAX_STEPS,
  cleanStep,
  cleanSteps,
  stepsError,
  botStepsError,
  hasSteps,
  toolOf,
  fillValues,
  whenTrue,
  isEmptyResult,
  asData,
  commandData,
  carriedOn,
  runSteps,
  setupPromptSection,
  slug,
};
