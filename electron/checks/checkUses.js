/**
 * checkUses.js — what a check uses (AI, a provider, a command, GitHub, …), for
 * its row in the checks library (bot-checks CHK-007).
 *
 * Pure: the known helpers and packages are passed in.
 */
"use strict";

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

const SERVICES = { jira: "Jira", github: "GitHub", linear: "Linear" };
// What a helper reads (dash-check's `reads`), most telling first.
const READS = [
  ["tool", "provider"],
  ["github", "github"],
  ["run", "command"],
  ["git", "git"],
  ["fs", "files"],
  ["handoff", "handoff"],
];
const USES_OF_KIND = {
  bot: "ai",
  command: "command",
  repo: "command",
  rules: "rules",
  script: "script",
  "handoff-has": "handoff",
  "git-on-branch": "git",
  "git-committed": "git",
  "pr-ci": "github",
  "merged-prs-done": "github",
};

/**
 * What a check uses, for its row in the library: { by, name? }, `by` one of
 * ai, provider (its `name`: "Jira", or yours), command, github, git, files,
 * handoff, rules, script. From what it runs, so a copy says the same as the
 * check it came from.
 * @param {object} entry
 * @param {{ helpers?: object[], packages?: object[] }} known
 */
function usesOf(entry, { helpers = [], packages = [] } = {}) {
  const c = isObj(entry.check) ? entry.check : {};
  const kind = entry.builtin || entry.kind;
  const provider = (type) => {
    const t = str(type, 120);
    return { by: "provider", ...(t ? { name: SERVICES[t] || t } : {}) };
  };
  if (USES_OF_KIND[kind]) return { by: USES_OF_KIND[kind] };
  if (kind === "tool") return provider(c.server);
  const ids = [entry.helper, c.use, ...(c.steps || []).map((s) => s && s.use)];
  const reads = helpers
    .filter((h) => h && ids.includes(h.id))
    .flatMap((h) => h.reads || []);
  // One that can run something, but isn't given a command, only reads
  // unless it's told to (The test script is real).
  const runs = (entry.inputs || []).some((i) => i.key === "command");
  const found = READS.find(([r]) => reads.includes(r) && (r !== "run" || runs));
  if (found && found[1] === "provider") {
    const input = (entry.inputs || []).find((i) => i.key === "provider");
    return provider(input && input.default);
  }
  if (found) return { by: found[1] };
  const ref = c.package || String(entry.id || "").replace(/^pkg:/, "");
  const pkg = packages.find((p) => p && (p.id || p.name) === ref);
  if (pkg && pkg.kind === "tool")
    return provider((pkg.needs && pkg.needs.provider) || null);
  if (runs) return { by: "command" };
  return { by: "script" };
}

module.exports = { usesOf };
