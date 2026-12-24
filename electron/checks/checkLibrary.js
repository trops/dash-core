/**
 * checkLibrary.js — the workflow checks library (bot-checks PRD CHK-007,
 * DASH-350): checks kept in one place, like bots, widgets and themes, so a
 * check exists before any workflow uses it and any workflow step can pick
 * it.
 *
 *   yours     <userData>/check-library.json: checks you made (Create ›
 *             Check), copied, adopted from a bot's own checks, or that
 *             came with a workflow from the registry
 *   package   a check package's checks: @trops/dash-check's factory
 *             helpers and Dash's starter packages (ship with Dash), and the
 *             packages installed from the registry. Listed, never copied.
 *   builtin   Dash's built-in checks (git-on-branch, git-committed, pr-ci,
 *             handoff-has). Listed, never copied.
 *
 * A check of yours: { id, name, what, kind, check, inputs: [{ key, label,
 * default }], source: "yours", made?, came?: { workflow, from, at },
 * createdAt }. `kind` is the engine's (rules, script, tool, command, repo,
 * recipe, …) or "bot" (a bot's verdict: check = { botId, judge }).
 *
 * A workflow step points at a library check by id (`step.libraryId`) and
 * keeps its own input values (`step.values`). The step also keeps the check
 * it runs, resolved with those values (`stepFor`), so the runner is
 * unchanged; a saved change to the check is written into every step that
 * uses it ("Workflows use a saved change from their next job").
 *
 * The file system is injected (`fs`) for tests; nothing here knows about
 * Electron.
 */
"use strict";

const nodeFs = require("fs");
const { RULE_TYPES } = require("./kinds/rules");

const MAX_NAME = 80;
const MAX_WHAT = 600;
const MAX_INPUTS = 12;
const YOUR_KINDS = [
  "rules",
  "script",
  "tool",
  "command",
  "repo",
  "recipe",
  "helper",
  "package",
  "git-on-branch",
  "git-committed",
  "pr-ci",
  "handoff-has",
  "merged-prs-done",
  "bot",
];
const BUILT_IN_KINDS = [
  "handoff-has",
  "git-on-branch",
  "git-committed",
  "pr-ci",
];
const { withHelp } = require("./checkHelp");
const { usesOf } = require("./checkUses");

const DASH_CHECK = "@trops/dash-check";

// The built-ins as the library shows them (checksView's BUILT_IN_CHOICES).
const BUILT_IN_SHOWN = {
  "handoff-has": {
    name: "The handoff has these keys",
    what: "The bot's handoff has each key you list, not empty.",
    inputs: [
      {
        key: "keys",
        label: "Keys it must have",
        default: "summary",
      },
    ],
    cost: "Free · instant",
  },
  "git-on-branch": {
    name: "The workspace is on its branch",
    what: "The job's workspace is on the branch the handoff names.",
    inputs: [],
    cost: "Free · instant",
  },
  "git-committed": {
    name: "Work is committed",
    what: "At least one commit past the base branch, and nothing left uncommitted.",
    inputs: [],
    cost: "Free · instant",
  },
  "pr-ci": {
    name: "The PR's CI passed",
    what: "The pull request in the handoff has CI that passed. It waits for CI.",
    inputs: [
      {
        key: "wait",
        label: "How long to wait for CI (minutes)",
        default: "20",
      },
    ],
    cost: "Free · waits for CI",
  },
};

const str = (v, max = 400) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));

/** A new id for a check of yours. */
function newId(taken = new Set()) {
  let id;
  do {
    id = `chk_${Math.random().toString(36).slice(2, 10)}`;
  } while (taken.has(id));
  return id;
}

/** A check's inputs, cleaned: [{ key, label, default, required? }]. */
function cleanInputs(list) {
  const out = [];
  const keys = new Set();
  for (const i of Array.isArray(list) ? list : []) {
    if (!i || typeof i !== "object") continue;
    const key = str(i.key || i.name, 40);
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key) || keys.has(key)) continue;
    keys.add(key);
    out.push({
      key,
      label: str(i.label, 120) || key,
      default:
        i.default === undefined || i.default === null
          ? ""
          : Array.isArray(i.default)
            ? i.default.join(", ")
            : String(i.default).slice(0, 400),
      ...(i.secret === true ? { secret: true } : {}),
      ...(i.required === true ? { required: true } : {}),
      // What it means, for the "i" beside it.
      ...(str(i.help || i.description, 400)
        ? { help: str(i.help || i.description, 400) }
        : {}),
    });
    if (out.length >= MAX_INPUTS) break;
  }
  return out;
}

/**
 * A check of yours as given, cleaned: { check } or { error }. Keeps its
 * id, made, came and createdAt when it has them.
 */
function cleanYourCheck(input) {
  if (!isObj(input)) return { error: "A check is an object." };
  const name = str(input.name, MAX_NAME);
  if (!name) return { error: "A check needs a name." };
  const kind = str(input.kind, 40);
  if (!YOUR_KINDS.includes(kind)) {
    return { error: `"${kind || "?"}" isn't a kind of check Dash runs.` };
  }
  if (!isObj(input.check)) return { error: "A check needs what it runs." };
  let check;
  try {
    check = clone(input.check);
  } catch (_e) {
    return { error: "What it runs can't be saved." };
  }
  if (kind === "bot") {
    if (!str(check.judge, 2000)) return { error: "Say what the bot judges." };
    check = {
      botId: check.botId ? String(check.botId) : "",
      judge: str(check.judge, 2000),
    };
  } else {
    check.kind = kind;
  }
  const out = {
    id: /^chk_[a-z0-9]{1,40}$/.test(input.id || "") ? input.id : null,
    name,
    what: str(input.what, MAX_WHAT),
    kind,
    check,
    inputs: cleanInputs(input.inputs),
    source: "yours",
  };
  const made = str(input.made, 200);
  if (made) out.made = made;
  if (isObj(input.came) && str(input.came.workflow, 120)) {
    out.came = {
      workflow: str(input.came.workflow, 120),
      from: str(input.came.from, 40) || "registry",
      ...(str(input.came.at, 40) ? { at: str(input.came.at, 40) } : {}),
    };
  }
  if (str(input.createdAt, 40)) out.createdAt = str(input.createdAt, 40);
  // A duplicated package check keeps where it came from (a remix).
  if (isObj(input.remixedFrom) && str(input.remixedFrom.name, MAX_NAME)) {
    const r = input.remixedFrom;
    out.remixedFrom = {
      kind: "check",
      name: str(r.name, MAX_NAME),
      ...(str(r.check, 200) ? { check: str(r.check, 200) } : {}),
      ...(str(r.package, 200) ? { package: str(r.package, 200) } : {}),
      ...(str(r.version, 40) ? { version: str(r.version, 40) } : {}),
      ...(str(r.by, 120) ? { by: str(r.by, 120) } : {}),
    };
  }
  return { check: out };
}

/** The values a step gives a check: its inputs' defaults, then its own. */
function valuesFor(inputs, values) {
  const out = {};
  for (const i of inputs || []) out[i.key] = i.default;
  if (isObj(values)) {
    for (const [k, v] of Object.entries(values)) {
      if (v !== undefined && v !== null) out[k] = String(v);
    }
  }
  return out;
}

/**
 * A command check of yours, with this step's own command when it has one
 * (CHK-007 AC11): `values.command`, unless the check has an input by that
 * name, which is then just that input.
 */
function withOwnCommand(entry, values, keys) {
  const own = isObj(values) ? String(values.command ?? "").trim() : "";
  if (entry.kind !== "command" || !own || keys.has("command"))
    return entry.check;
  return { ...entry.check, command: own };
}

/** Every string in `v` with {key} filled in for the check's own inputs. */
function fill(v, values, keys) {
  if (typeof v === "string") {
    return v.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (m, k) =>
      keys.has(k) ? values[k] : m,
    );
  }
  if (Array.isArray(v)) return v.map((x) => fill(x, values, keys));
  if (isObj(v)) {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = fill(x, values, keys);
    return out;
  }
  return v;
}

const listOf = (text) =>
  String(text || "")
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * The step body a library check runs as, with a step's values: what goes
 * on a bot's check step (besides its id, onFail, …). Null when the check
 * can't run as given (a bot's verdict with no bot).
 * @param {object} entry   a library entry (any source)
 * @param {object} values  the step's own values
 */
function stepFor(entry, values = {}) {
  if (!entry) return null;
  const v = valuesFor(entry.inputs, values);
  const keys = new Set((entry.inputs || []).map((i) => i.key));
  const base = { name: entry.name, libraryId: entry.id };
  const own = isObj(values) ? { values: clone(values) } : {};
  if (entry.source === "yours") {
    if (entry.kind === "bot") {
      const botId = str(values && values.bot) || entry.check.botId;
      if (!botId) return null;
      return {
        ...base,
        ...own,
        kind: "reviewer",
        botId,
        note: fill(entry.check.judge, v, keys),
      };
    }
    return {
      ...base,
      ...own,
      kind: "check",
      check: fill(clone(withOwnCommand(entry, values, keys)), v, keys),
    };
  }
  if (entry.source === "builtin") {
    const k = entry.builtin;
    let check = { kind: k };
    if (k === "handoff-has") {
      const keys2 = listOf(v.keys);
      check = { kind: k, keys: keys2.length ? keys2 : ["summary"] };
    }
    if (k === "pr-ci") {
      const min = Number(v.wait) || 20;
      check = { kind: k, prKey: "prUrl", timeoutSec: Math.round(min * 60) };
    }
    return { ...base, ...own, kind: "check", check };
  }
  // A package's check.
  if (entry.helper) {
    const withValues = {};
    for (const i of entry.inputs || []) {
      if (values && values[i.key] !== undefined && values[i.key] !== "") {
        withValues[i.key] = String(values[i.key]);
      }
    }
    return {
      ...base,
      ...own,
      kind: "check",
      check: {
        kind: "helper",
        use: entry.helper,
        ...(Object.keys(withValues).length ? { with: withValues } : {}),
      },
    };
  }
  return {
    ...base,
    ...own,
    kind: "check",
    check: { kind: "package", package: entry.pkg.id, inputs: v },
  };
}

// ---- What a check runs and costs (the page's How it runs) ---------------

/** What it runs, as lines (the rules, the command, the code). */
function runsOf(entry) {
  const c = entry.check || {};
  if (entry.source === "builtin") return [entry.builtin];
  if (entry.helper) return [`${entry.helper}()`];
  if (entry.source === "package") return [`${entry.pkg.id}`];
  switch (entry.kind) {
    case "bot":
      return [String(c.judge || "")];
    case "command":
      return [String(c.command || "")];
    case "script":
      return String(c.script || "").split("\n");
    case "rules":
      return (c.rules || [])
        .filter((r) => r && r.on !== false)
        .map((r) => {
          const t = RULE_TYPES[r.type];
          return t ? `${t.label}: ${t.help(r)}` : String(r.type);
        });
    case "tool":
      return [`${c.server || "?"} › ${c.tool || "?"}`];
    case "repo":
      return [`.dash/checks/${c.name || ""}`];
    case "helper":
      return [`${c.use || ""}()`];
    case "package":
      return [String(c.package || "")];
    default:
      return [entry.kind];
  }
}

/** What a run costs, in checkCost's words. */
function costOf(entry, uses = usesOf(entry)) {
  if (entry.kind === "bot") return "AI · ~$0.05 a run";
  if (entry.source === "builtin") {
    return (BUILT_IN_SHOWN[entry.builtin] || {}).cost || "Free · instant";
  }
  if (uses.by === "provider") return "No AI cost · asks your connection";
  if (uses.by === "github") return "No AI cost · asks GitHub";
  // A package's check that takes a command runs it, and so does a copy.
  if (
    entry.kind === "command" ||
    entry.kind === "repo" ||
    (["package", "helper"].includes(entry.kind) &&
      (entry.inputs || []).some((i) => i.key === "command"))
  )
    return "No AI cost · runs a command";
  if (entry.kind === "rules") return "Free · instant rule";
  return "Free · instant";
}

// ---- The library's list --------------------------------------------------

/** A package's name as words: "plan-has-sections" → "Plan has sections". */
function wordsOf(name) {
  const w = String(name || "")
    .replace(/[-_.]+/g, " ")
    .trim();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : "";
}

/** A dash-check helper's params as a check's inputs. */
function helperInputs(params) {
  return cleanInputs(
    Object.entries(isObj(params) ? params : {}).map(([key, p]) => ({
      key,
      label: (p && (p.label || p.description)) || key,
      default: p && p.default !== undefined ? p.default : "",
      required: !!p && p.required === true,
      description: p && p.description,
    })),
  );
}

/**
 * The package and built-in entries: dash-check's factory helpers, Dash's
 * starter packages and installed ones (packageStore.list()), the built-ins.
 * @param {{ packages?: object[], helpers?: object[], dashCheckVersion? }} o
 */
function packageEntries({
  packages = [],
  helpers = [],
  dashCheckVersion = null,
  came = {},
} = {}) {
  const out = [];
  const dashCheck = {
    id: DASH_CHECK,
    version: dashCheckVersion,
    where: "Ships with Dash",
    count: helpers.length,
  };
  for (const h of helpers) {
    if (!h || !h.id) continue;
    out.push({
      id: `pkg:${DASH_CHECK}/${h.id}`,
      name: h.label || h.id,
      what: h.description || "",
      kind: "package",
      helper: h.id,
      inputs: helperInputs(h.params),
      source: "package",
      pkg: dashCheck,
    });
  }
  for (const p of packages) {
    if (!p || !p.name) continue;
    const id = p.id || p.name;
    const ships = p.source === "dash";
    out.push({
      id: `pkg:${id}`,
      name: p.displayName || wordsOf(p.name),
      what: p.description || "",
      kind: "package",
      inputs: cleanInputs(p.inputs),
      source: "package",
      pkg: {
        id,
        version: p.version || null,
        where: ships ? "Ships with Dash" : "From the registry",
        ...(p.author && !ships ? { by: p.author } : {}),
        count: 1,
        ...(p.installedAt ? { installedAt: p.installedAt } : {}),
      },
      ...(came[id] ? { came: came[id] } : {}),
    });
  }
  for (const k of BUILT_IN_KINDS) {
    const b = BUILT_IN_SHOWN[k];
    out.push({
      id: `builtin:${k}`,
      name: b.name,
      what: b.what,
      kind: "builtin",
      builtin: k,
      inputs: b.inputs,
      source: "builtin",
    });
  }
  return out;
}

/**
 * Where each library check is used: { [libraryId]: [{ botId, botName,
 * stepId, stepName, index, workspaceId }] }, from the bots' check steps.
 */
function usageOf(bots = []) {
  const out = {};
  for (const bot of Array.isArray(bots) ? bots : []) {
    const steps = (bot && bot.checks && bot.checks.steps) || [];
    steps.forEach((s, index) => {
      if (!s || !s.libraryId) return;
      (out[s.libraryId] = out[s.libraryId] || []).push({
        botId: bot.id,
        botName: bot.name || "",
        stepId: s.id || null,
        stepName: s.name || "",
        index,
        workspaceId: bot.workspaceId == null ? null : bot.workspaceId,
      });
    });
  }
  return out;
}

/** An entry as the UI sees it: with runs, cost and where it's used. */
function shown(entry, usage, known) {
  const uses = usesOf(entry, known);
  return {
    ...entry,
    inputs: withHelp(entry),
    runs: runsOf(entry),
    uses,
    cost: costOf(entry, uses),
    used: (usage && usage[entry.id]) || [],
  };
}

/**
 * The whole library, grouped by source in this order: yours, packages,
 * built-ins.
 */
function listLibrary({ yours = [], bots = [], ...pk } = {}) {
  const usage = usageOf(bots);
  return [...yours, ...packageEntries(pk)].map((e) => shown(e, usage, pk));
}

// ---- A bot's own checks, adopted (first load) ---------------------------

/** The library id an existing step's check already is, or null. */
function knownIdOf(step, helperIds = []) {
  const c = step && step.kind === "check" ? step.check : null;
  if (!c) return null;
  if (c.kind === "helper" && helperIds.includes(c.use))
    return `pkg:${DASH_CHECK}/${c.use}`;
  if (c.kind === "package" && str(c.package)) return `pkg:${c.package}`;
  if (BUILT_IN_KINDS.includes(c.kind)) return `builtin:${c.kind}`;
  return null;
}

/** A step's values for a package or built-in it already is. */
function knownValuesOf(step) {
  const c = step.check || {};
  if (c.kind === "helper" && isObj(c.with)) {
    const v = {};
    for (const [k, x] of Object.entries(c.with))
      v[k] = Array.isArray(x) ? x.join(", ") : String(x);
    return v;
  }
  if (c.kind === "package" && isObj(c.inputs)) {
    const v = {};
    for (const [k, x] of Object.entries(c.inputs)) v[k] = String(x);
    return v;
  }
  if (c.kind === "handoff-has") return { keys: (c.keys || []).join(", ") };
  if (c.kind === "pr-ci" && c.timeoutSec)
    return { wait: String(Math.round(Number(c.timeoutSec) / 60)) };
  return {};
}

/** The check of yours an existing step is (its kind and what it runs). */
function yourCheckOf(step) {
  if (step.kind === "reviewer") {
    return {
      name: step.name || "Review approved",
      what: step.note || "",
      kind: "bot",
      check: { botId: step.botId || "", judge: step.note || step.name || "" },
      inputs: [],
    };
  }
  const c = step.check || {};
  return {
    name: step.name || "Check",
    what: step.note || "",
    kind: c.kind,
    check: clone(c),
    inputs: [],
  };
}

/** Two checks are one when they have one name and run the same thing. */
function sameKey(x) {
  return JSON.stringify([String(x.name || "").trim(), x.kind, x.check]);
}

/**
 * The library after adopting every bot's own checks (first load): each
 * distinct check becomes one of yours (named for the first step), a
 * package or built-in step points at its entry, and each step gets its
 * libraryId. "You approve" stops aren't checks.
 * @returns {{ yours: object[], saves: { id, checks }[] }}
 */
function adoptBotChecks({
  yours = [],
  bots = [],
  helperIds = [],
  now = new Date().toISOString(),
} = {}) {
  const list = yours.slice();
  const byKey = new Map(list.map((x) => [sameKey(x), x]));
  const taken = new Set(list.map((x) => x.id));
  const saves = [];
  for (const bot of Array.isArray(bots) ? bots : []) {
    const checks = bot && bot.checks;
    const steps = (checks && Array.isArray(checks.steps) && checks.steps) || [];
    let changed = false;
    const next = steps.map((s) => {
      if (!s || s.libraryId || (s.kind !== "check" && s.kind !== "reviewer"))
        return s;
      const known = knownIdOf(s, helperIds);
      if (known) {
        changed = true;
        return { ...s, libraryId: known, values: knownValuesOf(s) };
      }
      if (s.kind === "check" && !(s.check && YOUR_KINDS.includes(s.check.kind)))
        return s;
      const mine = yourCheckOf(s);
      let entry = byKey.get(sameKey(mine));
      if (!entry) {
        const clean = cleanYourCheck({
          ...mine,
          made: `From ${bot.name || "a bot"}'s checks.`,
          createdAt: now,
        });
        if (clean.error) return s;
        entry = { ...clean.check, id: newId(taken) };
        taken.add(entry.id);
        list.push(entry);
        byKey.set(sameKey(entry), entry);
      }
      changed = true;
      return { ...s, libraryId: entry.id, values: {} };
    });
    if (changed) saves.push({ id: bot.id, checks: { ...checks, steps: next } });
  }
  return { yours: list, saves };
}

/**
 * The bots' steps that use `entry`, rewritten with it (a saved change), or
 * taken off (`remove`): [{ id, checks }] to save.
 */
function rewriteSteps(bots = [], entry, { remove = false } = {}) {
  const saves = [];
  for (const bot of Array.isArray(bots) ? bots : []) {
    const checks = bot && bot.checks;
    const steps = (checks && Array.isArray(checks.steps) && checks.steps) || [];
    if (!steps.some((s) => s && s.libraryId === entry.id)) continue;
    const next = [];
    for (const s of steps) {
      if (!s || s.libraryId !== entry.id) {
        next.push(s);
        continue;
      }
      if (remove) continue;
      const body = stepFor(entry, s.values || {});
      if (!body) {
        next.push(s);
        continue;
      }
      const { check: _c, botId: _b, note: _n, ...keep } = s;
      next.push({ ...keep, ...body, id: s.id });
    }
    saves.push({
      id: bot.id,
      checks: next.length ? { ...checks, steps: next } : null,
    });
  }
  return saves;
}

// ---- The store ------------------------------------------------------------

/**
 * <userData>/check-library.json: { checks: [yours], adopted: boolean,
 * came: { [packageId]: { workflow, from, at } } }.
 * @param {{ file: string, fs? }} opts
 */
function createCheckLibraryStore({ file, fs = nodeFs }) {
  const read = () => {
    try {
      const j = JSON.parse(fs.readFileSync(file, "utf8"));
      return {
        checks: Array.isArray(j.checks) ? j.checks : [],
        adopted: j.adopted === true,
        came: isObj(j.came) ? j.came : {},
      };
    } catch (_e) {
      return { checks: [], adopted: false, came: {} };
    }
  };
  const write = (data) => {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  };
  return {
    read,
    write,
    /** Your checks. */
    yours() {
      return read()
        .checks.map((c) => cleanYourCheck(c))
        .filter((r) => r.check && r.check.id)
        .map((r) => r.check);
    },
    /** Save one of yours (new: a fresh id): { check } or { error }. */
    save(input, { now = new Date().toISOString() } = {}) {
      const r = cleanYourCheck(input);
      if (r.error) return r;
      const data = read();
      const at = r.check.id
        ? data.checks.findIndex((c) => c && c.id === r.check.id)
        : -1;
      if (at >= 0) {
        data.checks[at] = { ...r.check, createdAt: data.checks[at].createdAt };
      } else {
        r.check.id = newId(new Set(data.checks.map((c) => c && c.id)));
        r.check.createdAt = r.check.createdAt || now;
        data.checks.push(r.check);
      }
      write(data);
      return { check: at >= 0 ? data.checks[at] : r.check };
    },
    remove(id) {
      const data = read();
      const at = data.checks.findIndex((c) => c && c.id === id);
      if (at < 0) return { error: "That check isn't one of yours." };
      data.checks.splice(at, 1);
      write(data);
      return { ok: true };
    },
    setAll(checks, extra = {}) {
      write({ ...read(), checks, ...extra });
    },
    /** Mark a package as having come with a workflow. */
    markPackageCame(id, came) {
      const data = read();
      data.came = { ...data.came, [id]: came };
      write(data);
    },
    forgetPackage(id) {
      const data = read();
      if (data.came[id]) {
        delete data.came[id];
        write(data);
      }
    },
  };
}

module.exports = {
  DASH_CHECK,
  BUILT_IN_KINDS,
  BUILT_IN_SHOWN,
  YOUR_KINDS,
  cleanYourCheck,
  cleanInputs,
  valuesFor,
  fill,
  stepFor,
  runsOf,
  costOf,
  usesOf,
  packageEntries,
  wordsOf,
  usageOf,
  listLibrary,
  adoptBotChecks,
  rewriteSteps,
  createCheckLibraryStore,
  newId,
};
