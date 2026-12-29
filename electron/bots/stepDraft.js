/**
 * stepDraft.js — a No AI bot written from the user's words (TEAM-018 AC38):
 * what the Dash Lead is asked, and its answer checked against what the
 * connections can really do before anyone reads it. Pure.
 */
"use strict";

const { jobsError } = require("./botJobs");
const { toolOf } = require("./botSteps");
const { blockedBy } = require("../checks/commandRules");

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v, max = 400) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const VALUE_RE =
  /\{([A-Za-z][A-Za-z0-9_]*)((?:\.[A-Za-z0-9_-]+)*)(?:\|\w+)?\}/g;
const OWN = new Set(["setup", "item", "workspace", "before", "date", "with"]);
const ITEM = ["id", "title", "url", "source"];
const MAX_ACTIONS = 400;

/** What a tool takes, on one line: "start: { dateTime: string }, title?: string". */
function takes(schema, depth = 0) {
  const props = isObj(schema && schema.properties) ? schema.properties : {};
  const need = new Set(Array.isArray(schema.required) ? schema.required : []);
  return Object.entries(props)
    .slice(0, 30)
    .map(([k, p]) => {
      const s = isObj(p) ? p : {};
      let type = Array.isArray(s.type) ? s.type.join("|") : s.type || "any";
      if (Array.isArray(s.enum)) {
        type = s.enum
          .slice(0, 12)
          .map((v) => JSON.stringify(v))
          .join("|");
      } else if (isObj(s.properties) && depth < 2) {
        type = `{ ${takes(s, depth + 1)} }`;
      } else if (type === "array") {
        const of = isObj(s.items) ? s.items : {};
        type =
          isObj(of.properties) && depth < 2
            ? `[{ ${takes(of, depth + 1)} }]`
            : `[${of.type || "any"}]`;
      } else if (s.format) type = `${type} (${s.format})`;
      return `${k}${need.has(k) ? "" : "?"}: ${type}`;
    })
    .join(", ");
}

/** The connections, each with what it can do. */
function connectionLines(connections) {
  let left = MAX_ACTIONS;
  return connections.flatMap((c) => {
    const head = `### ${c.name}${c.type && c.type !== c.name ? ` (${c.type})` : ""}${
      c.folders ? `\nIts folders: ${c.folders}` : ""
    }`;
    if (!Array.isArray(c.actions) || !c.actions.length) {
      return [
        head,
        Array.isArray(c.names) && c.names.length
          ? `can: ${c.names.slice(0, 150).join(", ")}  (what each takes isn't shown; pick what fits, Dash checks it)`
          : "(what it can do isn't known until it starts)",
      ];
    }
    const some = c.actions.slice(0, Math.max(0, left));
    left -= some.length;
    return [
      head,
      ...some.map(
        (a) =>
          `- ${a.name}(${takes(a.inputs)})${a.looks ? " [only looks]" : ""}${a.what ? `: ${a.what.slice(0, 100)}` : ""}`,
      ),
    ];
  });
}

/** What the Dash Lead is asked. `wrong`: why its last answer can't run. */
function draftPrompt({
  ask,
  changes = [],
  current = null,
  connections = [],
  settings = [],
  wrong = null,
}) {
  return [
    "Write ONE Dash bot that runs WITHOUT AI, from the user's words: a short list of fixed steps that do the same thing every time. You write it once; no AI reads or decides anything when it runs.",
    "",
    'If the work needs reading, judging, summarizing, writing or deciding each time, it can\'t be this kind of bot. Then answer only: { "needsAi": "one plain sentence: which part needs AI each time" }. Never do half of it.',
    'If it needs a connection the user doesn\'t have, answer only: { "question": "one plain sentence naming what to connect" }. If you can\'t tell what they mean, ask one short question the same way.',
    "",
    "A step is ONE call to a connection's action, or ONE command the user's computer already has:",
    '{ "name": "find_time" (letters, digits, _), "note": "Finds your next free hour" (plain words, what the reader sees, no code), "tool": "<connection> › <action>", "args": { … exactly what the action takes … } }',
    '{ "name": "tests", "note": "Runs the tests", "run": "npm test", "in": "{workspace.dir}" }',
    'It may also have: "ifEmpty": "fail" (it must find something), "ifExists": "reuse" (already there counts as done), "ifFails": "continue" (carry on without it; not together with ifEmpty).',
    "One command per step: no &&, |, ; or scripts.",
    "",
    "Values you can use in args and commands, written exactly like this:",
    "- {item.id} {item.title} {item.url}: the ticket or thing the workflow is working on",
    "- {workspace.dir} {workspace.branch}: the job's folder and branch",
    "- {before.answer}: what the bot before said, in words. {before.<field>}: a field it handed on",
    "- {setup.<step name>.<path>}: what an earlier step found, e.g. {setup.find_time.slots.0.start}. The path must be in that action's answer; use the whole {setup.<step name>} if you aren't sure",
    "- {date.now} {date.today} {date.tomorrow} {date.in_7_days} {date.in_2_hours} {date.3_days_ago}: dates with a time. Add |day for only the day: {date.today|day}",
    "- {with.<key>}: what the user picks each time they put this job in a workflow. Give each one in params, with its options: real values you know or they named. Use it only when they'd pick a different one each time. A value that's always the same goes straight in args; one you don't know, ask for (a question)",
    ...(settings.length
      ? [
          `- Their team's settings: ${settings.map((s) => `{${s.name}} (${s.label})`).join(", ")}`,
        ]
      : []),
    "A string that is only one value keeps its type.",
    "",
    "Their connections, and what each can do:",
    ...(connections.length ? connectionLines(connections) : ["(none yet)"]),
    "",
    `The user's words: ${text(ask, 1500)}`,
    ...(current
      ? ["", `The bot so far (change it): ${JSON.stringify(current)}`]
      : []),
    ...(changes.length
      ? [
          "",
          "Then they asked for these changes, in order:",
          ...changes.map((c) => `- ${text(c, 600)}`),
        ]
      : []),
    ...(wrong
      ? [
          "",
          `Your last answer can't run: ${wrong} Fix that and answer again in full.`,
        ]
      : []),
    "",
    "Answer with exactly one part and nothing else:",
    '<bot>{ "name": "what it handles, one or two words, e.g. Calendar", "says": "one or two plain sentences to the user", "job": { "id": "book-time", "name": "Block time for a ticket", "says": "Adds an event to your {with.calendar} calendar" (one plain sentence), "params": [{ "key": "calendar", "label": "Calendar", "options": ["Work", "Personal"] }], "steps": [ … ] } }</bot>',
  ].join("\n");
}

/** What's wrong with a step's arguments for its action, or null. */
function argsProblem(args, schema, at = "") {
  if (!isObj(schema)) return null;
  const props = isObj(schema.properties) ? schema.properties : null;
  if (!props) return null;
  const given = isObj(args) ? args : {};
  const missing = (
    Array.isArray(schema.required) ? schema.required : []
  ).filter((k) => given[k] === undefined || given[k] === null);
  if (missing.length) {
    return `it needs ${missing.map((k) => at + k).join(", ")}.`;
  }
  for (const [k, v] of Object.entries(given)) {
    const p = props[k];
    if (!p) {
      if (schema.additionalProperties) continue;
      return `it has no ${at}${k}. It takes: ${Object.keys(props).join(", ")}.`;
    }
    // A value filled in later can be anything.
    if (typeof v === "string" && v.includes("{")) continue;
    if (Array.isArray(p.enum) && !p.enum.includes(v)) {
      return `${at}${k} must be one of ${p.enum.map((e) => JSON.stringify(e)).join(", ")}.`;
    }
    if (isObj(v)) {
      const deep = argsProblem(v, p, `${at}${k}.`);
      if (deep) return deep;
    }
  }
  return null;
}

/** Every {value} written in `v`, as [whole, root, path]. */
function valuesIn(v) {
  if (typeof v === "string") {
    return [...v.matchAll(VALUE_RE)].map((m) => [
      m[0],
      m[1],
      m[2] ? m[2].slice(1).split(".") : [],
    ]);
  }
  if (Array.isArray(v)) return v.flatMap(valuesIn);
  if (isObj(v)) return Object.values(v).flatMap(valuesIn);
  return [];
}

/**
 * Why a written job can't run, or null.
 * @param {object} job
 * @param {{ name, actions? }[]} connections
 * @param {{ name }[]} settings
 */
function jobProblem(job, connections, settings = []) {
  const err = jobsError([job]);
  if (err) return `${err}.`;
  // The workflow offers a choice's options, so one with none can't be made.
  const none = (job.params || []).find(
    (p) =>
      !(Array.isArray(p.options) && p.options.some((o) => String(o).trim())),
  );
  if (none) {
    return `the choice "${none.label || none.key}" has no options. Write the value in args if it's known, or ask the user for it with a question.`;
  }
  const before = new Set();
  const params = new Set((job.params || []).map((p) => p.key));
  const team = new Set(settings.map((s) => s.name));
  for (const s of job.steps) {
    const at = `Step "${s.name}": `;
    if (!text(s.note)) return `${at}it needs a note in plain words.`;
    if (s.check) return `${at}a step is a tool or a run here, not a check.`;
    if (s.tool) {
      const t = toolOf(s.tool);
      const c = connections.find((x) => x.name === t.provider);
      if (!c) return `${at}there's no connection named "${t.provider}".`;
      if (Array.isArray(c.actions)) {
        const a = c.actions.find((x) => x.name === t.tool);
        if (!a) return `${at}${c.name} has no ${t.tool}.`;
        const wrong = argsProblem(s.args || {}, a.inputs);
        if (wrong) return `${at}${t.tool}: ${wrong}`;
      } else if (Array.isArray(c.names) && !c.names.includes(t.tool)) {
        return `${at}${c.name} has no ${t.tool}.`;
      }
    }
    if (s.run && blockedBy(s.run)) return `${at}Dash never runs that command.`;
    for (const [whole, root, path] of valuesIn([s.args, s.run, s.in, s.when])) {
      const full = [root, ...path].join(".");
      if (root === "setup" ? !before.has(path[0]) : false) {
        return `${at}${whole} isn't an earlier step.`;
      }
      if (root === "with" && !params.has(path[0])) {
        return `${at}${whole} isn't in params.`;
      }
      if (root === "item" && !ITEM.includes(path[0])) {
        return `${at}${whole} isn't a value. An item has ${ITEM.join(", ")}.`;
      }
      if (!OWN.has(root) && !team.has(full) && !team.has(root)) {
        return `${at}${whole} isn't a value Dash knows.`;
      }
    }
    before.add(s.name);
  }
  return null;
}

/**
 * The lead's answer: { draft: { name, says, job } }, { needsAi }, { question }
 * or { error }.
 */
function parseDraft(output) {
  const m = /<bot>([\s\S]*?)<\/bot>/i.exec(String(output || ""));
  const raw = (m ? m[1] : String(output || ""))
    .replace(/^\s*```[a-z]*\n?|\n?```\s*$/g, "")
    .trim();
  let d;
  try {
    d = JSON.parse(raw);
  } catch (e) {
    return {
      error: m
        ? `it isn't JSON (${e.message}).`
        : "there's no <bot> part in it.",
    };
  }
  if (!isObj(d)) return { error: "it isn't a bot." };
  if (text(d.needsAi)) return { needsAi: text(d.needsAi) };
  if (text(d.question)) return { question: text(d.question) };
  if (!isObj(d.job)) return { error: "it has no job." };
  const id = text(d.job.id, 40).replace(/[^A-Za-z0-9_-]+/g, "-");
  return {
    draft: {
      name: text(d.name, 60) || text(d.job.name, 60),
      says: text(d.says, 600),
      job: {
        id: /^[A-Za-z]/.test(id) ? id : "job1",
        name: text(d.job.name, 120),
        says: text(d.job.says, 300),
        ...(Array.isArray(d.job.params) && d.job.params.length
          ? { params: d.job.params }
          : {}),
        steps: d.job.steps,
        ...(isObj(d.job.gives) ? { gives: d.job.gives } : {}),
      },
    },
  };
}

/** The connections a job's steps use, in order. */
const usedBy = (job) => [
  ...new Set(
    ((job && job.steps) || [])
      .map((s) => toolOf(s && s.tool))
      .filter(Boolean)
      .map((t) => t.provider),
  ),
];

module.exports = {
  argsProblem,
  draftPrompt,
  jobProblem,
  parseDraft,
  takes,
  usedBy,
  valuesIn,
};
