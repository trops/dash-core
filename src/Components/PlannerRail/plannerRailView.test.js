/**
 * plannerRailView (DASH-291): the Planner rail in words.
 */
import {
  defaultLeadRequest,
  initials,
  jobBadgeState,
  jobRowTitle,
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
    expect(initials("Code Factory lead")).toBe("CF");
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
