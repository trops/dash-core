/**
 * testModel.js — trying a job (bot-teams TEAM-018 AC40): what to ask for
 * first, and what a step sent or found, in words. Pure.
 */
import { JOB_VALUES, plain } from "./stepModel";

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const VALUE = /\{([A-Za-z][A-Za-z0-9_]*)((?:\.[A-Za-z0-9_-]+)*)(?:\|\w+)?\}/g;

const SAID = Object.fromEntries(
  JOB_VALUES.map((j) => [j.value.slice(1, -1), j.label]),
);

// "https://github.com/me/app.git" → ["me", "app"]; as the main process
// reads it (teamStepValues.githubRepoOf).
const githubOf = (row) => {
  for (const v of Object.values(row)) {
    const m = /github\.com[/:]([^/\s]+)\/([^/\s#?]+?)(?:\.git)?\/?$/.exec(
      String(v || ""),
    );
    if (m) return [m[1], m[2]];
  }
  return null;
};

/** A team's settings: [{ name: "repo.url", label, value }], first rows' values. */
export function teamSettings(team) {
  const values = (team && team.values) || {};
  return list(team && team.declared).flatMap((s) => {
    if (!s || !s.name) return [];
    if (s.type !== "table") {
      return [
        {
          name: s.name,
          label: s.label || plain(s.name),
          value: values[s.name] ?? s.default ?? "",
        },
      ];
    }
    const row = list(values[s.name])[0] || {};
    const cols = list(s.columns).map((c) => ({
      name: `${s.name}.${c.name}`,
      label: c.label || plain(c.name),
      value: row[c.name] ?? "",
    }));
    const repo = githubOf(row);
    const own = repo
      ? [
          ["owner", "The repo's owner on GitHub", repo[0]],
          ["name", "The repo's name on GitHub", repo[1]],
        ]
      : [];
    return [
      ...cols,
      // A column of that name wins, as in a job.
      ...own
        .map(([k, label, value]) => ({ name: `${s.name}.${k}`, label, value }))
        .filter((o) => !cols.some((c) => c.name === o.name)),
    ];
  });
}

/**
 * What a job needs before it can be tried:
 * [{ key: "item.title", label, value, options? }].
 */
export function asksOf(job, settings = []) {
  const steps = list(job && job.steps);
  const used = new Set();
  const see = (v) => {
    if (typeof v === "string") {
      for (const m of v.matchAll(VALUE)) used.add(`${m[1]}${m[2]}`);
    } else if (Array.isArray(v)) v.forEach(see);
    else if (isObj(v)) Object.values(v).forEach(see);
  };
  steps.forEach((s) => see([s.args, s.run, s.in, s.when]));
  if (steps.some((s) => s.run && !s.in)) used.add("workspace.dir");
  const asks = [...used].flatMap((key) => {
    const root = key.split(".")[0];
    if (["setup", "date", "each", "with"].includes(root)) return [];
    if (["item", "workspace", "before"].includes(root)) {
      const label =
        SAID[key] ||
        (root === "before"
          ? `What was handed on: ${plain(key.slice(7))}`
          : plain(key));
      return [{ key, label, value: "" }];
    }
    const s = settings.find((x) => x.name === key);
    return [
      {
        key,
        label: s ? s.label : plain(key),
        value: s && s.value !== undefined ? String(s.value) : "",
      },
    ];
  });
  const picks = list(job && job.params).map((p) => ({
    key: `with.${p.key}`,
    label: p.label || plain(p.key),
    value: p.value || list(p.options)[0] || "",
    options: list(p.options).filter(Boolean),
  }));
  return [...asks, ...picks];
}

const ISO = /^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?$/;

/** A value in words: a date said as one, a list with commas. */
export function say(v, max = 300) {
  if (v === null || v === undefined || v === "") return "Nothing";
  if (v === true) return "Yes";
  if (v === false) return "No";
  if (typeof v === "string" && ISO.test(v)) {
    const day = v.length === 10;
    const d = new Date(day ? `${v}T00:00:00` : v);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString("en-US", {
        weekday: "long",
        month: "short",
        day: "numeric",
        ...(d.getFullYear() === new Date().getFullYear()
          ? {}
          : { year: "numeric" }),
        ...(day ? {} : { hour: "numeric", minute: "2-digit" }),
      });
    }
  }
  const t = Array.isArray(v)
    ? v.every((x) => !isObj(x) && !Array.isArray(x))
      ? v.join(", ")
      : JSON.stringify(v)
    : isObj(v)
      ? JSON.stringify(v)
      : String(v);
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** An object's values as rows: [["Start date time", "…"]]. */
export function rowsOf(obj, path = [], max = 12) {
  const out = Object.entries(isObj(obj) ? obj : {}).flatMap(([k, v]) =>
    isObj(v) && Object.keys(v).length && path.length < 2
      ? rowsOf(v, [...path, k], max)
      : [[plain([...path, k].join(" ")), say(v)]],
  );
  return out.slice(0, max);
}

/** What a step found, as rows. */
export function foundRows(found) {
  if (Array.isArray(found) && found.some(isObj)) {
    const n = found.length;
    return [
      ["It found", n > 1 ? `${n} results. The first one:` : "1 result"],
      ...rowsOf(found[0], [], 8),
    ];
  }
  if (isObj(found) && Object.keys(found).length) {
    const lists = Object.entries(found).filter(
      ([, v]) => Array.isArray(v) && v.some(isObj),
    );
    if (lists.length === 1) return foundRows(lists[0][1]);
    return rowsOf(found, [], 8);
  }
  return [["It found", say(found)]];
}

/** What a held step would send, as rows: its command, or its values. */
export function sendRows(sends) {
  const all = Array.isArray(sends) ? sends : [sends];
  const rows = all
    .slice(0, 5)
    .flatMap((s) =>
      s && s.command
        ? [["Command", s.command], ...(s.in ? [["In the folder", s.in]] : [])]
        : rowsOf(s && s.args, [], 20),
    );
  return all.length > 5
    ? [...rows, ["And", `${all.length - 5} more like these`]]
    : rows;
}

/** A tried step's line, its icon and its mark. */
export const OUTCOMES = {
  looked: { icon: "circle-check", sub: "Ran for real", tag: "Worked" },
  done: { icon: "circle-check", sub: "Done for real", tag: "Worked" },
  held: {
    icon: "pause",
    sub: "Not done yet. This is what it would do",
    tag: null,
  },
  failed: { icon: "circle-xmark", sub: "It didn't work", tag: "Failed" },
  carried: {
    icon: "circle-minus",
    sub: "It didn't work, so the job would go on without it",
    tag: "Failed",
  },
  off: { icon: "circle-minus", sub: "Its condition is off", tag: "Skipped" },
  later: {
    icon: "clock",
    sub: "A check runs in a real job, not here",
    tag: null,
  },
  waits: { icon: "clock", sub: "Waits for the step before it", tag: null },
};
