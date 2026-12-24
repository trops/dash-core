/**
 * mergedPrs.js — the built-in "merged PRs are Done" check (DASH-187):
 *
 *   { kind: "merged-prs-done",
 *     server: "Atlassian MCP",          the tracker's provider (by name)
 *     jql: 'project = DASH AND labels = factory-dash AND status = "In Progress"',
 *     args?: { cloudId: "…" },          sent with every tracker call
 *     searchTool?: "searchJiraIssuesUsingJql",
 *     commentsTool?: "listJiraIssueComments" ("" reads the search's own
 *                                       fields only),
 *     idArg?: "issueIdOrKey", maxResults?: 50 }
 *
 * After a Ticket Bot's sweep (a merged PR moves its ticket to Done), no
 * ticket the search finds may still have a merged PR. Each ticket's PR is
 * the last GitHub PR link in its comments (the factory's Reporter writes
 * it there), else in the ticket itself; its state is read on GitHub with
 * the bot's GitHub sign-in (GH_TOKEN), as the pr-ci check does.
 *
 * sweepPlan() is the rule the Ticket Bot follows, and what the check's
 * details say for each ticket:
 *   merged → "done"     move it to Done, comment "Merged in <PR>"
 *   closed → "comment"  leave it, comment that the PR was closed unmerged
 *   open   → "none"     leave it
 * The check fails only on "done": a ticket still waiting for its move.
 *
 * Tracker tools are called read-only (as a tool check's); nothing here
 * changes the tracker or GitHub.
 */
"use strict";

const { readOnlyTool } = require("../dashCheck");

const PR_LINK_RE = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g;
const DEFAULT_SEARCH = "searchJiraIssuesUsingJql";
const DEFAULT_COMMENTS = "listJiraIssueComments";
const DEFAULT_ID_ARG = "issueIdOrKey";
const DEFAULT_MAX = 50;
const MAX_TICKETS = 100;

const str = (v) => (typeof v === "string" ? v.trim() : "");
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** What's wrong with its settings, or null. */
function mergedPrsError(check) {
  const c = check || {};
  if (!str(c.server)) return "name the tracker's connection in server";
  if (!str(c.jql))
    return 'give the search that finds the tickets in progress (jql), e.g. project = DASH AND status = "In Progress"';
  if (c.args !== undefined && !isObj(c.args))
    return "args must be an object (e.g. { cloudId })";
  for (const k of ["searchTool", "commentsTool", "idArg"]) {
    if (c[k] !== undefined && typeof c[k] !== "string")
      return `${k} must be text`;
  }
  return null;
}

/** Every PR link in a value (any shape), in order. */
function prLinksIn(value) {
  let text;
  try {
    text = typeof value === "string" ? value : JSON.stringify(value);
  } catch (_e) {
    text = "";
  }
  return (String(text || "").match(PR_LINK_RE) || []).map((u) =>
    u.replace(/\/$/, ""),
  );
}

/** The tickets in a search's answer: objects with a key, wherever they are. */
function ticketsIn(answer) {
  const out = [];
  const seen = new Set();
  const walk = (v, depth) => {
    if (depth > 6 || out.length >= MAX_TICKETS) return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    if (!isObj(v)) return;
    if (typeof v.key === "string" && /^[A-Z][A-Z0-9_]*-\d+$/.test(v.key)) {
      if (!seen.has(v.key)) {
        seen.add(v.key);
        out.push(v);
      }
      return;
    }
    for (const x of Object.values(v)) walk(x, depth + 1);
  };
  walk(answer, 0);
  return out;
}

/** "merged" | "closed" | "open" for a PR as GitHub gives it. */
function prStateOf(pr) {
  if (!pr) return "unknown";
  if (pr.merged || pr.merged_at || pr.mergedAt) return "merged";
  return pr.state === "closed"
    ? "closed"
    : pr.state === "open"
      ? "open"
      : "unknown";
}

/**
 * What the sweep does with each ticket: rows `{ id, pr, state }` →
 * `{ id, pr, state, action: "done" | "comment" | "none", say? }`.
 */
function sweepPlan(rows) {
  return (rows || []).map((r) => {
    if (!r || !r.pr) return { ...r, action: "none", say: "no PR" };
    if (r.state === "merged")
      return { ...r, action: "done", say: `Merged in ${r.pr}` };
    if (r.state === "closed")
      return {
        ...r,
        action: "comment",
        say: `${r.pr} was closed without merging: left for you to decide`,
      };
    return { ...r, action: "none", say: `${r.pr} is still ${r.state}` };
  });
}

async function readPr(url, deps) {
  const m = /github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/.exec(url);
  if (!m) return { error: `${url} isn't a PR link` };
  const doFetch = deps.fetch || (typeof fetch === "function" ? fetch : null);
  if (!doFetch) return { error: "Dash can't reach GitHub from here" };
  const token = str((deps.env || {}).GH_TOKEN);
  const res = await doFetch(
    `https://api.github.com/repos/${m[1]}/${m[2]}/pulls/${m[3]}`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "dash-check",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    },
  );
  if (!res || !res.ok) {
    return {
      error: `Can't read ${url} (HTTP ${(res && res.status) || "?"}): check the bot's GitHub connection`,
    };
  }
  return { pr: await res.json() };
}

/**
 * Run it.
 * @param {object} check  as above
 * @param {object} _input the standard input (unused: the tracker is read)
 * @param {{ callTool?, isReadOnly?, env?: object, fetch?: Function }} deps
 */
async function runMergedPrsCheck(check, _input, deps = {}) {
  const bad = mergedPrsError(check);
  if (bad) return { pass: false, reason: `This check can't run: ${bad}` };
  const tool = readOnlyTool(deps);
  const server = str(check.server);
  const args = isObj(check.args) ? check.args : {};
  const searchTool = str(check.searchTool) || DEFAULT_SEARCH;
  const commentsTool =
    check.commentsTool === undefined
      ? DEFAULT_COMMENTS
      : str(check.commentsTool);
  const idArg = str(check.idArg) || DEFAULT_ID_ARG;
  const max = Math.min(
    MAX_TICKETS,
    Math.max(1, Math.floor(Number(check.maxResults)) || DEFAULT_MAX),
  );
  let found;
  try {
    found = await tool(server, searchTool, {
      ...args,
      jql: str(check.jql),
      maxResults: max,
    });
  } catch (e) {
    return {
      pass: false,
      reason: `Couldn't search the tickets: ${(e && e.message) || e}`,
    };
  }
  const rows = [];
  for (const t of ticketsIn(found)) {
    let links = [];
    if (commentsTool) {
      try {
        links = prLinksIn(
          await tool(server, commentsTool, { ...args, [idArg]: t.key }),
        );
      } catch (e) {
        return {
          pass: false,
          reason: `Couldn't read ${t.key}'s comments: ${(e && e.message) || e}`,
        };
      }
    }
    if (!links.length) links = prLinksIn(t);
    const pr = links.length ? links[links.length - 1] : null;
    if (!pr) {
      rows.push({ id: t.key, pr: null, state: null });
      continue;
    }
    const got = await readPr(pr, deps);
    if (got.error) return { pass: false, reason: got.error };
    rows.push({ id: t.key, pr, state: prStateOf(got.pr) });
  }
  const plan = sweepPlan(rows);
  const late = plan.filter((r) => r.action === "done");
  const closed = plan.filter((r) => r.action === "comment");
  const details = {
    tickets: plan.map(({ id, pr, state, action }) => ({
      id,
      pr,
      state,
      action,
    })),
  };
  if (late.length) {
    return {
      pass: false,
      reason: `${late
        .map((r) => `${r.id} is still in progress, but ${r.pr} is merged`)
        .join(
          "; ",
        )}: move ${late.length === 1 ? "it" : "them"} to Done and comment "Merged in <PR link>"`,
      details,
    };
  }
  const checked = plan.filter((r) => r.pr).length;
  return {
    pass: true,
    reason: `No ticket in progress has a merged PR (${checked} with a PR checked${
      closed.length
        ? `; closed without merging: ${closed.map((r) => r.id).join(", ")}`
        : ""
    })`,
    details,
  };
}

module.exports = {
  runMergedPrsCheck,
  mergedPrsError,
  sweepPlan,
  prLinksIn,
  ticketsIn,
  prStateOf,
};
