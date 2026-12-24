/**
 * checkLibraryView.js — what the workflow checks library shows (bot-checks
 * PRD CHK-007, DASH-350; screen map marks 90–98): its groups, a row's
 * words, a check's kicker, where it's used ("Code Factory · Fix DASH bugs,
 * checks Triage"), and what a delete or uninstall asks.
 *
 * Pure: no React, no IPC.
 */

/** The engine's kinds, as the user sees them (CheckKindEditor KINDS). */
export const CHECK_KIND = {
  rules: "Rules",
  script: "Script",
  tool: "Tool call",
  command: "Command",
  bot: "A bot's verdict",
  package: "Check package",
  builtin: "Built in",
  repo: "Repo check",
  recipe: "Recipe",
  helper: "A factory helper",
  "git-on-branch": "On its branch",
  "git-committed": "Work is committed",
  "pr-ci": "The PR's CI passes",
  "handoff-has": "The handoff has",
  "merged-prs-done": "Merged PRs are done",
};

/** What a check uses (the library's `uses`): its icon and its word. */
const USES = {
  ai: ["robot", "A bot judges"],
  provider: ["plug", "Your connection"],
  command: ["terminal", "Command"],
  github: ["code-pull-request", "GitHub"],
  git: ["code-branch", "Git"],
  files: ["file-lines", "Files"],
  handoff: ["right-left", "Handoff"],
  rules: ["list-check", "Rules"],
  script: ["code", "Script"],
};

/** { icon, label, cost: "Free" | "AI" } for a check's row (CHK-007 AC14). */
export function usesView(x) {
  const u = (x && x.uses) || {};
  const [icon, label] = USES[u.by] || ["circle-check", CHECK_KIND[x.kind]];
  return {
    icon,
    label: u.name || label || x.kind,
    cost: x.kind === "bot" ? "AI" : "Free",
  };
}

/**
 * One of Dash's own starter checks (Node tests pass): part of the app, with
 * no @owner/name to install. It's listed as built in (John, 2026-12-24).
 */
export const isStarter = (x) =>
  !!x &&
  x.source === "package" &&
  !!x.pkg &&
  x.pkg.where === "Ships with Dash" &&
  !String(x.pkg.id || "").startsWith("@");

/** Which group a check is listed in. */
const groupOf = (x) => (isStarter(x) ? "builtin" : x.source);

/** The library's groups, in order. */
export const GROUPS = [
  ["yours", "Your checks"],
  ["package", "From packages"],
  ["builtin", "Built in"],
];

/**
 * What a check checks, in words: its own "what", else a line made from what
 * it runs, so a check adopted from a bot's old checks with no note (DASH-350)
 * still says something when it's picked. Pure.
 */
export function whatOf(x) {
  const own = String((x && x.what) || "").trim();
  if (own) return own;
  const c = (x && x.check) || {};
  const kind = (x && x.kind) || c.kind;
  if (kind === "command" && String(c.command || "").trim())
    return `Runs ${String(c.command).trim()} on the work. It passes when the command finishes without an error.`;
  if (kind === "rules") return "Checks the work against its rules.";
  if (kind === "bot" && String(c.judge || "").trim())
    return `A bot judges: ${String(c.judge).trim()}`;
  return "";
}

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Checks whose name or what it checks has the search's words. */
export function filterChecks(checks = [], query = "") {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  if (!q) return checks;
  return checks.filter((x) =>
    `${x.name || ""}\n${x.what || ""}`.toLowerCase().includes(q),
  );
}

/** [{ key, label, items }] for the three groups, every group kept. */
export function groupChecks(checks = []) {
  return GROUPS.map(([key, label]) => ({
    key,
    label,
    items: checks.filter((x) => groupOf(x) === key),
  }));
}

/** A row's second line: came with, its package, or its kind. */
export function rowMeta(x) {
  if (x.came && x.came.workflow) return `came with ${x.came.workflow}`;
  if (isStarter(x)) return usesView(x).label;
  if (x.source === "package") return (x.pkg && x.pkg.id) || "Check package";
  return CHECK_KIND[x.kind] || x.kind;
}

/** "In 2" / "Not used". */
export function usedText(x) {
  const n = (x.used || []).length;
  return n ? `In ${n}` : "Not used";
}

/** The detail's kicker. */
export function kickerOf(x) {
  if (x.source === "yours") return "Your check";
  if (x.source === "package" && !isStarter(x))
    return `From a package · ${(x.pkg && x.pkg.id) || ""}`;
  return "Built in · ships with Dash";
}

/** Kind line: "Free · instant · runs without AI" / "… · AI judges …". */
export function kindNote(x) {
  return x.kind === "bot"
    ? `${x.cost} · AI judges every time it runs`
    : `${x.cost} · runs without AI`;
}

/** The kind's badge words. */
export function kindLabel(x) {
  return CHECK_KIND[x.kind] || x.kind;
}

/**
 * Where a check is used, as rows: { key, title: "<dashboard> · <workflow>",
 * note: "checks <bot>", workspace }.
 */
export function usedRows(x, workspaces = []) {
  return (x.used || []).map((u) => {
    const ws =
      (workspaces || []).find(
        (w) =>
          w && u.workspaceId != null && String(w.id) === String(u.workspaceId),
      ) || null;
    const dash = (ws && ws.name) || u.dashboard || "No dashboard";
    const wfName = u.workflow || dash;
    return {
      key: `${u.botId}-${u.index}`,
      title: `${dash} · ${wfName}`,
      // It's one of that bot's checks (only bots are numbered, TEAM-018).
      note: `checks ${u.botName || "its bot"}`,
      workspace: ws,
      botId: u.botId,
    };
  });
}

/** A delete's question (AC5): it names the steps that lose it. */
export function deleteMessage(x, rows = []) {
  if (!rows.length) return "No workflow uses it. It leaves your checks.";
  return `It's on ${plural(rows.length, "workflow step")}: ${rows
    .map((r) => `${r.title}, ${r.note}`)
    .join("; ")}. Those steps will have no check until you pick another.`;
}

/** Uninstall package…'s question: its checks and the steps that lose them. */
export function uninstallMessage(pkgId, rows = [], usedBy = []) {
  const base = `Its ${plural(rows.length, "check")} leave your library.`;
  if (!usedBy.length) return `${base} No workflow uses them.`;
  return `${base} ${usedBy
    .map((r) => `${r.title}, ${r.note}`)
    .join("; ")} will have no check until you pick another.`;
}

/** What the detail's came-with line says (AC14). */
export function cameText(x) {
  if (!x.came || !x.came.workflow) return null;
  const w = x.came.workflow;
  const when = x.came.at ? ` on ${shortDate(x.came.at)}` : "";
  return x.source === "yours"
    ? `Came with ${w}, a workflow you installed from the registry${when}. It's yours now: change it here, and ${w} uses your change from its next job.`
    : `Came with ${w}, a workflow you installed from the registry${when}. Its package, ${(x.pkg && x.pkg.id) || ""}, was installed with it.`;
}

/** "Dec 14". */
export function shortDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Why Edit and the trash are off for a package's or a built-in check. */
export function lockedWhy(x) {
  if (x.source === "package" && !isStarter(x)) {
    return {
      edit: "It comes from a package, so it can't be changed. Duplicate makes your own copy.",
      trash: "Uninstall its package to remove it",
    };
  }
  return {
    edit: "It ships with Dash, so it can't be changed. Duplicate makes your own copy.",
    trash: "Ships with Dash; it can't be deleted",
  };
}

/** A copy of one of yours: its own check (Copy one you have). */
export function copyOf(x) {
  const { id: _id, used: _u, runs: _r, cost: _c, came: _came, ...rest } = x;
  return {
    ...JSON.parse(JSON.stringify(rest)),
    name: `${x.name} (copy)`,
    made: `Copied from "${x.name}".`,
  };
}

/**
 * Duplicate (John, 2026-12-20): any check, as a new check of yours.
 * Yours: its copy. A package's or a built-in: a check of yours that runs
 * the same thing with the same inputs, so one setting can change; a
 * package's copy keeps where it came from (`remixedFrom`), like a remixed
 * theme or dashboard. Pure.
 */
export function duplicateOf(x) {
  if (!x) return null;
  if (x.source === "yours") return copyOf(x);
  const inputs = JSON.parse(JSON.stringify(x.inputs || []));
  const name = `${x.name} (copy)`;
  const what = x.what || "";
  const slot = (list) =>
    Object.fromEntries((list || []).map((i) => [i.key, `{${i.key}}`]));
  if (x.source === "package") {
    const remixedFrom = {
      kind: "check",
      check: x.id,
      name: x.name,
      package: (x.pkg && x.pkg.id) || null,
      ...(x.pkg && x.pkg.version ? { version: x.pkg.version } : {}),
      // Who published it, from the registry.
      ...(x.pkg && x.pkg.by ? { by: x.pkg.by } : {}),
    };
    const made = `Duplicated from "${x.name}" (${remixedFrom.package}).`;
    if (x.helper) {
      return {
        name,
        what,
        kind: "helper",
        check: {
          kind: "helper",
          use: x.helper,
          ...(inputs.length ? { with: slot(inputs) } : {}),
        },
        inputs,
        made,
        remixedFrom,
      };
    }
    return {
      name,
      what,
      kind: "package",
      check: {
        kind: "package",
        package: remixedFrom.package,
        inputs: slot(inputs),
      },
      inputs,
      made,
      remixedFrom,
    };
  }
  // Built in: its defaults written in (a built-in's inputs aren't text
  // a check of yours fills).
  const k = x.builtin || x.kind;
  const def = Object.fromEntries(inputs.map((i) => [i.key, i.default]));
  let check = { kind: k };
  if (k === "handoff-has") {
    const keys = String(def.keys || "summary")
      .split(/[,\n]/)
      .map((v) => v.trim())
      .filter(Boolean);
    check = { kind: k, keys: keys.length ? keys : ["summary"] };
  }
  if (k === "pr-ci") {
    check = {
      kind: k,
      prKey: "prUrl",
      timeoutSec: Math.round((Number(def.wait) || 20) * 60),
    };
  }
  return {
    name,
    what,
    kind: k,
    check,
    inputs: [],
    made: `Duplicated from "${x.name}" (built in).`,
  };
}

/** The line a duplicated package check shows: "Remix of "X" from pkg". */
export function remixLine(x) {
  const r = x && x.remixedFrom;
  if (!r || !r.name) return null;
  // Dash's own starters have no @owner/name to credit.
  const from = String(r.package || "").startsWith("@") ? r.package : "Dash";
  return `Remix of "${r.name}"${r.package ? ` from ${from}` : ""}${r.by ? ` by ${r.by}` : ""}`;
}

/** "For: Code Factory — Fix DASH bugs, Coder's checks" (where a new check lands). */
export function forText(making) {
  if (!making) return null;
  if (making.change) return `changing "${making.change.name || making.change}"`;
  if (making.step && making.step.label) return making.step.label;
  return null;
}

/** The library check as a Rules / Script / Command … from a draft. */
export function asLibraryCheck(draft) {
  if (!draft) return null;
  const { fails: _f, says: _s, ...rest } = draft;
  return rest;
}
