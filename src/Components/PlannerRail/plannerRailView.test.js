/**
 * plannerRailView (DASH-291): the Planner rail in words.
 */
import {
  defaultLeadRequest,
  historyFilter,
  historyOptions,
  initials,
  jobBadgeState,
  jobProgress,
  jobRowTitle,
  lastReplyText,
  latestChats,
  launcherLine,
  railJobs,
  railLead,
} from "./plannerRailView";

const job = (id, status, ws = "1", extra = {}) => ({
  id,
  number: Number(id.replace(/\D/g, "")),
  title: `Job ${id}`,
  status,
  workspaceId: ws,
  createdAt: new Date(1000 * Number(id.replace(/\D/g, ""))).toISOString(),
  ...extra,
});

describe("railJobs", () => {
  const open = [
    job("j1", "running"),
    job("j2", "needs-you"),
    job("j3", "queued"),
    job("j4", "running", "2"),
  ];
  const ended = [
    job("j5", "done"),
    job("j6", "failed", "2"),
    job("j1", "running"),
  ];
  it("Running: waiting on you first, then going, then queued; this dashboard's", () => {
    const v = railJobs({ open, ended, current: "1", scope: "here" });
    expect(v.running.map((j) => j.id)).toEqual(["j2", "j1", "j3"]);
    expect(v.history.map((j) => j.id)).toEqual(["j5"]);
  });
  it("All: every dashboard's, each job once", () => {
    const v = railJobs({ open, ended, current: "1", scope: "all" });
    expect(v.running.map((j) => j.id).sort()).toEqual(["j1", "j2", "j3", "j4"]);
    expect(v.history.map((j) => j.id).sort()).toEqual(["j5", "j6"]);
  });
  it("no dashboard shown: every one's", () => {
    const v = railJobs({ open, ended, current: null, scope: "here" });
    expect(v.running).toHaveLength(4);
  });
});

describe("words", () => {
  it("a job's row and badge", () => {
    expect(jobRowTitle(job("j12", "done"))).toBe("#12 · Job j12");
    expect(jobBadgeState(job("j1", "running"))).toBe("info");
    expect(jobBadgeState(job("j1", "needs-you"))).toBe("warning");
    expect(jobBadgeState(job("j1", "failed"))).toBe("error");
    expect(jobBadgeState(job("j1", "done"))).toBe("success");
    expect(jobBadgeState(job("j1", "stopped"))).toBe("neutral");
  });
  it("the launcher's line is the newest thing that needs you, with its job", () => {
    expect(launcherLine([])).toBe("");
    expect(
      launcherLine([
        { at: 1, title: "Older" },
        { at: 5, title: "Plan needs your OK", job: { number: 12 } },
      ]),
    ).toBe("#12 · Plan needs your OK");
    expect(
      launcherLine([{ at: 5, title: "Job #12 asks", job: { number: 12 } }]),
    ).toBe("Job #12 asks");
  });
  it("initials", () => {
    expect(initials("Code Factory lead")).toBe("CL");
    expect(initials("Dash Lead")).toBe("DL");
    expect(initials("Code Factory")).toBe("CF");
    expect(initials("Planner")).toBe("Pl");
    expect(initials("")).toBe("Pl");
  });
});

describe("who the Lead is with", () => {
  const leads = [{ dashboardId: "1", botId: "b1", leadName: "Probe lead" }];
  it("the shown dashboard's lead, else the Dash Lead", () => {
    expect(defaultLeadRequest(leads, "1")).toMatchObject({
      key: "lead:b1",
      auto: true,
    });
    expect(defaultLeadRequest(leads, "2").key).toBe("role:dashlead");
    expect(defaultLeadRequest(leads, null).key).toBe("role:dashlead");
    expect(railLead(leads, "1").name).toBe("Probe lead");
    expect(railLead(leads, null).name).toBe("Dash Lead");
  });
});

describe("DASH-308: the board's rail", () => {
  const leads = [{ dashboardId: "1", botId: "b1", leadName: "Planner" }];
  it("the Lead opens straight into its lead's newest chat", () => {
    const latest = latestChats([
      { id: "q2", owner: "lead:b1" },
      { id: "q1", owner: "lead:b1" },
      { id: "q0", owner: "role:dashlead" },
    ]);
    expect(latest).toEqual({ "lead:b1": "q2", "role:dashlead": "q0" });
    expect(defaultLeadRequest(leads, "1", latest)).toEqual({
      key: "lead:b1",
      recentId: "q2",
      seq: "auto:lead:b1:q2",
      auto: true,
    });
    expect(defaultLeadRequest(leads, "1", {}).recentId).toBeUndefined();
  });

  it("the launcher's line is the chat's last reply", () => {
    const entry = {
      conversation: {
        messages: [
          { who: "lead", text: "Morning." },
          { who: "you", text: "What's left on DASH-264?" },
          { who: "lead", text: "Nothing started yet.\nWant me to queue it?" },
          { who: "you", text: "" },
        ],
      },
    };
    expect(lastReplyText(entry)).toBe(
      "Nothing started yet. Want me to queue it?",
    );
    expect(lastReplyText(null)).toBe("");
    expect(lastReplyText(entry, 10)).toBe("Nothing s…");
  });

  it("History's filter counts, and keeps what it says", () => {
    const jobs = [
      { id: 1, status: "done" },
      { id: 2, status: "failed" },
      { id: 3, status: "done", test: true },
      { id: 4, status: "stopped" },
    ];
    expect(historyOptions(jobs).map((o) => o.label)).toEqual([
      "All",
      "Done 2",
      "Failed 1",
      "Stopped 1",
      "Tests",
    ]);
    expect(historyFilter(jobs, "tests").map((j) => j.id)).toEqual([3]);
    expect(historyFilter(jobs, "all")).toHaveLength(4);
  });

  it("a job's step: the first not done, of how many, and its bot", () => {
    const job = {
      steps: [
        { status: "done", botName: "Setup" },
        { status: "done", botName: "Triage" },
        { status: "needs-you", botName: "Planner" },
        { status: "queued", botName: "Coder" },
        { status: "queued", botName: "Reviewer" },
      ],
    };
    expect(jobProgress(job)).toEqual({
      at: 3,
      total: 5,
      bot: "Planner",
      share: 0.6,
    });
    expect(jobProgress({}).total).toBe(0);
  });
});
