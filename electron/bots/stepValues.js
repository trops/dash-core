/**
 * stepValues.js — the values in a bot's fixed steps (botSteps.js): each
 * {setup.x}, {item.title}, {before.answer}, {date.in_7_days} filled in as
 * its step runs. Pure.
 */
"use strict";

const VALUE_RE =
  /\{(setup|teardown|always|answer|job|item|workspace|before|date|each)((?:\.[A-Za-z0-9_-]+)*)(?:\|(slug|lower|upper|json|day))?\}/g;

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

// ---- Dates (TEAM-018 AC39) ---------------------------------------------

const UNIT_MS = { minute: 60e3, hour: 3600e3 };

/** A date with its time and the offset here: 2026-12-30T10:00:00-05:00. */
function isoHere(d) {
  const two = (n) => String(n).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const sign = off < 0 ? "-" : "+";
  const abs = Math.abs(off);
  return (
    `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` +
    `T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}` +
    `${sign}${two(Math.floor(abs / 60))}:${two(abs % 60)}`
  );
}

/**
 * {date.<name>}: now, today, tomorrow, yesterday (the start of that day),
 * in_7_days, 2_hours_ago. Days and weeks keep the time of day over a clock
 * change. Null when it isn't one.
 */
function dateValue(name, now = new Date()) {
  const d = new Date(now.getTime());
  if (name === "now") return isoHere(d);
  const day = { yesterday: -1, today: 0, tomorrow: 1 }[name];
  if (day !== undefined) {
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + day);
    return isoHere(d);
  }
  const m =
    /^(?:in_(\d{1,4})_(minute|hour|day|week)s?|(\d{1,4})_(minute|hour|day|week)s?_ago)$/.exec(
      name,
    );
  if (!m) return null;
  const n = Number(m[1] || m[3]) * (m[1] ? 1 : -1);
  const unit = m[2] || m[4];
  if (UNIT_MS[unit]) d.setTime(d.getTime() + n * UNIT_MS[unit]);
  else d.setDate(d.getDate() + n * (unit === "week" ? 7 : 1));
  return isoHere(d);
}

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
  // Only the day of a date: 2026-12-30.
  if (filter === "day") return t.slice(0, 10);
  return v;
}

/** The value at a path in the scope: { found, value }. */
function lookup(scope, root, path) {
  if (root === "date") {
    const value = dateValue(path.join("."), (scope && scope.now) || undefined);
    return value === null ? { found: false } : { found: true, value };
  }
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

module.exports = { VALUE_RE, asText, dateValue, fillValues, slug };
