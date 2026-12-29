/**
 * stepTest.js — one job of a No AI bot, tried (TEAM-018 AC40). Steps that
 * only look run for real. A step that changes something, and every command,
 * stops there and says exactly what it would send; it runs when the user
 * says "Do it for real", and the steps after it wait. A test starts no job
 * and hands nothing on.
 *
 * What was tried so far comes in and goes out (`steps`), so nothing is kept
 * here and a step that ran isn't run again. Pure: the caller hands in how
 * to call and run.
 */
"use strict";

const { runSteps, toolOf } = require("./botSteps");
const { choicesOf, withChoices } = require("./botJobs");
const { valuesIn } = require("./stepDraft");

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const SCOPE = ["setup", "item", "workspace", "before", "date", "each"];
const RAN = ["looked", "done", "off", "carried", "later"];

/** { "item.title": "x" } → { item: { title: "x" } }, for one name. */
function under(values, root) {
  const out = {};
  for (const [k, v] of Object.entries(values)) {
    if (k.startsWith(`${root}.`) && v !== "") out[k.slice(root.length + 1)] = v;
  }
  return out;
}

/** The team's settings written in, from what the user gave. */
function withGiven(value, values) {
  if (typeof value === "string") {
    let out = value;
    for (const [whole, root, path] of valuesIn(value)) {
      if (SCOPE.includes(root)) continue;
      const v = values[[root, ...path].join(".")];
      if (v !== undefined && v !== "") {
        out = out.split(whole).join(String(v));
      }
    }
    return out;
  }
  if (Array.isArray(value)) return value.map((v) => withGiven(v, values));
  if (isObj(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, withGiven(v, values)]),
    );
  }
  return value;
}

/** The first value a step uses that nobody gave, or null. */
const notGiven = (step) =>
  valuesIn([step.args, step.run, step.in]).find(([, r]) => !SCOPE.includes(r));

/**
 * @param {object} t
 * @param {object} t.job
 * @param {object} t.values   { "item.title", "with.status", "repo.url", … }
 * @param {object[]} [t.steps] what was tried so far
 * @param {string|null} [t.real] the step to do for real now
 * @param {{ looks: (provider, tool) => boolean,
 *   callTool: (provider, tool, args) => Promise<{ text, isError? }>,
 *   runCommand: (command, { cwd, timeoutSec }) => Promise<object>,
 *   now?: Date }} deps
 * @returns {Promise<{ steps: { name, status, found?, sends?, reason? }[] }>}
 *   status: looked | done | off | carried | later (can't be tried here) |
 *   held (would change something) | failed | waits
 */
async function testJob({ job, values = {}, steps = [], real = null }, deps) {
  const picks = choicesOf(job, under(values, "with"));
  const list = withChoices(job.steps || [], picks);
  const known = {};
  const out = [];
  let stop = null;
  for (const raw of list) {
    const step = withGiven(raw, values);
    const was = steps.find((s) => s.name === step.name);
    if (was && RAN.includes(was.status) && !stop) {
      if ("found" in was) known[step.name] = was.found;
      out.push(was);
      continue;
    }
    if (stop) {
      out.push({ name: step.name, status: "waits", reason: stop });
      continue;
    }
    if (step.check) {
      out.push({ name: step.name, status: "later" });
      continue;
    }
    const blank = notGiven(step);
    if (blank) {
      out.push({
        name: step.name,
        status: "failed",
        reason: `${blank[0]} has no value`,
        blank: blank[0],
      });
      stop = step.name;
      continue;
    }
    const held = [];
    let changed = false;
    let end = null;
    const mayRun = real === step.name;
    const r = await runSteps([step], {
      which: "setup",
      scope: {
        setup: { ...known },
        item: under(values, "item"),
        workspace: under(values, "workspace"),
        before: under(values, "before"),
        ...(deps.now ? { now: deps.now } : {}),
      },
      cwd: values["workspace.dir"] || null,
      callTool: async (provider, tool, args) => {
        if (deps.looks(provider, tool)) {
          return deps.callTool(provider, tool, args, false);
        }
        if (!mayRun) {
          held.push({ provider, tool, args });
          return { skipped: true, text: "held" };
        }
        changed = true;
        return deps.callTool(provider, tool, args, true);
      },
      runCommand: async (command, opts) => {
        if (!mayRun) {
          held.push({ command, in: opts.cwd || null });
          return { skipped: true, note: "held" };
        }
        changed = true;
        return deps.runCommand(command, opts);
      },
      log: (e) => {
        if (e.type === "end" || e.type === "skip") end = e;
      },
    });
    if (held.length) {
      out.push({
        name: step.name,
        status: "held",
        sends: held.length === 1 ? held[0] : held,
      });
      stop = step.name;
    } else if (r.status === "failed") {
      // Said by the step's own card: not its place in the list again.
      const reason = String(r.reason || "").replace(/^Setup › \w+:? ?/, "");
      out.push({ name: step.name, status: "failed", reason });
      stop = step.name;
    } else if (end && end.type === "skip") {
      out.push({ name: step.name, status: "off" });
    } else if (end && end.carriedOn) {
      out.push({ name: step.name, status: "carried", reason: end.reason });
    } else {
      known[step.name] = r.values[step.name];
      out.push({
        name: step.name,
        status: changed ? "done" : "looked",
        found: r.values[step.name] ?? null,
        ...(toolOf(step.tool) ? {} : { command: true }),
      });
    }
  }
  return { steps: out };
}

module.exports = { testJob };
