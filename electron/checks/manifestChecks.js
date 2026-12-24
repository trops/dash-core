/**
 * manifestChecks.js — a workflow's checks travel with it (bot-teams team
 * manifest; bot-checks CHK-007 AC10, DASH-350).
 *
 * Publishing: each step's library check goes along — a check of yours
 * whole in `checks` (its kind, what it runs, its inputs; never a secret
 * input's value), a registry package's check as a dependency on its package
 * and version in `checkPackages`, a built-in (or a check package that ships
 * with Dash) by its id on the step alone.
 *
 * Installing: its own checks go under Your checks and its packages under
 * From packages, each marked "came with <workflow>". A check with the same
 * name as one of yours is put beside it, never over it; the installed steps
 * point at the new ids.
 *
 * Pure apart from the injected store.
 */
"use strict";

const { cleanYourCheck } = require("./checkLibrary");

const MAX_CHECKS = 40;
const REGISTRY_PKG = /^pkg:(@[^/]+\/[^/]+)$/;

/** The library ids a bot's steps use. */
function idsOf(bots) {
  const out = [];
  for (const b of bots || []) {
    for (const s of (b && b.checks && b.checks.steps) || []) {
      if (s && s.libraryId && !out.includes(s.libraryId)) out.push(s.libraryId);
    }
  }
  return out;
}

/** An input's key and words: its label, and what it means. */
const told = (i) => ({
  key: i.key,
  label: i.label,
  ...(i.help ? { help: i.help } : {}),
});

/** A check of yours as it travels: no id's history, no secret defaults. */
function travelling(entry) {
  return {
    ref: entry.id,
    name: entry.name,
    what: entry.what || "",
    kind: entry.kind,
    check: JSON.parse(JSON.stringify(entry.check || {})),
    inputs: (entry.inputs || []).map((i) =>
      i.secret
        ? { ...told(i), default: "", secret: true }
        : { ...told(i), default: i.default },
    ),
    // Whose check it was copied from: the credit travels with it.
    ...(entry.remixedFrom ? { remixedFrom: { ...entry.remixedFrom } } : {}),
  };
}

/**
 * What a team's manifest carries for its steps' checks.
 * @param {object[]} bots     the team's bots (their checks.steps)
 * @param {object[]} library  checkLibrary entries (listLibrary)
 * @returns {{ checks: object[], checkPackages: { package, version }[] }}
 */
function exportLibraryChecks(bots, library = []) {
  const byId = new Map((library || []).map((e) => [e.id, e]));
  const checks = [];
  const checkPackages = [];
  for (const id of idsOf(bots)) {
    const e = byId.get(id);
    if (!e) continue;
    if (e.source === "yours") checks.push(travelling(e));
    const m = REGISTRY_PKG.exec(id);
    if (e.source === "package" && m && e.pkg) {
      if (!checkPackages.some((p) => p.package === m[1])) {
        checkPackages.push({ package: m[1], version: e.pkg.version || null });
      }
    }
  }
  return { checks, checkPackages };
}

/** The manifest's checks and check packages, only when it has any. */
function libraryPart(members, library) {
  const { checks, checkPackages } = exportLibraryChecks(members, library);
  return {
    ...(checks.length ? { checks } : {}),
    ...(checkPackages.length ? { checkPackages } : {}),
  };
}

/** A step's values with secret inputs' values taken out. */
function withoutSecrets(steps, library = []) {
  const byId = new Map((library || []).map((e) => [e.id, e]));
  return steps.map((s) => {
    const e = s && s.libraryId ? byId.get(s.libraryId) : null;
    const secret = new Set(
      ((e && e.inputs) || []).filter((i) => i.secret).map((i) => i.key),
    );
    if (!secret.size || !s.values) return s;
    const values = {};
    for (const [k, v] of Object.entries(s.values))
      if (!secret.has(k)) values[k] = v;
    return { ...s, values };
  });
}

/**
 * A manifest's checks from a file, checked: { checks, checkPackages,
 * errors }.
 */
function readManifestChecks(input = {}) {
  const errors = [];
  const checks = [];
  const rawChecks = input.checks == null ? [] : input.checks;
  if (!Array.isArray(rawChecks) || rawChecks.length > MAX_CHECKS) {
    errors.push("checks must be a list");
  } else {
    rawChecks.forEach((c, i) => {
      const ref = c && typeof c.ref === "string" ? c.ref : "";
      const r = cleanYourCheck({ ...(c || {}), id: undefined });
      if (!/^chk_[a-z0-9]{1,40}$/.test(ref) || r.error) {
        errors.push(`check ${i + 1}: ${r.error || "needs its ref"}`);
        return;
      }
      const { id: _id, ...rest } = r.check;
      checks.push({ ref, ...rest });
    });
  }
  const checkPackages = [];
  const rawPk = input.checkPackages == null ? [] : input.checkPackages;
  if (!Array.isArray(rawPk) || rawPk.length > MAX_CHECKS) {
    errors.push("checkPackages must be a list");
  } else {
    for (const p of rawPk) {
      if (!p || !/^@[^/\s]+\/[^/\s]+$/.test(String(p.package || ""))) {
        errors.push("a check package names its @scope/name");
        continue;
      }
      checkPackages.push({
        package: p.package,
        version: typeof p.version === "string" ? p.version : null,
      });
    }
  }
  return { checks, checkPackages, errors };
}

/**
 * Put a manifest's checks into the library, marked as come with
 * `workflow`. Returns { ids: { [ref]: newId }, packages: [ids to install] }.
 * @param {{ checks, checkPackages, workflow, store, hasPackage, now? }} o
 */
function installManifestChecks({
  checks = [],
  checkPackages = [],
  workflow,
  store,
  hasPackage = () => false,
  now = new Date().toISOString(),
}) {
  const came = {
    workflow: String(workflow || "a workflow"),
    from: "registry",
    at: now,
  };
  const ids = {};
  for (const c of checks) {
    const { ref, ...rest } = c;
    const r = store.save({ ...rest, came }, { now });
    if (r.check) ids[ref] = r.check.id;
  }
  const missing = [];
  for (const p of checkPackages) {
    store.markPackageCame(p.package, came);
    if (!hasPackage(p.package)) missing.push(p);
  }
  return { ids, missing };
}

/** A bot's checks with each step's old library ref turned into its new id. */
function relinkSteps(checks, ids = {}) {
  if (!checks || !Array.isArray(checks.steps)) return checks;
  let changed = false;
  const steps = checks.steps.map((s) => {
    if (s && s.libraryId && ids[s.libraryId]) {
      changed = true;
      return { ...s, libraryId: ids[s.libraryId] };
    }
    return s;
  });
  return changed ? { ...checks, steps } : checks;
}

module.exports = {
  exportLibraryChecks,
  libraryPart,
  withoutSecrets,
  readManifestChecks,
  installManifestChecks,
  relinkSteps,
};
