/**
 * mergedPrs.test.js — the "merged PRs are Done" check and the sweep rule
 * (DASH-187): merged → Done, closed → comment only, open → untouched.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  runMergedPrsCheck,
  mergedPrsError,
  sweepPlan,
  prLinksIn,
  ticketsIn,
  prStateOf,
} = require("./mergedPrs");
const { runCheck } = require("../checkRunner");
const { checksError } = require("../../bots/botChecks");

const PR = (n) => `https://github.com/trops/dash-core/pull/${n}`;
const CHECK = {
  kind: "merged-prs-done",
  server: "Atlassian MCP",
  jql: 'project = DASH AND labels = factory-dash AND status = "In Progress"',
  args: { cloudId: "cloud-1" },
};

/** Jira with these tickets (key → comment texts), GitHub with these PRs. */
function world(tickets, prs) {
  const calls = [];
  const callTool = async (server, tool, args) => {
    calls.push({ server, tool, args });
    if (tool === "searchJiraIssuesUsingJql") {
      return {
        json: {
          issues: {
            nodes: Object.keys(tickets).map((key) => ({
              key,
              fields: { status: { name: "In Progress" } },
            })),
          },
        },
      };
    }
    if (tool === "listJiraIssueComments") {
      return {
        json: {
          comments: (tickets[args.issueIdOrKey] || []).map((body) => ({
            body,
          })),
        },
      };
    }
    return { isError: true, text: "unknown tool" };
  };
  const fetch = async (url) => {
    const n = Number(url.split("/").pop());
    const pr = prs[n];
    if (!pr) return { ok: false, status: 404 };
    return { ok: true, status: 200, json: async () => pr };
  };
  return {
    calls,
    deps: {
      callTool,
      isReadOnly: () => true,
      fetch,
      env: { GH_TOKEN: "t" },
    },
  };
}

describe("sweepPlan", () => {
  it("merged → Done, closed → comment only, open → untouched", () => {
    const plan = sweepPlan([
      { id: "D-1", pr: PR(1), state: "merged" },
      { id: "D-2", pr: PR(2), state: "closed" },
      { id: "D-3", pr: PR(3), state: "open" },
      { id: "D-4", pr: null, state: null },
    ]);
    assert.deepEqual(
      plan.map((r) => [r.id, r.action]),
      [
        ["D-1", "done"],
        ["D-2", "comment"],
        ["D-3", "none"],
        ["D-4", "none"],
      ],
    );
    assert.equal(plan[0].say, `Merged in ${PR(1)}`);
    assert.match(plan[1].say, /closed without merging/);
  });

  it("reads a PR's state as GitHub gives it", () => {
    assert.equal(prStateOf({ state: "closed", merged: true }), "merged");
    assert.equal(prStateOf({ state: "closed", merged_at: "x" }), "merged");
    assert.equal(prStateOf({ state: "closed", merged: false }), "closed");
    assert.equal(prStateOf({ state: "open" }), "open");
  });

  it("finds PR links and tickets in any shape", () => {
    assert.deepEqual(prLinksIn({ a: [`see ${PR(4)} and ${PR(5)}`] }), [
      PR(4),
      PR(5),
    ]);
    assert.deepEqual(
      ticketsIn({ issues: [{ key: "DASH-1" }, { key: "nope" }] }).map(
        (t) => t.key,
      ),
      ["DASH-1"],
    );
  });
});

describe("merged-prs-done", () => {
  it("fails while a ticket in progress has a merged PR, naming it", async () => {
    const { deps } = world(
      {
        "DASH-1": [`PR: ${PR(1)}`],
        "DASH-2": [`PR: ${PR(2)}`],
        "DASH-3": [`PR: ${PR(3)}`],
      },
      {
        1: { number: 1, state: "closed", merged: true },
        2: { number: 2, state: "closed", merged: false },
        3: { number: 3, state: "open", merged: false },
      },
    );
    const r = await runMergedPrsCheck(CHECK, {}, deps);
    assert.equal(r.pass, false);
    assert.match(
      r.reason,
      /DASH-1 is still in progress, but .*pull\/1 is merged/,
    );
    assert.doesNotMatch(r.reason, /DASH-2|DASH-3/);
    assert.deepEqual(
      r.details.tickets.map((t) => [t.id, t.action]),
      [
        ["DASH-1", "done"],
        ["DASH-2", "comment"],
        ["DASH-3", "none"],
      ],
    );
  });

  it("passes once the merged ones are Done (closed and open are left)", async () => {
    const { deps, calls } = world(
      { "DASH-2": [`PR: ${PR(2)}`], "DASH-3": [`PR: ${PR(3)}`], "DASH-9": [] },
      {
        2: { number: 2, state: "closed", merged: false },
        3: { number: 3, state: "open", merged: false },
      },
    );
    const r = await runMergedPrsCheck(CHECK, {}, deps);
    assert.equal(r.pass, true, r.reason);
    assert.match(r.reason, /closed without merging: DASH-2/);
    // The search and each read carry the check's args (the cloud id).
    assert.equal(calls[0].args.cloudId, "cloud-1");
    assert.equal(calls[0].args.jql, CHECK.jql);
    assert.equal(calls[1].args.issueIdOrKey, "DASH-2");
  });

  it("uses the ticket's last PR link (the latest report)", async () => {
    const { deps } = world(
      { "DASH-1": [`old ${PR(7)}`, `new ${PR(8)}`] },
      {
        7: { number: 7, state: "closed", merged: true },
        8: { number: 8, state: "open" },
      },
    );
    const r = await runMergedPrsCheck(CHECK, {}, deps);
    assert.equal(r.pass, true, r.reason);
    assert.equal(r.details.tickets[0].pr, PR(8));
  });

  it("never calls a tool that could change something", async () => {
    const { deps } = world({}, {});
    const r = await runMergedPrsCheck(
      { ...CHECK, searchTool: "transitionIssue" },
      {},
      {
        ...deps,
        isReadOnly: (s, t) => !/transition/.test(t),
      },
    );
    assert.equal(r.pass, false);
    assert.match(r.reason, /could change something/);
  });

  it("says when GitHub can't be read", async () => {
    const { deps } = world({ "DASH-1": [PR(404)] }, {});
    const r = await runMergedPrsCheck(CHECK, {}, deps);
    assert.equal(r.pass, false);
    assert.match(r.reason, /HTTP 404/);
  });

  it("is a built-in kind: validated on save, run by the check runner", async () => {
    assert.match(mergedPrsError({ kind: "merged-prs-done" }), /server/);
    const steps = (check) => ({
      steps: [{ id: "s1", kind: "check", name: "Swept", check }],
    });
    assert.equal(checksError(steps(CHECK)), null);
    assert.match(
      checksError(steps({ kind: "merged-prs-done", server: "Atlassian MCP" })),
      /jql/,
    );
    const { deps } = world({}, {});
    const r = await runCheck(CHECK, {}, deps);
    assert.equal(r.pass, true, r.reason);
    assert.equal(r.kind, "merged-prs-done");
  });
});
