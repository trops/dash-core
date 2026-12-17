/**
 * jobsPanel.test.js — a dashboard's Jobs panel (DASH-166, SidePanel
 * mockup): which jobs wait on you (one definition for every "needs you"
 * count, checks waiting for your look included), NEEDS YOU / RUNNING /
 * RECENT, the header toggle's line, and the compact Build log's folds.
 */
import { jobsNeedingYou, openJob } from "./jobText";
import { jobsPanelView, toggleText } from "./jobsPanelView";
import { compactRows, jobLogRows } from "./jobLogView";
import { jobNeedsHere, needsYou } from "../Bots/BotNotifications/needsYou";

const T0 = Date.parse("2026-11-28T10:00:00Z");
const iso = (s) => new Date(T0 + s * 1000).toISOString();

const step = (id, botName, status, extra = {}) => ({
  id,
  botId: botName.toLowerCase(),
  botName,
  status,
  ...extra,
});

// #43: Triage's plan waits for your look (a "You approve" check).
const WAITING = {
  id: "job_43",
  number: 43,
  workspaceId: "1",
  title: "channel-agnostic or a provider?",
  item: { id: "DASH-137", title: "channel-agnostic or a provider?" },
  status: "needs-you",
  createdAt: iso(0),
  updatedAt: iso(60),
  steps: [
    step("a1", "Ticket Bot", "done", { startedAt: iso(0), endedAt: iso(5) }),
    step("a2", "Triage", "needs-you", { goalId: "g43", startedAt: iso(5) }),
  ],
};
// #44: running, its Coder being checked; Planner asks for a tool.
const RUNNING = {
  id: "job_44",
  number: 44,
  workspaceId: "1",
  title: "Test · DASH-142",
  status: "running",
  createdAt: iso(100),
  steps: [
    step("b1", "Ticket Bot", "done", {
      startedAt: iso(100),
      endedAt: iso(105),
    }),
    step("b2", "Triage", "done", { startedAt: iso(105), endedAt: iso(200) }),
    step("b3", "Coder", "checking", { goalId: "g44", startedAt: iso(200) }),
  ],
};
const DONE = {
  id: "job_42",
  number: 42,
  workspaceId: "1",
  title: "x",
  item: { id: "DASH-141" },
  status: "done",
  createdAt: iso(-900),
  endedAt: iso(-300),
  steps: [step("c1", "Coder", "done")],
};
const FAILED = {
  id: "job_40",
  number: 40,
  workspaceId: "1",
  title: "y",
  status: "failed",
  createdAt: iso(-2000),
  endedAt: iso(-1500),
  steps: [step("d1", "Coder", "failed")],
};
const ELSEWHERE = { ...WAITING, id: "job_9", number: 9, workspaceId: "2" };

describe("jobsNeedingYou: one definition of a job that waits on you", () => {
  it("names each waiting job once, with the step it waits at", () => {
    const out = jobsNeedingYou([WAITING, RUNNING, DONE, FAILED]);
    expect(out.map((n) => [n.job.id, n.step.id])).toEqual([["job_43", "a2"]]);
    expect(out[0].text).toBe("Triage is waiting for you");
  });

  it("a tool approval its running step asks for counts too", () => {
    const approvals = [{ id: "ap", request: { botId: "coder" } }];
    const out = jobsNeedingYou([RUNNING], approvals);
    expect(out.map((n) => n.step.id)).toEqual(["b3"]);
    expect(out[0].text).toBe("Coder asks to use a tool");
  });

  it("a job that ended waits on nothing", () => {
    const ended = { ...WAITING, status: "failed" };
    expect(jobsNeedingYou([ended])).toEqual([]);
  });
});

describe("openJob opens #N at its step", () => {
  it("sends the step with the job", () => {
    const seen = [];
    const on = (e) => seen.push(e.detail);
    window.addEventListener("dash:open-page", on);
    openJob("job_43", "a2");
    openJob("job_44");
    window.removeEventListener("dash:open-page", on);
    expect(seen).toEqual([
      { page: "jobs", jobId: "job_43", stepId: "a2" },
      { page: "jobs", jobId: "job_44" },
    ]);
  });
});

describe("needsYou: a waiting job is the dashboard's Needs you too", () => {
  const dashboards = { 1: "Dash Code Factory", 2: "Other" };

  it("adds a job item, naming #N, its step and its dashboard", () => {
    const items = needsYou({
      jobs: [WAITING, RUNNING, ELSEWHERE],
      dashboards,
      current: "1",
      now: T0,
    });
    const jobs = items.filter((i) => i.kind === "job");
    expect(jobs.map((i) => i.id)).toEqual(["job:job_43:a2", "job:job_9:a2"]);
    const here = jobs[0];
    expect(here.job).toEqual({ id: "job_43", number: 43, stepId: "a2" });
    expect(here.dashboard).toBe("1");
    expect(here.where).toBe("");
    expect(here.title).toBe("Triage is waiting for you");
    expect(here.text).toBe("DASH-137 · channel-agnostic or a provider?");
    expect(here.open).toEqual({
      jobId: "job_43",
      stepId: "a2",
      workspaceId: "1",
    });
    // On another dashboard: tagged with its name.
    expect(jobs[1].where).toBe("Other");
  });

  it("a job an approval names isn't listed twice", () => {
    const items = needsYou({
      approvals: [
        { id: "ap", createdAt: iso(300), request: { botId: "coder" } },
      ],
      bots: [{ id: "coder", name: "Coder", workspaceId: "1" }],
      jobs: [RUNNING],
      jobOfBot: (id) => (id === "coder" ? RUNNING : null),
      now: T0,
    });
    expect(items.map((i) => i.kind)).toEqual(["approval"]);
    expect(items[0].job).toEqual({ id: "job_44", number: 44, stepId: "b3" });
    expect(items[0].dashboard).toBe("1");
  });

  it("jobNeedsHere: the items naming this dashboard's jobs", () => {
    const items = needsYou({
      approvals: [
        { id: "ap", createdAt: iso(300), request: { botId: "coder" } },
      ],
      bots: [{ id: "coder", name: "Coder", workspaceId: "1" }],
      jobs: [WAITING, RUNNING, ELSEWHERE],
      jobOfBot: (id) => (id === "coder" ? RUNNING : null),
      now: T0,
    });
    expect(jobNeedsHere(items, 1).map((i) => i.id)).toEqual([
      "approval:ap",
      "job:job_43:a2",
    ]);
    expect(jobNeedsHere(items, null)).toEqual([]);
  });
});

describe("jobsPanelView", () => {
  const needs = jobNeedsHere(
    needsYou({ jobs: [WAITING, RUNNING, DONE, FAILED], now: T0 }),
    "1",
  );

  it("NEEDS YOU first, then RUNNING (not twice), then RECENT, newest first", () => {
    const v = jobsPanelView([RUNNING, WAITING, DONE, FAILED], needs);
    expect(v.needs.map((n) => n.job.id)).toEqual(["job_43"]);
    expect(v.running.map((j) => j.id)).toEqual(["job_44"]);
    expect(v.recent.map((j) => j.id)).toEqual(["job_42", "job_40"]);
    expect(v.toggleText).toBe("Jobs · 1 running · 1 needs you");
  });

  it("RECENT keeps the newest few", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      ...DONE,
      id: `d${i}`,
      endedAt: iso(i),
    }));
    expect(
      jobsPanelView(many, [], { recent: 3 }).recent.map((j) => j.id),
    ).toEqual(["d7", "d6", "d5"]);
  });

  it("the toggle says only what there is", () => {
    expect(toggleText(0, 0)).toBe("Jobs");
    expect(toggleText(2, 0)).toBe("Jobs · 2 running");
    expect(toggleText(0, 1)).toBe("Jobs · 1 needs you");
  });
});

describe("compactRows: the panel's Build log", () => {
  it("folds the bots done to one line and the bots to come to another", () => {
    const rows = compactRows(
      jobLogRows(RUNNING, {
        now: T0 + 300000,
        ahead: [
          { botId: "pr", botName: "PR Bot" },
          { botId: "merge", botName: "Merge Bot" },
        ],
      }),
    );
    expect(rows.map((r) => [r.label, r.state, r.side])).toEqual([
      ["Ticket Bot, Triage", "done", "1m 40s"],
      ["Coder", "running", expect.stringMatching(/^started /)],
      // One line, the names after "Next:" (DASH-177).
      ["Next: PR Bot, Merge Bot", "next", ""],
    ]);
    expect(rows[0].folded).toBe(true);
    expect(rows[1].step.id).toBe("b3");
    expect(rows[2].ahead).toBe(true);
    expect(rows[2].oneLine).toBe(true);
  });

  it("a single bot done keeps its own row", () => {
    const rows = compactRows(jobLogRows(WAITING, { now: T0 }));
    expect(rows.map((r) => r.id)).toEqual(["a1", "a2"]);
  });
});
